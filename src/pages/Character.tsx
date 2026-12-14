import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { SiteShell } from '../ui/shell/SiteShell';
import { Panel, CandyButton, CandyLink, ClassChip, SpiritDrop, StatRow, ProgressBar, Badge, Skeleton, Unavailable, EmptyState, Pills } from '../ui/components/kit';
import { Icon } from '../ui/components/Icon';
import { Portrait } from '../ui/components/Portrait';
import { ScrollRow } from '../ui/components/ScrollRow';
import { toast } from '../ui/components/Toast';
import { useRosterSafe, useMarketSafe, type Candle } from '../ui/data/sources';
import { findByParam, charPath } from '../ui/data/routes';
import { usd, pct, shortAddr, dateShort, pumpUrl, dexUrl } from '../ui/data/format';
import { readPractice } from '../ui/data/practiceStats';
import { useDecks } from '../ui/data/decks';
import { usePlayWith } from '../ui/components/ExploreCard';
import { webglAvailable } from '../ui/three/webgl';
import { CLASS_STATS, CLASS_LABEL } from '../sim/config';
import type { RosterEntry } from '../game/characterConfig';
import '../ui/pages.css';

const CharacterViewer = lazy(() => import('../ui/three/CharacterViewer'));
const PriceChart = lazy(() => import('../ui/components/PriceChart'));
type TF = '1H' | '4H' | '1D' | '7D';
const CLASS_BLURB: Record<string, string> = {
  warrior: 'Cheap, quick melee fighter that opens pushes.', archer: 'Fragile ranged pair that picks off units from behind the front line.',
  knight: 'Sturdy melee guard that soaks damage for allies.', tank: 'Huge health pool that marches straight at towers.',
  cavalry: 'Fast rider that hits hard after a run-up.', mage: 'Ranged caster whose bolts splash groups.',
  siege: 'Slow artillery that shells towers from long range.', assassin: 'Agile hunter that finishes off weakened units.',
  heavy: 'Expensive bruiser that cleaves everything in front of it.', support: 'Snowball thrower that slows enemies down.',
};

function Showcase({ entry, roster }: { entry: RosterEntry; roster: RosterEntry[] }) {
  const nav = useNavigate();
  const [gl, setGl] = useState<boolean | null>(null);
  useEffect(() => setGl(webglAvailable()), []);
  const ensure = useDecks((s) => s.ensureInActive);
  const c = entry.config; const st = CLASS_STATS[c.combatClass];
  const idx = roster.findIndex((r) => r.config.id === c.id);
  const go = (d: number) => nav(charPath(roster[(idx + d + roster.length) % roster.length]));
  return (
    <div className="cp-show">
      <Link to="/explore" className="back-link"><Icon name="arrowLeft" size={18} />Back to Explore</Link>
      <div className="cp-stage">
        {gl === true && <Suspense fallback={<div className="viewer3d"><div className="viewer3d__loading">Summoning character…</div></div>}><CharacterViewer config={c} onFail={() => setGl(false)} /></Suspense>}
        {gl === false && <div className="cp-stage__poster"><Portrait entry={entry} size={384} eager /></div>}
      </div>
      <nav aria-label="Switch character">
        <ScrollRow className="cp-more" center=".is-current">
          {roster.map((o) => <Link key={o.config.id} to={charPath(o)} className={`cp-more__item ${o.config.id === c.id ? 'is-current' : ''}`} title={o.config.name} aria-current={o.config.id === c.id ? 'page' : undefined}><Portrait entry={o} /></Link>)}
        </ScrollRow>
      </nav>
      <div className="cp-plate">
        <button type="button" className="round-btn cp-plate__nav" aria-label="Previous character" onClick={() => go(-1)}><Icon name="chevronLeft" size={22} /></button>
        <div className="cp-plate__id">
          <h1 className="cp-name">{c.name}</h1>
          <div className="cp-ticker">
            {entry.token ? <><span>${entry.token.ticker}</span><Icon name="verified" size={22} className="cp-verified" title="Verified launch" /></> : <Badge tone="ice" icon="snowflake">Game character</Badge>}
          </div>
          <div className="cp-chips"><ClassChip cls={c.combatClass} /><SpiritDrop cost={st.cost} /></div>
        </div>
        <button type="button" className="round-btn cp-plate__nav" aria-label="Next character" onClick={() => go(1)}><Icon name="chevronRight" size={22} /></button>
      </div>
      <CandyButton tone="green" size="lg" icon="cards" block onClick={() => { const r = ensure(c.id); toast(r === 'already' ? `${c.name} moved to your opening hand` : `${c.name} added to your active deck`); }}>Add to Deck</CandyButton>
    </div>
  );
}

function TradePanel({ entry }: { entry: RosterEntry }) {
  const t = entry.token!;
  const m = useMarketSafe(t.mint);
  const [tf, setTf] = useState<TF>('1D');
  const d = m.data;
  const candles: Candle[] | undefined = !d?.candles ? undefined : Array.isArray(d.candles) ? (tf === '1D' ? d.candles : undefined) : d.candles[tf];
  const copy = async () => { try { await navigator.clipboard.writeText(t.mint); toast('Contract address copied'); } catch { toast('Copy failed. Select the address instead.', 'err'); } };
  const loading = m.status === 'loading';
  return (
    <Panel className="cp-trade">
      <div className="cp-trade__top">
        <div className="cp-price">
          {loading ? <Skeleton w={200} h={44} /> : <b className="num">{d?.priceUsd !== undefined ? usd(d.priceUsd, { compact: false }) : '—'}</b>}
          {loading ? <Skeleton w={130} h={30} r={10} /> : d?.change24h !== undefined
            ? <span className={`chg-chip ${d.change24h >= 0 ? 'is-up' : 'is-down'}`}><Icon name={d.change24h >= 0 ? 'arrowUp' : 'arrowDown'} size={14} />{pct(d.change24h)} (24h)</span>
            : <span className="chg-chip is-na">24h change unavailable</span>}
        </div>
        <dl className="cp-kv">
          <div><dt>MC:</dt><dd className="num">{loading ? <Skeleton w={90} /> : usd(d?.marketCapUsd, { compact: false })}</dd></div>
          <div><dt>Vol (24h):</dt><dd className="num">{loading ? <Skeleton w={70} /> : usd(d?.volume24hUsd)}</dd></div>
          <div><dt>Liq:</dt><dd className="num">{loading ? <Skeleton w={80} /> : usd(d?.liquidityUsd, { compact: false })}</dd></div>
        </dl>
      </div>
      {m.status === 'unavailable' && <Unavailable>{m.reason ?? 'Market data unavailable right now.'} Nothing shown here is estimated.</Unavailable>}
      <div className="cp-chart inset">
        <Pills<TF> size="sm" className="pills--gold cp-chart__tf" label="Chart timeframe" value={tf} onChange={setTf} options={(['1H', '4H', '1D', '7D'] as TF[]).map((v) => ({ value: v, label: v }))} />
        <div className="cp-chart__body">
          {loading ? <Skeleton w="100%" h={220} r={10} />
            : candles && candles.length ? <Suspense fallback={<Skeleton w="100%" h={220} r={10} />}><PriceChart candles={candles} lastPrice={d?.priceUsd} /></Suspense>
              : <EmptyState icon="bars" title="Price history unavailable">No {tf} candles from a verified source yet. The chart appears when real trade data is available.</EmptyState>}
        </div>
      </div>
      <div className="cp-bond inset">
        <div className="cp-bond__row"><span>Bonding Progress</span><b className="num">{loading ? '' : d?.bonded ? 'Bonded' : d?.bondingProgress !== undefined ? `${Math.round(d.bondingProgress)}%` : 'Unavailable'}</b></div>
        {d?.bonded ? <ProgressBar value={100} tone="gold" label="Bonding progress" /> : d?.bondingProgress !== undefined ? <ProgressBar value={d.bondingProgress} label="Bonding progress" /> : <div className="progress" aria-hidden="true" />}
      </div>
      <div className="cp-ca inset">
        <span>Contract Address</span>
        <code title={t.mint}>{shortAddr(t.mint)}</code>
        <button type="button" className="icon-btn" onClick={copy} aria-label="Copy contract address"><Icon name="copy" size={20} /></button>
      </div>
      <div className="cp-trade__ctas">
        <CandyLink tone="green" size="lg" icon="bars" to={pumpUrl(t.mint)}>Trade ${t.ticker}</CandyLink>
        <CandyLink tone="navy" size="lg" icon="external" to={d?.dexUrl ?? dexUrl(t.mint)} className="candy--outline">View on DEX</CandyLink>
      </div>
    </Panel>
  );
}

// Plain-language strengths / counters / deck tips derived only from CLASS_STATS.
function advice(st: (typeof CLASS_STATS)[keyof typeof CLASS_STATS]) {
  const good: string[] = []; const bad: string[] = [];
  const ranged = st.range >= 1.5;
  if (ranged) good.push(`Hits from ${st.range} tiles away, behind your front line`); else good.push('Holds the front line in melee');
  if (st.splash) good.push(`Splash damage hurts groups (${st.splash}-tile radius)`);
  if (st.targets === 'structures') good.push('Walks straight past units to hit towers');
  if (st.targets === 'low-hp') good.push('Finishes off weakened enemies');
  if (st.hp >= 1500) good.push(`Huge health pool (${st.hp})`);
  if (st.count > 1) good.push(`Deploys ${st.count} units per card`);
  if (st.cost <= 2) good.push('Cheap, so it cycles your hand fast');
  if (st.hp < 500) bad.push('Low health: dies fast to splash and towers');
  if (!ranged && st.speed < 1) bad.push('Slow to reach targets');
  if (st.targets === 'structures') bad.push("Ignores units, so it can't defend");
  if (st.cost >= 6) bad.push(`Costs ${st.cost} Spirit: a big commitment`);
  if (!st.splash && st.count === 1) bad.push('Single target: swarms can surround it');
  if (ranged && st.hp < 800) bad.push('Needs a tank in front of it');
  const tip = st.cost >= 5 ? 'Pair it with two cheap cards so you can still defend while saving Spirit.'
    : ranged ? 'Drop it behind a sturdy unit so enemies hit the front line first.'
      : st.cost <= 3 ? 'Use it to answer pushes cheaply, then counter-attack.' : 'Lead a push with it and follow with a ranged card.';
  return { good: good.slice(0, 3), bad: bad.slice(0, 3), tip };
}

function DeckStatus({ entry }: { entry: RosterEntry }) {
  const deck = useDecks((s) => s.decks.find((d) => d.id === s.activeId));
  const slot = deck ? deck.cards.indexOf(entry.config.id) : -1;
  return (
    <div className="cp-deckstat inset">
      <Icon name="cards" size={22} />
      <span>{slot >= 0 ? <>In <b>{deck!.name}</b>, slot {slot + 1}{slot < 4 ? ' (opening hand)' : ''}</> : <>Not in your active deck{deck ? <> (<b>{deck.name}</b>)</> : null}</>}</span>
      <Link to="/decks" className="cp-link">Edit deck</Link>
    </div>
  );
}

function StarterPanel({ entry }: { entry: RosterEntry }) {
  const play = usePlayWith();
  const st = CLASS_STATS[entry.config.combatClass];
  const tiles = [
    { icon: 'users', k: 'Units', v: String(st.count) },
    { icon: 'swords', k: 'Targets', v: st.targets === 'structures' ? 'Towers' : st.targets === 'low-hp' ? 'Weakest' : 'Nearest' },
    { icon: st.projectile ? 'bow' : 'sword', k: 'Attack', v: st.projectile ? 'Ranged' : 'Melee' },
    { icon: 'snowflake', k: 'Splash', v: st.splash ? `${st.splash} tiles` : 'None' },
  ];
  return (
    <Panel className="cp-trade cp-starter">
      <div className="cp-starter__hero">
        <svg className="cp-starter__gift" viewBox="0 0 120 110" aria-hidden="true">
          <defs><linearGradient id="gbox" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#e8463f" /><stop offset="1" stopColor="#8f1611" /></linearGradient><linearGradient id="grib" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff3a8" /><stop offset=".55" stopColor="#f6b21a" /><stop offset="1" stopColor="#c97a0a" /></linearGradient></defs>
          <ellipse cx="60" cy="104" rx="46" ry="6" fill="#000" opacity=".35" />
          <rect x="18" y="48" width="84" height="54" rx="8" fill="url(#gbox)" stroke="#5f0f0c" strokeWidth="3" />
          <rect x="12" y="36" width="96" height="18" rx="6" fill="url(#gbox)" stroke="#5f0f0c" strokeWidth="3" />
          <rect x="52" y="36" width="16" height="66" fill="url(#grib)" />
          <path d="M60 36C44 12 22 20 34 34c6 6 18 4 26 2Zm0 0c16-24 38-16 26-2-6 6-18 4-26 2Z" fill="url(#grib)" stroke="#7d5212" strokeWidth="2.5" />
          <path d="M14 38c10-8 24-6 34-2 10-6 24-6 34-2 12-4 22-2 26 2-6 2-20 2-30 0-12 4-26 4-36 0-10 4-22 4-28 2Z" fill="#fff" />
          <g stroke="#fff" strokeWidth="2.4" strokeLinecap="round"><path d="M98 8v14M91 15h14M93 10l10 10M103 10 93 20" /></g>
        </svg>
        <div>
          <h2 className="cp-starter__title"><span className="cp-starter__long">Free starter</span></h2>
          <p className="cp-starter__lead">No coin. No price. Just play.</p>
        </div>
      </div>
      <ul className="cp-tiles">
        {tiles.map((t) => <li key={t.k}><Icon name={t.icon} size={26} /><b>{t.v}</b><span>{t.k}</span></li>)}
      </ul>
      <div className="cp-starter__role">
        <small>How it fights</small>
        <p>{CLASS_BLURB[entry.config.combatClass]}</p>
        <div className="cp-advice">
          <div><h4><Icon name="check" size={16} />Strong at</h4><ul>{advice(st).good.map((t) => <li key={t}>{t}</li>)}</ul></div>
          <div><h4><Icon name="info" size={16} />Watch out for</h4><ul>{advice(st).bad.map((t) => <li key={t}>{t}</li>)}</ul></div>
        </div>
        <p className="cp-tip"><Icon name="cards" size={16} /><span><b>Deck tip:</b> {advice(st).tip}</span></p>
      </div>
      <DeckStatus entry={entry} />
      <div className="cp-trade__ctas">
        <CandyButton tone="green" size="lg" icon="gamepad" onClick={() => play(entry)}>Play {entry.config.name}</CandyButton>
        <CandyLink tone="red" size="lg" icon="rocket" to="/create">Create Character</CandyLink>
      </div>
      <p className="cp-starter__fine">Want a character with its own coin? Design one in the creator. Launched characters fight with exactly the same class stats.</p>
    </Panel>
  );
}

function CombatPanel({ entry }: { entry: RosterEntry }) {
  const st = CLASS_STATS[entry.config.combatClass];
  const ps = readPractice().characters[entry.config.id];
  return (
    <div className="cp-combat">
      <Panel className="cp-card">
        <h2 className="h-panel"><Icon name="swords" size={30} />Combat Stats</h2>
        <div className="stats inset">
          <StatRow tone="hp" icon="heart" label="Health" value={st.hp} />
          <StatRow tone="dmg" icon="sword" label={st.count > 1 ? 'Damage (each)' : 'Damage'} value={st.damage} />
          <StatRow tone="spd" icon="speed" label="Attack Interval" value={<>{st.interval}s</>} />
          <StatRow tone="move" icon="horse" label="Move Speed" value={<>{st.speed}<small>tiles/s</small></>} />
          <StatRow tone="range" icon="bow" label="Range" value={st.range < 1.5 ? 'Melee' : <>{st.range}<small>tiles</small></>} />
          <StatRow tone="spirit" icon="drop" label="Spirit Cost" value={st.cost} />
        </div>
      </Panel>
      <div className="cp-ability inset">
        <span className="ability-ico" aria-hidden="true"><Icon name="star" size={40} /></span>
        <div><span className="cp-ability__k">Special Ability</span><h3>{st.abilityName}</h3><p>{st.abilityText}</p></div>
      </div>
      <div className="cp-practice inset">
        <div className="cp-practice__k">AI practice (this device)</div>
        <StatRow icon="bars" label="Battles Played" value={ps?.battles ? ps.battles : <span className="muted-val" title="No practice battles yet">—</span>} />
        <StatRow icon="trophy" label="Win Rate" value={ps?.battles ? `${((ps.wins / ps.battles) * 100).toFixed(1)}%` : <span className="muted-val" title="No practice battles yet">—</span>} />
      </div>
      <div className="cp-meta inset">
        <StatRow icon="user" label="Created By" value={entry.token ? <span className="cp-creator"><a className="cp-link" href={`https://solscan.io/account/${entry.token.creatorWallet}`} target="_blank" rel="noopener noreferrer">{shortAddr(entry.token.creatorWallet)}</a><button type="button" className="icon-btn icon-btn--sm" aria-label="Copy creator address" onClick={async () => { try { await navigator.clipboard.writeText(entry.token!.creatorWallet); toast('Creator address copied'); } catch { toast('Copy failed. Select the address instead.', 'err'); } }}><Icon name="copy" size={16} /></button></span> : 'Elf Royale'} />
        <StatRow icon="calendar" label="Launched" value={entry.token ? dateShort(entry.token.launchedAt) : 'Built-in'} />
      </div>
    </div>
  );
}

export default function Character() {
  const { id } = useParams();
  const roster = useRosterSafe();
  const entry = findByParam(roster, id);
  useEffect(() => { if (entry) document.title = `${entry.config.name}${entry.token ? ` ($${entry.token.ticker})` : ''} | Elf Royale`; return () => { document.title = 'Elf Royale — The Christmas Gaming Launchpad on Solana'; }; }, [entry]);
  if (!entry) return (
    <SiteShell className="page-char">
      <Panel className="cp-missing">
        <EmptyState icon="search" title="Character not found" action={<CandyLink to="/explore" tone="green" icon="search">Browse characters</CandyLink>}>
          No registered character matches this link. Launched characters appear here once their launch is verified.
        </EmptyState>
      </Panel>
    </SiteShell>
  );
  return (
    <SiteShell className="page-char">
      <div className="cp">
        <Showcase entry={entry} roster={roster} />
        {entry.token ? <TradePanel entry={entry} /> : <StarterPanel entry={entry} />}
        <CombatPanel entry={entry} />
      </div>
    </SiteShell>
  );
}
