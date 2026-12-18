// /battle — Practice vs AI. Query: ?ai=easy|normal|hard  ?demo=1 (AI vs AI, fixed seed)
// ?freeze=<seconds> (fast-forward then pause the sim — deterministic screenshots)  ?seed=<n>  ?quality=high|medium|low
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BattleController } from '../render/battle/BattleController';
import { BattleHud } from '../ui/battle/BattleHud';
import { useRosterSafe } from '../ui/data/sources';
import { recordPracticeMatch } from '../ui/data/practiceStats';
import { resolveDeck, aiDeckFor } from '../ui/battle/deck';
import { customAsRoster } from '../data/customCharacters';
import type { AILevel } from '../ai/ai';
import { audio } from '../audio/audio';
import '../ui/battle/battle.css';
import { OnlineBattle } from './OnlineBattle';

export const DEMO_SEED = 7; // busy opening: ~10 troops on the field around t=30s

/** HUD bands (fractions of the viewport) the camera must keep the arena clear of. */
export function measureInsets() {
  const h = window.innerHeight, w = window.innerWidth;
  const tray = document.querySelector('.er-tray')?.getBoundingClientRect();
  const portrait = w / h < 0.9;
  // short landscape phones dock the tray bottom-right beside the arena, so it barely costs height
  const bottom = !portrait && h <= 500 ? 0.03 : tray ? Math.min(0.45, (tray.height + (portrait ? 6 : 24)) / h) : portrait ? 0.26 : 0.22;
  const top = portrait ? Math.min(0.16, ((document.querySelector('.er-crowns')?.getBoundingClientRect().bottom ?? 96) + 4) / h) : 0.02;
  return { top, bottom };
}

export default function Battle() {
  const [params] = useSearchParams();
  const onlineId = params.get('online');
  return onlineId ? <OnlineBattle id={onlineId} /> : <PracticeBattle />;
}

function PracticeBattle() {
  const [params] = useSearchParams();
  const roster = useRosterSafe(); // starters + launched characters once the roster source lands
  const demo = params.get('demo') === '1' || params.has('bench'); // benchmark runs AI vs AI
  const ai = (['easy', 'normal', 'hard'].includes(params.get('ai') || '') ? params.get('ai') : 'normal') as AILevel;
  const freeze = params.get('freeze') ? Number(params.get('freeze')) : null;
  const quality = params.get('quality');
  const [round, setRound] = useState(0);
  const seed = useMemo(() => {
    const p = Number(params.get('seed'));
    if (Number.isFinite(p) && p > 0) return p + round;
    if (demo) return DEMO_SEED + round;
    return (crypto.getRandomValues(new Uint32Array(1))[0] % 1e9) | 0;
  }, [params, demo, round]);

  const stageRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const [ctl, setCtl] = useState<BattleController | null>(null);
  const [ready, setReady] = useState(false);
  const rosterRef = useRef(roster);
  rosterRef.current = roster;

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prevOverflow; };
  }, []);

  useEffect(() => {
    if (!stageRef.current || !overlayRef.current) return;
    const r = rosterRef.current;
    let deck = demo ? aiDeckFor(seed + 3) : resolveDeck(r);
    let rosterForMatch = r;
    // "Try in battle" from the creator: /battle?preview=custom:<id> puts that saved (unlaunched, device-only)
    // character into the match deck in place of the first card. Validated by loadCustomCharacters().
    const previewId = params.get('preview');
    if (!demo && previewId?.startsWith('custom:')) {
      const custom = customAsRoster().find((c) => c.config.id === previewId);
      if (custom && !deck.some((d) => d.config.id === custom.config.id)) {
        deck = [custom, ...deck.slice(1)];
        rosterForMatch = [...r, custom];
      }
    }
    const c = new BattleController(stageRef.current, overlayRef.current, { deck, aiDeck: aiDeckFor(seed), roster: rosterForMatch, aiLevel: ai, seed, demo, freezeAt: freeze, quality, hudInsets: measureInsets });
    c.onEnd = (res) => {
      if (demo) return;
      const outcome = res.winner === null ? 'draw' : res.winner === 0 ? 'win' : 'loss';
      recordPracticeMatch({ outcome, deck: deck.map((d) => d.config.id), deployments: c.deploymentsByChar });
    };
    let alive = true;
    setCtl(c);
    (window as unknown as { __elfBattle?: BattleController }).__elfBattle = c;
    c.prepare().then(() => { if (!alive) return; c.start(); window.setTimeout(() => alive && setReady(true), 120); });
    const t = 0;
    const onResize = () => c.resize();
    window.addEventListener('resize', onResize);
    const unlock = () => { audio.unlock(); if (!demo) audio.startMusic(); };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      alive = false;
      window.clearTimeout(t);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      c.dispose();
      audio.stopMusic();
      setCtl(null);
      setReady(false);
    };
  }, [seed, demo, ai, freeze, quality]);

  return (
    <div className="er-battle">
      <div className="er-stage" ref={stageRef} />
      <div className="er-vignette" />
      <div className="er-overlay" ref={overlayRef} />
      {ctl && <BattleHud key={seed} ctl={ctl} aiLabel={`AI · ${ai}`} demo={demo} onPlayAgain={() => setRound((n) => n + 1)} />}
      <div className={`er-loading${ready ? ' done' : ''}`} aria-hidden={ready}>Entering the North Pole…</div>
    </div>
  );
}
