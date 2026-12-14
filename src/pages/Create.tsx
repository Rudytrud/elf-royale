// /create — Character creator + launchpad (design-reference/04-character-creator.png).
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { SiteShell } from '../ui/shell/SiteShell';
import { CandyButton } from '../ui/components/kit';
import { Icon, CLASS_ICON } from '../ui/components/Icon';
import { toast } from '../ui/components/Toast';
import { loadFactory } from '../ui/data/factory';
import { sanitizeLook } from '../assets/parts';
import { BASES, BASE_IDS, SWATCHES } from '../assets/parts';
import { CLASS_LABEL, CLASS_STATS } from '../sim/config';
import type { BaseModelId, CharacterConfig } from '../game/characterConfig';
import { useCreator, optionsFor, type Category, type Step } from '../ui/create/useCreator';
import { PreviewStage, type PreviewHandle } from '../ui/create/PreviewStage';
import { PartGlyph, ShirtIcon, HelmetIcon, PaletteIcon } from '../ui/create/icons';
import { LaunchPanel, TokenForm } from '../ui/create/LaunchStep';
import { getLaunchStatus } from '../solana/launchClient';
import { saveCustomCharacter } from '../data/customCharacters';
import type { FieldErrors, LaunchStatusResponse } from '../solana/launchShared';
import '../ui/create/create.css';

const STEPS: { n: Step; label: string; icon: JSX.Element }[] = [
  { n: 1, label: 'Character', icon: <Icon name="crown" size={26} /> },
  { n: 2, label: 'Customize', icon: <ShirtIcon size={24} /> },
  { n: 3, label: 'Combat Class', icon: <Icon name="swords" size={24} /> },
  { n: 4, label: 'Launch Token', icon: <Icon name="rocket" size={24} /> },
];

const TABS: { id: Category; label: string; icon: JSX.Element }[] = [
  { id: 'outfit', label: 'Outfit', icon: <ShirtIcon size={22} /> },
  { id: 'armor', label: 'Armor', icon: <HelmetIcon size={22} /> },
  { id: 'weapon', label: 'Weapon', icon: <Icon name="sword" size={22} /> },
  { id: 'accessory', label: 'Accessory', icon: <Icon name="crown" size={22} /> },
  { id: 'color', label: 'Color', icon: <PaletteIcon size={22} /> },
];

function Stepper({ step, onStep }: { step: Step; onStep(s: Step): void }) {
  return (
    <nav className="stepper" aria-label="Creation steps">
      <ol>
        {STEPS.map((s) => (
          <li key={s.n}>
            <button type="button" className={`stepper__item ${s.n === step ? 'is-active' : ''} ${s.n < step ? 'is-done' : ''}`} aria-current={s.n === step ? 'step' : undefined} onClick={() => onStep(s.n)}>
              <span className="stepper__num">{s.n === step ? s.icon : s.n}</span>
              {s.n !== step && <span className="stepper__icon">{s.icon}</span>}
              <span className="stepper__label">{s.label}</span>
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

function BaseTile({ id, active, onPick }: { id: BaseModelId; active: boolean; onPick(): void }) {
  const b = BASES[id];
  const cfg = useMemo<CharacterConfig>(() => ({ schema: 1, id: `base:${id}`, name: b.label, combatClass: b.defaultClass, look: { base: id, ...b.defaultLook } }), [id, b]);
  const url = useFactoryRender(cfg, 224, 'bust');
  return (
    <button type="button" className={`base-tile ${active ? 'is-active' : ''}`} aria-pressed={active} aria-label={b.label} onClick={onPick} title={b.label} style={{ ['--outfit' as string]: b.defaultLook.outfitColor }}>
      {url ? <img src={url} alt="" draggable={false} /> : <span className="base-tile__emblem" aria-hidden="true"><Icon name={CLASS_ICON[b.defaultClass]} size={34} /></span>}
      <span className="base-tile__name">{b.label}</span>
    </button>
  );
}

function SummaryCard() {
  const { look, combatClass, name } = useCreator();
  const cfg = useMemo<CharacterConfig>(() => ({ schema: 1, id: 'summary', name, combatClass, look }), [look, combatClass, name]);
  const url = useFactoryRender(cfg, 160, 'bust');
  const sw = SWATCHES.find((x) => x.hex === look.outfitColor.toLowerCase());
  return (
    <aside className="summary" aria-label="Your character so far">
      <div className="summary__img" style={{ ['--outfit' as string]: look.outfitColor }}>{url && <img src={url} alt="" />}</div>
      <p className="summary__name">{name || BASES[look.base].label}</p>
      <dl className="summary__rows">
        <div><dt>Base</dt><dd>{BASES[look.base].label}</dd></div>
        <div><dt>Class</dt><dd><Icon name={CLASS_ICON[combatClass]} size={15} />{CLASS_LABEL[combatClass]}</dd></div>
        <div><dt>Color</dt><dd><i className="summary__dot" style={{ background: look.outfitColor }} />{sw?.label ?? look.outfitColor}</dd></div>
      </dl>
    </aside>
  );
}

function ClassPanel() {
  const { name, setName, combatClass, cycleClass, look } = useCreator();
  const st = CLASS_STATS[combatClass];
  const allowed = BASES[look.base].classes;
  return (
    <div className="side">
      <label className="h-side" htmlFor="char-name">Character Name</label>
      <div className="namebox"><input id="char-name" value={name} maxLength={24} onChange={(e) => setName(e.target.value)} autoComplete="off" spellCheck={false} /><Icon name="pencil" size={22} /></div>
      <hr className="side__rule" />
      <h2 className="h-side" id="cls-h">Combat Class</h2>
      <div className="classpick" role="group" aria-labelledby="cls-h">
        <button type="button" className="arrow" aria-label="Previous class" onClick={() => cycleClass(-1)} disabled={allowed.length < 2}><Icon name="chevronLeft" size={30} /></button>
        <div className="classpick__pill" aria-live="polite"><Icon name={CLASS_ICON[combatClass]} size={30} /><span>{CLASS_LABEL[combatClass]}</span></div>
        <button type="button" className="arrow" aria-label="Next class" onClick={() => cycleClass(1)} disabled={allowed.length < 2}><Icon name="chevronRight" size={30} /></button>
      </div>
      <div className="stats" title="Stats come from the class only. Looks never change combat power.">
        <div className="stat"><span className="stat__ico stat__ico--hp"><Icon name="heart" size={26} /></span><span>Health</span><b className="num">{st.hp}</b></div>
        <div className="stat"><span className="stat__ico stat__ico--dmg"><Icon name="sword" size={24} /></span><span>Damage</span><b className="num">{st.damage}</b></div>
        <div className="stat"><span className="stat__ico stat__ico--sp"><Icon name="drop" size={26} /></span><span>Spirit Cost</span><b className="num">{st.cost}</b></div>
      </div>
      <p className="side__ability"><b>{st.abilityName}.</b> {st.abilityText}</p>
    </div>
  );
}

/** Full-body factory render (cached by the factory); null until ready or if the factory is unavailable. */
/** Factory render (fresh per session; the factory caches by look). */
function useFactoryRender(cfg: CharacterConfig, size: number, framing: 'full' | 'bust'): string | null {
  const [url, setUrl] = useState<string | null>(null);
  const key = JSON.stringify(cfg.look) + cfg.combatClass;
  useEffect(() => {
    let live = true; setUrl(null);
    const t = setTimeout(() => {
      void loadFactory().then((f) => (f?.renderPortrait as undefined | ((c: CharacterConfig, n: number, o?: unknown) => Promise<string>))?.(cfg, size, { framing }))
        .then((u) => { if (live && typeof u === 'string') setUrl(u); }).catch(() => undefined);
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [key, size, framing]); // eslint-disable-line react-hooks/exhaustive-deps
  return url;
}

function ItemThumb({ cat, id }: { cat: Exclude<Category, 'color'>; id: string }) {
  const { look, combatClass, name } = useCreator();
  const cfg = useMemo(() => ({ schema: 1 as const, id: `thumb:${cat}:${id}`, name, combatClass, look: sanitizeLook({ ...look, [cat]: id }, combatClass) }), [cat, id, look, combatClass, name]);
  const url = useFactoryRender(cfg, 176, cat === 'accessory' ? 'bust' : 'full');
  return url ? <img className={`item__img item__img--${cat}`} src={url} alt="" draggable={false} /> : <span className="item__glyph"><PartGlyph cat={cat} id={id} /></span>;
}

function Wardrobe() {
  const { tab, setTab, look, combatClass, setPart, setColor } = useCreator();
  const track = useRef<HTMLDivElement>(null);
  const items = tab === 'color' ? [] : optionsFor(tab, look.base, combatClass);
  const current = tab === 'color' ? '' : look[tab];
  const scroll = (d: number) => track.current?.scrollBy({ left: d * track.current.clientWidth * 0.8, behavior: 'smooth' });
  return (
    <div className="wardrobe">
      <div className="tabs" role="tablist" aria-label="Customize">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" id={`tab-${t.id}`} aria-label={t.label} title={t.label} aria-selected={tab === t.id} aria-controls="wardrobe-panel" className={`tab ${tab === t.id ? 'is-active' : ''}`} onClick={() => setTab(t.id)}>{t.icon}<span className="tab__label">{t.label}</span></button>
        ))}
      </div>
      <div className="wardrobe__body" id="wardrobe-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {tab !== 'color' ? (
          <>
            <button type="button" className="arrow arrow--sm" aria-label="Scroll items left" onClick={() => scroll(-1)}><Icon name="chevronLeft" size={28} /></button>
            <div className="carousel" ref={track}>
              {items.map((o) => (
                <button key={o.id} type="button" className={`item ${o.id === current ? 'is-active' : ''}`} aria-pressed={o.id === current} onClick={() => setPart(tab, o.id)} title={o.desc ?? o.label} style={{ ['--outfit' as string]: look.outfitColor }}>
                  <ItemThumb cat={tab} id={o.id} />
                  <span className="item__label">{o.label}</span>
                </button>
              ))}
            </div>
            <button type="button" className="arrow arrow--sm" aria-label="Scroll items right" onClick={() => scroll(1)}><Icon name="chevronRight" size={28} /></button>
          </>
        ) : <p className="wardrobe__hint">Pick an outfit colour. It tints the outfit only — never stats.</p>}
        <div className="swatches" role="radiogroup" aria-label="Outfit colour">
          {SWATCHES.map((s) => (
            <button key={s.id} type="button" role="radio" aria-checked={look.outfitColor.toLowerCase() === s.hex} aria-label={s.label} title={s.label} className={`swatch ${look.outfitColor.toLowerCase() === s.hex ? 'is-active' : ''}`} style={{ ['--sw' as string]: s.hex }} onClick={() => setColor(s.hex)} />
          ))}
        </div>
      </div>
    </div>
  );
}

export default function Create() {
  const nav = useNavigate();
  const s = useCreator();
  const config = useMemo(() => s.config(), [s.name, s.combatClass, s.look]); // eslint-disable-line react-hooks/exhaustive-deps
  const preview = useRef<PreviewHandle>(null);
  const [status, setStatus] = useState<LaunchStatusResponse | null>(null);
  const [portrait, setPortrait] = useState<string | null>(null);
  const [tokErrors, setTokErrors] = useState<FieldErrors>({});
  const step = s.step;

  useEffect(() => { document.title = 'Create a Character — Elf Royale'; void getLaunchStatus().then(setStatus); }, []);
  useEffect(() => {
    const q = Number(new URLSearchParams(window.location.search).get('step'));
    if (localStorage.getItem('elfroyale.pendingLaunch')) s.setStep(4);
    else if (q >= 1 && q <= 4) s.setStep(q as Step);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Token artwork: the factory's full-body render on the creator's teal spotlight; falls back to the live preview.
  const takePortrait = async () => {
    const f = await loadFactory();
    if (f?.renderPortrait) {
      try {
        const fig = await (f.renderPortrait as (c: typeof config, n: number, o?: unknown) => Promise<string>)(config, 512, { framing: 'full', backdrop: 'transparent' });
        const img = new Image(); img.src = fig; await img.decode();
        const cv = document.createElement('canvas'); cv.width = cv.height = 512; const ctx = cv.getContext('2d')!;
        const g = ctx.createRadialGradient(256, 210, 20, 256, 256, 370); g.addColorStop(0, '#2a8a8f'); g.addColorStop(0.5, '#134257'); g.addColorStop(1, '#081631');
        ctx.fillStyle = g; ctx.fillRect(0, 0, 512, 512); ctx.drawImage(img, 0, 0, 512, 512);
        setPortrait(cv.toDataURL('image/png')); return;
      } catch { /* fall back */ }
    }
    const u = preview.current?.snapshot(512); if (u) setPortrait(u);
  };
  useEffect(() => {
    if (step !== 4) return;
    if (!s.token.name && !s.token.ticker) s.setToken({ name: config.name, ticker: config.name.replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase() });
    const t = setTimeout(() => { void takePortrait(); }, 300);
    return () => clearTimeout(t);
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps

  const tryBattle = () => {
    const saved = saveCustomCharacter(config, portrait ?? preview.current?.snapshot(256) ?? undefined);
    toast(`${config.name} saved as an unlaunched preview`, 'info');
    nav(`/battle?preview=${encodeURIComponent(saved.config.id)}`);
  };

  const next = () => s.setStep(Math.min(4, step + 1) as Step);

  return (
    <SiteShell className="create-page">
      <div className="create">
        <header className="create__banner">
          <h1><span className="create__ribbon">Create Your Character</span></h1>
        </header>

        <div className={`create__grid step-${step}`}>
          <div className="create__rail">
            <Stepper step={step} onStep={s.setStep} />
            <SummaryCard />
          </div>

          <section className="bench" aria-label="Character workbench">
            <span className="panel__snow" aria-hidden="true" />
            {step < 4 ? (
              <div className="bench__left">
                <h2 className="h-side h-side--center">Base Model</h2>
                <div className="basegrid">
                  {BASE_IDS.map((id) => <BaseTile key={id} id={id} active={s.look.base === id} onPick={() => s.setBase(id)} />)}
                </div>
              </div>
            ) : (
              <div className="bench__left bench__left--form">
                <h2 className="h-side">Token Details</h2>
                <TokenForm errors={tokErrors} />
              </div>
            )}

            <div className="bench__stage">
              <PreviewStage ref={preview} config={config} />
            </div>
            {step < 4 && <div className="bench__wardrobe"><Wardrobe /></div>}

            <div className="bench__right">
              {step < 4 ? <ClassPanel /> : (
                <LaunchPanel status={status} portrait={portrait} onRetakePortrait={() => { void takePortrait(); }} onTryBattle={tryBattle} errors={tokErrors} setErrors={setTokErrors} />
              )}
            </div>

            <div className="bench__actions">
              {step < 4 ? (
                <>
                  <button type="button" className="outline-btn bench__try" onClick={tryBattle}><Icon name="swords" size={20} /><span>Try in battle</span></button>
                  <CandyButton tone="green" size="xl" className="bench__continue" onClick={next}>Continue<Icon name="chevronRight" size={30} /></CandyButton>
                </>
              ) : (
                <>
                  <CandyButton tone="navy" icon="arrowLeft" onClick={() => s.setStep(3)}>Back to character</CandyButton>
                  <button type="button" className="outline-btn" onClick={tryBattle}><Icon name="swords" size={20} /><span>Try in battle</span></button>
                </>
              )}
            </div>
            <p className="create__note">Try in battle saves an unlaunched preview on this device for practice against the AI. It isn't a coin and other players can't see it.</p>
          </section>
        </div>
      </div>
    </SiteShell>
  );
}
