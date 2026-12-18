import { describe, it, expect } from 'vitest';
import { generateKeyPairSync, sign } from 'node:crypto';
import { PublicKey } from '@solana/web3.js';
import { STARTERS, STARTER_DECK } from '../../src/game/starters';
import { createAI } from '../../src/ai/ai';
import { step } from '../../src/sim/sim';
import { Lockstep, type Transport } from '../../src/net/lockstep';
import { newOnlineMatch, applyTickInputs, replay, simHash, quantize, validInputShape, SERVER_LEAD, MAX_TICKS, type NetInput } from '../../src/net/replay';
import { verifyWallet, walletMessage, judge, forfeit, cleanName, resolveDeck, base58Decode, type MatchRow } from '../../api/_lib/online';
import type { SimState, Team } from '../../src/sim/types';

const byId = new Map(STARTERS.map((e) => [e.config.id, e]));
const deckA = STARTER_DECK.map((id) => byId.get(id)!);
const deckB = STARTERS.slice(2, 10);

/**
 * Two players and a fake server. The server stamps each move (tick = server clock + SERVER_LEAD, strictly
 * increasing per seat) and streams it to both players with random delay; each player's clock is skewed.
 */
async function playOnline(seed: number, o: { latency: [number, number]; skewMs: [number, number]; rngSeed: number }) {
  let r = o.rngSeed;
  const rand = () => ((r = (r * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  let now = 0; // server ms; match starts at 0
  const log: NetInput[] = [];
  const queue: { at: number; to: Team; c: NetInput }[] = [];
  const subs: ((l: NetInput[]) => void)[] = [];
  const lastTick = [-1, -1];
  const delay = () => o.latency[0] + rand() * (o.latency[1] - o.latency[0]);
  const mk = (seat: Team): Transport => ({
    onInputs(cb) { subs[seat] = cb; },
    async postInput(c) {
      const elapsed = Math.floor(now / 50);
      const tick = Math.max(Math.max(elapsed, 0) + SERVER_LEAD, lastTick[seat] + 1);
      lastTick[seat] = tick;
      const row: NetInput = { seat, ...c, tick };
      log.push(row);
      for (const to of [0, 1] as Team[]) queue.push({ at: now + delay(), to, c: row });
      return { tick };
    },
    async fetchInputs() { return log.slice(); },
    emote() {}, onEmote() {},
  });
  const states: SimState[] = [newOnlineMatch(seed, [deckA, deckB]), newOnlineMatch(seed, [deckA, deckB])];
  const nets = ([0, 1] as Team[]).map((seat) => new Lockstep(seat, mk(seat), 0, () => states[seat].tick));
  const ais = [createAI('hard', 0, { seed: seed + 1 }), createAI('normal', 1, { seed: seed + 2 })];
  const realNow = Date.now;
  let skewSeat = 0;
  (Date as any).now = () => now - o.skewMs[skewSeat];
  nets.forEach((n, i) => { n.clockOffset = o.skewMs[i]; }); // each player measured its skew from a ping
  try {
    for (let guard = 0; guard < 80_000 && !(states[0].result && states[1].result); guard++) {
      now += 5;
      if (guard % 40 === 0) await new Promise((res) => setTimeout(res, 0));
      queue.sort((a, b) => a.at - b.at);
      while (queue.length && queue[0].at <= now) { const q = queue.shift()!; subs[q.to]([q.c]); }
      for (const seat of [0, 1] as Team[]) {
        skewSeat = seat;
        const s = states[seat];
        for (let n = 0; n < 4 && !s.result; n++) {
          const inputs = nets[seat].inputsFor(s.tick);
          if (!inputs) break;
          const cmd = ais[seat].decide(s);
          if (cmd && rand() < 0.5 && !nets[seat].pendingMine().some((p) => p.h === cmd.handIndex)) void nets[seat].send(cmd.handIndex, quantize(cmd.pos.x), quantize(cmd.pos.y));
          applyTickInputs(s, inputs);
          step(s);
        }
      }
    }
  } finally { (Date as any).now = realNow; }
  return { states, log, nets };
}

const row = (o: Partial<MatchRow>) => ({ seed: 0, started_at: '2026-01-01T00:00:00.000Z', now: '2026-01-01T00:10:00.000Z', p0_report: null, p1_report: null, ...o }) as MatchRow;

describe('online battles (server-sequenced lockstep)', () => {
  it('both players and the server replay reach the identical result (lag, clock skew)', async () => {
    for (const [seed, lat, skew] of [[11, [30, 120], [0, 0]], [42, [60, 420], [120, -150]], [777, [20, 500], [-200, 180]]] as const) {
      const { states, log, nets } = await playOnline(seed, { latency: lat as unknown as [number, number], skewMs: skew as unknown as [number, number], rngSeed: seed * 7 });
      expect(states[0].result).toBeTruthy();
      expect(nets[0].late + nets[1].late).toBe(0);
      expect(simHash(states[0])).toBe(simHash(states[1]));
      const server = replay(seed, [deckA, deckB], log);
      expect(server.hash).toBe(simHash(states[0]));
      expect(log.length).toBeGreaterThan(10);
    }
  }, 180_000);

  it('the server replay decides; reports never do', async () => {
    const { states, log } = await playOnline(5, { latency: [30, 90], skewMs: [0, 0], rngSeed: 3 });
    const h = simHash(states[0]);
    const end = states[0].result!.durationTicks;
    // too early: moves could still land before the end
    expect(judge(row({ seed: 5, now: new Date(Date.parse('2026-01-01T00:00:00Z') + (end + SERVER_LEAD - 5) * 50).toISOString() }), [deckA, deckB], log, SERVER_LEAD)).toBeNull();
    const v = judge(row({ seed: 5, p0_report: { hash: h, tick: end, at: '' }, p1_report: { hash: 'deadbeef', tick: end, at: '' } }), [deckA, deckB], log, SERVER_LEAD)!;
    expect(v.status).toBe('finished');
    expect(v.result.verifiedHash).toBe(h);
    expect(v.result.winner).toBe(states[0].result!.winner);
    expect(v.result.desync).toEqual([1]); // a junk report is recorded, but cannot void the match
  }, 60_000);

  it('a forfeit in the first 30 seconds does not count', () => {
    const early = forfeit(row({ now: '2026-01-01T00:00:20.000Z' }), 1, 'forfeit');
    expect(early.status).toBe('void');
    const late = forfeit(row({ now: '2026-01-01T00:01:00.000Z' }), 1, 'forfeit');
    expect(late.status).toBe('finished');
    expect(late.result.winner).toBe(0);
  });

  it('an empty move log replays deterministically', () => {
    const a = replay(9, [deckA, deckB], []);
    const b = replay(9, [deckA, deckB], []);
    expect(a.hash).toBe(b.hash);
    expect(a.result.durationTicks).toBeLessThanOrEqual(MAX_TICKS);
  });

  it('validates input shape and positions', () => {
    expect(validInputShape({ seq: 1, tick: 30, h: 2, x: quantize(4.33), y: quantize(7.1) })).toBe(true);
    expect(validInputShape({ seq: 1, tick: 30, h: 4, x: 4, y: 7 })).toBe(false);
    expect(validInputShape({ seq: 1, tick: 30, h: 1, x: 4.333333, y: 7 })).toBe(false);
    expect(validInputShape({ seq: 0, tick: 30, h: 1, x: 4, y: 7 })).toBe(false);
    expect(validInputShape({ seq: 1, tick: 30, h: 1, x: 40, y: 7 })).toBe(false);
  });
});

describe('online server checks', () => {
  it('verifies a real ed25519 wallet signature (bound to the site) and rejects forgeries', () => {
    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    const raw = publicKey.export({ format: 'der', type: 'spki' }).subarray(12);
    const address = new PublicKey(raw).toBase58();
    expect(Buffer.from(base58Decode(address)!).equals(raw)).toBe(true);
    const ts = Date.now();
    const sig = sign(null, Buffer.from(walletMessage(address, ts, 'merrymayhem.fun')), privateKey).toString('base64');
    expect(verifyWallet({ address, ts, sig }, 'merrymayhem.fun')).toBe(address);
    expect(() => verifyWallet({ address, ts, sig }, 'evil.example')).toThrow();
    const other = new PublicKey(generateKeyPairSync('ed25519').publicKey.export({ format: 'der', type: 'spki' }).subarray(12)).toBase58();
    expect(() => verifyWallet({ address: other, ts, sig }, 'merrymayhem.fun')).toThrow();
    expect(() => verifyWallet({ address, ts: ts - 3_600_000, sig }, 'merrymayhem.fun')).toThrow();
    expect(verifyWallet(null, 'merrymayhem.fun')).toBeNull();
  });
  it('cleans names and validates decks', async () => {
    expect(cleanName('  Rudy <script>  ')).toBe('Rudy script');
    expect(cleanName('x')).toMatch(/^Elf\d{4}$/);
    await expect(resolveDeck(STARTER_DECK, async () => null)).resolves.toMatchObject({ ids: STARTER_DECK });
    await expect(resolveDeck([...STARTER_DECK.slice(0, 7), STARTER_DECK[0]], async () => null)).rejects.toThrow();
    await expect(resolveDeck([...STARTER_DECK.slice(0, 7), 'custom:abc'], async () => null)).rejects.toThrow(/launched/);
  });
});
