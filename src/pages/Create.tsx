// /create — Merry Mayhem character creator + launchpad (approved design: merry-mayhem-frontend/dist/app.js creator()).
// Live 3D preview, real parts registry options, real draft store and the real wallet launch flow.
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { MMShell, MMPage } from '../ui/mm/MMShell';
import { CLASS_LABEL } from '../ui/mm/roster';
import { toast } from '../ui/components/Toast';
import { loadFactory } from '../ui/data/factory';
import { BASES, BASE_IDS, SWATCHES, validateLook } from '../assets/parts';
import { CLASS_STATS } from '../sim/config';
import type { BaseModelId } from '../game/characterConfig';
import { useCreator, optionsFor } from '../ui/create/useCreator';
import { PreviewStage, type PreviewHandle } from '../ui/create/PreviewStage';
import { LaunchPanel } from '../ui/create/LaunchStep';
import { getLaunchStatus } from '../solana/launchClient';
import { cleanTicker, LIMITS, sanitizeToken, type FieldErrors, type LaunchStatusResponse, type TokenForm } from '../solana/launchShared';
import { saveCustomCharacter } from '../data/customCharacters';
import { importLegacyDraft } from '../ui/mm/create/legacyDraft';
import '../ui/mm/create/creator-mm.css';

importLegacyDraft();

/** approved design swatches (presets); the model system accepts any #rrggbb, offered via the custom picker */
const PRESETS = [
  { hex: '#286344', label: 'Evergreen' }, { hex: '#8f3545', label: 'Berry red' }, { hex: '#35689c', label: 'Frost blue' },
  { hex: '#b99a53', label: 'Antique gold' }, { hex: '#694d87', label: 'Plum' }, { hex: '#5f6976', label: 'Slate' },
];
const colorName = (hex: string) => PRESETS.find((p) => p.hex === hex)?.label ?? SWATCHES.find((p) => p.hex === hex)?.label ?? hex;

function download(name: string, obj: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function TokField({ id, label, errors, max, area, placeholder, optional, onEdit }: {
  id: keyof TokenForm; label: string; errors: FieldErrors; max?: number; area?: boolean; placeholder?: string; optional?: boolean; onEdit(id: string): void;
}) {
  const value = useCreator((s) => (s.token[id] as string | undefined) ?? '');
  const setToken = useCreator((s) => s.setToken);
  const err = errors[id];
  const change = (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setToken({ [id]: id === 'ticker' ? cleanTicker(e.target.value) : e.target.value }); onEdit(id);
  };
  const common = { id: `tok-${id}`, name: id, value, maxLength: max, placeholder, onChange: change, 'aria-invalid': !!err || undefined, 'aria-describedby': err ? `tok-${id}-err` : undefined };
  return (
    <div className="mm-field">
      <label htmlFor={`tok-${id}`}>{label}{optional && <span className="mm-muted mm-optional"> (optional)</span>}{max && area && <span className="mm-muted mm-count">{value.length}/{max}</span>}</label>
      {area ? <textarea {...common} /> : <input type="text" autoComplete="off" spellCheck={false} {...common} />}
      {err && <p className="mm-field-err" id={`tok-${id}-err`}>{err}</p>}
    </div>
  );
}

export default function Create() {
  const nav = useNavigate();
  const s = useCreator();
  const { look, combatClass } = s;
  const config = useMemo(() => s.config(), [s.name, s.combatClass, s.look]); // eslint-disable-line react-hooks/exhaustive-deps
  const preview = useRef<PreviewHandle>(null);
  const launchRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<LaunchStatusResponse | null>(null);
  const [portrait, setPortrait] = useState<string | null>(null);
  const [tokErrors, setTokErrors] = useState<FieldErrors>({});
  const [launchSeen, setLaunchSeen] = useState(false);

  const base = BASES[look.base];
  const st = CLASS_STATS[combatClass];
  const outfits = optionsFor('outfit', look.base, combatClass);
  const armors = optionsFor('armor', look.base, combatClass);
  const weapons = optionsFor('weapon', look.base, combatClass);
  const accessories = optionsFor('accessory', look.base, combatClass);
  const color = look.outfitColor.toLowerCase();
  const isPreset = PRESETS.some((p) => p.hex === color);
  const labelOf = (list: { id: string; label: string }[], id: string) => list.find((o) => o.id === id)?.label ?? id;

  useEffect(() => { void getLaunchStatus().then(setStatus); }, []);
  // An interrupted launch (or ?step=4) jumps straight to the launch section.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('step');
    let pending = false; try { pending = !!localStorage.getItem('elfroyale.pendingLaunch'); } catch { /* storage blocked */ }
    if (pending || q === '4') setTimeout(() => launchRef.current?.scrollIntoView({ block: 'start' }), 300);
  }, []);
  // Render the token artwork only once the launch section is on screen (expensive on phones).
  useEffect(() => {
    const el = launchRef.current; if (!el) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setLaunchSeen(true); io.disconnect(); } }, { rootMargin: '200px' });
    io.observe(el); return () => io.disconnect();
  }, []);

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
  const cfgKey = JSON.stringify(config);
  useEffect(() => {
    if (!launchSeen) return;
    const t = setTimeout(() => { void takePortrait(); }, 1200);
    return () => clearTimeout(t);
  }, [launchSeen, cfgKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const clearErr = (id: string) => { if (tokErrors[id]) { const n = { ...tokErrors }; delete n[id]; setTokErrors(n); } };

  const tryBattle = () => {
    const saved = saveCustomCharacter(config, portrait ?? preview.current?.snapshot(256) ?? undefined);
    toast(`${config.name} saved as an unlaunched preview`, 'info');
    nav(`/battle?preview=${encodeURIComponent(saved.config.id)}`);
  };

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!s.name.trim()) { toast('Enter a character name first'); nameRef.current?.focus(); return; }
    const bad = validateLook(look, combatClass);
    if (bad.length) { toast(bad[0]); return; }
    // drafts may be incomplete; only flag fields that are filled in but invalid
    const { errors } = sanitizeToken(s.token);
    const filled = Object.fromEntries(Object.entries(errors).filter(([k]) => ((s.token as unknown as Record<string, string | undefined>)[k] ?? '').trim()));
    setTokErrors(filled);
    s.setToken({}); // persists the draft through the store
    toast(Object.keys(filled).length ? 'Draft saved. Some token details need fixing before launch.' : 'Character draft saved on this device');
  };

  const exportDraft = () => {
    download('merry-mayhem-character-draft.json', {
      schemaVersion: 1, base: look.base, name: config.name, color, outfit: look.outfit, armor: look.armor, weapon: look.weapon,
      accessory: look.accessory, role: combatClass, ticker: s.token.ticker, description: s.token.description,
    });
    toast('Configuration exported');
  };

  return (
    <MMShell title="Create your character">
      <MMPage title="Create your character" desc="Choose a template and prepare a launch. All verified characters become available to players at no cost.">
        <div className="mm-creator">
          <div className="mm-panel mm-creator-preview">
            <div className="mm-viewer mm-create-viewer">
              <span className="mm-cost" title="Spirit cost">{st.cost}</span>
              <PreviewStage ref={preview} config={config} />
            </div>
            <h2 id="preview-name">{config.name}</h2>
            <p id="preview-meta" className="mm-muted mm-preview-meta">{CLASS_LABEL[combatClass]} · {labelOf(outfits, look.outfit)} outfit · {labelOf(weapons, look.weapon)}</p>
            <div className="mm-inline" style={{ marginTop: 12 }}>
              <span id="preview-color" className="mm-color-chip" style={{ background: color }} />
              <span className="mm-muted" style={{ fontSize: 14 }}>Selected color · {colorName(color)}</span>
            </div>
            <p className="mm-notice">Live 3D preview of the real game model. It updates with every change and matches how this character appears in battle. Drag to rotate. Looks never change combat stats.</p>
          </div>

          <form id="create-form" className="mm-panel" onSubmit={save} noValidate>
            <div className="mm-step-label">Character design</div>
            <div className="mm-field">
              <label htmlFor="base">Base template</label>
              <select id="base" name="base" value={look.base} onChange={(e) => s.setBase(e.target.value as BaseModelId)}>
                {BASE_IDS.map((id) => <option key={id} value={id}>{BASES[id].label}</option>)}
              </select>
            </div>
            <div className="mm-field">
              <label htmlFor="name">Character name</label>
              <input ref={nameRef} id="name" name="name" maxLength={LIMITS.charName} placeholder="Your character name" autoComplete="off" value={s.name} onChange={(e) => s.setName(e.target.value)} />
            </div>
            <div className="mm-formrow">
              <div className="mm-field">
                <label htmlFor="role">Combat class</label>
                <select id="role" name="role" value={combatClass} onChange={(e) => s.setClass(e.target.value as typeof combatClass)} aria-describedby="role-note">
                  {base.classes.map((c) => <option key={c} value={c}>{CLASS_LABEL[c]} · {CLASS_STATS[c].cost} Spirit</option>)}
                </select>
              </div>
              <div className="mm-field">
                <label htmlFor="outfit">Outfit</label>
                <select id="outfit" name="outfit" value={look.outfit} onChange={(e) => s.setPart('outfit', e.target.value)}>
                  {outfits.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                </select>
              </div>
            </div>
            <p id="role-note" className="mm-notice mm-role-note"><b>{st.abilityName}.</b> {st.abilityText} Health {st.hp} · Damage {st.damage}.</p>
            <div className="mm-field" role="group" aria-labelledby="color-label">
              <label id="color-label">Outfit color</label>
              <div className="mm-swatches">
                {PRESETS.map((p) => (
                  <button key={p.hex} type="button" className={`mm-swatch${color === p.hex ? ' mm-selected' : ''}`} style={{ ['--swatch' as string]: p.hex }}
                    aria-label={`Select ${p.label}`} aria-pressed={color === p.hex} title={p.label} onClick={() => s.setColor(p.hex)} />
                ))}
                <label className={`mm-swatch mm-swatch-custom${!isPreset ? ' mm-selected' : ''}`} style={{ ['--swatch' as string]: 'conic-gradient(#c1121f,#d9a02b,#1f7a3a,#2a5aa8,#6d2f9e,#c1121f)' }} title="Custom color">
                  <span className="mm-sr">Custom color</span>
                  <input type="color" value={color} onChange={(e) => s.setColor(e.target.value.toLowerCase())} />
                </label>
              </div>
            </div>
            <div className="mm-formrow">
              <div className="mm-field">
                <label htmlFor="weapon">Weapon appearance</label>
                <select id="weapon" name="weapon" value={look.weapon} onChange={(e) => s.setPart('weapon', e.target.value)}>
                  {weapons.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                </select>
              </div>
              <div className="mm-field">
                <label htmlFor="accessory">Accessory</label>
                <select id="accessory" name="accessory" value={look.accessory} onChange={(e) => s.setPart('accessory', e.target.value)}>
                  {accessories.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                </select>
              </div>
            </div>
            <div className="mm-field">
              <label htmlFor="armor">Armor</label>
              <select id="armor" name="armor" value={look.armor} onChange={(e) => s.setPart('armor', e.target.value)}>
                {armors.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
              </select>
            </div>

            <hr className="mm-divider" />
            <div className="mm-step-label">Token details</div>
            <TokField id="name" label="Token name" errors={tokErrors} max={LIMITS.name} placeholder={config.name} onEdit={clearErr} />
            <TokField id="ticker" label="Ticker" errors={tokErrors} max={LIMITS.ticker} placeholder="e.g. ELF" onEdit={clearErr} />
            <TokField id="description" label="Description" errors={tokErrors} max={LIMITS.description} area placeholder="Tell players about your character" onEdit={clearErr} />
            <TokField id="website" label="Website" errors={tokErrors} optional placeholder="https://…" onEdit={clearErr} />
            <div className="mm-formrow">
              <TokField id="x" label="X" errors={tokErrors} optional placeholder="@handle" onEdit={clearErr} />
              <TokField id="telegram" label="Telegram" errors={tokErrors} optional placeholder="t.me/group" onEdit={clearErr} />
            </div>
            <div className="mm-inline">
              <button className="mm-btn mm-btn-primary" type="submit">Save character draft</button>
              <button className="mm-btn mm-btn-outline" type="button" onClick={exportDraft}>Export configuration</button>
              <button className="mm-btn mm-btn-outline" type="button" onClick={tryBattle}>Try in battle</button>
            </div>
            <p className="mm-notice">Drafts are saved on this device as you edit. Try in battle saves an unlaunched practice preview; it isn't a coin and other players can't see it.</p>

            <hr className="mm-divider" />
            <div ref={launchRef} className="mm-launch" id="launch">
              {status === null && <div className="mm-status-note" role="status">Checking the launch service…</div>}
              <LaunchPanel status={status} portrait={portrait} onRetakePortrait={() => { void takePortrait(); }} onTryBattle={tryBattle} errors={tokErrors} setErrors={setTokErrors} />
            </div>
          </form>
        </div>
      </MMPage>
    </MMShell>
  );
}
