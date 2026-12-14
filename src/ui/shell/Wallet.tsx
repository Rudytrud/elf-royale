import { useEffect, useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { useSolanaWallet as useWallet, useWalletModal, WALLETS, getProvider, type WalletId } from '../data/wallet';
import { shortAddr } from '../data/format';
import { toast } from '../components/Toast';

const MARK: Record<WalletId, JSX.Element> = {
  phantom: <svg viewBox="0 0 40 40" aria-hidden="true"><rect width="40" height="40" rx="10" fill="#ab9ff2" /><path d="M8 22.5C8 15 13.6 9 20.6 9 27.4 9 32 14.4 32 20.6c0 6.4-4.6 10.4-9.4 10.4-1.6 0-2.4-1-2.4-1s-1 2-3.4 2C12 32 8 28 8 22.5Z" fill="#fff" /><circle cx="18" cy="19" r="2" fill="#ab9ff2" /><circle cx="25" cy="19" r="2" fill="#ab9ff2" /></svg>,
  solflare: <svg viewBox="0 0 40 40" aria-hidden="true"><rect width="40" height="40" rx="10" fill="#fc7227" /><circle cx="20" cy="20" r="7" fill="#ffef46" /><path d="M20 6v6M20 28v6M6 20h6M28 20h6M10 10l4 4M26 26l4 4M30 10l-4 4M14 26l-4 4" stroke="#ffef46" strokeWidth="3" strokeLinecap="round" /></svg>,
  backpack: <svg viewBox="0 0 40 40" aria-hidden="true"><rect width="40" height="40" rx="10" fill="#e33e3f" /><path d="M14 13a6 6 0 0 1 12 0v1h1.5a2.5 2.5 0 0 1 2.5 2.5V30a2 2 0 0 1-2 2H12a2 2 0 0 1-2-2V16.5A2.5 2.5 0 0 1 12.5 14H14v-1Zm3 0v1h6v-1a3 3 0 0 0-6 0Zm-3 8h12v4H14v-4Z" fill="#fff" /></svg>,
};

export function WalletButton() {
  const { address, disconnect, restore } = useWallet();
  const setOpen = useWalletModal((s) => s.setOpen);
  useEffect(() => { void restore(); }, [restore]);
  if (address) {
    return (
      <button type="button" className="candy candy--navy candy--md nav__wallet" onClick={() => { void disconnect(); toast('Wallet disconnected', 'info'); }} title="Disconnect wallet">
        <Icon name="wallet" size={20} /><span className="nav__wallet-txt">{shortAddr(address)}</span>
      </button>
    );
  }
  return (
    <button type="button" className="candy candy--green candy--md nav__wallet" onClick={() => setOpen(true)} aria-haspopup="dialog">
      <Icon name="wallet" size={20} /><span className="nav__wallet-txt">Connect Wallet</span>
    </button>
  );
}

export function WalletModal() {
  const { connect, connecting, error, address } = useWallet();
  const { open, setOpen } = useWalletModal();
  const [pending, setPending] = useState<WalletId | null>(null);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current; if (!d) return;
    if (open && !d.open) d.showModal?.();
    if (!open && d.open) d.close();
  }, [open]);
  useEffect(() => { if (address) toast(`Wallet connected: ${shortAddr(address)}`); }, [address]);
  return (
    <dialog ref={ref} className="modal" aria-labelledby="wallet-title" onClose={() => setOpen(false)} onClick={(e) => { if (e.target === ref.current) setOpen(false); }}>
      <div className="modal__card panel panel--snow">
        <span className="panel__snow" aria-hidden="true" />
        <button type="button" className="modal__x" aria-label="Close" onClick={() => setOpen(false)}><Icon name="close" size={20} /></button>
        <h2 id="wallet-title" className="modal__title">Connect a wallet</h2>
        <p className="modal__lead">Only needed to launch or trade a character token. Battles, decks and practice work without one.</p>
        <ul className="wallets">
          {WALLETS.map((w) => {
            const installed = typeof window !== 'undefined' && !!getProvider(w.id);
            return (
              <li key={w.id}>
                {installed ? (
                  <button type="button" className="wallet-opt" onClick={async () => { setPending(w.id); const a = await connect(w.id); setPending(null); if (a) setOpen(false); }} disabled={connecting}>
                    <span className="wallet-opt__mark">{MARK[w.id]}</span>
                    <span className="wallet-opt__name">{w.name}</span>
                    <span className="wallet-opt__state">{connecting && pending === w.id ? 'Approve in wallet…' : 'Detected'}</span>
                  </button>
                ) : (
                  <a className="wallet-opt is-missing" href={w.installUrl} target="_blank" rel="noopener noreferrer">
                    <span className="wallet-opt__mark">{MARK[w.id]}</span>
                    <span className="wallet-opt__name">{w.name}</span>
                    <span className="wallet-opt__state">Install <Icon name="external" size={14} /></span>
                  </a>
                )}
              </li>
            );
          })}
        </ul>
        {error && <p className="modal__err" role="alert">{error}</p>}
      </div>
    </dialog>
  );
}
