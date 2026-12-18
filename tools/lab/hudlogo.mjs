import { chromium } from 'playwright';
const [base,outDir]=process.argv.slice(2);
const b=await chromium.launch({channel:'chrome',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
for (const [w,h,m] of [[1440,900,false],[390,844,true]]) {
 const p=await b.newPage({viewport:{width:w,height:h},deviceScaleFactor:m?2:1,isMobile:m,hasTouch:m});
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto(`${base}/battle?demo=1&seed=7&freeze=0`);
 await p.waitForSelector('.er-crest .mm-logo',{timeout:300000}); await p.waitForTimeout(15000);
 const box=await p.$eval('.er-crest',e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height].map(Math.round)});
 await p.screenshot({path:`${outDir}/hud_${w}.jpg`,quality:85,clip:{x:0,y:0,width:Math.min(w,700),height:Math.min(h,260)}});
 console.log(w,box,await p.$eval('.er-crest',e=>e.getAttribute('aria-label')),errs);
 await p.close();
}
await b.close();
