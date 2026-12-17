(() => {
'use strict';
const cfg=window.MERRY_MAYHEM_CONFIG||window.ELF_ROYALE_CONFIG||{};
const roster=[
 {id:'elf',name:'Royal Elf',role:'Warrior',cost:2,desc:'An agile frontline fighter with a royal sword and shield.',ability:'Quick sword strikes'},
 {id:'bear',name:'Royal Polar Bear',role:'Heavy fighter',cost:7,desc:'A mighty armored guardian with a massive war hammer.',ability:'Royal Slam'},
 {id:'gingerbread',name:'Gingerbread Archer',role:'Archer',cost:3,desc:'A nimble ranged fighter armed with a candy cane bow.',ability:'Ranged volley'},
 {id:'nutcracker',name:'Nutcracker',role:'Knight',cost:4,desc:'A disciplined armored soldier who holds the line.',ability:'Heavy melee strike'},
 {id:'golem',name:'Frost Golem',role:'Tank',cost:5,desc:'A towering ice guardian that absorbs incoming damage.',ability:'Heavy frost slam'},
 {id:'reindeer',name:'Reindeer Rider',role:'Cavalry',cost:4,desc:'A swift champion that charges through the winter battlefield.',ability:'Lance charge'},
 {id:'santa',name:'Santa King',role:'Mage',cost:4,desc:'The king of Christmas casts powerful seasonal magic.',ability:'Area magic'},
 {id:'cannon',name:'Toy Cannon',role:'Siege',cost:5,desc:'A festive artillery unit that targets enemy structures.',ability:'Siege fire'},
 {id:'grump',name:'The Grump',role:'Assassin',cost:null,desc:'A mischievous original Christmas rogue with twin daggers.',ability:'Quick dagger strikes'},
 {id:'snowman',name:'Snowman',role:'Support',cost:null,desc:'A frosty friend who supports the kingdom in battle.',ability:'Frost support'}
];
const starter=['elf','gingerbread','nutcracker','golem','reindeer','santa','cannon','snowman'];
const roles=[...new Set(roster.map(c=>c.role))];
const app=document.querySelector('#app');
const dialog=document.querySelector('#dialog');
const toast=document.querySelector('#toast');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeUrl=v=>{try{const u=new URL(v,location.href);return ['https:','http:'].includes(u.protocol)?u.href:''}catch{return ''}};
const get=(key,defaultVal)=>{try{const r=localStorage.getItem('elf-royale-'+key);return r===null?defaultVal:JSON.parse(r)}catch{return defaultVal}};
const put=(key,val)=>{try{localStorage.setItem('elf-royale-'+key,JSON.stringify(val));return true}catch{return false}};
const getChar=id=>roster.find(c=>c.id===id)||registry.find(c=>c.id===id);
let deck=get('deck',starter);
if(!Array.isArray(deck))deck=starter;
deck=[...new Set(deck.filter(v=>typeof v==='string'))].slice(0,8);
let deckName=get('deckName','Winter Guard');
if(typeof deckName!=='string')deckName='Winter Guard';
let draft=Object.assign({base:'elf',name:'',color:'#286344',outfit:'Royal',weapon:'Class default',accessory:'None',role:'Warrior',ticker:'',description:''},get('draft',{}));
if(!/^#[a-f0-9]{6}$/i.test(draft.color))draft.color='#286344';
let registry=[], rankings=null, registryStatus='not-connected', rankStatus='not-connected', tab='all', search='', filter='all', deckSearch='', deckRole='all', leaderboardTab='players';
let toastTimer;
const asset=c=>c?.portrait?safeUrl(c.portrait):'assets/'+esc(c?.id||'elf')+'.webp';
const message=t=>{toast.textContent=t;toast.classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.classList.remove('visible'),2600)};
const button=(text,action,cls='btn-outline',extra='')=>'<button class="btn '+cls+'" data-action="'+action+'" '+extra+'>'+esc(text)+'</button>';
const link=(text,url,cls='btn-outline',external=false)=>'<a class="btn '+cls+'" href="'+esc(url)+'" '+(external?'target="_blank" rel="noopener"':'')+'>'+esc(text)+'</a>';
const page=(title,desc,body)=>'<div class="page"><div class="wrap"><div class="page-title"><h1>'+title+'</h1><p>'+desc+'</p></div>'+body+'</div></div>';
const portrait=(c,extra='')=>'<div class="portrait '+extra+'">'+(Number.isFinite(c.cost)?'<span class="cost" title="Proposed Spirit cost">'+c.cost+'</span>':'')+'<img loading="lazy" src="'+esc(asset(c))+'" alt="'+esc(c.name)+'" onerror="this.onerror=null;this.src=\'assets/crest.webp\'"></div>';
const card=(c,mode='explore')=>'<article class="char-card"><a href="#character/'+encodeURIComponent(c.id)+'" aria-label="View '+esc(c.name)+'">'+portrait(c)+'</a><div class="card-body"><div class="card-meta"><span class="role">'+esc(c.role||'Character')+'</span>'+(c.tokenMint?'<span class="muted" style="font-size:12px">'+esc(c.ticker||'')+'</span>':'')+'</div><h3><a href="#character/'+encodeURIComponent(c.id)+'">'+esc(c.name)+'</a></h3>'+(mode==='deck'?button(deck.includes(c.id)?'In deck':deck.length>=8?'Deck full':'Add to deck','add','btn-outline btn-small','data-id="'+esc(c.id)+'" '+(deck.includes(c.id)||deck.length>=8?'disabled':'')):link('View character','#character/'+encodeURIComponent(c.id),'btn-outline btn-small'))+'</div></article>';
const grid=(list,mode)=>'<div class="char-grid '+(mode==='home'?'home-grid':'')+'">'+list.map(c=>card(c,mode)).join('')+'</div>';
const empty=(title,text,action='')=>'<div class="empty"><h3>'+title+'</h3><p>'+text+'</p>'+action+'</div>';
function home(){
 let snow=Array.from({length:24},(_,i)=>'<i class="flake" style="left:'+((i*37+7)%100)+'%;animation-duration:'+(7+(i%5)*1.9)+'s;animation-delay:-'+(i*1.7%12)+'s;opacity:'+(.16+(i%5)*.09)+'"></i>').join('');
 return '<section class="hero"><img class="hero-art" src="assets/hero.webp" alt="The champions of Merry Mayhem in a snowy Christmas kingdom" fetchpriority="high"><div class="snowfield" aria-hidden="true">'+snow+'</div><div class="hero-inner"><div class="hero-copy"><div class="eyebrow">Christmas gaming launchpad</div><h1>Launch.<br>Play. <em>Battle.</em></h1><p class="subtitle">Create your character. Launch your coin. Conquer the kingdom.</p><div class="actions">'+link('Play now','#play','btn-primary')+link('Create character','#create','btn-outline')+'</div><p class="meta">Free to play. No wallet required to battle.</p></div></div></section>'
 +'<section class="section"><div class="wrap"><div class="section-head"><div><h2>Meet the champions</h2><p>Build your army from the heroes of the North Pole.</p></div>'+link('Explore characters','#explore','btn-outline')+'</div>'+grid(roster.slice(0,5),'home')+'</div></section>'
 +'<section class="section" style="padding-top:0"><div class="wrap"><article class="showcase"><div class="arena-art"><img src="assets/arena-concept.webp" alt="Approved concept art for the snowy Merry Mayhem arena" loading="lazy"><span class="image-note">Arena concept art</span></div><div class="showcase-copy"><h2>Rule the winter kingdom.</h2><p>Deploy your troops, master the two lanes and defend your castle in fast-paced three-minute battles.</p>'+link('Enter the arena','#play','btn-primary')+'</div></article></div></section>'
 +'<section class="section launch-section"><div class="wrap"><div class="section-head"><div><h2>Bring your own hero to life.</h2><p>A gaming launchpad where each verified token introduces a character anyone can play.</p></div>'+link('Create character','#create','btn-primary')+'</div><div class="how-grid"><div class="how"><span class="symbol">♙</span><h3>Customize</h3><p>Choose a Christmas champion template, style its outfit and select a combat class.</p></div><div class="how"><span class="symbol">◈</span><h3>Launch</h3><p>Connect a Solana wallet and launch a character token when the launchpad service is connected.</p></div><div class="how"><span class="symbol">♜</span><h3>Battle</h3><p>After verification, the character joins the shared roster and is free for everyone to use.</p></div></div></div></section>';
}
function explore(){
 return page('Explore characters','Discover the champions of the winter kingdom and build your own battle lineup.',
 '<div class="toolbar"><div class="tabs" role="group" aria-label="Character filter">'+['all','starter','launched'].map((t,i)=>'<button class="tab '+(tab===t?'active':'')+'" data-action="tab" data-value="'+t+'">'+['All characters','Starter roster','Launched tokens'][i]+'</button>').join('')+'</div><input class="search" id="search" type="search" placeholder="Search characters..." value="'+esc(search)+'" aria-label="Search characters"><select id="role-filter" aria-label="Combat class"><option value="all">All classes</option>'+roles.map(r=>'<option '+(filter===r?'selected':'')+'>'+esc(r)+'</option>').join('')+'</select></div><div id="explore-results">'+exploreResults()+'</div>');
}
function exploreResults(){
 let list=tab==='starter'?roster:tab==='launched'?registry:[...roster,...registry];
 list=list.filter(c=>(filter==='all'||c.role===filter)&&[c.name,c.role,c.ticker,c.tokenMint].some(s=>String(s||'').toLowerCase().includes(search.toLowerCase())));
 if(!list.length)return empty(tab==='launched'&&registryStatus==='not-connected'?'Live registry not connected':'No matching characters',tab==='launched'&&registryStatus==='not-connected'?'Verified launches will populate this collection once the existing launchpad registry is connected.':'Try a different search or class.',button('Clear filters','clear-filter','btn-outline'));
 return grid(list,'explore');
}
function market(c){
 const m=c.market||{};
 const usd=v=>Number.isFinite(v)?new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',notation:v>=1000?'compact':'standard',maximumFractionDigits:v<1?8:2}).format(v):'—';
 const metrics=[['Price',usd(m.priceUsd)],['Market cap',usd(m.marketCapUsd)],['Liquidity',usd(m.liquidityUsd)],['24h volume',usd(m.volume24hUsd)]];
 const prog=Number.isFinite(m.bondingProgressPct)?Math.max(0,Math.min(100,m.bondingProgressPct)):null;
 return '<div class="market-grid">'+metrics.map(([n,v])=>'<div class="stat"><span>'+esc(n)+'</span><strong>'+esc(v)+'</strong></div>').join('')+'</div><p class="notice">'+(m.bonded?'Bonded':prog!==null?'Bonding progress: '+prog.toFixed(1)+'%':'Bonding progress unavailable')+'</p>'+(prog!==null?'<div class="progress"><div style="width:'+prog+'%"></div></div>':'')+(safeUrl(c.tradeUrl)?'<div style="margin-top:15px">'+link('Trade token',safeUrl(c.tradeUrl),'btn-green',true)+'</div>':'')+'<p class="notice">The live chart can be mounted here from the existing market service. Unavailable figures are not estimated.</p>';
}
function details(id){
 const c=getChar(id);
 if(!c)return page('Character not found','This character is not in the current registry.',link('Browse characters','#explore','btn-outline'));
 const onDeck=deck.includes(c.id);
 return '<div class="page"><div class="wrap"><a class="back" href="#explore">‹ All characters</a><div class="details"><div class="panel">'+portrait(c,'detail-portrait')+'<p class="notice">Character artwork • interactive 3D model is connected through the existing game asset service.</p></div><div class="panel"><span class="role">'+esc(c.role)+'</span><h1 class="detail-title">'+esc(c.name)+'</h1><p>'+esc(c.desc||'A character in the Merry Mayhem registry.')+'</p><div class="stats"><div class="stat"><span>Spirit cost (design)</span><strong>'+esc(c.cost??'—')+'</strong></div><div class="stat"><span>Combat class</span><strong>'+esc(c.role)+'</strong></div></div><h3 class="subhead">Ability</h3><p>'+esc(c.ability||'See the verified game configuration.')+'</p><hr class="divider"><div class="inline">'+button(onDeck?'Added to deck':deck.length>=8?'Deck full':'Add to deck','add','btn-primary','data-id="'+esc(id)+'" '+(onDeck||deck.length>=8?'disabled':''))+link('Manage deck','#deck','btn-outline')+'</div><hr class="divider"><h3 class="subhead">Token information</h3>'+(c.tokenMint?'<p>Contract address</p><p style="overflow-wrap:anywhere;color:var(--cream);margin:9px 0">'+esc(c.tokenMint)+'</p>'+button('Copy address','copy','btn-outline btn-small','data-value="'+esc(c.tokenMint)+'"')+market(c):'<p>This is a starter character, not a verified token listing. Live market information will be shown for connected launches.</p>')+'</div></div></div></div>';
}
function creator(){
 let c=getChar(draft.base)||roster[0];
 return page('Create your character','Choose a template and prepare a launch. All verified characters become available to players at no cost.',
 '<div class="creator"><div class="panel creator-preview">'+portrait(c)+'<h2 id="preview-name">'+esc(draft.name||c.name)+'</h2><p id="preview-meta">'+esc(draft.role)+' · '+esc(draft.outfit)+' outfit · '+esc(draft.weapon)+'</p><div class="inline" style="margin-top:12px"><span id="preview-color" style="width:24px;height:24px;border-radius:50%;border:1px solid #71869b;background:'+esc(draft.color)+'"></span><span class="muted" style="font-size:14px">Selected color</span></div><p class="notice">Static template preview. The saved customization recipe is ready for the existing 3D model and accessory system; changes are not rendered here yet.</p></div><form id="create-form" class="panel"><div class="step-label">Character design</div><div class="field"><label for="base">Base template</label><select id="base" name="base">'+roster.map(c=>'<option value="'+c.id+'" '+(draft.base===c.id?'selected':'')+'>'+esc(c.name)+'</option>').join('')+'</select></div><div class="field"><label for="name">Character name</label><input id="name" name="name" maxlength="32" placeholder="Your character name" value="'+esc(draft.name)+'"></div><div class="formrow"><div class="field"><label for="role">Combat class</label><select name="role" id="role">'+roles.map(v=>'<option '+(draft.role===v?'selected':'')+'>'+esc(v)+'</option>').join('')+'</select></div><div class="field"><label for="outfit">Outfit</label><select name="outfit" id="outfit">'+['Royal','Winter','Guard','Festive'].map(v=>'<option '+(draft.outfit===v?'selected':'')+'>'+v+'</option>').join('')+'</select></div></div><div class="field"><label>Outfit color</label><div class="swatches">'+['#286344','#8f3545','#35689c','#b99a53','#694d87','#5f6976'].map(v=>'<button type="button" class="swatch '+(draft.color===v?'selected':'')+'" style="--swatch:'+v+'" data-action="color" data-value="'+v+'" aria-label="Select '+v+'" aria-pressed="'+(draft.color===v)+'"></button>').join('')+'</div></div><div class="formrow"><div class="field"><label for="weapon">Weapon appearance</label><select name="weapon" id="weapon">'+['Class default','Sword','Hammer','Candy cane','Staff','Shield'].map(v=>'<option '+(draft.weapon===v?'selected':'')+'>'+v+'</option>').join('')+'</select></div><div class="field"><label for="accessory">Accessory</label><select name="accessory" id="accessory">'+['None','Royal crown','Winter scarf','Festive hat'].map(v=>'<option '+(draft.accessory===v?'selected':'')+'>'+v+'</option>').join('')+'</select></div></div><hr class="divider"><div class="step-label">Token details</div><div class="field"><label for="ticker">Ticker</label><input id="ticker" name="ticker" value="'+esc(draft.ticker)+'" maxlength="10" placeholder="e.g. ELF"></div><div class="field"><label for="description">Description</label><textarea id="description" name="description" maxlength="500" placeholder="Tell players about your character">'+esc(draft.description)+'</textarea></div><div class="inline"><button class="btn btn-primary" type="submit">Save character draft</button>'+button('Export configuration','export-draft','btn-outline','type="button"')+'</div><hr class="divider"><div class="status-note">'+(cfg.launchUrl?'Continue to the connected launch service; review every transaction in your wallet.':'Token creation is not connected. You can design, save and export your draft now. No wallet transaction will be initiated.')+'</div>'+button(cfg.launchUrl?'Continue to launch':'Launch service status','launch','btn-outline btn-block','type="button"')+'</form></div>');
}
function deckPage(){
 let valid=deck.map(getChar).filter(Boolean);
 let known=valid.filter(c=>Number.isFinite(c.cost));
 let avg=known.length===valid.length&&valid.length?(known.reduce((s,c)=>s+c.cost,0)/valid.length).toFixed(1):'—';
 return page('My deck','Choose eight unique characters. Four cards rotate into your hand during a match.',
 '<div class="deck-summary"><div class="panel"><div class="field" style="max-width:300px"><label for="deckName">Deck name</label><input id="deckName" maxlength="40" value="'+esc(deckName)+'"></div><div class="slots">'+Array.from({length:8},(_,i)=>{const c=getChar(deck[i]);return c?'<div class="slot"><img src="'+esc(asset(c))+'" alt="'+esc(c.name)+'"><button class="remove" aria-label="Remove '+esc(c.name)+'" data-action="remove" data-id="'+esc(c.id)+'">×</button><div class="slot-name">'+esc(c.name)+'</div><div class="slot-order"><button data-action="move" data-id="'+esc(c.id)+'" data-value="-1" aria-label="Move '+esc(c.name)+' earlier" '+(i===0?'disabled':'')+'>‹</button><button data-action="move" data-id="'+esc(c.id)+'" data-value="1" aria-label="Move '+esc(c.name)+' later" '+(i===deck.length-1?'disabled':'')+'>›</button></div></div>':'<div class="slot">Empty slot</div>'}).join('')+'</div><div class="inline" style="margin-top:18px">'+button('Save deck','save-deck','btn-primary btn-small')+button('Starter deck','reset-deck','btn-outline btn-small')+button('Clear','clear-deck','btn-outline btn-small')+'</div></div><div class="panel deck-metrics"><h2>Deck summary</h2><div class="stat"><span>Characters</span><strong>'+valid.length+' / 8</strong></div><div class="stat"><span>Average proposed Spirit</span><strong>'+avg+'</strong></div>'+button('Export deck','export-deck','btn-outline btn-block',''+(valid.length!==8?'disabled':''))+'<p class="notice">Saved locally. The existing battle engine has not yet been wired to these deck selections.</p></div></div><div class="section-head"><div><h2>Collection</h2><p>All starter characters are available for free.</p></div></div><div class="toolbar"><input id="deck-search" class="search" type="search" aria-label="Search deck collection" placeholder="Find a character..." value="'+esc(deckSearch)+'"><select id="deck-role" aria-label="Filter deck classes"><option value="all">All classes</option>'+roles.map(r=>'<option '+(deckRole===r?'selected':'')+'>'+esc(r)+'</option>').join('')+'</select></div><div id="deck-results">'+deckResults()+'</div>');
}
function deckResults(){let list=[...roster,...registry].filter(c=>(deckRole==='all'||c.role===deckRole)&&c.name.toLowerCase().includes(deckSearch.toLowerCase()));return list.length?grid(list,'deck'):empty('No matching characters','Try another search or class.')}
function play(){
 const battle=safeUrl(cfg.battleUrl),demo=safeUrl(cfg.demoUrl);
 return page('The North Pole arena','Build your deck, deploy troops and defend your kingdom.',
 '<div class="play-banner"><img src="assets/arena-concept.webp" alt="Merry Mayhem approved winter arena concept"><span class="image-note" style="top:12px;bottom:auto">Arena concept art</span><div><h2>Battle for the crown.</h2><p>Three-minute real-time strategy battles. Free to play.</p>'+(battle?link('Play a match',battle,'btn-primary',true):button('Battle engine status','game-status','btn-primary'))+'</div></div><div class="play-modes"><div class="panel"><h3>Practice battle</h3><p>Take on the existing AI opponent in the current Merry Mayhem overhaul preview. This opens the separate game.</p>'+(battle?link('Open game preview',battle,'btn-green',true):button('Game not connected','game-status'))+'</div><div class="panel"><h3>Watch a battle</h3><p>See the two kingdoms compete automatically in the existing demonstration mode.</p>'+(demo?link('Watch demo',demo,'btn-outline',true):button('Demo not connected','game-status'))+'</div></div><p class="notice">The new website does not rewrite the battle engine. Deck handoff and seamless in-site gameplay will be connected to the existing repository.</p>');
}
function leaderboard(){
 const rows=rankings&&Array.isArray(rankings[leaderboardTab])?rankings[leaderboardTab]:[];
 return page('Leaderboard','Player and character rankings based on verified gameplay results.',
 '<div class="toolbar"><div class="tabs"><button class="tab '+(leaderboardTab==='players'?'active':'')+'" data-action="lb-tab" data-value="players">Players</button><button class="tab '+(leaderboardTab==='characters'?'active':'')+'" data-action="lb-tab" data-value="characters">Characters</button></div></div>'+(rows.length?'<div class="panel table-wrap"><table class="table"><thead><tr><th>Rank</th><th>Name</th><th>Matches</th><th>Wins</th></tr></thead><tbody>'+rows.map((r,i)=>'<tr><td>'+ (i+1)+'</td><td>'+esc(r.name)+'</td><td>'+esc(r.matches)+'</td><td>'+esc(r.wins)+'</td></tr>').join('')+'</tbody></table></div>':empty(rankStatus==='not-connected'?'Rankings awaiting connection':'No verified results yet',rankStatus==='not-connected'?'The live match-results service will power this page. No fictional players or rankings are shown.':'Verified matches will appear here once recorded.',link('Play a match','#play','btn-primary'))));
}
function route(){let path;try{path=decodeURIComponent(location.hash.slice(1)||'home')}catch{path='home'}return path.split('/')}
function render({scroll=true}={}){
 let [view,id]=route();
 const pages={home,explore,create:creator,deck:deckPage,play,leaderboard};
 const pageFn=pages[view];
 app.innerHTML=view==='character'?details(id):(pageFn||home)();
 document.querySelectorAll('nav a').forEach(a=>{const active=a.hash==='#'+(view==='character'?'explore':view);a.classList.toggle('active',active);active?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current')});
 document.title='Merry Mayhem'+(view==='home'?' — The Winter Kingdom':' — '+(view==='character'?(getChar(id)?.name||'Character'):view==='deck'?'My Deck':view[0].toUpperCase()+view.slice(1)));
 if(scroll)window.scrollTo(0,0);
}
function showDialog(title,html){document.querySelector('#dialog-content').innerHTML='<h2>'+esc(title)+'</h2>'+html;if(!dialog.open)dialog.showModal()}
function closeDialog(){if(dialog.open)dialog.close()}
function download(name,obj){let a=document.createElement('a');let url=URL.createObjectURL(new Blob([JSON.stringify(obj,null,2)],{type:'application/json'}));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);message('Configuration exported')}
function updateDraft(){put('draft',draft);let c=getChar(draft.base)||roster[0];let nm=document.querySelector('#preview-name'),meta=document.querySelector('#preview-meta'),color=document.querySelector('#preview-color');if(nm)nm.textContent=draft.name||c.name;if(meta)meta.textContent=[draft.role,draft.outfit+' outfit',draft.weapon].join(' · ');if(color)color.style.background=draft.color}
function saveDeck(){put('deck',deck);put('deckName',deckName)}
function add(id){if(!getChar(id)||deck.includes(id)||deck.length>=8)return;deck.push(id);saveDeck();render({scroll:false});message('Character added to deck')}
document.addEventListener('click',e=>{
 let b=e.target.closest('[data-action]');if(!b)return;
 const act=b.dataset.action,v=b.dataset.value,id=b.dataset.id;
 if(act==='menu'){let n=document.querySelector('nav');let shown=n.classList.toggle('open');b.setAttribute('aria-expanded',String(shown))}
 else if(act==='wallet'){if(safeUrl(cfg.walletUrl)){location.assign(safeUrl(cfg.walletUrl))}else showDialog('Connect wallet','<p>Wallet signing will be handled by the existing Merry Mayhem Solana integration. This preview does not request a seed phrase, private key or transaction signature.</p>'+link('Play without a wallet','#play','btn-primary')+'<p class="notice">No wallet service connected.</p>')}
 else if(act==='close')closeDialog();
 else if(act==='tab'){tab=v;render({scroll:false})}
 else if(act==='clear-filter'){search='';filter='all';tab='all';render({scroll:false})}
 else if(act==='add')add(id);
 else if(act==='remove'){deck=deck.filter(x=>x!==id);saveDeck();render({scroll:false});message('Character removed')}
 else if(act==='move'){let i=deck.indexOf(id),j=i+Number(v);if(i>=0&&j>=0&&j<deck.length){[deck[i],deck[j]]=[deck[j],deck[i]];saveDeck();render({scroll:false})}}
 else if(act==='clear-deck'){deck=[];saveDeck();render({scroll:false});message('Deck cleared')}
 else if(act==='reset-deck'){deck=[...starter];saveDeck();render({scroll:false});message('Starter deck restored')}
 else if(act==='save-deck'){saveDeck();message(deck.length===8?'Deck saved':'Draft deck saved — choose eight characters before playing.')}
 else if(act==='export-deck'){if(deck.length===8)download('merry-mayhem-deck.json',{schemaVersion:1,name:deckName,characterIds:deck})}
 else if(act==='color'){draft.color=v;document.querySelectorAll('.swatch').forEach(s=>{s.classList.toggle('selected',s===b);s.setAttribute('aria-pressed',String(s===b))});updateDraft()}
 else if(act==='export-draft'){download('merry-mayhem-character-draft.json',{schemaVersion:1,...draft});updateDraft()}
 else if(act==='launch'){if(safeUrl(cfg.launchUrl))showDialog('Continue to launch','<p>Export your draft before continuing. The existing launch service must validate the template and transaction; no transaction is made from this page.</p>'+link('Open launch service',safeUrl(cfg.launchUrl),'btn-primary',true));else showDialog('Launch service not connected','<p>Your character draft can be saved and exported. Claude will attach the real token creation and registration flow from the existing repository.</p>'+button('Export draft','export-draft','btn-primary'))}
 else if(act==='lb-tab'){leaderboardTab=v;render({scroll:false})}
 else if(act==='copy'){if(navigator.clipboard?.writeText)navigator.clipboard.writeText(v).then(()=>message('Copied')).catch(()=>message('Copy unavailable — select the address manually.'));else message('Copy unavailable — select the address manually.')}
 else if(act==='game-status')showDialog('Game engine not connected','<p>Configure the battle URL in config.js to connect this interface with the existing game.</p>');
});
document.addEventListener('input',e=>{
 let t=e.target;
 if(t.id==='search'){search=t.value;document.querySelector('#explore-results').innerHTML=exploreResults()}
 else if(t.id==='deck-search'){deckSearch=t.value;document.querySelector('#deck-results').innerHTML=deckResults()}
 else if(t.id==='deckName'){deckName=t.value;put('deckName',deckName)}
 else if(t.closest('#create-form')&&t.name){draft[t.name]=t.name==='ticker'?t.value.toUpperCase():t.value;updateDraft()}
});
document.addEventListener('change',e=>{const t=e.target;if(t.id==='role-filter'){filter=t.value;document.querySelector('#explore-results').innerHTML=exploreResults()}else if(t.id==='deck-role'){deckRole=t.value;document.querySelector('#deck-results').innerHTML=deckResults()}else if(t.id==='base'){draft.base=t.value;draft.role=getChar(t.value)?.role||'Warrior';updateDraft();render({scroll:false})}else if(t.closest('#create-form')&&t.name){draft[t.name]=t.value;updateDraft()}});
document.addEventListener('submit',e=>{if(e.target.id==='create-form'){e.preventDefault();if(!draft.name.trim()){message('Enter a character name first');document.querySelector('#name').focus();return}updateDraft();message('Character draft saved locally')}});
window.addEventListener('hashchange',()=>{closeDialog();document.querySelector('nav').classList.remove('open');document.querySelector('.menu').setAttribute('aria-expanded','false');render()});
async function fetchAdapter(url){let valid=safeUrl(url);if(!valid)return null;let resp=await fetch(valid,{credentials:'omit',cache:'no-store'});if(!resp.ok)throw Error('API '+resp.status);return resp.json()}
async function init(){
 render();if(cfg.registryUrl){registryStatus='loading';try{let data=await fetchAdapter(cfg.registryUrl);if(Array.isArray(data)){registry=data.filter(c=>c&&typeof c.id==='string'&&typeof c.name==='string'&&typeof c.tokenMint==='string'&&!roster.find(r=>r.id===c.id));registryStatus='ready'}else registryStatus='unavailable'}catch{registryStatus='unavailable'}}
 if(cfg.leaderboardUrl){rankStatus='loading';try{rankings=await fetchAdapter(cfg.leaderboardUrl);rankStatus='ready'}catch{rankStatus='unavailable'}}
 if(cfg.registryUrl||cfg.leaderboardUrl)render({scroll:false});
}
init();
})();
