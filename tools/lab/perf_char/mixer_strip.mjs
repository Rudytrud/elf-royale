// What-if: mixer.update cost with constant (rest-pose) tracks stripped. node tools/lab/perf_char/mixer_strip.mjs <base> [troops=40]
// Builds a second mixer per unit on the same root with the stripped clips playing the same action, then times both alternately.
import { chromium } from 'playwright';
const [base = 'http://localhost:5302', n = '40'] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 390, height: 844 }, isMobile: true });
await p.goto(`${base}/battle?bench=${n}&quality=balanced&autoq=0`, { waitUntil: 'load' });
await p.waitForFunction((n) => { const u = [...(window.__elfBattle?.view.units.values() ?? [])]; return u.length >= n && u.every((v) => v.rig); }, +n, { timeout: 300000, polling: 1000 });
const r = await p.evaluate(() => {
  const view = window.__elfBattle.view;
  const list = [...view.units.values()].filter((v) => v.rig?.mixer && v.rig.fromFactory && v.rig.bones); // GLB pipeline rigs only
  const pairs = [];
  let tracksA = 0, tracksB = 0;
  for (const v of list) {
    const m = v.rig.mixer; const acts = m._actions; if (!acts.length) continue;
    const clips = acts.map((a) => a._clip);
    const isConst = (t) => { const s = t.getValueSize(), vals = t.values; for (let i = s; i < vals.length; i++) if (Math.abs(vals[i] - vals[i % s]) > 1e-5) return false; return true; };
    const constAll = new Set(clips[0].tracks.map((t) => t.name).filter((nm) => clips.every((c) => { const t = c.tracks.find((x) => x.name === nm); return t && isConst(t); })));
    const Clip = clips[0].constructor, Mixer = m.constructor;
    const m2 = new Mixer(m.getRoot());
    const cur = acts.find((a) => a.isRunning()) ?? acts[0];
    const c2 = new Clip(cur._clip.name + '_s', cur._clip.duration, cur._clip.tracks.filter((t) => !constAll.has(t.name)));
    m2.clipAction(c2).play();
    const m3 = new Mixer(m.getRoot()); m3.clipAction(cur._clip).play(); // same clip, full tracks, single action (fair baseline)
    tracksA += cur._clip.tracks.length; tracksB += c2.tracks.length;
    pairs.push([m3, m2]);
  }
  const dt = 1 / 60; const time = (k) => { const t = performance.now(); for (let f = 0; f < 200; f++) for (const pr of pairs) pr[k].update(dt); return (performance.now() - t) / 200; };
  time(0); time(1);
  const res = { units: pairs.length, tracksPerUnitFull: +(tracksA / pairs.length).toFixed(1), tracksPerUnitStripped: +(tracksB / pairs.length).toFixed(1), msPerFrameFull: [], msPerFrameStripped: [] };
  for (let rep = 0; rep < 3; rep++) { res.msPerFrameFull.push(+time(0).toFixed(3)); res.msPerFrameStripped.push(+time(1).toFixed(3)); }
  return res;
});
console.log(JSON.stringify(r));
await b.close();
