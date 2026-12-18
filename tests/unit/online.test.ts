import { describe, it, expect } from 'vitest';
import { generateKeyPairSync, sign } from 'node:crypto';
import { PublicKey } from '@solana/web3.js';
import { STARTERS, STARTER_DECK } from '../../src/game/starters';
import { createAI } from '../../src/ai/ai';
import { step } from '../../src/sim/sim';
import { Lockstep, type NetMsg, type Transport } from '../../src/net/lockstep';
import { newOnlineMatch, applyTickInputs, replay, simHash, quantize, validInputShape, type NetInput } from '../../src/net/replay';
import { verifyWallet, walletMessage, judge, cleanName, resolveDeck, type MatchRow } from '../../api/_lib/online';
import type { SimState, Team } from '../../src/sim/types';

const byId = new Map(STARTERS.map((e) => [e.config.id, e]));
const deckA = STARTER_DECK.map((id) => byId.get(id)!);
const deckB = STARTERS.slice(2, 10).map((e) => e);

/** Two players over a lossy, laggy fake network, each running the real Lockstep + sim at its own pace. */
async function playOnline(seed: number, opts: { latency: [number, number]; drop: number; rngSeed: number }) {
  let r = opts.rngSeed;
  const rand = () => ((r = (r * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const serverLog: NetInput[] = [];
  let now = 0;
  const queue: { at: number; to: Team; msg: NetMsg }[] = [];
  const handlers: ((m: NetMsg) => void)[] = [];
  const mkTransport = (seat: Team): Transport => ({
    broadcast(msg) {
      if (rand() < opts.drop) return; // dropped packet
      queue.push({ at: now + opts.latency[0] + rand() * (opts.latency[1] - opts.latency[0]), to: (1 - seat) as Team, msg });
    },
    onMessage(cb) { handlers[seat] = cb; },
    async postInputs(cmds) { for (const c of cmds) serverLog.push({ ...c, seat }); },
    async fetchInputs() { return serverLog.slice(); },
  });
  const nets = [new Lockstep(0, mkTransport(0)), new Lockstep(1, mkTransport(1))];
  const states: SimState[] = [newOnlineMatch(seed, [deckA, deckB]), newOnlineMatch(seed, [deckA, deckB])];
  const ais = [createAI('hard', 0, { seed: seed + 1 }), createAI('normal', 1, { seed: seed + 2 })];
  const speed = [1, 0.93]; // seat 1 runs slightly slower (a weaker phone)
  const acc = [0, 0];
  let stalls = 0;
  // fake performance.now for Lockstep
  const perf = globalThis.performance; const realNow = perf.now.bind(perf);
  (perf as any).now = () => now;
  try {
    for (let guard = 0; guard < 400000 && !(states[0].result && states[1].result); guard++) {
      now += 5; // 5 ms frames
      if (guard % 20 === 0) await new Promise((res) => setTimeout(res, 0)); // let network promises settle
      queue.sort((a, b) => a.at - b.at);
      while (queue.length && queue[0].at <= now) { const q = queue.shift()!; handlers[q.to](q.msg); }
      for (const seat of [0, 1] as Team[]) {
        const s = states[seat];
        if (s.result) continue;
        acc[seat] += 5 * speed[seat];
        while (acc[seat] >= 50) {
          // the local player decides on the current state (like tapping a card)
          const cmd = ais[seat].decide(s);
          if (cmd && rand() < 0.5) nets[seat].send(s.tick, cmd.handIndex, quantize(cmd.pos.x), quantize(cmd.pos.y));
          const inputs = nets[seat].inputsFor(s.tick);
          if (!inputs) { stalls++; acc[seat] = 50; break; }
          applyTickInputs(s, inputs);
          step(s);
          nets[seat].afterStep(s);
          acc[seat] -= 50;
          if (s.result) break;
        }
      }
    }
  } finally { (perf as any).now = realNow; }
  if (process.env.DBG) console.log("phase", states[0].phase, states[0].timeLeftSec, "stalls", stalls, "now", now, "ticks", states[0].tick, states[1].tick, "horizon", nets[0].horizon(), nets[1].horizon(), "sent", nets[0].sentCount, nets[1].sentCount, "log", serverLog.length, "q", queue.length);
  return { states, serverLog, stalls, nets };
}

describe('online lockstep', () => {
  it('both devices and the server reach the identical result despite lag and dropped packets', async () => {
    for (const [seed, drop] of [[11, 0], [42, 0.05], [777, 0.15]] as const) {
      const { states, serverLog, nets } = await playOnline(seed, { latency: [40, 260], drop, rngSeed: seed * 7 });
      await new Promise((r) => setTimeout(r, 0));
      expect(states[0].result).toBeTruthy();
      expect(simHash(states[0])).toBe(simHash(states[1]));
      expect(nets[0].desync || nets[1].desync).toBe(false);
      const server = replay(seed, [deckA, deckB], serverLog);
      expect(server.hash).toBe(simHash(states[0]));
      expect(server.result.winner).toBe(states[0].result!.winner);
      expect(serverLog.length).toBeGreaterThan(10);
    }
  }, 120_000);

  it('a tampered input log does not verify (match is voided)', async () => {
    const { states, serverLog } = await playOnline(5, { latency: [30, 90], drop: 0, rngSeed: 3 });
    const h = simHash(states[0]);
    const m = { seed: 5, p0_report: { hash: h, tick: 0, at: '' }, p1_report: { hash: h, tick: 0, at: '' } } as unknown as MatchRow;
    expect(judge(m, [deckA, deckB], serverLog).status).toBe('finished');
    const tampered = serverLog.filter((c) => c.seat !== 1 || c.seq % 2 === 0); // drop half of seat 1's moves
    expect(judge(m, [deckA, deckB], tampered).status).toBe('void');
  }, 60_000);

  it('validates input shape and positions', () => {
    expect(validInputShape({ seq: 1, tick: 30, h: 2, x: quantize(4.33), y: quantize(7.1) })).toBe(true);
    expect(validInputShape({ seq: 1, tick: 30, h: 4, x: 4, y: 7 })).toBe(false);
    expect(validInputShape({ seq: 1, tick: 30, h: 1, x: 4.333333, y: 7 })).toBe(false);
    expect(validInputShape({ seq: 0, tick: 30, h: 1, x: 4, y: 7 })).toBe(false);
    expect(validInputShape({ seq: 1, tick: 30, h: 1, x: 40, y: 7 })).toBe(false);
  });
});

describe('online server checks', () => {
  it('verifies a real ed25519 wallet signature and rejects forgeries', () => {
    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    const raw = publicKey.export({ format: 'der', type: 'spki' }).subarray(12);
    const address = new PublicKey(raw).toBase58();
    const ts = Date.now();
    const sig = sign(null, Buffer.from(walletMessage(address, ts)), privateKey).toString('base64');
    expect(verifyWallet({ address, ts, sig })).toBe(address);
    const other = new PublicKey(generateKeyPairSync('ed25519').publicKey.export({ format: 'der', type: 'spki' }).subarray(12)).toBase58();
    expect(() => verifyWallet({ address: other, ts, sig })).toThrow();
    expect(() => verifyWallet({ address, ts: ts - 3_600_000, sig })).toThrow();
    expect(verifyWallet(null)).toBeNull();
  });
  it('cleans names and validates decks', async () => {
    expect(cleanName('  Rudy <script>  ')).toBe('Rudy script');
    expect(cleanName('x')).toMatch(/^Elf\d{4}$/);
    await expect(resolveDeck(STARTER_DECK, async () => null)).resolves.toMatchObject({ ids: STARTER_DECK });
    await expect(resolveDeck([...STARTER_DECK.slice(0, 7), STARTER_DECK[0]], async () => null)).rejects.toThrow();
    await expect(resolveDeck([...STARTER_DECK.slice(0, 7), 'custom:abc'], async () => null)).rejects.toThrow(/launched/);
  });
});
