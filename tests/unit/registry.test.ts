import { describe, it, expect, beforeEach } from 'vitest';
import { Keypair, VersionedTransaction } from '@solana/web3.js';
import { serializeConfig, parseConfig, type CharacterConfig } from '../../src/game/characterConfig';
import { STARTERS } from '../../src/game/starters';
import { validateConfig, sanitizeToken, cleanText, cleanUrl, cleanX, cleanTelegram, cleanTicker, base58Encode, decodeCreateV2Data } from '../../src/solana/launchShared';
import { MemoryStore, type LaunchIntent } from '../../api/_lib/store';
import { registerLaunch, NOT_FOUND_GRACE_MS } from '../../api/_lib/register';
import { buildCreateTx } from '../../api/_lib/pump';
import type { Rpc } from '../../api/_lib/rpc';
import type { RpcTxResult } from '../../api/_lib/verify';
import { checkBuiltTransaction } from '../../src/solana/launchClient';

const cfg: CharacterConfig = { schema: 1, id: 'draft', name: 'Frosty Elf', combatClass: 'warrior', look: { base: 'elf', outfit: 'tunic', outfitColor: '#1f7a3a', armor: 'leather', weapon: 'sword_shield', accessory: 'crown' } };

describe('character config', () => {
  it('round-trips through serialize/parse for every starter and a custom config', () => {
    for (const c of [...STARTERS.map((s) => s.config), cfg]) {
      const back = parseConfig(serializeConfig(c));
      expect(back).toEqual(c);
      expect(validateConfig(back).config?.look).toEqual(c.look);
    }
  });
  it('strips unknown fields and rejects bad parts', () => {
    const extra = { ...cfg, hp: 99999, look: { ...cfg.look, glow: true } } as any;
    expect(JSON.parse(serializeConfig(extra))).not.toHaveProperty('hp');
    expect(validateConfig({ ...cfg, combatClass: 'god' }).error).toBeTruthy();
    expect(validateConfig({ ...cfg, look: { ...cfg.look, base: 'dragon' } }).error).toBeTruthy();
    expect(validateConfig({ ...cfg, look: { ...cfg.look, weapon: '<script>' } }).error).toBeTruthy();
    expect(validateConfig({ ...cfg, look: { ...cfg.look, outfitColor: 'red' } }).error).toBeTruthy();
    expect(() => parseConfig('{"schema":2}')).toThrow();
  });
});

describe('input sanitization', () => {
  it('cleans text, tickers and links', () => {
    expect(cleanText('  Ro‮yal <b>Elf</b>\u0000 ', 32)).toBe('Ro yal bElf/b');
    expect(cleanText('x'.repeat(100), 32)).toHaveLength(32);
    expect(cleanTicker('$elf-gg!')).toBe('ELFGG');
    expect(cleanUrl('javascript:alert(1)')).toBeNull();
    expect(cleanUrl('http://elfroyale.com')).toBeNull();
    expect(cleanUrl('https://user:pw@elfroyale.com')).toBeNull();
    expect(cleanUrl('elfroyale.com')).toBe('https://elfroyale.com/');
    expect(cleanX('@elf_royale')).toBe('https://x.com/elf_royale');
    expect(cleanX('https://twitter.com/elf_royale')).toBe('https://x.com/elf_royale');
    expect(cleanX('https://evil.com/elf')).toBeNull();
    expect(cleanTelegram('t.me/elfroyale')).toBe('https://t.me/elfroyale');
  });
  it('reports field errors', () => {
    const { errors } = sanitizeToken({ name: 'a', ticker: '$', description: '', website: 'ftp://x' });
    expect(Object.keys(errors).sort()).toEqual(['description', 'name', 'ticker', 'website']);
    const ok = sanitizeToken({ name: 'Royal Elf', ticker: 'relf', description: 'A brave elf.' });
    expect(ok.errors).toEqual({});
    expect(ok.token.ticker).toBe('RELF');
  });
});

// ---- registration -------------------------------------------------------------
const wallet = Keypair.generate();
const blockhash = Keypair.generate().publicKey.toBase58();
const fakeRpcBase = { getLatestBlockhash: async () => ({ blockhash, lastValidBlockHeight: 100 }), getFeeForMessage: async () => 10_000, getBalance: async () => 2_000_000_000, simulate: async () => ({ err: null, logs: [], postLamports: 2_000_000_000 - 10_000 - 21_000_000 }), getAccountInfo: async () => null, sendRaw: async () => 'x' };

async function makeLaunch(store: MemoryStore, nonce: string, over: Partial<{ uri: string; signer: Keypair }> = {}) {
  const mint = Keypair.generate();
  const intent: LaunchIntent = { nonce, wallet: wallet.publicKey.toBase58(), config: cfg, token: { name: 'Frosty Elf', ticker: 'FROST', description: 'test' }, metadata_uri: 'https://p.supabase.co/storage/v1/object/public/launch-assets/metadata/n.json', portrait_url: 'https://p/x.png', mint: mint.publicKey.toBase58(), signature: null, status: 'built', fail_reason: null, expires_at: new Date(Date.now() + 1e6).toISOString() };
  await store.insertIntent(intent);
  const built = await buildCreateTx(fakeRpcBase as unknown as Rpc, { wallet: intent.wallet, mint: intent.mint!, name: intent.token.name, ticker: intent.token.ticker, uri: over.uri ?? intent.metadata_uri, computeUnitLimit: 300_000, priorityMicroLamports: 0 });
  const tx = VersionedTransaction.deserialize(Buffer.from(built.transaction, 'base64'));
  tx.sign([over.signer ?? wallet, mint]);
  const sig = base58Encode(tx.signatures[0]);
  return { intent, tx, sig, built, mint, b64: Buffer.from(tx.serialize()).toString('base64') };
}

function chainRpc(txs: Record<string, { confirmed?: RpcTxResult; finalized?: RpcTxResult }>): Rpc {
  return { ...(fakeRpcBase as any), getTransaction: async (sig: string, c: 'confirmed' | 'finalized') => txs[sig]?.[c] ?? null };
}
const ok = (b64: string): RpcTxResult => ({ transaction: [b64, 'base64'], meta: { err: null } });

describe('launch registration', () => {
  let store: MemoryStore;
  beforeEach(() => { store = new MemoryStore(); });

  it('builds a create_v2 with the SDK, itemizes fees, and passes the client check', async () => {
    const l = await makeLaunch(store, 'n0');
    const ix = l.tx.message.compiledInstructions.find((i) => decodeCreateV2Data(i.data));
    expect(decodeCreateV2Data(ix!.data)).toMatchObject({ name: 'Frosty Elf', symbol: 'FROST', creator: wallet.publicKey.toBase58() });
    expect(l.built.fees.find((f) => f.label.startsWith('Account deposits'))!.lamports).toBe(21_000_000);
    expect(l.built.totalLamports).toBe(21_010_000);
    expect(checkBuiltTransaction(l.tx, { wallet: l.intent.wallet, mint: l.intent.mint!, name: 'Frosty Elf', ticker: 'FROST', metadataUri: l.intent.metadata_uri })).toBeNull();
    expect(checkBuiltTransaction(l.tx, { wallet: l.intent.wallet, mint: Keypair.generate().publicKey.toBase58(), name: 'Frosty Elf', ticker: 'FROST', metadataUri: l.intent.metadata_uri })).toMatch(/Coin address/);
  });

  it('registers once and is idempotent on repeat calls', async () => {
    const l = await makeLaunch(store, 'n1');
    const rpc = chainRpc({ [l.sig]: { confirmed: ok(l.b64), finalized: ok(l.b64) } });
    const a = await registerLaunch({ store, rpc }, 'n1', l.sig);
    expect(a.body.status).toBe('registered');
    expect(a.body.characterId).toBe(`tok:${l.mint.publicKey.toBase58()}`);
    const b = await registerLaunch({ store, rpc }, 'n1', l.sig);
    expect(b.body).toEqual(a.body);
    expect(store.chars).toHaveLength(1);
    expect(store.chars[0].status).toBe('verified');
    expect((await store.listVerified(10))[0].config.id).toBe(a.body.characterId);
  });

  it('goes pending -> confirmed -> registered as commitment advances', async () => {
    const l = await makeLaunch(store, 'n2');
    const txs: Record<string, any> = {};
    const rpc = chainRpc(txs);
    expect((await registerLaunch({ store, rpc }, 'n2', l.sig)).body.status).toBe('pending');
    txs[l.sig] = { confirmed: ok(l.b64) };
    expect((await registerLaunch({ store, rpc }, 'n2', l.sig)).body.status).toBe('confirmed');
    expect(await store.listVerified(10)).toHaveLength(0); // not public until finalized
    txs[l.sig].finalized = ok(l.b64);
    expect((await registerLaunch({ store, rpc }, 'n2', l.sig)).body.status).toBe('registered');
  });

  it('reports not_found after the blockhash grace period', async () => {
    const l = await makeLaunch(store, 'n3');
    const t0 = Date.now();
    await store.updateIntent('n3', { signature: l.sig, status: 'submitted', submitted_at: new Date(t0).toISOString() });
    const r = await registerLaunch({ store, rpc: chainRpc({}), now: () => t0 + NOT_FOUND_GRACE_MS + 1 }, 'n3', l.sig);
    expect(r.body.status).toBe('not_found');
  });

  it('rejects a duplicate signature used for a different launch', async () => {
    const l = await makeLaunch(store, 'n4');
    const rpc = chainRpc({ [l.sig]: { confirmed: ok(l.b64), finalized: ok(l.b64) } });
    expect((await registerLaunch({ store, rpc }, 'n4', l.sig)).body.status).toBe('registered');
    const other = await makeLaunch(store, 'n5');
    const r = await registerLaunch({ store, rpc }, 'n5', l.sig);
    expect(r.body.status).toBe('failed');
    expect(r.http).toBe(409);
    expect(other.sig).not.toBe(l.sig);
    expect(store.chars).toHaveLength(1);
  });

  it('refuses a second signature once one was submitted for the launch', async () => {
    const l = await makeLaunch(store, 'n6');
    await store.updateIntent('n6', { signature: l.sig, status: 'submitted', submitted_at: new Date().toISOString() }); // as /api/launch/submit does
    const r = await registerLaunch({ store, rpc: chainRpc({}) }, 'n6', base58Encode(new Uint8Array(64).fill(7)));
    expect(r.body.status).toBe('failed');
  });

  it('marks failed transactions failed and registers nothing', async () => {
    const l = await makeLaunch(store, 'n7');
    await store.updateIntent('n7', { signature: l.sig, status: 'submitted', submitted_at: new Date().toISOString() });
    const rpc = chainRpc({ [l.sig]: { confirmed: { transaction: [l.b64, 'base64'], meta: { err: { InstructionError: [2, { Custom: 6000 }] } } } } });
    const r = await registerLaunch({ store, rpc }, 'n7', l.sig);
    expect(r.body.status).toBe('failed');
    expect((await store.getIntent('n7'))!.status).toBe('failed');
    expect(store.chars).toHaveLength(0);
  });

  it('rejects a transaction whose metadata or signer does not match the intent', async () => {
    const l = await makeLaunch(store, 'n8', { uri: 'https://evil.example/m.json' });
    const r = await registerLaunch({ store, rpc: chainRpc({ [l.sig]: { confirmed: ok(l.b64), finalized: ok(l.b64) } }) }, 'n8', l.sig);
    expect(r.body).toMatchObject({ status: 'failed' });
    expect(r.body.reason).toMatch(/Metadata/);
    expect(store.chars).toHaveLength(0);
  });

  it('an unrelated signature cannot fail or claim someone else\'s launch', async () => {
    const victim = await makeLaunch(store, 'v1');
    const attacker = await makeLaunch(store, 'a1');
    const rpc = chainRpc({ [attacker.sig]: { confirmed: ok(attacker.b64), finalized: ok(attacker.b64) } });
    const r = await registerLaunch({ store, rpc }, 'v1', attacker.sig);
    expect(r.body.status).toBe('failed');
    const v = (await store.getIntent('v1'))!;
    expect(v.status).toBe('built');
    expect(v.signature).toBeNull();
    expect(victim.sig).not.toBe(attacker.sig);
  });

  it('unknown launch id is a 404', async () => {
    const r = await registerLaunch({ store, rpc: chainRpc({}) }, 'nope', base58Encode(new Uint8Array(64).fill(1)));
    expect(r.http).toBe(404);
  });
});
