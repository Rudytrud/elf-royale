// Merry Mayhem character profile — approved design (merry-mayhem-frontend/dist/app.js details()/market()),
// wired to the live roster, the real deck store, live market data + real candles (PriceChart) and the
// interactive 3D CharacterViewer (WebGL) with the approved artwork as fallback.
import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { MMShell, MMPage } from '../ui/mm/MMShell';
import { MMPortrait } from '../ui/mm/parts';
import { mmChar, type MMChar } from '../ui/mm/roster';
import { toast } from '../ui/components/Toast';
import { useRosterSafe, useMarketSafe, type Candle } from '../ui/data/sources';
import { useRosterStatus } from '../data/roster';
import { findByParam, charPath } from '../ui/data/routes';
import { usd, pct, shortAddr, dateShort, pumpUrl, dexUrl } from '../ui/data/format';
import { readPractice } from '../ui/data/practiceStats';
import { useDecks, DECK_SIZE, HAND_SIZE } from '../ui/data/decks';
import { usePlayWith } from '../ui/components/ExploreCard';
import { webglAvailable } from '../ui/three/webgl';
import { CLASS_STATS } from '../sim/config';
import type { RosterEntry } from '../game/characterConfig';
import '../ui/mm/explore-character.css';

const CharacterViewer = lazy(() => import('../ui/three/CharacterViewer'));
const PriceChart = lazy(() => import('../ui/components/PriceChart'));
type TF = '1H' | '4H' | '1D' | '7D';

/** only http(s) links leave the site; anything else (javascript:, data:, garbage) is dropped */
function safeUrl(v: unknown): string {
  if (typeof v !== 'string' || !v) return '';
  try { const u = new URL(v, window.location.href); return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : ''; } catch { return ''; }
}

async function copyText(text: string, label: string) {
  try { await navigator.clipboard.writeText(text); toast(`${label} copied`); } catch { toast('Copy unavailable — select the address manually.', 'err'); }
}

function Viewer({ c }: { c: MMChar }) {
  const [gl, setGl] = useState<boolean | null>(null);
  useEffect(() => setGl(webglAvailable()), []);
  const cost = Number.isFinite(c.cost) ? <span className="mm-cost" title="Spirit cost">{c.cost}</span> : null;
  return (
    <>
      {gl === true ? (
        <div className="mm-viewer">
          {cost}
          <Suspense fallback={<div className="mm-viewer-loading">Summoning character…</div>}>
            <CharacterViewer config={c.entry.config} onFail={() => setGl(false)} />
          </Suspense>
          {/* approved artwork until the 3D model has loaded (hidden by CSS once .viewer3d.is-loaded) */}
          {c.art && <img className="mm-viewer-art" src={c.art} alt="" aria-hidden="true" />}
        </div>
      ) : gl === false ? <MMPortrait c={c} className="mm-detail-portrait" eager /> : <div className="mm-viewer" aria-hidden="true">{cost}</div>}
      <p className="mm-notice">{gl === false
        ? 'Character artwork. The interactive 3D model needs WebGL, which is not available in this browser.'
        : 'Interactive 3D model — drag (or use the arrow keys) to rotate.'}</p>
    </>
  );
}

function DeckActions({ entry }: { entry: RosterEntry }) {
  const deck = useDecks((s) => s.decks.find((d) => d.id === s.activeId) ?? s.decks[0]);
  const save = useDecks((s) => s.save);
  const play = usePlayWith();
  const id = entry.config.id;
  const slot = deck ? deck.cards.indexOf(id) : -1;
  const onDeck = slot >= 0;
  const free = deck ? deck.cards.slice(0, DECK_SIZE).indexOf(null) : -1;
  const full = !onDeck && free < 0;
  const add = () => {
    if (!deck || onDeck || free < 0) return;
    const cards = [...deck.cards]; cards[free] = id;
    save({ ...deck, cards });
    toast(`${entry.config.name} added to ${deck.name}`);
  };
  return (
    <>
      <div className="mm-inline">
        <button type="button" className="mm-btn mm-btn-primary" onClick={add} disabled={onDeck || full}>{onDeck ? 'Added to deck' : full ? 'Deck full' : 'Add to deck'}</button>
        <Link className="mm-btn mm-btn-outline" to="/decks">Manage deck</Link>
        <button type="button" className="mm-btn mm-btn-outline" onClick={() => play(entry)}>Play with {entry.config.name}</button>
      </div>
      {deck && <p className="mm-notice" aria-live="polite">{onDeck
        ? <>In <b className="mm-xc-em">{deck.name}</b>, slot {slot + 1}{slot < HAND_SIZE ? ' (opening hand)' : ''}.</>
        : full ? <><b className="mm-xc-em">{deck.name}</b> already has {DECK_SIZE} characters. Remove one in Manage deck to make room.</>
          : <>Adds to the next free slot in <b className="mm-xc-em">{deck.name}</b>.</>}</p>}
    </>
  );
}

function TokenInfo({ entry }: { entry: RosterEntry }) {
  const t = entry.token!;
  const m = useMarketSafe(t.mint);
  const [tf, setTf] = useState<TF>('1D');
  const d = m.data;
  const loading = m.status === 'loading';
  const candles: Candle[] | undefined = !d?.candles ? undefined : Array.isArray(d.candles) ? (tf === '1D' ? d.candles : undefined) : d.candles[tf];
  const val = (s: string) => (loading ? <span className="mm-skeleton mm-xc-sk" aria-label="Loading" /> : s);
  const metrics: [string, string][] = [
    ['Price', usd(d?.priceUsd, { compact: false })], ['Market cap', usd(d?.marketCapUsd)],
    ['Liquidity', usd(d?.liquidityUsd)], ['24h volume', usd(d?.volume24hUsd)],
  ];
  const prog = d?.bonded ? 100 : d?.bondingProgress;
  const trade = safeUrl(d?.pumpUrl) || pumpUrl(t.mint);
  const dex = safeUrl(d?.dexUrl) || dexUrl(t.mint);
  const creator = typeof t.creatorWallet === 'string' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(t.creatorWallet) ? t.creatorWallet : '';
  return (
    <>
      <p>Contract address</p>
      <p className="mm-xc-mint">{t.mint}</p>
      <button type="button" className="mm-btn mm-btn-outline mm-btn-small" onClick={() => copyText(t.mint, 'Contract address')}>Copy address</button>
      <div className="mm-market-grid" aria-busy={loading}>
        {metrics.map(([k, v]) => <div key={k} className="mm-stat"><span>{k}</span><strong>{val(v)}</strong></div>)}
      </div>
      {!loading && <p className="mm-notice">{d?.bonded ? 'Bonded' : prog !== undefined ? `Bonding progress: ${prog.toFixed(1)}%` : 'Bonding progress unavailable'}
        {d?.change24h !== undefined && <> · 24h change: {pct(d.change24h)}</>}</p>}
      {prog !== undefined && <div className="mm-progress" role="progressbar" aria-label="Bonding progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(prog)}><div style={{ width: `${prog}%` }} /></div>}
      <div className="mm-chart">
        <div className="mm-xc-charthead">
          <span>Price chart</span>
          <div className="mm-tabs" role="group" aria-label="Chart timeframe">
            {(['1H', '4H', '1D', '7D'] as TF[]).map((v) => <button key={v} type="button" className={`mm-tab${tf === v ? ' mm-active' : ''}`} aria-pressed={tf === v} onClick={() => setTf(v)}>{v}</button>)}
          </div>
        </div>
        <div className="mm-xc-chartbody">
          {loading ? <div className="mm-skeleton mm-xc-chartsk" aria-label="Loading chart" />
            : candles && candles.length ? <Suspense fallback={<div className="mm-skeleton mm-xc-chartsk" />}><PriceChart candles={candles} lastPrice={d?.priceUsd} /></Suspense>
              : <p className="mm-xc-chartna">No {tf} candles from a verified source yet. The chart appears when real trade data is available.</p>}
        </div>
      </div>
      <div className="mm-inline mm-xc-trade">
        <a className="mm-btn mm-btn-green" href={trade} target="_blank" rel="noopener noreferrer">Trade ${t.ticker}</a>
        <a className="mm-btn mm-btn-outline" href={dex} target="_blank" rel="noopener noreferrer">View on DEX</a>
      </div>
      <p className="mm-notice">
        {m.status === 'unavailable' && <>{m.reason ?? 'Market data unavailable right now.'} </>}
        Unavailable figures are not estimated.
        {creator && <> Created by <a className="mm-xc-link" href={`https://solscan.io/account/${encodeURIComponent(creator)}`} target="_blank" rel="noopener noreferrer">{shortAddr(creator)}</a>
          <button type="button" className="mm-xc-linkbtn" onClick={() => copyText(creator, 'Creator address')} aria-label="Copy creator address">(copy)</button></>}
        {t.launchedAt && dateShort(t.launchedAt) !== '—' && <> · Launched {dateShort(t.launchedAt)}</>}
      </p>
    </>
  );
}

function Profile({ entry, roster }: { entry: RosterEntry; roster: RosterEntry[] }) {
  const nav = useNavigate();
  const c = mmChar(entry);
  const st = CLASS_STATS[entry.config.combatClass];
  const ps = readPractice().characters[entry.config.id];
  const idx = roster.findIndex((r) => r.config.id === entry.config.id);
  const go = (dir: number) => nav(charPath(roster[(idx + dir + roster.length) % roster.length]));
  const combat: [string, string][] = [
    ['Health', String(st.hp)], [st.count > 1 ? 'Damage (each)' : 'Damage', String(st.damage)],
    ['Attack interval', `${st.interval}s`], ['Move speed', `${st.speed} tiles/s`],
    ['Range', st.range < 1.5 ? 'Melee' : `${st.range} tiles`], ['Units per card', String(st.count)],
  ];
  return (
    <div className="mm-page"><div className="mm-wrap">
      <div className="mm-xc-top">
        <Link className="mm-back" to="/explore">‹ All characters</Link>
        {roster.length > 1 && <div className="mm-xc-pager" role="group" aria-label="Switch character">
          <button type="button" className="mm-btn mm-btn-outline mm-btn-small" aria-label="Previous character" onClick={() => go(-1)}>‹</button>
          <button type="button" className="mm-btn mm-btn-outline mm-btn-small" aria-label="Next character" onClick={() => go(1)}>›</button>
        </div>}
      </div>
      <div className="mm-details">
        <div className="mm-panel mm-xc-portrait-panel"><Viewer c={c} /></div>
        <div className="mm-panel">
          <span className="mm-role">{c.role}{entry.token && <span className="mm-muted"> · ${entry.token.ticker}</span>}</span>
          <h1 className="mm-detail-title">{c.name}</h1>
          <p>{c.desc}</p>
          <div className="mm-stats">
            <div className="mm-stat"><span>Spirit cost</span><strong>{Number.isFinite(c.cost) ? c.cost : '—'}</strong></div>
            <div className="mm-stat"><span>Combat class</span><strong>{c.role}</strong></div>
          </div>
          <h3 className="mm-subhead">Ability</h3>
          <p><b className="mm-xc-em">{c.abilityName}.</b> {c.abilityText}</p>
          <details className="mm-xc-more">
            <summary>Combat stats</summary>
            <div className="mm-market-grid">
              {combat.map(([k, v]) => <div key={k} className="mm-stat"><span>{k}</span><strong>{v}</strong></div>)}
            </div>
            <p className="mm-notice">AI practice on this device: {ps?.battles ? `${ps.battles} battle${ps.battles === 1 ? '' : 's'}, ${((ps.wins / ps.battles) * 100).toFixed(1)}% wins` : 'no battles yet'}.</p>
          </details>
          <hr className="mm-divider" />
          <DeckActions entry={entry} />
          <hr className="mm-divider" />
          <h3 className="mm-subhead">Token information</h3>
          {entry.token ? <TokenInfo entry={entry} />
            : <p>This is a starter character, not a verified token listing. Live market information will be shown for connected launches.</p>}
        </div>
      </div>
    </div></div>
  );
}

export default function Character() {
  const { id } = useParams();
  const roster = useRosterSafe();
  const status = useRosterStatus();
  const entry = findByParam(roster, id);
  if (!entry) {
    const pending = status.loading;
    return (
      <MMShell title={pending ? 'Character' : 'Character not found'}>
        <MMPage title={pending ? 'Loading character…' : 'Character not found'}
          desc={pending ? 'Checking the verified character registry.' : 'This character is not in the current registry. Launched characters appear here once their launch is verified.'}>
          {pending ? <div className="mm-skeleton mm-xc-chartsk" role="status" aria-label="Loading character" /> : <Link className="mm-btn mm-btn-outline" to="/explore">Browse characters</Link>}
        </MMPage>
      </MMShell>
    );
  }
  return (
    <MMShell title={`${entry.config.name}${entry.token ? ` ($${entry.token.ticker})` : ''}`}>
      <Profile entry={entry} roster={roster} />
    </MMShell>
  );
}
