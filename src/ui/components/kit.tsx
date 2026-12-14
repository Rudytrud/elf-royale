// Shared UI kit: candy buttons, snow-capped panels, pills, Spirit droplet,
// class chip, progress bar, stat rows, empty/unavailable states, gold titles.
import type { ButtonHTMLAttributes, ReactNode, AnchorHTMLAttributes } from 'react';
import { Link } from 'react-router-dom';
import { Icon, CLASS_ICON } from './Icon';
import type { CombatClass } from '../../sim/config';
import { CLASS_LABEL } from '../../sim/config';

type Tone = 'green' | 'red' | 'navy' | 'gold';
type Size = 'sm' | 'md' | 'lg' | 'xl';
interface CandyCommon { tone?: Tone; size?: Size; icon?: string; block?: boolean; children?: ReactNode; className?: string }

const candyCls = (tone: Tone, size: Size, block?: boolean, extra?: string) => `candy candy--${tone} candy--${size}${block ? ' candy--block' : ''}${extra ? ` ${extra}` : ''}`;

export function CandyButton({ tone = 'green', size = 'md', icon, block, children, className, ...rest }: CandyCommon & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className={candyCls(tone, size, block, className)} {...rest}>
      {icon && <Icon name={icon} size={size === 'xl' ? 30 : size === 'lg' ? 24 : size === 'sm' ? 16 : 20} />}
      {children && <span>{children}</span>}
    </button>
  );
}
export function CandyLink({ tone = 'green', size = 'md', icon, block, children, className, to, ...rest }: CandyCommon & { to: string } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'>) {
  const ext = /^https?:/.test(to);
  const inner = (<>{icon && <Icon name={icon} size={size === 'xl' ? 30 : size === 'lg' ? 24 : size === 'sm' ? 16 : 20} />}{children && <span>{children}</span>}</>);
  return ext
    ? <a className={candyCls(tone, size, block, className)} href={to} target="_blank" rel="noopener noreferrer" {...rest}>{inner}</a>
    : <Link className={candyCls(tone, size, block, className)} to={to} {...rest}>{inner}</Link>;
}

export function Panel({ children, className = '', snow = true, as: As = 'section', ...rest }: { children: ReactNode; className?: string; snow?: boolean; as?: 'section' | 'div' | 'aside' | 'article' } & Record<string, unknown>) {
  return (
    <As className={`panel ${snow ? 'panel--snow' : ''} ${className}`} {...rest}>
      {snow && <span className="panel__snow" aria-hidden="true" />}
      {children}
    </As>
  );
}

export function GoldTitle({ children, as: As = 'h1', className = '', icon }: { children: ReactNode; as?: 'h1' | 'h2' | 'h3'; className?: string; icon?: string }) {
  return <As className={`gold-title ${className}`}>{icon && <Icon name={icon} className="gold-title__icon" size={44} />}<span data-text={typeof children === 'string' ? children : undefined}>{children}</span></As>;
}

export interface PillOpt<T extends string> { value: T; label: string; icon?: string; title?: string }
export function Pills<T extends string>({ options, value, onChange, label, className = '', size = 'md' }: { options: PillOpt<T>[]; value: T; onChange: (v: T) => void; label: string; className?: string; size?: 'sm' | 'md' }) {
  return (
    <div className={`pills pills--${size} ${className}`} role="tablist" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="tab" aria-selected={o.value === value} title={o.title}
          className={`pill ${o.value === value ? 'is-active' : ''}`} onClick={() => onChange(o.value)}>
          {o.icon && <Icon name={o.icon} size={size === 'sm' ? 16 : 20} />}<span>{o.label}</span>
        </button>
      ))}
    </div>
  );
}

export function SpiritDrop({ cost, size = 'md' }: { cost: number; size?: 'sm' | 'md' | 'lg' }) {
  return (
    <span className={`spirit spirit--${size}`} title={`Spirit cost ${cost}`} aria-label={`Spirit cost ${cost}`}>
      <svg viewBox="0 0 24 28" aria-hidden="true"><path d="M12 1C12 1 2.5 11.6 2.5 17.6a9.5 9.5 0 0 0 19 0C21.5 11.6 12 1 12 1Z" /><path className="spirit__hi" d="M7.2 16.2c.2-2.4 1.8-4.9 3.2-6.6" /></svg>
      <b>{cost}</b>
    </span>
  );
}

export function ClassChip({ cls, compact }: { cls: CombatClass; compact?: boolean }) {
  return <span className={`class-chip class-chip--${cls}`}><Icon name={CLASS_ICON[cls]} size={compact ? 14 : 16} /><span>{CLASS_LABEL[cls]}</span></span>;
}

export function ProgressBar({ value, label, tone = 'green' }: { value: number; label?: string; tone?: 'green' | 'gold' | 'spirit' }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className={`progress progress--${tone}`} role="progressbar" aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <span style={{ width: `${v}%` }} />
    </div>
  );
}

export function StatRow({ icon, label, value, tone }: { icon: string; label: ReactNode; value: ReactNode; tone?: string }) {
  return (
    <div className={`stat-row ${tone ? `stat-row--${tone}` : ''}`}>
      <Icon name={icon} size={22} className="stat-row__icon" />
      <span className="stat-row__label">{label}</span>
      <span className="stat-row__value">{value}</span>
    </div>
  );
}

export function EmptyState({ icon = 'snowflake', title, children, action }: { icon?: string; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <span className="empty__badge"><Icon name={icon} size={30} /></span>
      <h3 className="empty__title">{title}</h3>
      {children && <p className="empty__text">{children}</p>}
      {action && <div className="empty__action">{action}</div>}
    </div>
  );
}

export function Unavailable({ children = 'Market data unavailable', small }: { children?: ReactNode; small?: boolean }) {
  return <div className={`unavail ${small ? 'unavail--sm' : ''}`}><Icon name="info" size={small ? 14 : 18} /><span>{children}</span></div>;
}

export function Skeleton({ w = '100%', h = 14, r = 6 }: { w?: number | string; h?: number; r?: number }) {
  return <span className="skel" style={{ width: w, height: h, borderRadius: r }} aria-hidden="true" />;
}

export function Badge({ children, tone = 'gold', icon }: { children: ReactNode; tone?: 'gold' | 'ice' | 'green' | 'red'; icon?: string }) {
  return <span className={`badge badge--${tone}`}>{icon && <Icon name={icon} size={14} />}{children}</span>;
}
