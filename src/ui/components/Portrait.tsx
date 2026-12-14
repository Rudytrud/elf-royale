// Character portrait: head-and-shoulders render (face ~40% from the top) on a
// class-coloured radial backdrop. `breakout`: hats/crowns rise above the frame.
// Until the render is ready an illustrated class emblem is shown (never a blank box).
import type { RosterEntry } from '../../game/characterConfig';
import { usePortrait } from '../data/portraits';
import { HEADROOM } from '../data/portraitRenderer';
import { Icon, CLASS_ICON } from './Icon';

export const CLASS_GLOW: Record<string, string> = {
  warrior: '#2f9a45', archer: '#c9822a', knight: '#b3202a', tank: '#5fb6e8', cavalry: '#8a5a32',
  mage: '#7a4fd6', siege: '#c7861f', assassin: '#6b4b8f', heavy: '#a8341f', support: '#3f8fd0',
};
const RENDER_W = 240; // one cached render per character, reused everywhere

export function Portrait({ entry, className = '', eager, breakout }: { entry: RosterEntry; size?: number; className?: string; eager?: boolean; breakout?: boolean }) {
  const url = usePortrait(entry.config, RENDER_W, entry.portraitUrl);
  const cls = entry.config.combatClass;
  return (
    <div className={`portrait portrait--${cls} ${url ? 'has-img' : ''} ${breakout ? 'portrait--breakout' : ''} ${className}`} style={{ ['--glow' as string]: CLASS_GLOW[cls] ?? '#2a4b8a', ['--headroom' as string]: `${HEADROOM * 100}%` }}>
      <span className="portrait__bg" aria-hidden="true" />
      {url
        ? <span className="portrait__clip"><img src={url} alt="" loading={eager ? 'eager' : 'lazy'} draggable={false} /></span>
        : <span className="portrait__emblem" aria-hidden="true"><Icon name={CLASS_ICON[cls]} size={48} /></span>}
    </div>
  );
}
