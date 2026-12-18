// Injected-wallet support (Phantom, Solflare, Backpack). We only ever ask the
// wallet to CONNECT, to SIGN a transaction the user reviews, and, only when the
// player chooses ranked online play, to sign one short human-readable message that
// proves they own the wallet (signProof: no transaction, no funds, never a login
// session). No private keys, no seed phrases, no auto-approve.
import { create } from 'zustand';
import type { VersionedTransaction } from '@solana/web3.js';

export type WalletId = 'phantom' | 'solflare' | 'backpack';

interface InjectedProvider {
  publicKey?: { toBase58(): string } | null;
  isConnected?: boolean;
  connect(opts?: { onlyIfTrusted?: boolean }): Promise<{ publicKey?: { toBase58(): string } } | void>;
  disconnect(): Promise<void>;
  signTransaction<T>(tx: T): Promise<T>;
  signMessage?(msg: Uint8Array, display?: 'utf8' | 'hex'): Promise<{ signature: Uint8Array } | Uint8Array>;
  on?(ev: string, cb: (...a: unknown[]) => void): void;
  off?(ev: string, cb: (...a: unknown[]) => void): void;
  removeListener?(ev: string, cb: (...a: unknown[]) => void): void;
}

export interface WalletInfo { id: WalletId; name: string; installUrl: string }
export const WALLETS: WalletInfo[] = [
  { id: 'phantom', name: 'Phantom', installUrl: 'https://phantom.com/download' },
  { id: 'solflare', name: 'Solflare', installUrl: 'https://solflare.com/download' },
  { id: 'backpack', name: 'Backpack', installUrl: 'https://backpack.app/downloads' },
];

export function getProvider(id: WalletId): InjectedProvider | null {
  if (typeof window === 'undefined') return null;
  const w = window as any;
  switch (id) {
    case 'phantom': { const p = w.phantom?.solana ?? (w.solana?.isPhantom ? w.solana : null); return p?.isPhantom ? p : null; }
    case 'solflare': { const p = w.solflare; return p?.isSolflare ? p : null; }
    case 'backpack': { const p = w.backpack?.solana ?? w.backpack; return p?.isBackpack || w.backpack ? p : null; }
  }
}

export function detectWallets(): WalletId[] { return WALLETS.map((w) => w.id).filter((id) => !!getProvider(id)); }

const LAST = 'elfroyale.lastWallet';

interface WalletState {
  wallet: WalletId | null;
  address: string | null;
  connecting: boolean;
  error: string | null;
  connect(id: WalletId): Promise<string | null>;
  disconnect(): Promise<void>;
  /** Signs only; the caller sends. Throws WalletRejectedError if the user declines. */
  signTransaction(tx: VersionedTransaction): Promise<VersionedTransaction>;
  /** Ranked online play only: signs a plain-text ownership message. Returns the base64 signature. */
  signProof(text: string): Promise<string>;
  restore(): Promise<void>;
}

export class WalletRejectedError extends Error { constructor() { super('You declined the request in your wallet. Nothing was signed or sent.'); } }

function isUserRejection(e: unknown) {
  const err = e as { code?: number; message?: string };
  return err?.code === 4001 || /reject|declin|cancel|denied/i.test(err?.message ?? '');
}

let detach: (() => void) | null = null;
function watch(p: InjectedProvider, set: (s: Partial<WalletState>) => void) {
  detach?.();
  const onDisconnect = () => set({ address: null, wallet: null });
  const onAccount = (pk: unknown) => set({ address: (pk as { toBase58?: () => string } | null)?.toBase58?.() ?? null });
  p.on?.('disconnect', onDisconnect); p.on?.('accountChanged', onAccount);
  detach = () => { const off = p.off ?? p.removeListener; off?.call(p, 'disconnect', onDisconnect); off?.call(p, 'accountChanged', onAccount); };
}

export const useWallet = create<WalletState>((set, get) => ({
  wallet: null, address: null, connecting: false, error: null,
  async connect(id) {
    const p = getProvider(id);
    if (!p) { set({ error: `${WALLETS.find((w) => w.id === id)!.name} is not installed in this browser.` }); return null; }
    set({ connecting: true, error: null });
    try {
      const r = await p.connect();
      const address = (r && (r as any).publicKey?.toBase58?.()) || p.publicKey?.toBase58() || null;
      if (!address) throw new Error('Wallet did not share an address.');
      set({ wallet: id, address, connecting: false });
      try { localStorage.setItem(LAST, id); } catch { /* private mode */ }
      watch(p, set);
      return address;
    } catch (e) {
      set({ connecting: false, error: isUserRejection(e) ? 'Connection request was declined.' : 'Could not connect to the wallet.' });
      return null;
    }
  },
  async disconnect() {
    const id = get().wallet;
    detach?.(); detach = null;
    set({ wallet: null, address: null });
    try { localStorage.removeItem(LAST); } catch { /* ignore */ }
    if (id) await getProvider(id)?.disconnect().catch(() => undefined);
  },
  async signTransaction(tx) {
    const id = get().wallet; const p = id ? getProvider(id) : null;
    if (!p || !get().address) throw new Error('Connect your wallet first.');
    try { return await p.signTransaction(tx); } catch (e) { if (isUserRejection(e)) throw new WalletRejectedError(); throw e; }
  },
  async signProof(text) {
    const id = get().wallet; const p = id ? getProvider(id) : null;
    if (!p || !get().address) throw new Error('Connect your wallet first.');
    if (!p.signMessage) throw new Error('This wallet cannot sign a message. Play casual instead, or use Phantom, Solflare or Backpack.');
    try {
      const r = await p.signMessage(new TextEncoder().encode(text), 'utf8');
      const sig = r instanceof Uint8Array ? r : r.signature;
      let bin = ''; for (const b of sig) bin += String.fromCharCode(b);
      return btoa(bin);
    } catch (e) { if (isUserRejection(e)) throw new WalletRejectedError(); throw e; }
  },
  async restore() {
    let id: WalletId | null = null;
    try { id = localStorage.getItem(LAST) as WalletId | null; } catch { /* ignore */ }
    const p = id ? getProvider(id) : null;
    if (!id || !p) return;
    try { // silent reconnect: only succeeds if the user already trusted this site
      const r = await p.connect({ onlyIfTrusted: true });
      const address = (r && (r as any).publicKey?.toBase58?.()) || p.publicKey?.toBase58() || null;
      if (address) { set({ wallet: id, address }); watch(p, set); }
    } catch { /* not trusted yet */ }
  },
}));

export const shortAddress = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
