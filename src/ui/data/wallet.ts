// Wallet connection state is owned by the launchpad module (src/solana/wallet.ts)
// so the nav, the wallet modal and the Create flow share one connection.
// This module holds only the shell's wallet-modal state.
//   useWallet((s) => s.setOpen)(true)  -> opens the Connect Wallet modal (used by Create).
import { create } from 'zustand';
export { WALLETS, getProvider, shortAddress, type WalletId } from '../../solana/wallet';
export { useWallet as useSolanaWallet } from '../../solana/wallet';
export const useWalletModal = create<{ open: boolean; setOpen(o: boolean): void }>((set) => ({ open: false, setOpen: (open) => set({ open }) }));
/** Back-compat alias used by src/ui/create: the shell modal store. */
export const useWallet = useWalletModal;
