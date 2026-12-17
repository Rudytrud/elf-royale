// Merry Mayhem Explore — approved design (merry-mayhem-frontend/dist/app.js explore()/exploreResults()),
// wired to the live roster (starters + verified launched characters) and live market data for the
// New / Trending / Bonded token filters. Nothing is invented: launched = verified registry entries only.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { MMShell, MMPage, MMEmpty } from '../ui/mm/MMShell';
import { MMGrid } from '../ui/mm/parts';
import { mmChar, sortMM, CLASS_LABEL, type MMChar } from '../ui/mm/roster';
import { useRosterSafe, useMarketSafe, type MarketData } from '../ui/data/sources';
import { useRosterStatus } from '../data/roster';
import { trendingScore, TRENDING_RULE } from '../ui/data/trending';
import '../ui/mm/explore-character.css';

type Tab = 'all' | 'starter' | 'launched';
type Sort = 'new' | 'trending' | 'bonded';
const TABS: [Tab, string][] = [['all', 'All characters'], ['starter', 'Starter roster'], ['launched', 'Launched tokens']];
const SORTS: [Sort, string][] = [['new', 'Newest launches'], ['trending', 'Trending (24h)'], ['bonded', 'Bonded only']];

/** one market subscription per launched coin (only while a market-based filter is active) */
function Probe({ mint, onData }: { mint: string; onData: (mint: string, d?: MarketData) => void }) {
  const m = useMarketSafe(mint);
  useEffect(() => { onData(mint, m.status === 'ok' ? m.data : undefined); }, [m.status, m.data, mint, onData]);
  return null;
}

function readTab(p: URLSearchParams): Tab {
  const t = p.get('tab') || '';
  if (t === 'starter' || t === 'launched') return t;
  if (t === 'trending' || t === 'bonded') return 'launched'; // links from the previous Explore page
  return 'all';
}
function readSort(p: URLSearchParams): Sort {
  const s = p.get('sort') || p.get('tab') || '';
  return s === 'trending' || s === 'bonded' ? s : 'new';
}

export default function Explore() {
  const roster = useRosterSafe();
  const status = useRosterStatus();
  const [params, setParams] = useSearchParams();
  // local state is the source of truth; the URL mirrors it (shareable filters)
  const [tab, setTab] = useState<Tab>(() => readTab(params));
  const [sort, setSort] = useState<Sort>(() => readSort(params));
  const [cls, setCls] = useState<string>(() => { const c = params.get('class') || 'all'; return c in CLASS_LABEL ? c : 'all'; });
  const [q, setQ] = useState(params.get('q') || '');
  const [market, setMarket] = useState<Record<string, MarketData | undefined>>({});
  const onData = useCallback((mint: string, d?: MarketData) => setMarket((m) => (m[mint] === d ? m : { ...m, [mint]: d })), []);
  useEffect(() => {
    const t = setTimeout(() => {
      const p = new URLSearchParams();
      if (tab !== 'all') p.set('tab', tab);
      if (sort !== 'new') p.set('sort', sort);
      if (cls !== 'all') p.set('class', cls);
      if (q.trim()) p.set('q', q.trim());
      setParams(p, { replace: true });
    }, 250);
    return () => clearTimeout(t);
  }, [tab, sort, cls, q]); // eslint-disable-line react-hooks/exhaustive-deps

  const starters = useMemo(() => sortMM(roster.filter((r) => r.starter).map(mmChar)), [roster]);
  const launched = useMemo(() => roster.filter((r) => !r.starter && !!r.token?.mint).map(mmChar), [roster]);
  // class options: approved order (starter roster), then any class only launched characters use
  const classes = useMemo(() => {
    const seen: string[] = [];
    for (const c of [...starters, ...launched]) { const k = c.entry.config.combatClass; if (!seen.includes(k)) seen.push(k); }
    return seen;
  }, [starters, launched]);

  const needsMarket = sort !== 'new' && tab !== 'starter';
  const search = q.trim().toLowerCase().replace(/^\$/, '');
  const matches = (c: MMChar) => (cls === 'all' || c.entry.config.combatClass === cls)
    && (!search || [c.name, c.role, c.entry.token?.ticker, c.entry.token?.mint].some((s) => String(s || '').toLowerCase().includes(search)));

  const list = useMemo(() => {
    const ts = (c: MMChar) => Date.parse(c.entry.token?.launchedAt || '') || 0;
    let l = launched.filter(matches);
    if (sort === 'trending') {
      l = l.map((c) => ({ c, s: trendingScore(market[c.entry.token!.mint]) })).filter((x) => x.s !== undefined)
        .sort((a, b) => b.s! - a.s! || ts(b.c) - ts(a.c)).map((x) => x.c);
    } else if (sort === 'bonded') {
      l = l.filter((c) => market[c.entry.token!.mint]?.bonded === true).sort((a, b) => ts(b) - ts(a));
    } else l = [...l].sort((a, b) => ts(b) - ts(a));
    if (tab === 'launched') return l;
    const s = starters.filter(matches);
    if (tab === 'starter') return s;
    return sort === 'new' ? [...s, ...l] : l; // market filters only apply to tokens
  }, [tab, sort, cls, search, starters, launched, market]); // eslint-disable-line react-hooks/exhaustive-deps

  const filtered = !!search || cls !== 'all';
  const clear = () => { setQ(''); setCls('all'); setTab('all'); setSort('new'); };
  const clearBtn = <button type="button" className="mm-btn mm-btn-outline" onClick={clear}>Clear filters</button>;

  let emptyState = null;
  if (!list.length) {
    if (tab !== 'starter' && status.loading && !launched.length && !(filtered && tab === 'all')) emptyState = <div className="mm-xc-loading" role="status" aria-live="polite"><span className="mm-skeleton" aria-hidden="true" /><p>Loading verified launches…</p></div>;
    else if (tab !== 'starter' && status.error && !launched.length && !(filtered && tab === 'all')) emptyState = <MMEmpty title="Live registry unavailable" text="Verified launches could not be loaded right now. Starter characters are still available, and launches appear here once the registry responds.">{clearBtn}</MMEmpty>;
    else if (filtered) emptyState = <MMEmpty title="No matching characters" text="Try a different search or class.">{clearBtn}</MMEmpty>;
    else if (sort === 'trending') emptyState = <MMEmpty title="Nothing trending yet" text={launched.length ? 'Trending fills in once launched characters have live trading data.' : 'Launch the first character and it can start trending here.'}>{clearBtn}</MMEmpty>;
    else if (sort === 'bonded') emptyState = <MMEmpty title="No bonded characters yet" text="A character shows here once its coin completes the pump.fun bonding curve.">{clearBtn}</MMEmpty>;
    else emptyState = <MMEmpty title="No launched tokens yet" text="Verified launches join this collection automatically and are free for everyone to play."><Link className="mm-btn mm-btn-primary" to="/create">Create character</Link></MMEmpty>;
  }

  return (
    <MMShell title="Explore characters">
      {needsMarket && launched.map((c) => <Probe key={c.entry.token!.mint} mint={c.entry.token!.mint} onData={onData} />)}
      <MMPage title="Explore characters" desc="Discover the champions of the winter kingdom and build your own battle lineup.">
        <div className="mm-toolbar">
          <div className="mm-tabs" role="group" aria-label="Character filter">
            {TABS.map(([v, label]) => (
              <button key={v} type="button" className={`mm-tab${tab === v ? ' mm-active' : ''}`} aria-pressed={tab === v} onClick={() => setTab(v)}>{label}</button>
            ))}
          </div>
          <input className="mm-search" type="search" placeholder="Search characters..." aria-label="Search characters by name, class, ticker or contract address"
            value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" spellCheck={false} />
          <select aria-label="Combat class" value={cls} onChange={(e) => setCls(e.target.value)}>
            <option value="all">All classes</option>
            {classes.map((c) => <option key={c} value={c}>{CLASS_LABEL[c] ?? c}</option>)}
          </select>
          {tab !== 'starter' && launched.length > 0 && (
            <select aria-label="Token filter" value={sort} onChange={(e) => setSort(e.target.value as Sort)} title={sort === 'trending' ? TRENDING_RULE : undefined}>
              {SORTS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
            </select>
          )}
        </div>
        {status.error && launched.length > 0 && tab !== 'starter' && <p className="mm-status-note" role="status">Showing the last verified launches; the live registry did not respond just now.</p>}
        {needsMarket && sort === 'trending' && <p className="mm-status-note">How Trending works: 24h trading volume weighted by 24h price change. Characters without live market data are not ranked.</p>}
        <div aria-live="polite">
          {list.length ? <MMGrid list={list} /> : emptyState}
          {list.length > 0 && filtered && <p className="mm-notice">{list.length} character{list.length === 1 ? '' : 's'} match · <button type="button" className="mm-xc-linkbtn" onClick={() => { setQ(''); setCls('all'); }}>Clear search</button></p>}
        </div>
      </MMPage>
    </MMShell>
  );
}
