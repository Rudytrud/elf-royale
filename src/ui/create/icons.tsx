// Creator-specific glyphs (24px grid, filled, same chunky carved style as the shared Icon set).
import { Icon } from '../components/Icon';

type P = { size?: number; className?: string };
const svg = (d: JSX.Element, { size = 24, className }: P) => <svg className={`ico ${className ?? ''}`} width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">{d}</svg>;

export const ShirtIcon = (p: P) => svg(<path d="M8.6 2.5 12 4.6l3.4-2.1 6.1 3.3-2.3 5.1-2.2-1V21.5H7V9.9l-2.2 1-2.3-5.1 6.1-3.3Zm1.2 6.7v2.3h4.4V9.2H9.8Z" />, p);
export const HelmetIcon = (p: P) => svg(<path d="M12 2.5c5.2 0 9 3.9 9 8.8v4.3l-2.6 2.6h-3.2v-5.8h-2.4v8.1h-1.6v-8.1H8.8v5.8H5.6L3 15.6v-4.3c0-4.9 3.8-8.8 9-8.8Zm0 2.7c-.7 0-1.2.5-1.2 1.2v3.3h2.4V6.4c0-.7-.5-1.2-1.2-1.2Z" />, p);
export const PaletteIcon = (p: P) => svg(<path d="M12 2.5c5.5 0 9.5 3.6 9.5 8.1 0 3-2.3 4.7-4.8 4.7h-1.6c-1 0-1.6.9-1.2 1.8l.4.9c.6 1.4-.4 3.5-2.3 3.5-5.3 0-9.5-4.2-9.5-9.5S6.7 2.5 12 2.5Zm-4.6 7.2a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2Zm2.6-4a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2Zm4.6.2a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2Zm3 3.6a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2Z" />, p);
export const RotateIcon = ({ dir, size = 26 }: { dir: 'left' | 'right'; size?: number }) => (
  <svg className="ico" width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={dir === 'right' ? { transform: 'scaleX(-1)' } : undefined}>
    <path d="M9.2 3.3v3.2h4.3a7.5 7.5 0 0 1 0 15H7.8v-3h5.7a4.5 4.5 0 0 0 0-9H9.2v3.2L3.6 8 9.2 3.3Z" />
  </svg>
);

/** Glyph for an item in a category carousel. */
export function PartGlyph({ cat, id, size = 34 }: { cat: string; id: string; size?: number }) {
  if (cat === 'outfit') return <ShirtIcon size={size} />;
  if (cat === 'armor') return id === 'none' ? <Icon name="close" size={size * 0.7} /> : <HelmetIcon size={size} />;
  if (cat === 'accessory') {
    const m: Record<string, string> = { crown: 'crown', santa_hat: 'hat', top_hat: 'hat', shako: 'hat', horns: 'axe', antlers: 'star', holly: 'snowflake', holly_garland: 'snowflake', bell_harness: 'star', bow_ribbon: 'star', flag: 'star' };
    return id === 'none' ? <Icon name="close" size={size * 0.7} /> : <Icon name={m[id] ?? 'star'} size={size} />;
  }
  const w: Record<string, string> = { sword_shield: 'shield', sabre_shield: 'shield', candy_sword: 'sword', twin_daggers: 'dagger', great_axe: 'axe', candy_hammer: 'axe', fists: 'fist', candy_bow: 'bow', crossbow: 'bow', snowflake_staff: 'snowflake', star_wand: 'star', snowballs: 'snowflake', lance: 'horse', rider_sword: 'sword', cannon: 'cannon', mortar: 'cannon' };
  return <Icon name={w[id] ?? 'sword'} size={size} />;
}
