// QC3 regressions: desktop pixel diff vs qc2, desktop errors/overflow, deck->battle handoff (phone, real taps), create launch art
import { chromium } from 'playwright';
import fs from 'node:fs';
const base='http://localhost:5312'; const OUT='/home/claude/overhaul/evidence/2026-12-17_mm/qc3';
const b=await chromium.launch({channel:'chrome',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const res={desk:{},handoff:null};
{ const ctx=await b.newContext({viewport:{width:1440,height:900},deviceScaleFactor:1});
  for (const [n,ap] of [['home','/'],['explore','/explore'],['decks','/decks'],['play','/play'],['leaderboard','/leaderboard'],['character','/character/royal-elf'],['create','/create']]) {
    const p=await ctx.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(String(e)));
    await p.goto(base+ap,{waitUntil:'networkidle',timeout:120000}).catch(()=>{}); await p.waitForTimeout(/character|create/.test(n)?6000:1500);
    const ov=await p.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
    if (['home','explore','decks'].includes(n)) await p.screenshot({path:`${OUT}/shots/rt_${n}_d.png`,fullPage:true});
    res.desk[n]={errs,overflowPx:ov}; await p.close(); }
  await ctx.close(); }
// handoff on phone with real taps
{ const ctx=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true});
  const p=await ctx.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(String(e)));
  await p.goto(base+'/decks',{waitUntil:'networkidle'}); await p.waitForSelector('.mm-slot .mm-remove');
  const tapEl=async(sel,dx=0,dy=0)=>{const l=p.locator(sel).first(); await l.scrollIntoViewIfNeeded(); const r=await l.boundingBox(); await p.touchscreen.tap(r.x+r.width/2+dx,r.y+r.height/2+dy); await p.waitForTimeout(300);};
  await tapEl('.mm-slot:nth-child(4) .mm-remove',0,8);          // remove Frost Golem via slightly-below tap
  await tapEl('.mm-slot:nth-child(2) .mm-remove',-8,0);         // remove 2nd via left tap
  await tapEl('button[aria-label^="Add Royal Polar Bear"]'); await tapEl('button[aria-label^="Add Toy Cannon"]');
  await tapEl('.mm-slot:nth-child(3) .mm-slot-order button:first-child',0,-4); // earlier
  await tapEl('.mm-slot:nth-child(5) .mm-slot-order button:last-child',0,6);  // later (tap below)
  const shown=await p.$$eval('.mm-slot .mm-slot-name',e=>e.map(x=>x.textContent));
  const active=await p.evaluate(()=>JSON.parse(localStorage.getItem('elfroyale.activeDeck')));
  await p.screenshot({path:`${OUT}/shots/handoff_decks_390.png`});
  await tapEl('a[href="/battle"]'); await p.waitForFunction(()=>window.__elfBattle?.opts?.deck,null,{timeout:60000});
  const opts=await p.evaluate(()=>window.__elfBattle.opts.deck.map(d=>d.config?.id??d.id??d));
  res.handoff={shown,active,battle:opts,equal:JSON.stringify(active)===JSON.stringify(opts),errs};
  await ctx.close(); }
// create launch section artwork on phone
{ const ctx=await b.newContext({viewport:{width:430,height:932},deviceScaleFactor:2,isMobile:true,hasTouch:true});
  const p=await ctx.newPage(); await p.goto(base+'/create',{waitUntil:'networkidle'}); await p.waitForTimeout(4000);
  await p.locator('#launch').scrollIntoViewIfNeeded(); await p.waitForTimeout(12000);
  await p.screenshot({path:`${OUT}/shots/create_launch_430.png`}); await ctx.close(); }
fs.writeFileSync(`${OUT}/reg_raw.json`,JSON.stringify(res,null,1)); console.log(JSON.stringify(res,null,1)); await b.close();
