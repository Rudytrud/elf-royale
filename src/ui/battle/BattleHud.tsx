// React HUD overlay for a battle: crest, timer, crowns, card tray + Spirit bar, drag/tap deploy,
// pause/settings, result screen. Reads the sim through BattleController snapshots (~15 Hz).
import { useCallback, useEffect, useRef, useState, type PointerEvent as RPE } from 'react';
import { Link } from 'react-router-dom';
import type { BattleController, HudSnapshot } from '../../render/battle/BattleController';
import { LogoCrest } from '../components/LogoCrest';
import { Icon } from '../components/Icon';
import { audio } from '../../audio/audio';
import { BattleCard, NextCard, CostDrop } from './CardTray';
import { CLASS_STATS } from '../../sim/config';
import type { MatchResult } from '../../sim/types';

/** Online battle extras (absent vs AI). */
export interface OnlineHud {
  opponent: string;
  ranked: boolean;
  /** server verification state for the result screen */
  verdict: { state: 'checking' | 'verified' | 'void' | 'error'; text: string } | null;
  /** banner text, e.g. "Opponent disconnected" */
  notice: string | null;
  onLeave(): void;
  sendEmote(text: string): void;
  subscribeEmote(cb: (text: string) => void): () => void;
}

interface Props {
  ctl: BattleController;
  aiLabel: string;
  demo: boolean;
  onPlayAgain: () => void;
  online?: OnlineHud | null;
}

const fmt = (s: number) => { const t = Math.max(0, Math.round(s)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };

export function BattleHud({ ctl, aiLabel, demo, onPlayAgain, online = null }: Props) {
  const [snap, setSnap] = useState<HudSnapshot>(() => ctl.snapshot());
  const [selected, setSelected] = useState<number | null>(null);
  const [shake, setShake] = useState<number | null>(null);
  const [spiritFlash, setSpiritFlash] = useState(false);
  const [toast, setToast] = useState<{ text: string; id: number } | null>(null);
  const [menu, setMenu] = useState(false);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [vol, setVol] = useState(audio.settings);
  const [chatOpen, setChatOpen] = useState(false);
  const [emote, setEmote] = useState<{ text: string; id: number } | null>(null);
  const [drag, setDrag] = useState<{ i: number; x: number; y: number; over: boolean; valid: boolean } | null>(null);
  const dragRef = useRef<{ i: number; sx: number; sy: number; moved: boolean; pid: number } | null>(null);
  const snapRef = useRef(snap);
  snapRef.current = snap;

  useEffect(() => {
    let raf = 0, lastT = 0;
    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      if (t - lastT < 66) return;
      lastT = t;
      setSnap(ctl.snapshot());
    };
    raf = requestAnimationFrame(tick);
    ctl.onShowResult = (r) => { setResult(r); setSelected(null); };
    requestAnimationFrame(() => ctl.resize());
    // re-frame the camera whenever the HUD bands change size (fonts/portraits loading, rotation)
    const ro = new ResizeObserver(() => { ctl.resize(); const t = document.querySelector('.er-tray'); const b = document.querySelector('.er-battle') as HTMLElement | null; if (t && b) b.style.setProperty('--tray-h', `${Math.round(t.getBoundingClientRect().height)}px`); });
    const tray = document.querySelector('.er-tray');
    if (tray) ro.observe(tray);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [ctl]);

  // keep the selected card index valid & zones visible while a card is armed
  useEffect(() => {
    const armed = (selected !== null || drag !== null) && !snap.result;
    ctl.view.setDeployZones(armed ? ctl.zones() : null);
    if (!armed) ctl.view.setDeployPreview(null, true);
  }, [selected, drag !== null, snap.result, snap.crowns[0], ctl]);

  // phase cue on the arena itself (GP review #1): a short banner when double Spirit and overtime begin
  const [phaseBanner, setPhaseBanner] = useState<{ text: string; ot: boolean; id: number } | null>(null);
  const lastPhase = useRef(snap.phase);
  useEffect(() => {
    if (snap.phase === lastPhase.current) return;
    lastPhase.current = snap.phase;
    if (snap.phase === 'double') setPhaseBanner({ text: 'Double Spirit!', ot: false, id: Date.now() });
    else if (snap.phase === 'overtime') setPhaseBanner({ text: 'Overtime: next tower wins!', ot: true, id: Date.now() });
  }, [snap.phase]);
  useEffect(() => { if (!phaseBanner) return; const t = setTimeout(() => setPhaseBanner(null), 2400); return () => clearTimeout(t); }, [phaseBanner]);
  const say = useCallback((text: string) => setToast({ text, id: Date.now() }), []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 1600); return () => clearTimeout(t); }, [toast]);

  const fail = useCallback((i: number, reason: string) => {
    audio.play('error');
    setShake(i); setTimeout(() => setShake(null), 420);
    if (reason === 'insufficient_spirit') { say('Not enough Spirit'); setSpiritFlash(true); setTimeout(() => setSpiritFlash(false), 500); }
    else if (reason === 'invalid_position') say('Deploy on your side of the river');
    else if (reason === 'match_over') say(online ? 'The battle is over' : 'Match is paused');
    else if (reason === 'rate_limited') say('That card is still being placed');
  }, [say, online]);
  // opponent emotes (online)
  useEffect(() => online?.subscribeEmote((text) => setEmote({ text: `${online.opponent}: ${text}`, id: Date.now() })), [online]);

  const deployAt = useCallback((i: number, clientX: number, clientY: number) => {
    const rect = ctl.renderer.domElement.getBoundingClientRect();
    const pos = ctl.view.pick(clientX, clientY, rect);
    if (!pos) return false;
    const r = ctl.tryDeploy(i, pos);
    if (!r.ok) { fail(i, r.reason); return false; }
    setSelected(null);
    return true;
  }, [ctl, fail]);

  const previewAt = useCallback((i: number, clientX: number, clientY: number) => {
    const rect = ctl.renderer.domElement.getBoundingClientRect();
    const pos = ctl.view.pick(clientX, clientY, rect);
    if (!pos) { ctl.view.setDeployPreview(null, false); return false; }
    const cls = ctl.configOf(snapRef.current.hand[i])?.combatClass;
    const valid = ctl.validPos(pos);
    ctl.view.setDeployPreview(pos, valid, cls ? CLASS_STATS[cls].radius * (CLASS_STATS[cls].count > 1 ? 1.8 : 1) : 0.6);
    return valid;
  }, [ctl]);

  // ---- card pointer handling (drag OR tap-to-select)
  const onCardDown = (e: RPE<HTMLButtonElement>, i: number) => {
    audio.unlock(); audio.startMusic();
    if (snapRef.current.result || ctl.paused || (online && menu)) return;
    e.preventDefault();
    dragRef.current = { i, sx: e.clientX, sy: e.clientY, moved: false, pid: e.pointerId };
    audio.play('cardSelect', 0.7);
  };
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d || e.pointerId !== d.pid) return;
      if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 10) { d.moved = true; setSelected(d.i); }
      if (!d.moved) return;
      const tray = document.querySelector('.er-tray')?.getBoundingClientRect();
      const over = !tray || e.clientY < tray.top;
      const valid = over ? previewAt(d.i, e.clientX, e.clientY) : false;
      if (!over) ctl.view.setDeployPreview(null, true);
      setDrag({ i: d.i, x: e.clientX, y: e.clientY, over, valid });
    };
    const up = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d || e.pointerId !== d.pid) return;
      dragRef.current = null;
      if (d.moved) {
        const tray = document.querySelector('.er-tray')?.getBoundingClientRect();
        const over = !tray || e.clientY < tray.top;
        if (over) deployAt(d.i, e.clientX, e.clientY);
        setDrag(null);
        setSelected(null);
        ctl.view.setDeployPreview(null, true);
      } else {
        // tap: toggle selection
        setSelected((cur) => (cur === d.i ? null : d.i));
        const cost = snapRef.current.costs[d.i];
        if (snapRef.current.spirit < cost) { setSpiritFlash(true); setTimeout(() => setSpiritFlash(false), 400); }
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); };
  }, [ctl, deployAt, previewAt]);

  // tap on the arena while a card is selected
  useEffect(() => {
    const cv = ctl.renderer.domElement;
    const down = (e: PointerEvent) => {
      audio.unlock(); audio.startMusic();
      if (selected === null || dragRef.current) return;
      e.preventDefault();
      deployAt(selected, e.clientX, e.clientY);
    };
    const hover = (e: PointerEvent) => { if (selected !== null && !dragRef.current && e.pointerType === 'mouse') previewAt(selected, e.clientX, e.clientY); };
    cv.addEventListener('pointerdown', down);
    cv.addEventListener('pointermove', hover);
    return () => { cv.removeEventListener('pointerdown', down); cv.removeEventListener('pointermove', hover); };
  }, [ctl, selected, deployAt, previewAt]);

  // keyboard: 1-4 select, Esc cancel / menu
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { if (selected !== null) setSelected(null); else togglePause(); }
      const n = Number(e.key);
      if (n >= 1 && n <= 4) setSelected((c) => (c === n - 1 ? null : n - 1));
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  const togglePause = () => {
    audio.unlock(); audio.play('click');
    const next = !menu;
    setMenu(next);
    if (!online) ctl.paused = next; // an online battle keeps running for both players
  };

  const s = snap;
  const spiritInt = Math.floor(s.spirit + 1e-6);
  const timeLabel = s.phase === 'overtime' ? 'Overtime' : 'Time Left:';
  const x2 = s.phase === 'double' || s.phase === 'overtime';

  return (
    <div className={`er-hud${drag ? ' dragging' : ''}${result ? ' ended' : ''}`}>
      <div className="er-top">
        <Link to="/" className="er-crest" aria-label="Merry Mayhem home"><LogoCrest width={150} /></Link>
        <div className="er-top-right">
          <div className={`er-timer${s.phase === 'overtime' ? ' ot' : ''}${s.timeLeft <= 10 && !s.result ? ' urgent' : ''}`} role="timer" aria-live="off">
            <span className="lbl">{timeLabel}</span>
            <span className="val">{fmt(s.timeLeft)}</span>
            {x2 && <span className="x2">x2 Spirit</span>}
          </div>
          <div className="er-top-row">
          <div className="er-crowns" aria-label={`Crowns: you ${s.crowns[0]}, enemy ${s.crowns[1]}`}>
            <div className="er-crownbox ally" title="Your crowns"><span className="who">{demo ? 'Blue' : 'You'}</span><CrownIcon /><b>{s.crowns[0]}</b></div>
            <div className="er-crownbox enemy" title="Enemy crowns"><span className="who">{demo ? 'Red' : online ? online.opponent : 'Enemy'}</span><CrownIcon /><b>{s.crowns[1]}</b></div>
          </div>
          <button className="er-iconbtn" onClick={togglePause} aria-label="Pause and settings"><svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1.2" /><rect x="14" y="5" width="4" height="14" rx="1.2" /></svg></button>
          </div>
        </div>
      </div>
      {demo && <div className="er-demo-tag">Demo · AI vs AI</div>}
      {online && !result && <div className="er-demo-tag">{online.ranked ? 'Ranked' : 'Casual'} · vs {online.opponent}</div>}
      {online && !result && (online.notice || s.waiting) && <div className="er-net-banner" role="status">{online.notice ?? 'Waiting for your opponent…'}</div>}

      {toast && <div key={toast.id} className="er-toast" role="status">{toast.text}</div>}
      {phaseBanner && !result && <div key={phaseBanner.id} className={`er-phase-banner${phaseBanner.ot ? ' ot' : ''}`} role="status">{phaseBanner.text}</div>}
      {emote && <div key={emote.id} className="er-emote" aria-live="polite">{emote.text}</div>}

      <div className="er-tray" onContextMenu={(e) => e.preventDefault()}>
      <div className="er-chat">
        {chatOpen && (
          <div className="er-chat-menu" role="menu" aria-label="Emotes">
            {['Ho ho ho!', 'Well played!', 'Oops!', 'Merry Christmas!'].map((t) => (
              <button key={t} role="menuitem" onClick={() => { audio.play('click'); setEmote({ text: t, id: Date.now() }); online?.sendEmote(t); setChatOpen(false); }}>{t}</button>
            ))}
            <small>{online ? `Your opponent sees your emotes.` : 'Emotes show on your screen only (vs AI).'}</small>
          </div>
        )}
        <button className="er-chat-btn" aria-label="Emotes" aria-expanded={chatOpen} onClick={() => { audio.unlock(); audio.play('click'); setChatOpen((o) => !o); }}>
          <svg viewBox="0 0 32 28" width="30" height="26" aria-hidden><path d="M4 3h24a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H14l-7 5v-5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" fill="#fff" stroke="#12204a" strokeWidth="2.4" strokeLinejoin="round" /><circle cx="10" cy="12" r="2.2" fill="#12204a" /><circle cx="16" cy="12" r="2.2" fill="#12204a" /><circle cx="22" cy="12" r="2.2" fill="#12204a" /></svg>
        </button>
      </div>
        <div className="er-tray-cards">
          <NextCard config={ctl.configOf(s.next)} cost={s.nextCost} spirit={s.spirit} />
          {s.hand.map((id, i) => (
            <BattleCard key={i + ':' + id} index={i} config={ctl.configOf(id)} cost={s.costs[i]} spirit={s.spirit} selected={selected === i} shake={shake === i} onPointerDown={onCardDown} />
          ))}
        </div>
        <div className={`er-spirit${spiritFlash ? ' flash' : ''}${s.spirit >= s.maxSpirit - 1e-6 ? ' max' : ''}`} aria-label={`Spirit ${spiritInt} of ${s.maxSpirit}`}>
          <span className="er-spirit-drop"><CostDrop cost={spiritInt} /></span>
          <div className="er-spirit-bar">
            {Array.from({ length: s.maxSpirit }, (_, i) => {
              const f = Math.max(0, Math.min(1, s.spirit - i));
              return <span key={i} className={`seg${f >= 1 ? ' full' : ''}`}><i style={{ width: `${f * 100}%` }} /></span>;
            })}
            <span className="max">Max: {s.maxSpirit}</span>
          </div>
        </div>
      </div>

      {drag && drag.over && (
        <div className={`er-drag-ghost${drag.valid ? '' : ' bad'}`} style={{ transform: `translate(${drag.x}px, ${drag.y}px)` }} />
      )}

      {menu && !result && (
        <div className="er-modal-wrap" role="dialog" aria-modal="true" aria-label="Paused">
          <div className="er-modal">
            <h2>{online ? 'Menu' : 'Paused'}</h2>
            <label className="er-slider">Music<input type="range" min={0} max={1} step={0.05} value={vol.music} onChange={(e) => { const v = { ...vol, music: +e.target.value }; setVol(v); audio.setVolumes(v); }} /><span>{Math.round(vol.music * 100)}</span></label>
            <label className="er-slider">Sound effects<input type="range" min={0} max={1} step={0.05} value={vol.sfx} onChange={(e) => { const v = { ...vol, sfx: +e.target.value }; setVol(v); audio.setVolumes(v); audio.play('click'); }} /><span>{Math.round(vol.sfx * 100)}</span></label>
            <div className="er-modal-btns">
              <button className="er-btn green" onClick={togglePause}>Resume</button>
              {online
                ? <button className="er-btn red" onClick={() => { audio.play('click'); online.onLeave(); }}>Leave battle</button>
                : <Link className="er-btn red" to="/play" onClick={() => audio.play('click')}>Quit battle</Link>}
            </div>
            <p className="er-note">{online ? 'The battle keeps running while this menu is open. Leaving counts as a loss.' : 'Practice vs AI · results are saved on this device only and are never ranked.'}</p>
          </div>
        </div>
      )}

      <div className="er-bough tl" aria-hidden /><div className="er-bough tr" aria-hidden />
      {result && <ResultScreen r={result} demo={demo} online={online} onPlayAgain={onPlayAgain} stats={{ towers: ctl.state.towers.filter((t) => t.team !== ctl.me && t.destroyedTick >= 0).length, enemyTowers: ctl.state.towers.filter((t) => t.team === ctl.me && t.destroyedTick >= 0).length, time: result.durationTicks / 20, spirit: Math.round(ctl.state.players[ctl.me].spiritSpent), weakest: ([ctl.me, ctl.me === 0 ? 1 : 0] as const).map((tm) => { const ts = ctl.state.towers.filter((t) => t.team === tm && t.destroyedTick < 0); const w = ts.sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0]; return w ? { hp: Math.ceil(w.hp), pct: Math.round((100 * w.hp) / w.maxHp) } : null; }) }} />}
    </div>
  );
}

function CrownIcon({ lit = true, big = false }: { lit?: boolean; big?: boolean }) {
  return (
    <svg className={`er-crown${lit ? '' : ' off'}${big ? ' big' : ''}`} viewBox="0 0 24 20" aria-hidden>
      <path d="M2 17 L1 5 L7 10 L12 2 L17 10 L23 5 L22 17 Z" fill={lit ? '#ffd34a' : '#3a4670'} stroke={lit ? '#7d5212' : '#1a2350'} strokeWidth="1.6" strokeLinejoin="round" />
      <rect x="2" y="15.5" width="20" height="3.5" rx="1" fill={lit ? '#e0a93b' : '#2b3766'} stroke={lit ? '#7d5212' : '#1a2350'} strokeWidth="1.2" />
      {lit && <circle cx="12" cy="11" r="1.8" fill="#e8463f" />}
    </svg>
  );
}

function ResultScreen({ r, demo, online, onPlayAgain, stats }: { r: MatchResult; demo: boolean; online: OnlineHud | null; onPlayAgain: () => void; stats: { towers: number; enemyTowers: number; time: number; spirit: number; weakest?: ({ hp: number; pct: number } | null)[] } }) {
  const outcome = r.winner === null ? 'draw' : r.winner === 0 ? 'win' : 'loss';
  useEffect(() => { audio.play(outcome === 'loss' ? 'defeat' : 'victory'); }, [outcome]);
  const title = demo ? (outcome === 'win' ? 'Blue Wins!' : outcome === 'loss' ? 'Red Wins!' : 'Draw') : outcome === 'win' ? 'Victory!' : outcome === 'loss' ? 'Defeat' : 'Draw';
  const reason: Record<string, string> = { castle: 'Castle destroyed', crowns: 'More crowns at the final whistle', overtime_tower: 'First tower in overtime', tiebreak_hp: 'Tiebreak: lowest tower health', draw: 'Even match', forfeit: 'Your opponent left the battle', left: 'Your opponent disconnected' };
  const them = online ? online.opponent : 'AI';
  return (
    <div className="er-modal-wrap result" role="dialog" aria-modal="true" aria-label={title}>
      {outcome === 'win' && (
        <div className="er-confetti" aria-hidden>
          {Array.from({ length: 48 }, (_, i) => (
            <i key={i} style={{ left: `${(i * 37) % 100}%`, background: ['#ffd34a', '#e8463f', '#45c25a', '#7fc0ff', '#ffffff'][i % 5], animationDuration: `${2.4 + ((i * 7) % 10) / 6}s`, animationDelay: `${-((i * 13) % 20) / 8}s` }} />
          ))}
        </div>
      )}
      <div className={`er-result ${outcome}`}>
        {(outcome !== 'loss' || demo) && <div className="er-burst-clip" aria-hidden><div className="er-burst" /></div>}
        <h1>{title}</h1>
        <p className="why">{reason[r.reason] ?? ''}</p>
        {r.reason === 'tiebreak_hp' && stats.weakest && (
          // explain the decision: each side's weakest standing tower (lower % loses)
          <p className="why detail">Weakest tower: {demo ? 'Blue' : 'You'} {stats.weakest[0]?.hp ?? 0} ({stats.weakest[0]?.pct ?? 0}%) · {demo ? 'Red' : them} {stats.weakest[1]?.hp ?? 0} ({stats.weakest[1]?.pct ?? 0}%)</p>
        )}
        <div className="er-result-crowns">
          <div className="side"><span className="who">{demo ? 'Blue AI' : 'You'}</span><div>{[0, 1, 2].map((i) => <span key={i} className="pop" style={{ animationDelay: `${0.35 + i * 0.22}s` }}><CrownIcon big lit={i < r.crowns[0]} /></span>)}</div></div>
          <span className="vs">vs</span>
          <div className="side"><span className="who">{demo ? 'Red AI' : them}</span><div>{[0, 1, 2].map((i) => <span key={i} className="pop" style={{ animationDelay: `${0.35 + i * 0.22}s` }}><CrownIcon big lit={i < r.crowns[1]} /></span>)}</div></div>
        </div>
        <dl className="er-result-stats">
          <div><dt>Towers destroyed</dt><dd>{stats.towers}</dd></div>
          <div><dt>Match time</dt><dd>{fmt(stats.time)}</dd></div>
          <div><dt>{demo ? 'Blue Spirit spent' : 'Spirit spent'}</dt><dd>{stats.spirit}</dd></div>
        </dl>
        <div className="er-modal-btns">
          <button className="er-btn green" onClick={() => { audio.play('click'); onPlayAgain(); }}><Icon name="cycle" size={18} /> {online ? 'Find another battle' : 'Play Again'}</button>
          <Link className="er-btn navy" to={online ? '/play' : '/'} onClick={() => audio.play('click')}>{online ? 'Back to Play' : 'Home'}</Link>
        </div>
        {online
          ? <p className={`er-note er-verdict ${online.verdict?.state ?? 'checking'}`} role="status">{online.verdict?.text ?? 'Checking the result with the server…'}</p>
          : <p className="er-note">AI practice match — saved on this device only, never ranked.</p>}
      </div>
    </div>
  );
}
