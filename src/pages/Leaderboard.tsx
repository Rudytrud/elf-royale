import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { SiteShell } from '../ui/shell/SiteShell';
import { GoldTitle, Panel, Pills, EmptyState, CandyLink, Skeleton } from '../ui/components/kit';
import { Icon } from '../ui/components/Icon';
import { Portrait } from '../ui/components/Portrait';
import { ScrollRow } from '../ui/components/ScrollRow';
import { useRosterSafe } from '../ui/data/sources';
import { readPractice } from '../ui/data/practiceStats';
import { charPath } from '../ui/data/routes';
import type { RosterEntry } from '../game/characterConfig';
import '../ui/pages.css';

type Scope = 'online' | 'practice';
type PSort = 'victories' | 'winRate' | 'points' | 'streak';
type CSort = 'battles' | 'winRate' | 'deploy' | 'players';
interface PlayerRow { name: string; wallet?: string; matches: number; victories: number; defeats?: number; winRate?: number; points?: number; streak?: number; bestStreak?: number }
interface CharRow { id: string; battles: number; winRate?: number; deployFreq?: number; players?: number; deployments?: number }
interface Board { status: 'loading' | 'ok' | 'error'; players: PlayerRow[]; characters: CharRow[]; minSample: number; retry: () => void }
const PRACTICE_MIN = 5;

function useBoard(): Board {
  const [n, setN] = useState(0);
  const [b, setB] = useState<Omit<Board, 'retry'>>({ status: 'loading', players: [], characters: [], minSample: 20 });
  useEffect(() => {
    let dead = false;
    setB((x) => ({ ...x, status: 'loading' }));
    fetch('/api/leaderboard').then(async (r) => {
      if (r.status >= 500) throw new Error('server');
      // No JSON (rankings service not deployed yet) = pre-launch, not an error.
      if (!r.ok || !(r.headers.get('content-type') || '').includes('json')) { if (!dead) setB((x) => ({ ...x, status: 'ok' })); return; }
      const j = await r.json();
      if (!dead) setB({ status: 'ok', players: Array.isArray(j.players) ? j.players : [], characters: Array.isArray(j.characters) ? j.characters : [], minSample: Number(j.minWinRateSample) || 20 });
    }).catch(() => { if (!dead) setB((x) => ({ ...x, status: 'error' })); });
    return () => { dead = true; };
  }, [n]);
  return { ...b, retry: () => setN((v) => v + 1) };
}

function OnlineEmpty({ board, icon }: { board: Board; icon: string }) {
  if (board.status === 'error') return (
    <div className="lb-err" role="alert">
      <span className="lb-err__badge"><Icon name="info" size={26} /></span>
      <h3>Rankings didn't load</h3>
      <p>Check your connection and try again.</p>
      <button type="button" className="candy candy--gold candy--sm" onClick={board.retry}><Icon name="reset" size={16} /><span>Retry</span></button>
    </div>
  );
  return <EmptyState icon={icon} title="Rankings open with online battles" action={<CandyLink to="/play" tone="green" size="md" icon="gamepad">Practice vs AI</CandyLink>}>Only server-verified matches count.</EmptyState>;
}

function Medal({ n }: { n: number }) {
  if (n > 3) return <span className="lb-rank">{n}</span>;
  const tone = ['gold', 'silver', 'bronze'][n - 1];
  return (
    <span className={`lb-medal lb-medal--${tone}`} aria-label={`Rank ${n}`}>
      <svg viewBox="0 0 40 40" aria-hidden="true"><path className="lb-medal__laurel" d="M8 30c-4-5-4-13 1-19M32 30c4-5 4-13-1-19M6 22l4 1M5 16l4 2M34 22l-4 1M35 16l-4 2" /><circle cx="20" cy="19" r="11" /></svg>
      <b>{n}</b>
    </span>
  );
}

const pctTxt = (v?: number) => (v === undefined || !Number.isFinite(v) ? '—' : `${(v <= 1 ? v * 100 : v).toFixed(1)}%`);
const intTxt = (v?: number) => (v === undefined || !Number.isFinite(v) ? '—' : v.toLocaleString('en-US'));

function GhostRows({ cols }: { cols: number }) {
  return <>{[1, 2, 3, 4].map((n) => <tr key={n} className="lb-ghost" aria-hidden="true"><td><Medal n={n} /></td>{Array.from({ length: cols - 1 }, (_, i) => <td key={i}><span className="lb-dash" /></td>)}</tr>)}</>;
}

function PlayerPanel({ scope, board, hero }: { scope: Scope; board: Board; hero?: RosterEntry }) {
  const [sort, setSort] = useState<PSort>('victories');
  const practice = useMemo(() => readPractice(), []);
  const rows: PlayerRow[] = useMemo(() => {
    if (scope === 'practice') return practice.matches ? [{ name: 'You (this device)', matches: practice.matches, victories: practice.wins, defeats: practice.losses, winRate: practice.wins / practice.matches, streak: practice.currentStreak, bestStreak: practice.bestStreak }] : [];
    const key = { victories: 'victories', winRate: 'winRate', points: 'points', streak: 'streak' }[sort] as keyof PlayerRow;
    const eligible = sort === 'winRate' ? board.players.filter((p) => p.matches >= board.minSample) : board.players;
    return [...eligible].sort((a, b) => (Number(b[key]) || 0) - (Number(a[key]) || 0)).slice(0, 50);
  }, [scope, sort, board, practice]);
  const empty = scope === 'online' ? board.status !== 'loading' && rows.length === 0 : rows.length === 0;
  return (
    <Panel className="lb-panel">
      <header className="lb-panel__head">
        <Icon name="trophy" size={64} className="lb-panel__icon" />
        <div><h2 className="lb-panel__title">{scope === 'online' ? 'Player Rankings' : 'Your Practice Record'}</h2><p>{scope === 'online' ? 'Top competitors in Elf Royale' : 'Battles against the AI on this device'}</p></div>
        {hero && <div className="lb-panel__art" aria-hidden="true"><Portrait entry={hero} size={256} className="portrait--bare" /></div>}
      </header>
      {scope === 'online' && (
        <ScrollRow className="lb-pills-row"><Pills<PSort> size="sm" className="pills--gold lb-pills" label="Sort players" value={sort} onChange={setSort} options={[
          { value: 'victories', label: 'Total Victories' }, { value: 'winRate', label: 'Win Rate', title: `Players with at least ${board.minSample} matches` }, { value: 'points', label: 'Ranking Points' }, { value: 'streak', label: 'Winning Streak' }]} /></ScrollRow>
      )}
      <div className="lb-table-wrap inset">
        <table className="lb-table">
          <thead><tr><th scope="col">#</th><th scope="col">Player</th><th scope="col">{scope === 'online' ? 'Victories' : 'Wins'}</th><th scope="col">Win Rate</th><th scope="col">{scope === 'online' ? 'Points' : 'Matches'}</th><th scope="col">Streak</th></tr></thead>
          <tbody>
            {board.status === 'loading' && scope === 'online' ? [1, 2, 3].map((n) => <tr key={n}><td colSpan={6}><Skeleton h={28} /></td></tr>)
              : empty ? <GhostRows cols={6} />
                : rows.map((p, i) => (
                  <tr key={p.wallet ?? p.name}>
                    <td data-label="#"><Medal n={i + 1} /></td>
                    <td data-label="Player" className="lb-who"><span className="lb-avatar"><Icon name="user" size={22} /></span><span className="lb-name">{p.name}</span></td>
                    <td data-label={scope === 'online' ? 'Victories' : 'Wins'} className="num">{intTxt(p.victories)}</td>
                    <td data-label="Win Rate" className="num">{pctTxt(p.winRate)}</td>
                    <td data-label={scope === 'online' ? 'Points' : 'Matches'} className="num">{intTxt(scope === 'online' ? p.points : p.matches)}</td>
                    <td data-label="Streak"><span className="lb-flame"><Icon name="fire" size={16} />{intTxt(p.streak)}</span></td>
                  </tr>
                ))}
          </tbody>
        </table>
        {empty && (
          <div className="lb-empty">
            {scope === 'online'
              ? <OnlineEmpty board={board} icon="trophy" />
              : <EmptyState icon="gamepad" title="No practice battles yet" action={<CandyLink to="/play" tone="green" icon="gamepad" size="md">Play vs AI</CandyLink>}>Your record against the AI appears here after your first battle on this device.</EmptyState>}
          </div>
        )}
      </div>
      {scope === 'practice' && rows[0] && <p className="lb-note">Best streak: {rows[0].bestStreak}. Practice stats stay on this device and never affect public rankings.</p>}
    </Panel>
  );
}

function CharPanel({ scope, board, roster, art }: { scope: Scope; board: Board; roster: RosterEntry[]; art: RosterEntry[] }) {
  const [sort, setSort] = useState<CSort>('battles');
  const byId = useMemo(() => new Map(roster.map((r) => [r.config.id, r])), [roster]);
  const practice = useMemo(() => readPractice(), []);
  const min = scope === 'online' ? board.minSample : PRACTICE_MIN;
  const rows: CharRow[] = useMemo(() => {
    const src: CharRow[] = scope === 'online' ? board.characters
      : Object.entries(practice.characters).map(([id, c]) => ({ id, battles: c.battles, winRate: c.battles ? c.wins / c.battles : undefined, deployments: c.deployments, deployFreq: practice.matches ? c.battles / practice.matches : undefined }));
    const eligible = sort === 'winRate' ? src.filter((c) => c.battles >= min) : src;
    const key: keyof CharRow = sort === 'battles' ? 'battles' : sort === 'winRate' ? 'winRate' : sort === 'deploy' ? 'deployFreq' : scope === 'online' ? 'players' : 'deployments';
    return [...eligible].sort((a, b) => (Number(b[key]) || 0) - (Number(a[key]) || 0)).slice(0, 50);
  }, [scope, sort, board, practice, min]);
  const empty = scope === 'online' ? board.status !== 'loading' && rows.length === 0 : rows.length === 0;
  return (
    <Panel className="lb-panel">
      <header className="lb-panel__head">
        <Icon name="swords" size={64} className="lb-panel__icon" />
        <div><h2 className="lb-panel__title">Character Rankings</h2><p>{scope === 'online' ? 'Most used and highest performing characters' : 'Your characters against the AI on this device'}</p></div>
        <div className="lb-panel__art lb-panel__art--duo" aria-hidden="true">{art.map((a) => <Portrait key={a.config.id} entry={a} size={256} className="portrait--bare" />)}</div>
      </header>
      <ScrollRow className="lb-pills-row"><Pills<CSort> size="sm" className="pills--gold lb-pills" label="Sort characters" value={sort} onChange={setSort} options={[
        { value: 'battles', label: 'Total Battles' }, { value: 'winRate', label: 'Win Rate', title: `Characters with at least ${min} battles` }, { value: 'deploy', label: 'Deployment Freq.' }, { value: 'players', label: scope === 'online' ? 'Most Popular' : 'Deployments' }]} /></ScrollRow>
      <div className="lb-table-wrap inset">
        <table className="lb-table">
          <thead><tr><th scope="col">#</th><th scope="col">Character</th><th scope="col">Battles</th><th scope="col">Win Rate</th><th scope="col">Deploy Freq.</th><th scope="col">{scope === 'online' ? 'Players' : 'Deploys'}</th></tr></thead>
          <tbody>
            {board.status === 'loading' && scope === 'online' ? [1, 2, 3].map((n) => <tr key={n}><td colSpan={6}><Skeleton h={28} /></td></tr>)
              : empty ? <GhostRows cols={6} />
                : rows.map((c, i) => {
                  const e = byId.get(c.id);
                  return (
                    <tr key={c.id}>
                      <td data-label="#"><Medal n={i + 1} /></td>
                      <td data-label="Character" className="lb-who">{e ? <><span className="lb-avatar lb-avatar--img"><Portrait entry={e} size={96} /></span><Link className="lb-name" to={charPath(e)}>{e.config.name}</Link></> : <span className="lb-name lb-name--gone">Unavailable character</span>}</td>
                      <td data-label="Battles" className="num">{intTxt(c.battles)}</td>
                      <td data-label="Win Rate" className="num">{c.battles >= min ? pctTxt(c.winRate) : <span className="lb-min" title={`Needs ${min} battles`}>{c.battles}/{min}</span>}</td>
                      <td data-label="Deploy Freq." className="num">{pctTxt(c.deployFreq)}</td>
                      <td data-label={scope === 'online' ? 'Players' : 'Deploys'}><span className="lb-pop"><Icon name={scope === 'online' ? 'users' : 'cards'} size={16} />{intTxt(scope === 'online' ? c.players : c.deployments)}</span></td>
                    </tr>
                  );
                })}
          </tbody>
        </table>
        {empty && (
          <div className="lb-empty">
            {scope === 'online'
              ? <OnlineEmpty board={board} icon="swords" />
              : <EmptyState icon="cards" title="No character stats yet">Battle the AI and each character in your deck starts building a record here.</EmptyState>}
          </div>
        )}
      </div>
    </Panel>
  );
}

const LEAVES: [number, number, number][] = [[27, 80, -150], [19, 70, -140], [13, 58, -128], [10, 46, -115], [10, 34, -100], [13, 22, -88], [17, 11, -75]];
function Laurel({ right }: { right?: boolean }) {
  return (
    <svg className={`laurel ${right ? 'laurel--r' : ''}`} viewBox="0 0 44 90" aria-hidden="true">
      <path d="M32 86C10 72 5 40 19 4" />
      {LEAVES.map(([x, y, a], i) => (
        <g key={i} transform={`translate(${x} ${y})`}>
          <path className="leaf" d="M0 0C4-5 12-5 17 0C12 5 4 5 0 0Z" transform={`rotate(${a})`} />
          {i > 0 && <path className="leaf" d="M0 0C3-4 9-4 12 0C9 4 3 4 0 0Z" transform={`rotate(${a + 95})`} />}
        </g>
      ))}
    </svg>
  );
}

export default function Leaderboard() {
  const roster = useRosterSafe();
  const board = useBoard();
  const [scope, setScope] = useState<Scope>('online');
  const get = (id: string) => roster.find((r) => r.config.id === id);
  const hero = get('starter:royal-elf');
  const duo = [get('starter:frost-golem'), get('starter:santa-king')].filter(Boolean) as RosterEntry[];
  return (
    <SiteShell className="page-lb">
      <header className="page-head lb-head">
        <div className="lb-title">
          <Laurel />
          <GoldTitle>Leaderboard</GoldTitle>
          <Laurel right />
        </div>
        <p>Top players and characters in Elf Royale.</p>
        <Pills<Scope> size="sm" className="lb-scope seg" label="Ranking type" value={scope} onChange={setScope} options={[{ value: 'online', label: 'Competitive', icon: 'trophy', title: 'Server-verified online matches' }, { value: 'practice', label: 'AI Practice (this device)', icon: 'gamepad' }]} />
      </header>
      <div className="lb">
        <PlayerPanel scope={scope} board={board} hero={hero} />
        <CharPanel scope={scope} board={board} roster={roster} art={duo} />
      </div>
      <Panel className="lb-season">
        <div className="lb-season__name"><Icon name="trophy" size={46} /><div><b>Season 1 · Winter Royale</b><span>Starts with online battles</span></div></div>
        <span className="lb-season__div" aria-hidden="true" />
        <div className="lb-season__rewards" aria-label="Season rewards to be announced">
          <span>Top Rewards</span>
          <div>{[0, 1, 2].map((i) => (
            <span key={i} className="lb-reward">
              <svg viewBox="0 0 40 36" aria-hidden="true"><path d="M5 15h30v18H5zM3 10h34v7H3zM18 10h4v23h-4zM20 10c-5-8-12-6-9-1 2 2 6 1 9 1Zm0 0c5-8 12-6 9-1-2 2-6 1-9 1Z" /></svg>
              <i><Icon name="lock" size={12} /></i>
            </span>
          ))}</div>
          <small>To be announced</small>
        </div>
      </Panel>
      <p className="lb-foot">Win rate is ranked only after {scope === 'online' ? board.minSample : 5} battles, so one lucky win can't top the table. Token price, market cap and volume never affect rankings.</p>
    </SiteShell>
  );
}
