import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { SiteShell } from '../ui/shell/SiteShell';
import { GoldTitle, Panel, Pills, EmptyState, CandyLink } from '../ui/components/kit';
import { Icon, CLASS_ICON } from '../ui/components/Icon';
import { ExploreCard } from '../ui/components/ExploreCard';
import { useRosterSafe, useMarketSafe, type MarketData } from '../ui/data/sources';
import { CLASS_LABEL, type CombatClass } from '../sim/config';
import type { RosterEntry } from '../game/characterConfig';
import { trendingScore, TRENDING_RULE } from '../ui/data/trending';
import '../ui/pages.css';

type Tab = 'new' | 'trending' | 'bonded';
function Probe({ mint, onData }: { mint: string; onData: (mint: string, d?: MarketData) => void }) {
  const m = useMarketSafe(mint);
  useEffect(() => { onData(mint, m.status === 'ok' ? m.data : undefined); }, [m.status, m.data, mint, onData]);
  return null;
}

export default function Explore() {
  const roster = useRosterSafe();
  const [params, setParams] = useSearchParams();
  // local state is the source of truth; the URL mirrors it (shareable filters) in one place
  const [tab, setTab] = useState<Tab>(() => (['new', 'trending', 'bonded'].includes(params.get('tab') || '') ? params.get('tab') : 'new') as Tab);
  const [cls, setCls] = useState<CombatClass | 'all'>(() => (params.get('class') || 'all') as CombatClass | 'all');
  const [q, setQ] = useState(params.get('q') || '');
  const [market, setMarket] = useState<Record<string, MarketData | undefined>>({});
  const onData = useCallback((mint: string, d?: MarketData) => setMarket((m) => (m[mint] === d ? m : { ...m, [mint]: d })), []);
  useEffect(() => {
    const t = setTimeout(() => {
      const p = new URLSearchParams();
      if (tab !== 'new') p.set('tab', tab);
      if (cls !== 'all') p.set('class', cls);
      if (q.trim()) p.set('q', q.trim());
      setParams(p, { replace: true });
    }, 250);
    return () => clearTimeout(t);
  }, [tab, cls, q]); // eslint-disable-line react-hooks/exhaustive-deps

  const launched = useMemo(() => roster.filter((r) => !r.starter && r.token), [roster]);
  const starters = useMemo(() => roster.filter((r) => r.starter), [roster]);

  const matches = (r: RosterEntry) => {
    if (cls !== 'all' && r.config.combatClass !== cls) return false;
    const s = q.trim().toLowerCase().replace(/^\$/, '');
    if (!s) return true;
    return r.config.name.toLowerCase().includes(s) || !!r.token?.ticker.toLowerCase().includes(s) || !!r.token?.mint.toLowerCase().includes(s);
  };

  const { list, note } = useMemo(() => {
    if (tab === 'trending') {
      const scored = launched.filter(matches).map((r) => ({ r, s: trendingScore(market[r.token!.mint]) })).filter((x) => x.s !== undefined) as { r: RosterEntry; s: number }[];
      scored.sort((a, b) => b.s - a.s || (Date.parse(b.r.token!.launchedAt) || 0) - (Date.parse(a.r.token!.launchedAt) || 0));
      return { list: scored.map((x) => x.r), note: 'trending' };
    }
    if (tab === 'bonded') return { list: launched.filter((r) => matches(r) && market[r.token!.mint]?.bonded === true), note: 'bonded' };
    const fresh = launched.filter(matches).sort((a, b) => (Date.parse(b.token!.launchedAt) || 0) - (Date.parse(a.token!.launchedAt) || 0));
    return { list: fresh, note: 'new' };
  }, [tab, cls, q, launched, starters, market]); // eslint-disable-line react-hooks/exhaustive-deps

  const classes = Object.keys(CLASS_LABEL) as CombatClass[];
  const roster0 = tab === 'new' ? starters.filter(matches) : [];
  const total = list.length + roster0.length;
  const filtered = !!(q || cls !== 'all');
  return (
    <SiteShell className="page-explore">
      <header className="page-head">
        <GoldTitle>Explore Characters</GoldTitle>
        <p>Discover, trade and battle with community characters.</p>
      </header>
      {launched.map((r) => <Probe key={r.token!.mint} mint={r.token!.mint} onData={onData} />)}
      <Panel className="explore">
        <div className="explore__bar" data-sticky>
          <Pills<Tab> label="Sort characters" value={tab} onChange={setTab} options={[
            { value: 'new', label: 'New Launches', icon: 'rocket' },
            { value: 'trending', label: 'Trending', icon: 'fire', title: TRENDING_RULE },
            { value: 'bonded', label: 'Bonded', icon: 'crown' },
          ]} />
          <span className="explore__div" aria-hidden="true" />
          <label className="field explore__class">
            <span className="sr-only">Combat class</span>
            <Icon name={cls === 'all' ? 'swords' : CLASS_ICON[cls]} size={20} />
            <select className="select" value={cls} onChange={(e) => setCls(e.target.value as CombatClass | 'all')}>
              <option value="all">All Classes</option>
              {classes.map((c) => <option key={c} value={c}>{CLASS_LABEL[c]}</option>)}
            </select>
          </label>
          <label className="field explore__search">
            <span className="sr-only">Search by name, ticker or contract address</span>
            <Icon name="search" size={20} />
            <input className="input" type="search" placeholder="Search…" aria-label="Search by name, ticker or contract address" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" spellCheck={false} />
          </label>
        </div>
        {tab === 'trending' && (
          <p className="explore__rule"><Icon name="info" size={16} /><span><b>How Trending works:</b> 24h trading volume weighted by 24h price change (volume × (1 + change)). Characters without live market data are not ranked.</span></p>
        )}
        {tab === 'new' && launched.length === 0 && !filtered && (
          <div className="explore__first">
            <span className="explore__first-ico" aria-hidden="true"><Icon name="rocket" size={34} /></span>
            <div><h2>No launches yet</h2><p>Be the first: design a character, launch its coin, and it joins the roster for everyone.</p></div>
            <CandyLink to="/create" tone="red" size="lg" icon="rocket">Create Character</CandyLink>
          </div>
        )}
        {list.length > 0 && (
          <>
            {tab === 'new' && <h2 className="explore__label">New Launches</h2>}
            <div className={`explore__grid ${list.length < 3 ? 'is-few' : ''}`}>
              {list.map((r, i) => <ExploreCard key={r.config.id} entry={r} featured={i === 0} />)}
            </div>
          </>
        )}
        {roster0.length > 0 && (
          <>
            <h2 className="explore__label">Starter Roster <span>Free for everyone, no token</span></h2>
            <div className={`explore__grid ${roster0.length < 3 ? 'is-few' : ''}`}>
              {roster0.map((r) => <ExploreCard key={r.config.id} entry={r} />)}
            </div>
          </>
        )}
        {total === 0 && (tab !== 'new' || filtered) && (
          <EmptyState
            icon={filtered ? 'search' : note === 'trending' ? 'fire' : 'crown'}
            title={filtered ? 'No characters match' : note === 'trending' ? 'Nothing trending yet' : 'No bonded characters yet'}
            action={filtered
              ? <button type="button" className="candy candy--navy candy--md" onClick={() => { setQ(''); setCls('all'); }}><span>Clear filters</span></button>
              : <CandyLink to="/create" tone="red" icon="rocket">Create Character</CandyLink>}
          >
            {filtered ? 'Try another name, ticker or contract address, or switch the class filter.'
              : note === 'trending' ? (launched.length ? 'Trending fills in once launched characters have live trading data.' : 'Launch the first character and it can start trending here.')
                : 'A character shows here once its coin completes the pump.fun bonding curve.'}
          </EmptyState>
        )}
        {total > 0 && (
          <div className="explore__end">
            <span>{total} character{total === 1 ? '' : 's'}{filtered ? ' match' : ''} · end of results</span>
            {filtered && <button type="button" className="linkish" onClick={() => { setQ(''); setCls('all'); }}>Clear search</button>}
          </div>
        )}
        {tab !== 'new' && starters.length > 0 && !q && (
          <p className="explore__foot">The {starters.length} free starters are under New Launches.</p>
        )}
      </Panel>
    </SiteShell>
  );
}
