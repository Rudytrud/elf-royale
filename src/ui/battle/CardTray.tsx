import { useEffect, useState, type PointerEvent as RPE } from 'react';
import type { CharacterConfig } from '../../game/characterConfig';
import { getPortrait } from '../../render/battle/adapters';
import { CLASS_LABEL } from '../../sim/config';

const CLASS_BG: Record<string, [string, string]> = {
  warrior: ['#3fa65a', '#185c2c'], archer: ['#f0a24a', '#8a4416'], knight: ['#e0574f', '#6e1714'], tank: ['#8fd3ff', '#2a5a9a'],
  cavalry: ['#7fb0ff', '#23407f'], mage: ['#ff7a6a', '#7a1622'], siege: ['#7ed37a', '#2a5a2a'], assassin: ['#b58ad8', '#43265e'],
  heavy: ['#c98a5a', '#4a2a1a'], support: ['#bfe6ff', '#3f6fa8'],
};

export function Portrait({ config, size = 160 }: { config?: CharacterConfig; size?: number }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    if (config) getPortrait(config, size).then((u) => { if (live) setUrl(u); }).catch(() => {});
    return () => { live = false; };
  }, [config?.id, size]);
  return url ? <img className="er-portrait" src={url} alt="" draggable={false} /> : <div className="er-portrait er-portrait-loading" />;
}

export function CostDrop({ cost, small }: { cost: number; small?: boolean }) {
  return (
    <span className={`er-drop${small ? ' sm' : ''}`} aria-label={`${cost} Spirit`}>
      <svg viewBox="0 0 32 40" aria-hidden><defs><linearGradient id="erdrop" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f39bff" /><stop offset=".5" stopColor="#c03ee6" /><stop offset="1" stopColor="#6e1596" /></linearGradient></defs>
        <path d="M16 2C16 2 4 17 4 25a12 12 0 0 0 24 0C28 17 16 2 16 2Z" fill="url(#erdrop)" stroke="#2a0a3a" strokeWidth="2.2" /><ellipse cx="11.5" cy="22" rx="3" ry="5" fill="#fff" opacity=".45" transform="rotate(20 11.5 22)" /></svg>
      <b>{cost}</b>
    </span>
  );
}

export interface CardProps {
  config?: CharacterConfig; cost: number; spirit: number; selected: boolean; shake: boolean; index: number;
  onPointerDown: (e: RPE<HTMLButtonElement>, i: number) => void;
}

export function BattleCard({ config, cost, spirit, selected, shake, index, onPointerDown }: CardProps) {
  const affordable = spirit >= cost;
  const fill = Math.min(1, spirit / cost);
  const [a, b] = CLASS_BG[config?.combatClass ?? 'warrior'] ?? CLASS_BG.warrior;
  return (
    <button
      type="button"
      className={`er-card${selected ? ' sel' : ''}${affordable ? '' : ' poor'}${shake ? ' shake' : ''}`}
      style={{ ['--ca' as string]: a, ['--cb' as string]: b }}
      onPointerDown={(e) => onPointerDown(e, index)}
      aria-label={`${config?.name ?? 'Card'} — ${cost} Spirit${affordable ? '' : ' (not enough Spirit)'}`}
      aria-pressed={selected}
    >
      <span className="er-card-art"><Portrait config={config} /></span>
      {!affordable && <span className="er-card-fill" style={{ width: `${fill * 100}%` }} />}
      <CostDrop cost={cost} />
      <span className="sr-only">{config ? `${config.name}, ${CLASS_LABEL[config.combatClass]}` : ''}</span>
    </button>
  );
}

export function NextCard({ config, cost, spirit = 99 }: { config?: CharacterConfig; cost: number; spirit?: number }) {
  const [a, b] = CLASS_BG[config?.combatClass ?? 'warrior'] ?? CLASS_BG.warrior;
  return (
    <div className="er-next" aria-label={`Next card: ${config?.name ?? ''}`}>
      <span className="er-next-label">Next</span>
      <span className="er-card er-card-next" data-spirit={spirit} style={{ ['--ca' as string]: a, ['--cb' as string]: b }}>
        <span className="er-card-art"><Portrait config={config} size={128} /></span>
        <CostDrop cost={cost} small />
      </span>
    </div>
  );
}
