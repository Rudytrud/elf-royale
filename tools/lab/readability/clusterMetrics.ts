// Headless clustering / readability metrics for Elf Royale AI-vs-AI matches.
// Run:  npx tsx tools/lab/readability/clusterMetrics.ts            (uses ./src)
//       ROOT=/tmp/er_var/src VARIANT=name npx tsx tools/lab/readability/clusterMetrics.ts
// Env:  N=20 (matches), RSEP=orig|wide (render-only separation emulation), OUT=path.json
// Read-only with respect to the game: it imports the sim/AI from ROOT and never writes to src/.
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(process.env.ROOT ?? 'src');
const N = Number(process.env.N ?? 20);
const RSEP = (process.env.RSEP ?? 'orig') as 'orig' | 'fit' | 'fit2' | 'none';
const SMALLSCALE = Number(process.env.SMALLSCALE ?? 1); // render-only: visual scale multiplier for units with sim radius < 0.5
const MODE = process.env.MODE ?? 'metrics'; // 'balance' = random decks only, no sampling (fast, for win-rate deltas)
const imp = (p: string) => import(pathToFileURL(path.join(ROOT, p)).href);

const simM = await imp('sim/sim.ts');
const aiM = await imp('ai/ai.ts');
const deckM = await imp('game/deck.ts');
const startersM = await imp('game/starters.ts');
const cfgM = await imp('sim/config.ts');
const { createMatch, applyCommand, step } = simM;
const { createAI } = aiM;
const { buildDeck, randomDeckIds, starterDeckIds } = deckM;
const STARTERS = startersM.STARTERS as { config: { id: string; combatClass: string; look: { base: string } } }[];
const { ARENA, CLASS_STATS } = cfgM;

// ---- visual footprint model (render-only). Rest-pose GLB bounds (tools/lab/readability/modelBounds.mjs),
// normalized to 1 unit tall, x heightTiles (src/assets/modelSpecs.ts) x UNIT_VIS_SCALE 2.7 x portrait mul 1.05.
const VIS = 2.7 * 1.05;
const BOUNDS: Record<string, { w: number; d: number; h: number }> = {
  elf: { w: 0.71, d: 0.489, h: 0.92 }, gingerbread: { w: 0.788, d: 0.384, h: 0.9 }, nutcracker: { w: 0.632, d: 0.328, h: 1.08 },
  frost_golem: { w: 0.867, d: 0.486, h: 1.3 }, reindeer_rider: { w: 0.595, d: 0.476, h: 1.12 }, santa: { w: 0.799, d: 0.589, h: 1.05 },
  toy_cannon: { w: 1.05, d: 1.574, h: 0.95 }, grump: { w: 0.784, d: 0.54, h: 1.0 }, snowman: { w: 1.076, d: 0.625, h: 1.0 },
  polar_bear: { w: 0.867, d: 0.6, h: 1.32 }, // ESTIMATE: factory (KayKit barbarian x1.32) rig, no GLB in chars2
};
const baseOf = new Map(STARTERS.map((e) => [e.config.id, e.config.look.base]));
const visR = new Map<number, number>();
function visRadius(u: any): number {
  let r = visR.get(u.id);
  if (r === undefined) {
    const b = BOUNDS[baseOf.get(u.characterId) ?? ''] ?? { w: 0.75, d: 0.5, h: 1 };
    r = 0.5 * ((b.w + b.d) / 2) * b.h * VIS * (u.radius < 0.5 ? SMALLSCALE : 1);
    visR.set(u.id, r);
  }
  return r;
}

const BR = ARENA.bridges as readonly { x: number; halfWidth: number }[];
const RIVER_MID = (ARENA.riverY0 + ARENA.riverY1) / 2;
const nearBridge = (p: { x: number; y: number }) => Math.abs(p.y - RIVER_MID) < 3 && BR.some((b) => Math.abs(p.x - b.x) < 3);
const onDeck = (p: { x: number; y: number }) => p.y > ARENA.riverY0 && p.y < ARENA.riverY1;

// ---- emulation of BattleRenderer's render-only crowd separation (src/render/battle/BattleRenderer.ts ~L505-525)
type Sep = { x: number; y: number };
const seps = new Map<number, Sep>();
function renderSep(units: any[], dt: number) {
  if (RSEP === 'none') return;
  const live = units.filter((u) => u.state !== 'dead');
  for (const u of live) if (!seps.has(u.id)) seps.set(u.id, { x: (((u.id * 37) % 7) - 3) * 0.1, y: -((((u.id * 53) % 7) - 3) * 0.1) });
  for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
    const a = live[i], b = live[j], sa = seps.get(a.id)!, sb = seps.get(b.id)!;
    let px = a.pos.x + sa.x - b.pos.x - sb.x, py = a.pos.y + sa.y - b.pos.y - sb.y;
    const d = Math.hypot(px, py);
    const want = RSEP === 'fit' ? (visRadius(a) + visRadius(b)) * 1.0 : RSEP === 'fit2' ? Math.max(1.45 * 1.05, (visRadius(a) + visRadius(b)) * 0.9) : 1.45 * 1.05;
    if (d < want) {
      if (d < 1e-3) { px = Math.cos(a.id); py = Math.sin(a.id); } else { px /= d; py /= d; }
      const k = (want - d) * 0.5 * Math.min(1, dt * 14);
      // 'wide': heavier units (bigger visual) yield less
      const wa = RSEP === 'fit' ? visRadius(b) / (visRadius(a) + visRadius(b)) * 2 : 1;
      const wb = RSEP === 'fit' ? 2 - wa : 1;
      sa.x += px * k * wa; sa.y += py * k * wa; sb.x -= px * k * wb; sb.y -= py * k * wb;
    }
  }
  const cap = RSEP === 'fit' ? 1.6 : 1.2;
  for (const u of live) {
    const s = seps.get(u.id)!;
    const decay = 1 - Math.min(1, dt * 0.5);
    s.x *= decay; s.y *= decay;
    const l = Math.hypot(s.x, s.y); if (l > cap) { s.x *= cap / l; s.y *= cap / l; }
    const px = u.pos.x + s.x, py = u.pos.y + s.y;
    if (Math.abs(py - RIVER_MID) < 2.5) for (const br of BR) {
      if (Math.abs(px - br.x) < 2.6) {
        const lim = RSEP === 'fit' ? br.halfWidth - 0.1 : br.halfWidth - 0.25;
        const cl = Math.max(-lim, Math.min(lim, px - br.x)); s.x += cl - (px - br.x);
      }
    }
  }
  for (const id of [...seps.keys()]) if (!live.some((u) => u.id === id)) seps.delete(id);
}
const rpos = (u: any) => { const s = seps.get(u.id) ?? { x: 0, y: 0 }; return { x: u.pos.x + s.x, y: u.pos.y + s.y }; };

// ---- accumulators
const acc = {
  samples: 0, unitSamples: 0, unitSamplesBridge: 0,
  // per-unit: overlaps >= 1 neighbour (visual footprint), sim-position vs render-position
  visOverlapSim: 0, visOverlapSimBridge: 0, visOverlapRender: 0, visOverlapRenderBridge: 0,
  stackRender: 0, stackRenderBridge: 0, // centres closer than 0.5*(rvA+rvB): bodies merge
  simOverlap: 0, // sim radii overlap > 10% of R after the tick (separation residue)
  nnSumBridge: 0, nnSumOther: 0, nnCntBridge: 0, nnCntOther: 0,
  bridgeCrowdSamples: 0, // samples where some bridge zone holds >= 4 units
  bridgeMax: 0, deckMax: 0,
  meleeGroups: 0, meleeGroupsTower: 0, meleePairs: 0, meleePairsVisOverlap: 0, meleePairsStack: 0, meleeMinAngSum: 0, meleeAngCnt: 0,
  stuckNudges: 0, ghostTicks: 0,
  sepSum: 0, sepMax: 0, sepCnt: 0,
  bridgeAttacking: 0, bridgeOnDeck: 0, ovSame: 0, ovCross: 0, ovPairs: 0,
};
const cls: Record<string, { n: number; ov: number }> = {};
const decksOf: string[][][] = [];
const outcomes: { seed: number; winner: number | null; crowns: number[]; ticks: number; reason: string }[] = [];

function sample(s: any) {
  acc.samples++;
  const alive = s.units.filter((u: any) => u.state !== 'dead');
  const rp = alive.map(rpos);
  // bridge crowd
  for (const b of BR) {
    const inZone = alive.filter((u: any) => Math.abs(u.pos.y - RIVER_MID) < 3 && Math.abs(u.pos.x - b.x) < 3).length;
    const onB = alive.filter((u: any) => onDeck(u.pos) && Math.abs(u.pos.x - b.x) < 2).length;
    if (inZone >= 4) acc.bridgeCrowdSamples++;
    acc.bridgeMax = Math.max(acc.bridgeMax, inZone);
    acc.deckMax = Math.max(acc.deckMax, onB);
  }
  for (let i = 0; i < alive.length; i++) {
    const a = alive[i], ra = visRadius(a), nb = nearBridge(a.pos);
    acc.unitSamples++; if (nb) acc.unitSamplesBridge++;
    let ovS = false, ovR = false, st = false, nn = Infinity;
    for (let j = 0; j < alive.length; j++) {
      if (i === j) continue;
      const b = alive[j], rb = visRadius(b);
      const ds = Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y);
      const dr = Math.hypot(rp[i].x - rp[j].x, rp[i].y - rp[j].y);
      nn = Math.min(nn, dr);
      if (ds < ra + rb) ovS = true;
      if (dr < ra + rb) ovR = true;
      if (dr < 0.5 * (ra + rb)) st = true;
      if (j > i && dr < ra + rb) { acc.ovPairs++; if (a.team === b.team) acc.ovSame++; else acc.ovCross++; }
      if (j > i && ds < (a.radius + b.radius) * 0.9) acc.simOverlap++;
    }
    { const sp = seps.get(a.id); const l = sp ? Math.hypot(sp.x, sp.y) : 0; acc.sepSum += l; acc.sepCnt++; acc.sepMax = Math.max(acc.sepMax, l); }
    if (nb && a.state === 'attacking') acc.bridgeAttacking++;
    if (onDeck(a.pos)) acc.bridgeOnDeck++;
    const c = (cls[a.combatClass] ??= { n: 0, ov: 0 }); c.n++; if (ovR) c.ov++;
    if (ovS) { acc.visOverlapSim++; if (nb) acc.visOverlapSimBridge++; }
    if (ovR) { acc.visOverlapRender++; if (nb) acc.visOverlapRenderBridge++; }
    if (st) { acc.stackRender++; if (nb) acc.stackRenderBridge++; }
    if (nn < Infinity) { if (nb) { acc.nnSumBridge += nn; acc.nnCntBridge++; } else { acc.nnSumOther += nn; acc.nnCntOther++; } }
  }
  // melee attack slots: attackers (melee, state attacking) grouped by target
  const groups = new Map<number, any[]>();
  for (const u of alive) {
    if (u.state !== 'attacking' || u.targetId === null || CLASS_STATS[u.combatClass].projectile) continue;
    (groups.get(u.targetId) ?? groups.set(u.targetId, []).get(u.targetId)!).push(u);
  }
  for (const [tid, g] of groups) {
    if (g.length < 2) continue;
    acc.meleeGroups++; if (tid < 100) acc.meleeGroupsTower++;
    const t = tid < 100 ? s.towers[tid - 1] : s.units.find((x: any) => x.id === tid);
    if (!t) continue;
    const angs = g.map((u: any) => Math.atan2(u.pos.y - t.pos.y, u.pos.x - t.pos.x)).sort((a: number, b: number) => a - b);
    let minA = Infinity;
    for (let k = 0; k < angs.length; k++) { const d = k + 1 < angs.length ? angs[k + 1] - angs[k] : angs[0] + 2 * Math.PI - angs[k]; minA = Math.min(minA, d); }
    acc.meleeMinAngSum += (minA * 180) / Math.PI; acc.meleeAngCnt++;
    for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) {
      const ra = visRadius(g[i]), rb = visRadius(g[j]);
      const pa = rpos(g[i]), pb = rpos(g[j]);
      const dr = Math.hypot(pa.x - pb.x, pa.y - pb.y);
      acc.meleePairs++; if (dr < ra + rb) acc.meleePairsVisOverlap++; if (dr < 0.5 * (ra + rb)) acc.meleePairsStack++;
    }
  }
}

for (let i = 0; i < N; i++) {
  const seed = 500 + i;
  let d0: string[], d1: string[];
  if (i % 2 === 0 && MODE !== 'balance') { d0 = starterDeckIds(); d1 = starterDeckIds(); }
  else { let a = seed; const rng = () => { let t = (a = (a + 0x6d2b79f5) | 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; d0 = randomDeckIds(rng); d1 = randomDeckIds(rng); }
  const s = createMatch({ seed, decks: [buildDeck(d0), buildDeck(d1)], shuffle: true });
  const ais = [createAI('hard', 0, { seed: seed + 1 }), createAI('hard', 1, { seed: seed + 2 })];
  seps.clear(); visR.clear(); const nudges = new Map<number, number>();
  const maxT = 240 * 20 + 10;
  for (let t = 0; t < maxT && !s.result; t++) {
    for (const ai of ais) { const c = ai.decide(s); if (c) applyCommand(s, c); }
    step(s);
    if (MODE !== 'balance') for (let f = 0; f < 3; f++) renderSep(s.units, 1 / 60); // 60 fps render frames per 20 Hz tick
    for (const u of s.units) { if (u.ghostUntilTick > s.tick) acc.ghostTicks++; if (u.stuckNudges) nudges.set(u.id, u.stuckNudges); }
    if (MODE !== 'balance' && s.tick % 20 === 0) sample(s);
  }
  for (const v of nudges.values()) acc.stuckNudges += v;
  decksOf.push([d0, d1]);
  outcomes.push({ seed, winner: s.result?.winner ?? null, crowns: s.result?.crowns ?? [], ticks: s.result?.durationTicks ?? s.tick, reason: s.result?.reason ?? 'none' });
}

const pct = (a: number, b: number) => +(100 * a / Math.max(1, b)).toFixed(1);
const res = {
  variant: process.env.VARIANT ?? 'baseline', root: ROOT, rsep: RSEP, matches: N,
  unitSamples: acc.unitSamples, unitSamplesNearBridge: acc.unitSamplesBridge,
  pctUnitsVisOverlap_simPos: pct(acc.visOverlapSim, acc.unitSamples),
  pctUnitsVisOverlap_simPos_bridge: pct(acc.visOverlapSimBridge, acc.unitSamplesBridge),
  pctUnitsVisOverlap_renderPos: pct(acc.visOverlapRender, acc.unitSamples),
  pctUnitsVisOverlap_renderPos_bridge: pct(acc.visOverlapRenderBridge, acc.unitSamplesBridge),
  pctUnitsStacked_render: pct(acc.stackRender, acc.unitSamples),
  pctUnitsStacked_render_bridge: pct(acc.stackRenderBridge, acc.unitSamplesBridge),
  meanNearestNeighbour_bridge: +(acc.nnSumBridge / Math.max(1, acc.nnCntBridge)).toFixed(2),
  meanNearestNeighbour_other: +(acc.nnSumOther / Math.max(1, acc.nnCntOther)).toFixed(2),
  simRadiusOverlapPairSamples: acc.simOverlap,
  pctSamplesBridgeZoneGE4: pct(acc.bridgeCrowdSamples, acc.samples * 2),
  maxUnitsInBridgeZone: acc.bridgeMax, maxUnitsOnBridgeDeck: acc.deckMax,
  meleeGroups2plus: acc.meleeGroups, meleeGroupsOnTowers: acc.meleeGroupsTower,
  meleeMeanMinAngleDeg: +(acc.meleeMinAngSum / Math.max(1, acc.meleeAngCnt)).toFixed(1),
  meleePairsVisOverlapPct: pct(acc.meleePairsVisOverlap, acc.meleePairs), meleePairsStackPct: pct(acc.meleePairsStack, acc.meleePairs),
  pctBridgeZoneUnitsAttacking: pct(acc.bridgeAttacking, acc.unitSamplesBridge), unitSamplesOnDeck: acc.bridgeOnDeck,
  overlapPairs: acc.ovPairs, overlapPairsSameTeamPct: pct(acc.ovSame, acc.ovPairs),
  perClassVisOverlapPct: Object.fromEntries(Object.entries(cls).map(([k, v]) => [k, pct(v.ov, v.n)])),
  renderOffsetMean: +(acc.sepSum / Math.max(1, acc.sepCnt)).toFixed(2), renderOffsetMax: +acc.sepMax.toFixed(2),
  ghostUnitTicks: acc.ghostTicks, stuckNudges: acc.stuckNudges,
  outcomes: { p0Wins: outcomes.filter((o) => o.winner === 0).length, p1Wins: outcomes.filter((o) => o.winner === 1).length, draws: outcomes.filter((o) => o.winner === null).length, meanTicks: Math.round(outcomes.reduce((a, o) => a + o.ticks, 0) / outcomes.length) },
  perMatch: outcomes,
};
const clsOf = new Map(STARTERS.map((e) => [e.config.id, e.config.combatClass]));
const inc: Record<string, { w: number; g: number }> = {};
outcomes.forEach((o, i) => { for (const t of [0, 1]) for (const id of decksOf[i][t]) { const c = clsOf.get(id)!; inc[c] ??= { w: 0, g: 0 }; inc[c].g++; inc[c].w += o.winner === t ? 1 : o.winner === null ? 0.5 : 0; } });
(res as any).classInclusionWinPct = Object.fromEntries(Object.entries(inc).map(([k, v]) => [k, pct(v.w, v.g)]));
(res as any).crownsMean = +(outcomes.reduce((a, o) => a + (o.crowns[0] ?? 0) + (o.crowns[1] ?? 0), 0) / outcomes.length).toFixed(2);
if (process.env.OUT) fs.writeFileSync(process.env.OUT, JSON.stringify(res, null, 1));
const { perMatch, ...summary } = res;
console.log(JSON.stringify(summary, null, 1));
