import { chromium } from 'playwright';
const [base,out]=process.argv.slice(2);
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--no-sandbox']});
const p=await b.newPage({viewport:{width:1440,height:900}});
const errs=[];p.on('pageerror',e=>errs.push('PE '+e.message));p.on('console',m=>{if(m.type()==='error'||m.type()==='warning')errs.push(m.type()+' '+m.text().slice(0,200))});
p.on('requestfailed',r=>errs.push('RF '+r.url()));
await p.goto(`${base}/battle?demo=1&seed=7&freeze=0&cam=A`);
try{await p.waitForFunction(()=>window.__elfBattle?.state,null,{timeout:300000});}catch(e){errs.push('timeout')}
await p.waitForTimeout(20000);
await p.screenshot({path:out,quality:82});
console.log(errs.slice(0,15).join('\n'));await b.close();
