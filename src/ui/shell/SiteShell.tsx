import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import '../site.css';
import { LogoCrest } from '../components/LogoCrest';
import { Icon } from '../components/Icon';
import { ToastHost } from '../components/Toast';
import { WalletButton, WalletModal } from './Wallet';

const LINKS = [
  { to: '/play', label: 'Play' },
  { to: '/create', label: 'Launchpad' },
  { to: '/explore', label: 'Explore' },
  { to: '/decks', label: 'Deck Builder' },
  { to: '/leaderboard', label: 'Leaderboard' },
];

function Snowfall() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current; if (!cv) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    let w = 0, h = 0, raf = 0, last = performance.now();
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    const resize = () => { w = cv.clientWidth; h = cv.clientHeight; cv.width = w * dpr; cv.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
    resize();
    const n = Math.round(Math.min(110, (w * h) / 16000));
    const flakes = Array.from({ length: n }, () => ({ x: Math.random() * w, y: Math.random() * h, r: 0.8 + Math.random() * 2.4, v: 14 + Math.random() * 30, s: Math.random() * 6.28, a: 0.35 + Math.random() * 0.55 }));
    const tick = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000); last = t;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#fff';
      for (const f of flakes) {
        f.y += f.v * dt * (0.6 + f.r / 3); f.s += dt * 0.8; f.x += Math.sin(f.s) * 10 * dt;
        if (f.y > h + 4) { f.y = -4; f.x = Math.random() * w; }
        ctx.globalAlpha = f.a; ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.283); ctx.fill();
      }
      raf = document.hidden ? 0 : requestAnimationFrame(tick);
    };
    const vis = () => { if (!document.hidden && !raf) { last = performance.now(); raf = requestAnimationFrame(tick); } };
    raf = requestAnimationFrame(tick);
    window.addEventListener('resize', resize); document.addEventListener('visibilitychange', vis);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', resize); document.removeEventListener('visibilitychange', vis); };
  }, []);
  return <canvas ref={ref} className="site__snow" aria-hidden="true" />;
}

export function SiteShell({ children, className = '', backdrop = true }: { children: ReactNode; className?: string; backdrop?: boolean }) {
  const [menu, setMenu] = useState(false);
  const loc = useLocation();
  useEffect(() => { setMenu(false); window.scrollTo(0, 0); }, [loc.pathname]);
  useEffect(() => {
    if (!menu) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(false); };
    document.addEventListener('keydown', k); document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', k); document.body.style.overflow = ''; };
  }, [menu]);
  return (
    <div className={`site ${className}`}>
      <a className="skip" href="#main">Skip to content</a>
      {backdrop && (
        <div className="site__backdrop" aria-hidden="true">
          <picture>
            <source media="(max-width: 900px)" srcSet="/brand/backdrop-1200.webp" type="image/webp" />
            <img src="/brand/backdrop.webp" alt="" decoding="async" {...{ fetchpriority: "high" }} />
          </picture>
          <Snowfall />
        </div>
      )}
      <header className="nav">
        <div className="nav__bar">
          <Link to="/" className="nav__logo" aria-label="Merry Mayhem home"><LogoCrest width={176} /></Link>
          <nav className="nav__links" aria-label="Main">
            {LINKS.map((l) => <NavLink key={l.to} to={l.to} className={({ isActive }) => `nav__link ${isActive ? 'is-active' : ''}`}>{l.label}</NavLink>)}
          </nav>
          <div className="nav__right">
            <WalletButton />
            <button type="button" className="nav__burger" aria-label={menu ? 'Close menu' : 'Open menu'} aria-expanded={menu} aria-controls="mobile-menu" onClick={() => setMenu(!menu)}>
              <Icon name={menu ? 'close' : 'menu'} size={24} />
            </button>
          </div>
        </div>
        <div id="mobile-menu" className={`nav__sheet ${menu ? 'is-open' : ''}`} hidden={!menu}>
          {LINKS.map((l) => <NavLink key={l.to} to={l.to} className={({ isActive }) => `nav__sheet-link ${isActive ? 'is-active' : ''}`}>{l.label}<Icon name="chevronRight" size={18} /></NavLink>)}
        </div>
      </header>
      <main id="main" className="site__main" tabIndex={-1}>{children}</main>
      <footer className="site__foot">
        <div className="site__drift" aria-hidden="true" />
        <div className="site__footbar">
          <span>Combat stats never depend on token price, market cap or holdings.</span>
          <span>No wallet needed to play. Tokens are not investment advice.</span>
        </div>
      </footer>
      <WalletModal />
      <ToastHost />
    </div>
  );
}
