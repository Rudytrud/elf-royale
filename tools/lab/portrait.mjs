import { chromium } from 'playwright';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 900, height: 900 } });
await p.goto('http://localhost:5199/');
const urls = await p.evaluate(async () => { const m = await import('/src/render/battle/adapters.ts'); const s = await import('/src/game/starters.ts'); const out = {}; for (const e of s.STARTERS) if (/bear|royal-elf/.test(e.config.id)) out[e.config.id.replace(":","_")] = await m.getPortrait(e.config, 256); return out; });
for (const [k, v] of Object.entries(urls)) { const r = await p.evaluate(async (u) => { const res = await fetch(u); const bl = await res.blob(); const u8 = new Uint8Array(await bl.arrayBuffer()); let s = ""; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return btoa(s); }, v); (await import('fs')).writeFileSync(`${process.argv[2]}/portrait_${k}.png`, Buffer.from(r, 'base64')); }
console.log(Object.keys(urls));
await b.close();
