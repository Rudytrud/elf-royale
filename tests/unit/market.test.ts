import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { Keypair } from '@solana/web3.js';
import { fetchMarket } from '../../api/_lib/market';
import { bondingCurveAddress } from '../../api/_lib/pump';
import { BONDING_CURVE_DISCRIMINATOR, INITIAL_REAL_TOKEN_RESERVES, PUMP_PROGRAM_ID, bondingProgressPct, decodeBondingCurve, curveMarketCapSol } from '../../src/solana/launchShared';

const require = createRequire(import.meta.url);
const mint = Keypair.generate().publicKey.toBase58();
const creator = Keypair.generate().publicKey;

function curveBuf(o: { vt: bigint; vs: bigint; rt: bigint; rs: bigint; supply: bigint; complete: boolean }) {
  const b = Buffer.alloc(150);
  Buffer.from(BONDING_CURVE_DISCRIMINATOR).copy(b, 0);
  b.writeBigUInt64LE(o.vt, 8); b.writeBigUInt64LE(o.vs, 16); b.writeBigUInt64LE(o.rt, 24); b.writeBigUInt64LE(o.rs, 32); b.writeBigUInt64LE(o.supply, 40);
  b[48] = o.complete ? 1 : 0; creator.toBuffer().copy(b, 49);
  return new Uint8Array(b);
}
const fresh = { vt: 1_073_000_000_000_000n, vs: 30_000_000_000n, rt: INITIAL_REAL_TOKEN_RESERVES, rs: 0n, supply: 1_000_000_000_000_000n, complete: false };

describe('bonding curve decoding', () => {
  it('matches the official SDK decoder', () => {
    const { PUMP_SDK } = require('@pump-fun/pump-sdk');
    const data = curveBuf({ ...fresh, rt: 400_000_000_000_000n, complete: false });
    const sdk = PUMP_SDK.decodeBondingCurve({ data: Buffer.from(data), owner: Keypair.generate().publicKey, lamports: 1, executable: false });
    const mine = decodeBondingCurve(data)!;
    expect(mine.virtualTokenReserves.toString()).toBe(sdk.virtualTokenReserves.toString());
    expect(mine.virtualSolReserves.toString()).toBe(sdk.virtualQuoteReserves.toString());
    expect(mine.realTokenReserves.toString()).toBe(sdk.realTokenReserves.toString());
    expect(mine.complete).toBe(sdk.complete);
    expect(mine.creator).toBe(sdk.creator.toBase58());
  });
  it('computes progress and market cap', () => {
    expect(bondingProgressPct(decodeBondingCurve(curveBuf(fresh))!)).toBe(0);
    expect(bondingProgressPct(decodeBondingCurve(curveBuf({ ...fresh, rt: INITIAL_REAL_TOKEN_RESERVES / 2n }))!)).toBe(50);
    expect(bondingProgressPct(decodeBondingCurve(curveBuf({ ...fresh, rt: 0n, complete: true }))!)).toBe(100);
    expect(curveMarketCapSol(decodeBondingCurve(curveBuf(fresh))!)).toBeCloseTo(27.959, 2);
    expect(decodeBondingCurve(new Uint8Array(100))).toBeNull();
  });
  it('derives the documented bonding-curve PDA', () => {
    const { bondingCurvePda } = require('@pump-fun/pump-sdk');
    expect(bondingCurveAddress(mint)).toBe(bondingCurvePda(mint).toBase58());
  });
});

describe('market data', () => {
  const ds = [{ chainId: 'solana', dexId: 'pumpswap', url: 'https://dexscreener.com/solana/abc', priceUsd: '0.0012', priceNative: '0.00001', priceChange: { h24: -4.2 }, volume: { h24: 1234 }, liquidity: { usd: 5000 }, marketCap: 120000 },
              { chainId: 'solana', dexId: 'other', priceUsd: '9', liquidity: { usd: 1 } }];

  it('returns unavailable when every source fails', async () => {
    const r = await fetchMarket(mint, { fetchJson: async () => { throw new Error('down'); }, getAccount: async () => { throw new Error('rpc down'); }, curveAddress: bondingCurveAddress });
    expect(r).toEqual({ status: 'unavailable', reason: 'Market data sources are not reachable right now.' });
  });
  it('returns unavailable when no source knows the coin (and no RPC configured)', async () => {
    const r = await fetchMarket(mint, { fetchJson: async () => [], getAccount: null, curveAddress: bondingCurveAddress });
    expect(r.status).toBe('unavailable');
  });
  it('ignores malformed DexScreener payloads instead of inventing numbers', async () => {
    const r = await fetchMarket(mint, { fetchJson: async () => ({ pairs: 'nope' }), getAccount: async () => null, curveAddress: bondingCurveAddress });
    expect(r.status).toBe('unavailable');
  });
  it('uses the most liquid DexScreener pair plus on-chain bonding data', async () => {
    const r = await fetchMarket(mint, { fetchJson: async () => ds, getAccount: async () => ({ data: curveBuf({ ...fresh, rt: 0n, complete: true }), owner: PUMP_PROGRAM_ID }), curveAddress: bondingCurveAddress });
    expect(r).toMatchObject({ status: 'ok', price: 0.0012, change24h: -4.2, mc: 120000, vol24h: 1234, liquidity: 5000, bondingPct: 100, bonded: true, candles: null, pairUrl: 'https://dexscreener.com/solana/abc' });
  });
  it('falls back to the curve alone (USD fields stay null)', async () => {
    const r = await fetchMarket(mint, { fetchJson: async () => { throw new Error('429'); }, getAccount: async () => ({ data: curveBuf(fresh), owner: PUMP_PROGRAM_ID }), curveAddress: bondingCurveAddress });
    expect(r).toMatchObject({ status: 'ok', price: null, mc: null, vol24h: null, bondingPct: 0, bonded: false, source: ['pump-bonding-curve'] });
    expect((r as any).priceSol).toBeGreaterThan(0);
  });
  it('ignores a curve account not owned by the pump program', async () => {
    const r = await fetchMarket(mint, { fetchJson: async () => [], getAccount: async () => ({ data: curveBuf(fresh), owner: '11111111111111111111111111111111' }), curveAddress: bondingCurveAddress });
    expect(r.status).toBe('unavailable');
  });
});
