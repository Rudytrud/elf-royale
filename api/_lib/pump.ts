// Builds the UNSIGNED create_v2 transaction with the official SDK
// (@pump-fun/pump-sdk, offline PUMP_SDK.createV2Instruction). The SDK ships a
// CommonJS build that loads reliably under Node; its ESM build trips over a
// named import from @coral-xyz/anchor, so it is loaded with createRequire.
import { createRequire } from 'node:module';
import { ComputeBudgetProgram, PublicKey, TransactionMessage, VersionedTransaction } from '@solana/web3.js';
import type { FeeLine } from '../../src/solana/launchShared.js';
import type { Rpc } from './rpc.js';

const require = createRequire(import.meta.url);
type PumpSdkModule = { PUMP_SDK: { createV2Instruction(a: Record<string, unknown>): Promise<import('@solana/web3.js').TransactionInstruction> }; bondingCurvePda(m: PublicKey): PublicKey };
let sdk: PumpSdkModule | null = null;
export function pumpSdk(): PumpSdkModule { return (sdk ??= require('@pump-fun/pump-sdk') as PumpSdkModule); }

export function bondingCurveAddress(mint: string): string {
  // Seeds ["bonding-curve", mint] under the pump program (SDK pda.ts).
  return PublicKey.findProgramAddressSync([Buffer.from('bonding-curve'), new PublicKey(mint).toBuffer()], new PublicKey('6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P'))[0].toBase58();
}

export interface BuildInput { wallet: string; mint: string; name: string; ticker: string; uri: string; computeUnitLimit: number; priorityMicroLamports: number }

export async function buildCreateTx(rpc: Rpc, i: BuildInput) {
  const wallet = new PublicKey(i.wallet);
  const mint = new PublicKey(i.mint);
  const createIx = await pumpSdk().PUMP_SDK.createV2Instruction({
    mint, name: i.name, symbol: i.ticker, uri: i.uri, creator: wallet, user: wallet, mayhemMode: false,
  });
  const ixs = [ComputeBudgetProgram.setComputeUnitLimit({ units: i.computeUnitLimit })];
  if (i.priorityMicroLamports > 0) ixs.push(ComputeBudgetProgram.setComputeUnitPrice({ microLamports: i.priorityMicroLamports }));
  ixs.push(createIx);
  const { blockhash, lastValidBlockHeight } = await rpc.getLatestBlockhash();
  const msg = new TransactionMessage({ payerKey: wallet, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message();
  const tx = new VersionedTransaction(msg);
  const txB64 = Buffer.from(tx.serialize()).toString('base64');
  const msgB64 = Buffer.from(msg.serialize()).toString('base64');

  // Fee itemisation. Network fee from getFeeForMessage (2 signatures: wallet + mint).
  const networkFee = (await rpc.getFeeForMessage(msgB64).catch(() => null)) ?? 10_000;
  const priorityFee = Math.ceil((i.priorityMicroLamports * i.computeUnitLimit) / 1_000_000);
  const baseFee = Math.max(0, networkFee - priorityFee);
  // Rent/deposits: simulate and read the wallet's post-balance (sigVerify off, blockhash replaced).
  const pre = await rpc.getBalance(i.wallet).catch(() => null);
  const sim = await rpc.simulate(txB64, i.wallet).catch((e) => ({ err: String(e?.message || e), logs: [] as string[], postLamports: null }));
  let rent: number | null = null;
  if (!sim.err && pre != null && sim.postLamports != null) rent = Math.max(0, pre - sim.postLamports - networkFee);
  const fees: FeeLine[] = [
    { label: 'Solana network fee', lamports: baseFee, note: '2 signatures: your wallet and the new coin address' },
    ...(priorityFee > 0 ? [{ label: 'Priority fee', lamports: priorityFee, note: 'Helps the transaction land when the network is busy' }] : []),
    { label: 'Account deposits and program charges', lamports: rent ?? 0, note: rent == null ? 'Could not be simulated — your wallet will show the exact amount' : 'Measured by a dry run: creates the coin mint, its bonding curve and token account, plus anything the pump.fun program charges' },
    { label: 'pump.fun creation fee', lamports: 0, note: 'None listed in the pump.fun program docs; if one is charged it is already inside the dry-run line above' },
    { label: 'Merry Mayhem fee', lamports: 0, note: 'Merry Mayhem takes nothing' },
  ];
  return {
    transaction: txB64,
    fees,
    totalLamports: fees.reduce((a, f) => a + f.lamports, 0),
    feesAreEstimate: rent == null,
    lastValidBlockHeight,
    simulationError: sim.err ? summarizeSimError(sim.err, sim.logs) : undefined,
  };
}

function summarizeSimError(err: unknown, logs: string[]): string {
  const s = typeof err === 'string' ? err : JSON.stringify(err);
  if (/InsufficientFunds|insufficient lamports|AccountNotFound/i.test(s + logs.join(' '))) return 'Your wallet does not have enough SOL to cover the costs below.';
  const last = logs.filter((l) => /Error|failed/i.test(l)).slice(-1)[0];
  return `The network rejected a dry run of this transaction${last ? `: ${last.slice(0, 160)}` : '.'}`;
}
