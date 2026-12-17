import { chromium } from 'playwright';
const base='http://localhost:5313';
const b=await chromium.launch({channel:'chrome',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
for (const mode of ['idle','scroll']) {
const ctx=await b.newContext({viewport:{width:430,height:932},deviceScaleFactor:3,isMobile:true,hasTouch:true});
const p=await ctx.newPage(); const log=[]; const t0=Date.now();
p.on('request',r=>{if(/\.glb/.test(r.url()))log.push(`${((Date.now()-t0)/1000).toFixed(1)}s ${r.url().replace(base,'')}`)});
await p.goto(base+'/create',{waitUntil:'networkidle'}); await p.waitForTimeout(10000); log.push('--- idle done');
if(mode==='scroll'){ for(let y=0;y<6000;y+=300){await p.mouse.wheel(0,300);await p.waitForTimeout(150);} await p.waitForTimeout(8000);}
const stack = await p.evaluate(()=>[...document.querySelectorAll('canvas')].length);
console.log(mode, 'canvases', stack, '\n '+log.join('\n '));
await ctx.close();}
await b.close();
