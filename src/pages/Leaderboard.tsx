// Merry Mayhem Leaderboard — approved design (merry-mayhem-frontend/dist/app.js leaderboard()).
// Competitive = GET /api/leaderboard (server-verified matches only). Practice = AI matches recorded on
// this device (src/ui/data/practiceStats.ts), clearly labelled as local and unverified. No sample rows.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { MMShell, MMPage, MMEmpty } from '../ui/mm/MMShell';
import { useRosterSafe } from '../ui/data/sources';
import { readPractice } from '../ui/data/practiceStats';
import { charPath } from '../ui/data/routes';
import type { RosterEntry } from '../game/characterConfig';
import '../ui/mm/deck-play-lb.css';

type Tab = 'players' | 'characters';
type Scope = 'competitive' | 'practice';
interface Row { key: string; name: string; entry?: RosterEntry; matches?: number; wins?: number; winRate?: number }
interface Board { status: 'loading' | 'ok' | 'unavailable' | 'error'; players: Record<string, unknown>[]; characters: Record<string, unknown>[]; minSample: number }
const PRACTICE_MIN = 5;
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

function useBoard(): Board & { retry: () => void } {
  const [n, setN] = useState(0);
  const [b, setB] = useState<Board>({ status: 'loading', players: [], characters: [], minSample: 20 });
  useEffect(() => {
    let dead = false;
    setB((x) => ({ ...x, status: 'loading' }));
    fetch('/api/leaderboard', { cache: 'no-store' }).then(async (r) => {
      if (r.status >= 500) throw new Error('server');
      // no JSON (service not deployed / not reachable from this host) -> honest "awaiting connection"
      if (!r.ok || !(r.headers.get('content-type') || '').includes('json')) { if (!dead) setB((x) => ({ ...x, status: 'unavailable' })); return; }
      const j = await r.json();
      if (dead) return;
      setB({ status: 'ok', players: Array.isArray(j.players) ? j.players : [], characters: Array.isArray(j.characters) ? j.characters : [], minSample: Number(j.minWinRateSample) || 20 });
    }).catch(() => { if (!dead) setB((x) => ({ ...x, status: 'error' })); });
    return () => { dead = true; };
  }, [n]);
  return { ...b, retry: () => setN((v) => v + 1) };
}

const int = (v?: number) => (v === undefined ? '—' : v.toLocaleString('en-US'));
function rate(r: Row, min: number) {
  if (r.winRate === undefined || r.matches === undefined) return <td className="mm-num">—</td>;
  if (r.matches < min) return <td className="mm-num mm-muted" title={`Win rate is shown after ${min} matches`}>{r.matches}/{min}</td>;
  return <td className="mm-num">{((r.winRate <= 1 ? r.winRate * 100 : r.winRate)).toFixed(1)}%</td>;
}

function Table({ rows, tab, min, caption }: { rows: Row[]; tab: Tab; min: number; caption: string }) {
  return (
    <div className="mm-panel mm-table-wrap">
      <table className="mm-table">
        <caption className="sr-only" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>{caption}</caption>
        <thead><tr><th scope="col">Rank</th><th scope="col">Name</th><th scope="col" className="mm-num">Matches</th><th scope="col" className="mm-num">Wins</th><th scope="col" className="mm-num">Win rate</th></tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.key}>
              <td>{i + 1}</td>
              <td>{tab === 'characters' && r.entry ? <Link to={charPath(r.entry)}>{r.name}</Link> : r.name}</td>
              <td className="mm-num">{int(r.matches)}</td>
              <td className="mm-num">{int(r.wins)}</td>
              {rate(r, min)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function Leaderboard() {
  const roster = useRosterSafe();
  const byId = useMemo(() => new Map(roster.map((r) => [r.config.id, r])), [roster]);
  const board = useBoard();
  const practice = useMemo(() => readPractice(), []);
  const [tab, setTab] = useState<Tab>('players');
  const [scope, setScope] = useState<Scope>('competitive');

  const rows: Row[] = useMemo(() => {
    const byMost = (a: Row, b: Row) => (b.wins ?? 0) - (a.wins ?? 0) || (b.matches ?? 0) - (a.matches ?? 0);
    const charName = (id: string) => byId.get(id)?.config.name ?? 'Unavailable character';
    if (scope === 'practice') {
      if (tab === 'players') return practice.matches ? [{ key: 'me', name: 'You (this device)', matches: practice.matches, wins: practice.wins, winRate: practice.wins / practice.matches }] : [];
      return Object.entries(practice.characters).map(([id, c]) => ({ key: id, name: charName(id), entry: byId.get(id), matches: c.battles, wins: c.wins, winRate: c.battles ? c.wins / c.battles : undefined })).sort(byMost).slice(0, 50);
    }
    if (board.status !== 'ok') return [];
    if (tab === 'players') return board.players.filter((p) => p && typeof p === 'object').map((p, i) => {
      const matches = num(p.matches); const wins = num(p.victories) ?? num(p.wins);
      return { key: String(p.wallet ?? p.name ?? i), name: String(p.name ?? 'Player').slice(0, 40), matches, wins, winRate: num(p.winRate) ?? (matches && wins !== undefined ? wins / matches : undefined) };
    }).sort(byMost).slice(0, 50);
    return board.characters.filter((c) => c && typeof c === 'object').map((c, i) => {
      const id = String(c.id ?? ''); const matches = num(c.battles) ?? num(c.matches); const wins = num(c.wins);
      return { key: id || String(i), name: charName(id), entry: byId.get(id), matches, wins, winRate: num(c.winRate) ?? (matches && wins !== undefined ? wins / matches : undefined) };
    }).sort((a, b) => (b.matches ?? 0) - (a.matches ?? 0)).slice(0, 50);
  }, [scope, tab, board, practice, byId]);

  const min = scope === 'practice' ? PRACTICE_MIN : board.minSample;
  const playLink = <Link className="mm-btn mm-btn-primary" to="/play">Play a match</Link>;
  let body;
  if (scope === 'practice') {
    body = rows.length
      ? <Table rows={rows} tab={tab} min={min} caption={`Practice ${tab} on this device`} />
      : <MMEmpty title="No practice battles yet" text={tab === 'players' ? 'Your record against the AI appears here after your first battle on this device.' : 'Battle the AI and each character in your deck starts building a record here.'}>{playLink}</MMEmpty>;
  } else if (board.status === 'loading') {
    body = <div className="mm-panel mm-lb-loading" aria-busy="true" aria-label="Loading rankings">{[1, 2, 3].map((k) => <div key={k} className="mm-skeleton" style={{ height: 28 }} />)}</div>;
  } else if (board.status === 'error') {
    body = <div role="alert"><MMEmpty title="Rankings didn't load" text="The match-results service did not respond. Check your connection and try again. No fictional players or rankings are shown."><button type="button" className="mm-btn mm-btn-primary" onClick={board.retry}>Retry</button></MMEmpty></div>;
  } else if (board.status === 'unavailable') {
    body = <MMEmpty title="Rankings awaiting connection" text="The live match-results service is not reachable here yet. No fictional players or rankings are shown.">{playLink}</MMEmpty>;
  } else if (!rows.length) {
    body = <MMEmpty title="No verified results yet" text="Verified competitive matches will appear here once online battles are recorded. Practice matches against the AI are never ranked.">{playLink}</MMEmpty>;
  } else body = <Table rows={rows} tab={tab} min={min} caption={`Verified competitive ${tab}`} />;

  return (
    <MMShell title="Leaderboard">
      <MMPage title="Leaderboard" desc="Player and character rankings based on verified gameplay results.">
        <div className="mm-toolbar">
          <div className="mm-tabs" role="tablist" aria-label="Ranking">
            {(['players', 'characters'] as Tab[]).map((t) => (
              <button key={t} type="button" role="tab" aria-selected={tab === t} className={`mm-tab${tab === t ? ' mm-active' : ''}`} onClick={() => setTab(t)}>{t === 'players' ? 'Players' : 'Characters'}</button>
            ))}
          </div>
          <div className="mm-tabs mm-lb-scope" role="tablist" aria-label="Results">
            <button type="button" role="tab" aria-selected={scope === 'competitive'} className={`mm-tab${scope === 'competitive' ? ' mm-active' : ''}`} onClick={() => setScope('competitive')} title="Server-verified online matches">Verified</button>
            <button type="button" role="tab" aria-selected={scope === 'practice'} className={`mm-tab${scope === 'practice' ? ' mm-active' : ''}`} onClick={() => setScope('practice')} title="AI practice on this device">Practice (this device)</button>
          </div>
        </div>
        {scope === 'practice' && <p className="mm-notice mm-lb-note">Practice results against the AI are recorded on this device only. They are unverified and never count toward rankings.</p>}
        {body}
        {(scope === 'practice' ? rows.length > 0 : board.status === 'ok' && rows.length > 0) && <p className="mm-notice">Win rate is shown only after {min} matches, so one lucky win can't top the table. Token price, market cap and volume never affect rankings.</p>}
      </MMPage>
    </MMShell>
  );
}
