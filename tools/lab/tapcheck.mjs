import { chromium } from 'playwright';
const base='http://localhost:5311';
const b=await chromium.launch({channel:'chrome',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const out={};
for (const w of [390,430]) {
const ctx=await b.newContext({viewport:{width:w,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true});
const p=await ctx.newPage();
await p.goto(base+'/decks'); await p.waitForSelector('.mm-slot .mm-remove');
await p.screenshot({path:`/home/claude/overhaul/evidence/2026-12-17_mm/qc2/fix_decks_${w}.png`,fullPage:false, clip: await p.$eval('.mm-slots',e=>{const r=e.getBoundingClientRect();return {x:0,y:r.top+scrollY,width:innerWidth,height:r.height}}).catch(()=>undefined)});
// probe hit areas: for slot 2, sample points and see which element receives
out['decks'+w]=await p.evaluate(()=>{
 const slot=document.querySelectorAll('.mm-slot')[1]; const rm=slot.querySelector('.mm-remove'); const r=rm.getBoundingClientRect();
 const hit=(x,y)=>{const e=document.elementFromPoint(x,y);const bt=e?.closest('button');return bt?(bt.getAttribute('aria-label')||bt.className||bt.textContent):'not-button:'+(e?.className||e?.tagName)};
 const ord=slot.querySelectorAll('.mm-slot-order button'); const o0=ord[0].getBoundingClientRect(), o1=ord[1].getBoundingClientRect();
 return {remove:[r.width,r.height,getComputedStyle(rm).position], removeBelow:hit(r.left+r.width/2, r.bottom+12), removeLeft:hit(r.left-12,r.top+r.height/2),
  earlierBelow:hit(o0.left+12,o0.bottom+7), earlierAbove:hit(o0.left+12,o0.top-8), earlierRight:hit(o0.right+10,o0.top+12), laterLeft:hit(o1.left-10,o1.top+12), slotW:slot.getBoundingClientRect().width};
});
for (const [path,sel] of [['/character/royal-elf','.mm-xc-pager .mm-btn'],['/leaderboard','.mm-tab'],['/','.mm-section-head .mm-btn'],['/','.mm-brand'],['/create','.stage__rot'],['/create','input[type=color]']]) {
  await p.goto(base+path); try{await p.waitForSelector(sel,{timeout:20000})}catch{out[path+sel+w]='missing';continue}
  out[path+' '+sel+' '+w]=await p.$$eval(sel,els=>els.slice(0,2).map(e=>{const r=e.getBoundingClientRect();return Math.round(r.width)+'x'+Math.round(r.height)}));
}
await ctx.close();}
console.log(JSON.stringify(out,null,1)); await b.close();
