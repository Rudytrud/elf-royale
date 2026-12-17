// Shared Merry Mayhem building blocks (approved markup from merry-mayhem-frontend/dist/app.js as React).
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { usePortrait } from '../data/portraits';
import { charPath } from '../data/routes';
import type { MMChar } from './roster';

/** approved art for starters; launched characters use the existing 3D portrait renderer (cached render) */
export function MMPortrait({ c, className = '', eager, showCost = true }: { c: MMChar; className?: string; eager?: boolean; showCost?: boolean }) {
  // approved art for starters: never start the 3D portrait renderer (it pulls three.js + model files)
  const rendered = usePortrait(c.art ? undefined : c.entry.config, 240, c.art ? undefined : c.entry.portraitUrl);
  const src = c.art ?? rendered;
  return (
    <div className={`mm-portrait ${className}`}>
      {showCost && Number.isFinite(c.cost) && <span className="mm-cost" title="Spirit cost">{c.cost}</span>}
      {src ? <img loading={eager ? 'eager' : 'lazy'} src={src} alt={c.name} onError={(e) => { const i = e.currentTarget; if (!i.dataset.fb) { i.dataset.fb = '1'; i.src = '/mm/crest.webp'; } }} />
        : <div className="mm-skeleton" style={{ width: '70%', height: '70%' }} aria-label={`${c.name} portrait loading`} />}
    </div>
  );
}

export function MMCard({ c, action }: { c: MMChar; action?: ReactNode }) {
  const to = charPath(c.entry);
  return (
    <article className="mm-char-card">
      <Link to={to} aria-label={`View ${c.name}`}><MMPortrait c={c} /></Link>
      <div className="mm-card-body">
        <div className="mm-card-meta"><span className="mm-role">{c.role}</span>{c.entry.token && <span className="mm-muted" style={{ fontSize: 12 }}>{c.entry.token.ticker}</span>}</div>
        <h3><Link to={to}>{c.name}</Link></h3>
        {action ?? <Link className="mm-btn mm-btn-outline mm-btn-small" to={to}>View character</Link>}
      </div>
    </article>
  );
}

export function MMGrid({ list, home, action }: { list: MMChar[]; home?: boolean; action?: (c: MMChar) => ReactNode }) {
  return <div className={`mm-char-grid${home ? ' mm-home-grid' : ''}`}>{list.map((c) => <MMCard key={c.id} c={c} action={action?.(c)} />)}</div>;
}
