// Merry Mayhem site shell: approved header / footer / dialog / toast design, wired to the existing
// wallet (src/solana/wallet), toast store and React Router routes. All styles are scoped under .mm-root
// (generated from the approved stylesheet), so the battle HUD and legacy pages are unaffected.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import './mm.css';
import './mm-extra.css';
import { useSolanaWallet, useWalletModal, WALLETS, getProvider, type WalletId } from '../data/wallet';
import { shortAddr } from '../data/format';
import { toast, useToasts } from '../components/Toast';

const NAV = [
  { to: '/', label: 'Home', end: true },
  { to: '/play', label: 'Play' },
  { to: '/explore', label: 'Explore', also: ['/character'] },
  { to: '/create', label: 'Launchpad' },
  { to: '/decks', label: 'My Deck' },
  { to: '/leaderboard', label: 'Leaderboard' },
];

export function Brand({ small = false }: { small?: boolean }) {
  return (
    <Link className={`mm-brand${small ? ' mm-small' : ''}`} to="/" aria-label="Merry Mayhem home">
      <img src="/mm/crest.webp" alt="" width={small ? 40 : 52} height={small ? 40 : 52} />
      <span>MERRY<span>MAYHEM</span></span>
    </Link>
  );
}

/** Approved dialog (native <dialog>, design styling) */
export function MMDialog({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current; if (!d) return;
    if (open && !d.open) d.showModal?.();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className="mm-dialog" aria-label={title} onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <button className="mm-close" type="button" aria-label="Close" onClick={onClose}>×</button>
      <div><h2>{title}</h2>{children}</div>
    </dialog>
  );
}

function WalletDialog() {
  const { connect, connecting, error, address } = useSolanaWallet();
  const { open, setOpen } = useWalletModal();
  const [pending, setPending] = useState<WalletId | null>(null);
  useEffect(() => { if (address) toast(`Wallet connected: ${shortAddr(address)}`); }, [address]);
  return (
    <MMDialog open={open} onClose={() => setOpen(false)} title="Connect wallet">
      <p>Only needed to launch a character token. Battles, decks and practice work without one. Merry Mayhem never asks for a seed phrase or private key.</p>
      <div className="mm-wallet-list">
        {WALLETS.map((w) => {
          const installed = typeof window !== 'undefined' && !!getProvider(w.id);
          return installed ? (
            <button key={w.id} type="button" className="mm-btn mm-btn-outline mm-btn-block" disabled={connecting}
              onClick={async () => { setPending(w.id); const a = await connect(w.id); setPending(null); if (a) setOpen(false); }}>
              {connecting && pending === w.id ? 'Approve in wallet…' : w.name}
            </button>
          ) : (
            <a key={w.id} className="mm-btn mm-btn-outline mm-btn-block" href={w.installUrl} target="_blank" rel="noopener noreferrer">Install {w.name}</a>
          );
        })}
      </div>
      {error && <p className="mm-notice" role="alert">{error}</p>}
      <p className="mm-notice">Play without a wallet any time.</p>
      <Link className="mm-btn mm-btn-primary" to="/play" onClick={() => setOpen(false)}>Play without a wallet</Link>
    </MMDialog>
  );
}

function WalletBtn() {
  const { address, disconnect, restore } = useSolanaWallet();
  const setOpen = useWalletModal((s) => s.setOpen);
  useEffect(() => { void restore(); }, [restore]);
  if (address) return <button className="mm-wallet mm-btn mm-btn-outline" type="button" title="Disconnect wallet" onClick={() => { void disconnect(); toast('Wallet disconnected', 'info'); }}>{shortAddr(address)}</button>;
  return <button className="mm-wallet mm-btn mm-btn-outline" type="button" aria-haspopup="dialog" onClick={() => setOpen(true)}>Connect wallet</button>;
}

function Toasts() {
  const list = useToasts((s) => s.list);
  const last = list[list.length - 1];
  return <div className={`mm-toast${last ? ' mm-visible' : ''}`} role="status" aria-live="polite">{last?.text ?? ''}</div>;
}

export function MMShell({ children, title }: { children: ReactNode; title?: string }) {
  const [menu, setMenu] = useState(false);
  const loc = useLocation();
  useEffect(() => { setMenu(false); window.scrollTo(0, 0); }, [loc.pathname]);
  useEffect(() => { document.title = title ? `Merry Mayhem — ${title}` : 'Merry Mayhem — The Winter Kingdom'; }, [title]);
  // the approved page background also behind iOS overscroll
  useEffect(() => { const b = document.body.style.background; document.body.style.background = '#0b1725'; return () => { document.body.style.background = b; }; }, []);
  // mobile menu: Escape or a tap outside closes it and returns focus to the toggle
  const toggleRef = useRef<HTMLButtonElement>(null); const headerRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!menu) return;
    const close = () => { setMenu(false); toggleRef.current?.focus(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    const onDown = (e: PointerEvent) => { if (headerRef.current && !headerRef.current.contains(e.target as Node)) close(); };
    document.addEventListener('keydown', onKey); document.addEventListener('pointerdown', onDown);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('pointerdown', onDown); };
  }, [menu]);
  const isActive = (n: (typeof NAV)[number]) => n.end ? loc.pathname === n.to : loc.pathname.startsWith(n.to) || !!n.also?.some((p) => loc.pathname.startsWith(p));
  return (
    <div className="mm-root">
      <header className="mm-header" ref={headerRef}>
        <div className="mm-navwrap">
          <Brand />
          <nav id="mm-nav" className={menu ? 'mm-open' : ''} aria-label="Main navigation">
            {NAV.map((n) => <NavLink key={n.to} to={n.to} end={n.end} className={isActive(n) ? 'mm-active' : ''} aria-current={isActive(n) ? 'page' : undefined}>{n.label}</NavLink>)}
          </nav>
          <WalletBtn />
          <button ref={toggleRef} className="mm-menu" type="button" aria-label="Toggle navigation" aria-controls="mm-nav" aria-expanded={menu} onClick={() => setMenu(!menu)}>☰</button>
        </div>
      </header>
      <main id="app" tabIndex={-1}>{children}</main>
      <footer className="mm-footer">
        <div className="mm-footer-inner">
          <Brand small />
          <span>Christmas strategy. Built for everyone.</span>
          <div><Link to="/play">Play</Link><Link to="/explore">Explore</Link><Link to="/create">Launchpad</Link></div>
        </div>
      </footer>
      <WalletDialog />
      <Toasts />
    </div>
  );
}

/** page frame: <div class="page"><div class="wrap"><div class="page-title">… */
export function MMPage({ title, desc, children }: { title: ReactNode; desc?: ReactNode; children: ReactNode }) {
  return (
    <div className="mm-page"><div className="mm-wrap">
      <div className="mm-page-title"><h1>{title}</h1>{desc && <p>{desc}</p>}</div>
      {children}
    </div></div>
  );
}

export function MMEmpty({ title, text, children }: { title: string; text: string; children?: ReactNode }) {
  return <div className="mm-empty"><h3>{title}</h3><p>{text}</p>{children}</div>;
}
