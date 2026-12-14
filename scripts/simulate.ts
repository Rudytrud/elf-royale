// Accelerated AI-vs-AI match runner + sanity checker.
//   npx vite-node scripts/simulate.ts [matchesPerPairing=20] [--json out.json]
// Runs every difficulty pairing (sides alternated) with random 8-card decks from
// the 10 starters and reports stuck units, invalid targeting, river walking, NaNs,
// overlaps, over-long matches, ability usage, per-class usage/win rates.
import { createMatch, applyCommand, step, getEntity, isAlive, MATCH_TICKS } from '../src/sim/sim';
import { createAI, type AILevel } from '../src/ai/ai';
import { buildDeck, randomDeckIds } from '../src/game/deck';
import { ARENA, BALANCE_VERSION, CLASS_STATS, type CombatClass } from '../src/sim/config';
import type { SimState, Team } from '../src/sim/types';
import { writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const perPairing = Number(args.find((a) => /^\d+$/.test(a)) ?? 20);
const jsonOut = args.includes('--json') ? args[args.indexOf('--json') + 1] : null;

const PAIRINGS: [AILevel, AILevel][] = [
  ['hard', 'easy'], ['normal', 'easy'], ['hard', 'normal'], ['normal', 'normal'], ['hard', 'hard'], ['easy', 'easy'],
];
const CLASSES = Object.keys(CLASS_STATS) as CombatClass[];

function mulberry(seed: number) {
  let a = seed | 0;
  return () => {
    let t = (a = (a + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Issues { stuck: number; invalidTarget: number; river: number; nan: number; overlap: number; overTime: number; illegalCmd: number; samples: string[] }
const issues: Issues = { stuck: 0, invalidTarget: 0, river: 0, nan: 0, overlap: 0, overTime: 0, illegalCmd: 0, samples: [] };
const note = (s: string) => { if (issues.samples.length < 25) issues.samples.push(s); };

const usage: Record<string, number> = {};
const deckGames: Record<string, number> = {};
const deckWins: Record<string, number> = {};
const deployWins: Record<string, number> = {};
const deployTotal: Record<string, number> = {};
const dmgByClass: Record<string, number> = {};
const abilityCounts: Record<string, number> = {};
const reasons: Record<string, number> = {};
const pairingStats: Record<string, { a: number; b: number; draw: number }> = {};
const durations: number[] = [];
let crownsTotal = 0;
let stuckNudges = 0;
for (const c of CLASSES) { usage[c] = 0; deckGames[c] = 0; deckWins[c] = 0; deployWins[c] = 0; deployTotal[c] = 0; dmgByClass[c] = 0; }

const t0 = Date.now();
let matchNo = 0;
for (const [la, lb] of PAIRINGS) {
  const key = `${la} vs ${lb}`;
  pairingStats[key] = { a: 0, b: 0, draw: 0 };
  for (let k = 0; k < perPairing; k++) {
    matchNo++;
    const seed = 1000 + matchNo * 7919;
    const rng = mulberry(seed);
    const swap = k % 2 === 1; // alternate sides so team 0/1 bias cancels out
    const levels: [AILevel, AILevel] = swap ? [lb, la] : [la, lb];
    const deckIds = [randomDeckIds(rng), randomDeckIds(rng)];
    const decks = [buildDeck(deckIds[0]), buildDeck(deckIds[1])] as [ReturnType<typeof buildDeck>, ReturnType<typeof buildDeck>];
    const s = createMatch({ seed, decks, shuffle: true });
    const ais = [createAI(levels[0], 0), createAI(levels[1], 1)];
    const anchor = new Map<number, { x: number; y: number; tick: number; flagged: boolean }>();
    const deployedClasses: [CombatClass[], CombatClass[]] = [[], []];

    while (!s.result && s.tick < MATCH_TICKS.overtimeEnd + 20) {
      for (const ai of ais) {
        const cmd = ai.decide(s);
        if (cmd) {
          const r = applyCommand(s, cmd);
          if (!r.ok) { issues.illegalCmd++; note(`m${matchNo} AI ${ai.level} cmd rejected: ${r.reason}`); }
          else {
            const card = s.players[cmd.team].queue[s.players[cmd.team].queue.length - 1];
            usage[card.combatClass]++;
            deployedClasses[cmd.team].push(card.combatClass);
          }
        }
      }
      step(s);
      for (const e of s.events) if (e.t === 'ability') abilityCounts[e.ability] = (abilityCounts[e.ability] ?? 0) + 1;
      check(s, matchNo, anchor);
    }
    for (const u of s.units) stuckNudges += u.stuckNudges;
    if (!s.result) { issues.overTime++; note(`m${matchNo} did not finish`); continue; }
    if (s.result.durationTicks > MATCH_TICKS.overtimeEnd) { issues.overTime++; note(`m${matchNo} over time ${s.result.durationTicks}`); }
    durations.push(s.result.durationTicks / 20);
    reasons[s.result.reason] = (reasons[s.result.reason] ?? 0) + 1;
    crownsTotal += s.result.crowns[0] + s.result.crowns[1];
    const w = s.result.winner;
    if (w === null) pairingStats[key].draw++;
    else if (levels[w] === la && (la !== lb || w === (swap ? 1 : 0))) pairingStats[key].a++;
    else pairingStats[key].b++;
    for (const team of [0, 1] as Team[]) {
      const classes = new Set(decks[team].map((c) => c.combatClass));
      for (const c of classes) {
        deckGames[c]++;
        if (w === team) deckWins[c]++;
        else if (w === null) deckWins[c] += 0.5;
      }
      for (const c of deployedClasses[team]) {
        deployTotal[c]++;
        if (w === team) deployWins[c]++;
        else if (w === null) deployWins[c] += 0.5;
      }
    }
  }
}

function check(s: SimState, m: number, anchor: Map<number, { x: number; y: number; tick: number; flagged: boolean }>) {
  for (const p of s.players) if (!Number.isFinite(p.spirit) || p.spirit < -1e-6 || p.spirit > 10 + 1e-6) { issues.nan++; note(`m${m} bad spirit ${p.spirit}`); }
  for (const u of s.units) {
    if (!Number.isFinite(u.pos.x) || !Number.isFinite(u.pos.y) || !Number.isFinite(u.hp)) { issues.nan++; note(`m${m} NaN unit ${u.id}`); }
    if (u.state === 'dead') {
      if (u.deathTick === s.tick) dmgByClass[u.combatClass] += u.damageDealt;
      continue;
    }
    // river
    if (u.pos.y > ARENA.riverY0 + 1e-6 && u.pos.y < ARENA.riverY1 - 1e-6 && !ARENA.bridges.some((b) => Math.abs(u.pos.x - b.x) <= b.halfWidth)) {
      issues.river++; note(`m${m} t${s.tick} unit ${u.combatClass} in river at ${u.pos.x.toFixed(2)},${u.pos.y.toFixed(2)}`);
    }
    // targeting
    if (u.targetId !== null) {
      const t = getEntity(s, u.targetId);
      const structuresOnly = CLASS_STATS[u.combatClass].targets === 'structures';
      if (!t || !isAlive(t) || t.team === u.team || (structuresOnly && u.targetId >= 100)) {
        issues.invalidTarget++; note(`m${m} t${s.tick} ${u.combatClass}#${u.id} bad target ${u.targetId}`);
      }
    } else if (u.state === 'attacking') { issues.invalidTarget++; note(`m${m} attacking with no target`); }
    // stuck: no 0.5-tile progress for > 8s while alive and not attacking
    const a = anchor.get(u.id);
    if (!a || u.state !== 'moving' || Math.hypot(u.pos.x - a.x, u.pos.y - a.y) > 0.5) {
      anchor.set(u.id, { x: u.pos.x, y: u.pos.y, tick: s.tick, flagged: a?.flagged ?? false });
    } else if (!a.flagged && s.tick - a.tick > 160) {
      a.flagged = true; issues.stuck++;
      note(`m${m} t${s.tick} STUCK ${u.combatClass}#${u.id} team${u.team} at ${u.pos.x.toFixed(2)},${u.pos.y.toFixed(2)} target ${u.targetId}`);
    }
  }
  for (const t of s.towers) {
    if (t.destroyedTick >= 0 || t.targetId === null) continue;
    const u = getEntity(s, t.targetId);
    if (!u || !isAlive(u) || u.team === t.team) { issues.invalidTarget++; note(`m${m} tower ${t.id} bad target`); }
  }
  // excessive overlap (sampled once per second)
  if (s.tick % 20 === 0) {
    const us = s.units.filter((u) => u.state !== 'dead');
    for (let i = 0; i < us.length; i++) for (let j = i + 1; j < us.length; j++) {
      const d = Math.hypot(us[i].pos.x - us[j].pos.x, us[i].pos.y - us[j].pos.y);
      if (d < 0.45 * (us[i].radius + us[j].radius)) issues.overlap++;
    }
  }
}

// ---------------------------------------------------------------- report
const n = durations.length;
const avg = durations.reduce((a, b) => a + b, 0) / Math.max(1, n);
const pct = (a: number, b: number) => (b ? ((100 * a) / b).toFixed(1) + '%' : 'n/a');
const lines: string[] = [];
lines.push(`Balance ${BALANCE_VERSION} — ${n} matches (${perPairing} per pairing) in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
lines.push(`Average duration ${avg.toFixed(1)}s (min ${Math.min(...durations).toFixed(1)}, max ${Math.max(...durations).toFixed(1)}); avg crowns/match ${(crownsTotal / Math.max(1, n)).toFixed(2)}`);
lines.push(`Result reasons: ${Object.entries(reasons).map(([k, v]) => `${k} ${v}`).join(', ')}`);
lines.push('');
lines.push('| Pairing (A vs B) | A wins | B wins | Draws | A win rate |');
lines.push('|---|---|---|---|---|');
for (const [k, v] of Object.entries(pairingStats)) lines.push(`| ${k} | ${v.a} | ${v.b} | ${v.draw} | ${pct(v.a, v.a + v.b + v.draw)} |`);
lines.push('');
lines.push('| Class | Deploys | Usage share | Deck win rate | Deploy win rate | Avg dmg/unit life |');
lines.push('|---|---|---|---|---|---|');
const totalUse = Object.values(usage).reduce((a, b) => a + b, 0);
for (const c of CLASSES) lines.push(`| ${c} | ${usage[c]} | ${pct(usage[c], totalUse)} | ${pct(deckWins[c], deckGames[c])} | ${pct(deployWins[c], deployTotal[c])} | ${(dmgByClass[c] / Math.max(1, usage[c] * CLASS_STATS[c].count)).toFixed(0)} |`);
lines.push('');
lines.push(`Abilities fired: ${Object.entries(abilityCounts).map(([k, v]) => `${k} ${v}`).join(', ')}`);
lines.push('');
lines.push(`Issues: stuck units (>8s no progress while moving) ${issues.stuck}, invalid targeting ${issues.invalidTarget}, river walking ${issues.river}, NaN/bad values ${issues.nan}, excessive-overlap samples ${issues.overlap}, matches over time limit ${issues.overTime}, rejected AI commands ${issues.illegalCmd}; stuck-detector nudges ${stuckNudges}`);
if (issues.samples.length) { lines.push('Samples:'); for (const s of issues.samples) lines.push('  ' + s); }
console.log(lines.join('\n'));
if (jsonOut) writeFileSync(jsonOut, JSON.stringify({ issues, pairingStats, usage, deckWins, deckGames, reasons, avg, abilityCounts }, null, 2));
