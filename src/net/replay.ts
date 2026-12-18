// Online battle protocol shared by the browser (lockstep play) and the server (verification).
// A match is fully determined by: seed + both decks + the input log. Each input is applied at
// its scheduled tick, BEFORE that tick's step, seat 0 first then seat 1, each in seq order.
// Both clients and the server run exactly this, so they reach the same result.
import { createMatch, applyCommand, step, cardFromRoster, MATCH_TICKS } from '../sim/sim.js';
import { BALANCE_VERSION, ARENA } from '../sim/config.js';
import type { SimState, MatchResult, Team } from '../sim/types';
import type { RosterEntry } from '../game/characterConfig';

/** Changes whenever the online protocol or sim math changes; players only meet the same version. */
export const NET_VERSION = `${BALANCE_VERSION}+net2`;
/** A move takes effect this many ticks after the server receives it (20 ticks = 1 s); the server stamps it. */
export const SERVER_LEAD = 14;
/** Devices simulate this many ticks behind the server clock, so a move has SERVER_LEAD - CLIENT_LAG ticks to arrive. */
export const CLIENT_LAG = 3;
export const MAX_TICKS = MATCH_TICKS.overtimeEnd + 10;
export const ARENA_W = ARENA.width, ARENA_H = ARENA.height;

export interface NetInput { seat: Team; seq: number; tick: number; h: number; x: number; y: number }

/** Ranked play: the exact text a wallet signs to prove ownership (verified on the server). */
export const rankedProofMessage = (wallet: string, ts: number, site: string) => `Merry Mayhem ranked play\nSite: ${site}\nWallet: ${wallet}\nTime: ${ts}\nThis only proves you own this wallet. It is not a transaction and costs nothing.`;

/** Deploy positions travel as multiples of 1/64 tile so every device and the database store them exactly. */
export const quantize = (v: number) => Math.round(v * 64) / 64;

export function validInputShape(c: any): c is Omit<NetInput, 'seat'> {
  return !!c && Number.isInteger(c.seq) && c.seq >= 1 && c.seq <= 2000 && Number.isInteger(c.tick) && c.tick >= 0 && c.tick <= MAX_TICKS
    && Number.isInteger(c.h) && c.h >= 0 && c.h <= 3 && typeof c.x === 'number' && typeof c.y === 'number'
    && c.x >= 0 && c.x <= ARENA.width && c.y >= 0 && c.y <= ARENA.height && quantize(c.x) === c.x && quantize(c.y) === c.y;
}

/** Orders inputs the way the sim applies them. */
export function sortInputs(list: NetInput[]): NetInput[] {
  return list.slice().sort((a, b) => a.tick - b.tick || a.seat - b.seat || a.seq - b.seq);
}

export function newOnlineMatch(seed: number, decks: [RosterEntry[], RosterEntry[]]): SimState {
  return createMatch({ seed, decks: [decks[0].map(cardFromRoster), decks[1].map(cardFromRoster)], shuffle: true });
}

/** Applies every input scheduled for the current tick (in order). Returns characterIds actually deployed. */
export function applyTickInputs(s: SimState, inputs: NetInput[]): { seat: Team; characterId: string }[] {
  const out: { seat: Team; characterId: string }[] = [];
  for (const c of inputs) {
    if (c.tick !== s.tick) continue;
    const card = s.players[c.seat].hand[c.h];
    const r = applyCommand(s, { type: 'deploy', team: c.seat, handIndex: c.h, pos: { x: c.x, y: c.y }, clientSeq: c.seq });
    if (r.ok && card) out.push({ seat: c.seat, characterId: card.characterId });
  }
  return out;
}

/** FNV-1a over everything that matters for the outcome. Identical states hash identically on every device. */
export function simHash(s: SimState): string {
  let h = 0x811c9dc5;
  const mix = (n: number) => {
    const str = Object.is(n, -0) ? '0' : String(n);
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    h ^= 44; h = Math.imul(h, 0x01000193);
  };
  mix(s.tick); mix(s.rngState); mix(s.nextId);
  for (const p of s.players) { mix(p.spirit); mix(p.crowns); mix(p.deployments); }
  for (const t of s.towers) { mix(t.id); mix(t.hp); mix(t.destroyedTick); }
  for (const u of s.units) { mix(u.id); mix(u.hp); mix(u.pos.x); mix(u.pos.y); mix(u.deathTick); }
  if (s.result) { mix(s.result.winner ?? -1); mix(s.result.crowns[0]); mix(s.result.crowns[1]); mix(s.result.durationTicks); }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export interface ReplayOutcome {
  result: MatchResult;
  hash: string;
  /** characterId -> successful deployments, both seats combined */
  deployments: Record<string, number>;
  appliedInputs: number;
}

/** Server-side verification: re-simulates the whole match from the input log. */
export function replay(seed: number, decks: [RosterEntry[], RosterEntry[]], inputs: NetInput[]): ReplayOutcome {
  const s = newOnlineMatch(seed, decks);
  const sorted = sortInputs(inputs);
  const deployments: Record<string, number> = {};
  let i = 0, applied = 0;
  while (!s.result && s.tick < MAX_TICKS) {
    while (i < sorted.length && sorted[i].tick < s.tick) i++; // late inputs can never apply
    let j = i;
    while (j < sorted.length && sorted[j].tick === s.tick) j++;
    if (j > i) {
      for (const d of applyTickInputs(s, sorted.slice(i, j))) { deployments[d.characterId] = (deployments[d.characterId] ?? 0) + 1; applied++; }
      i = j;
    }
    step(s);
  }
  if (!s.result) throw new Error('match did not end');
  return { result: s.result, hash: simHash(s), deployments, appliedInputs: applied };
}
