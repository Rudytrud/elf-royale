// /battle?online=<matchId> — a live battle against another player (lockstep, see src/net/lockstep.ts).
// The match pass for this tab is in sessionStorage. The result shown is checked by the server,
// which re-simulates the recorded moves before anything counts.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BattleController } from '../render/battle/BattleController';
import { BattleHud, type OnlineHud } from '../ui/battle/BattleHud';
import { useRosterSafe } from '../ui/data/sources';
import { refreshRoster } from '../data/roster';
import { STARTERS } from '../game/starters';
import { Lockstep } from '../net/lockstep';
import { simHash } from '../net/replay';
import { onlineCall, loadPass, connectTransport, OnlineError, type OnlineMatch } from '../net/onlineClient';
import { audio } from '../audio/audio';
import type { RosterEntry } from '../game/characterConfig';
import { measureInsets } from './Battle';

const GONE_NOTICE_S = 15;
const GONE_CLAIM_S = 41;

export function OnlineBattle({ id }: { id: string }) {
  const nav = useNavigate();
  const roster = useRosterSafe();
  const rosterRef = useRef(roster); rosterRef.current = roster;
  const stageRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const [ctl, setCtl] = useState<BattleController | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [verdict, setVerdict] = useState<OnlineHud['verdict']>(null);
  const [match, setMatch] = useState<OnlineMatch | null>(null);
  const netRef = useRef<Lockstep | null>(null);
  const emoteSubs = useRef(new Set<(t: string) => void>());
  const token = useMemo(() => loadPass(id), [id]);

  useEffect(() => {
    if (!token) { setError('This battle was started in another tab or browser. Start a new one from Play.'); return; }
    let alive = true;
    let c: BattleController | null = null;
    let close: (() => void) | null = null;
    const timers: number[] = [];
    let ended = false;

    const showServerEnd = (m: OnlineMatch) => {
      if (!c || ended) return;
      ended = true;
      const r = m.result;
      if (!r) return;
      const mine = m.seat;
      const local = { ...r, winner: r.winner === null ? null : r.winner === mine ? 0 : 1, crowns: (mine === 0 ? r.crowns : [r.crowns[1], r.crowns[0]]) as [number, number] } as typeof r;
      c.paused = true;
      setVerdictFrom(m);
      c.onShowResult?.(local);
    };
    const setVerdictFrom = (m: OnlineMatch) => {
      if (m.status === 'finished') setVerdict({ state: 'verified', text: m.isRanked ? 'Result verified by the server. Ranked: the leaderboard has been updated.' : 'Result verified by the server. Casual battle (not ranked).' });
      else if (m.status === 'void') setVerdict({ state: 'void', text: m.result?.void === 'early_forfeit' ? 'The battle ended in the first minute, so it does not count.' : 'This battle could not be verified, so it does not count. Nothing was added to the leaderboard.' });
    };

    (async () => {
      try {
        const t0 = Date.now();
        const { match: m } = await onlineCall<{ match: OnlineMatch }>('state', { id, token });
        const t1 = Date.now();
        if (!alive) return;
        if (m.status !== 'active') { setError(m.status === 'finished' || m.status === 'void' ? 'This battle has already ended.' : 'This battle is not running any more.'); return; }
        setMatch(m);
        let clockOffset = Date.parse(m.now) - (t0 + t1) / 2; // server clock minus ours
        // decks: starters are built in; launched characters come from the live roster
        const find = (rid: string) => rosterRef.current.find((e) => e.config.id === rid) ?? STARTERS.find((e) => e.config.id === rid);
        if (m.decks!.flat().some((rid) => !find(rid))) await refreshRoster(true);
        const decks = m.decks!.map((d) => d.map((rid) => find(rid))) as (RosterEntry | undefined)[][];
        if (decks.some((d) => d.some((e) => !e))) throw new OnlineError('deck', 'Could not load your opponent’s characters. Check your connection and try again.');
        const transport = await connectTransport(m, token);
        if (!alive) { transport.close(); return; }
        close = () => transport.close();
        const net = new Lockstep(m.seat, transport, Date.parse(m.startAt!), () => c?.state.tick ?? 0);
        net.clockOffset = clockOffset;
        netRef.current = net;
        net.onEmote = (t) => emoteSubs.current.forEach((f) => f(t));
        await net.resync(); // a reload mid-battle replays everything so far, then catches up

        c = new BattleController(stageRef.current!, overlayRef.current!, {
          deck: decks[0] as RosterEntry[], aiDeck: decks[1] as RosterEntry[], roster: [...rosterRef.current, ...(decks.flat() as RosterEntry[])],
          aiLevel: 'normal', seed: m.seed!, net, hudInsets: measureInsets,
        });
        c.onEnd = () => report();
        c.onNetError = (msg) => setNotice(msg);
        setCtl(c);
        await c.prepare();
        if (!alive) return;
        // both players start on the server's clock; lockstep absorbs any remaining difference
        // the sim follows the server clock, so starting early just shows the arena until the countdown ends
        c.start(); setReady(true);
        const countdown = window.setInterval(() => {
          const left = -net.serverTick() / 20;
          if (left > 0.2) setNotice(`Battle starts in ${Math.ceil(left)}…`);
          else { setNotice((n) => (n && n.startsWith('Battle starts') ? null : n)); window.clearInterval(countdown); }
        }, 250);
        timers.push(countdown);

        // every 5 s: tell the server we are here, refine the clock, and notice a vanished opponent
        timers.push(window.setInterval(() => { if (!ended) poll(); }, 5000));
      } catch (e) {
        if (alive) setError(e instanceof OnlineError ? e.message : 'Could not start the online battle. Go back and try again.');
      }
    })();

    async function poll() {
      try {
        const t0 = Date.now();
        const { match: m } = await onlineCall<{ match: OnlineMatch }>('state', { id, token });
        const t1 = Date.now();
        if (!alive) return;
        const net = netRef.current;
        if (net && t1 - t0 < 1500) net.clockOffset = net.clockOffset * 0.7 + (Date.parse(m.now) - (t0 + t1) / 2) * 0.3;
        if ((m.status === 'finished' || m.status === 'void') && !c?.state.result) { showServerEnd(m); return; }
        if (m.status !== 'active' || c?.state.result) return;
        if (m.oppAway >= GONE_CLAIM_S) claim();
        else if (m.oppAway >= GONE_NOTICE_S) setNotice(`Opponent connection lost… you win in ${GONE_CLAIM_S - m.oppAway + 5}s if they don't return`);
        else setNotice((n) => (n && n.startsWith('Opponent connection lost') ? null : n));
        if (net && net.late > 0) setNotice('Connection trouble: the server will decide this battle from the recorded moves.');
      } catch { /* transient */ }
    }
    let claiming = false;
    async function claim() {
      if (claiming) return; claiming = true;
      try {
        const { match: m } = await onlineCall<{ match: OnlineMatch }>('claim', { id, token });
        if (alive && m && m.status !== 'active') showServerEnd(m);
      } catch { /* opponent came back, or the server is busy: keep playing */ }
      claiming = false;
    }
    async function report() {
      if (!c) return;
      setVerdict({ state: 'checking', text: 'Checking the result with the server…' });
      const hash = simHash(c.state), tick = c.state.tick;
      for (let i = 0; i < 25 && alive; i++) {
        try {
          const r = await onlineCall<{ match?: OnlineMatch; pending?: boolean }>('finish', { id, token, hash, tick });
          if (r.match && r.match.status !== 'active') {
            ended = true; setVerdictFrom(r.match);
            const sr = r.match.result;
            if (sr && sr.verifiedHash && sr.verifiedHash !== hash && c) {
              // this screen fell out of step (a move arrived too late): the server's replay is the real result
              const mine = r.match.seat;
              c.onShowResult?.({ ...sr, winner: sr.winner === null ? null : sr.winner === mine ? 0 : 1, crowns: (mine === 0 ? sr.crowns : [sr.crowns[1], sr.crowns[0]]) as [number, number] });
              setVerdict({ state: 'void', text: 'Your connection fell behind during this battle, so the screen showed a different ending. This is the server’s result from the recorded moves.' });
            }
            return;
          }
          const wait = (r as { retryMs?: number }).retryMs;
          if (wait) { await new Promise((res) => setTimeout(res, Math.min(wait, 3000))); continue; }
        } catch { /* retry */ }
        await new Promise((res) => setTimeout(res, 2000));
      }
      if (alive) setVerdict({ state: 'error', text: 'Could not reach the server to verify this battle. It will not count.' });
    }

    const onResize = () => c?.resize();
    window.addEventListener('resize', onResize);
    const unlock = () => { audio.unlock(); audio.startMusic(); };
    window.addEventListener('pointerdown', unlock, { once: true });
    return () => {
      alive = false;
      timers.forEach((t) => { window.clearTimeout(t); window.clearInterval(t); });
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointerdown', unlock);
      close?.();
      c?.dispose();
      audio.stopMusic();
      setCtl(null);
    };
  }, [id, token]);

  const online: OnlineHud | null = useMemo(() => match && ({
    opponent: match.names[match.seat === 0 ? 1 : 0] || 'Opponent',
    ranked: match.ranked,
    verdict, notice,
    onLeave: () => { onlineCall('leave', { id, token }).catch(() => {}).finally(() => nav('/play')); },
    sendEmote: (t: string) => netRef.current?.emote(t),
    subscribeEmote: (cb: (t: string) => void) => { emoteSubs.current.add(cb); return () => { emoteSubs.current.delete(cb); }; },
  }), [match, verdict, notice, id, token, nav]);

  if (error) {
    return (
      <div className="er-battle er-online-error">
        <div className="er-modal-wrap"><div className="er-modal">
          <h2>Online battle</h2>
          <p className="er-note" style={{ fontSize: 15 }}>{error}</p>
          <div className="er-modal-btns"><Link className="er-btn green" to="/online">Find a battle</Link><Link className="er-btn navy" to="/play">Back to Play</Link></div>
        </div></div>
      </div>
    );
  }
  return (
    <div className="er-battle">
      <div className="er-stage" ref={stageRef} />
      <div className="er-vignette" />
      <div className="er-overlay" ref={overlayRef} />
      {ctl && online && <BattleHud ctl={ctl} aiLabel="Online" demo={false} online={online} onPlayAgain={() => nav('/online')} />}
      <div className={`er-loading${ready ? ' done' : ''}`} aria-hidden={ready}>{match ? `Battle vs ${match.names[match.seat === 0 ? 1 : 0]} — get ready…` : 'Connecting…'}</div>
    </div>
  );
}
