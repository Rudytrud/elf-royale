// Regression tests for the independent security review (round 1). See docs/SECURITY_REVIEW.md.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Keypair, VersionedTransaction } from '@solana/web3.js';
import type { CharacterConfig } from '../../src/game/characterConfig';
import { base58Encode, cleanText, decodeCreateV2Data, sanitizeToken } from '../../src/solana/launchShared';
import { checkBuiltTransaction } from '../../src/solana/launchClient';
import { MemoryStore, type LaunchIntent } from '../../api/_lib/store';
import { buildCreateTx } from '../../api/_lib/pump';
import { submitLaunchTx, signaturesValid } from '../../api/_lib/submit';
import { checkLaunchMessage } from '../../api/_lib/verify';
import type { Rpc } from '../../api/_lib/rpc';

const cfg: CharacterConfig = { schema: 1, id: 'draft', name: 'Frosty Elf', combatClass: 'warrior', look: { base: 'elf', outfit: 'tunic', outfitColor: '#1f7a3a', armor: 'leather', weapon: 'sword_shield', accessory: 'crown' } };
const wallet = Keypair.generate();
const blockhash = Keypair.generate().publicKey.toBase58();
const URI = 'https://p.supabase.co/storage/v1/object/public/launch-assets/metadata/abc.json';
const rpcBase = { getLatestBlockhash: async () => ({ blockhash, lastValidBlockHeight: 100 }), getFeeForMessage: async () => 10_000, getBalance: async () => 2e9, simulate: async () => ({ err: null, logs: [], postLamports: 2e9 - 10_000 }), getAccountInfo: async () => null, getTransaction: async () => null, sendRaw: async () => 'x' };

async function built(priorityMicroLamports = 0) {
  const mint = Keypair.generate();
  const b = await buildCreateTx(rpcBase as unknown as Rpc, { wallet: wallet.publicKey.toBase58(), mint: mint.publicKey.toBase58(), name: 'Frosty Elf', ticker: 'FROST', uri: URI, computeUnitLimit: 300_000, priorityMicroLamports });
  const tx = VersionedTransaction.deserialize(Buffer.from(b.transaction, 'base64'));
  const expected = { wallet: wallet.publicKey.toBase58(), mint: mint.publicKey.toBase58(), name: 'Frosty Elf', ticker: 'FROST', metadataUri: URI };
  return { tx, mint, expected, b64: b.transaction };
}
const createIx = (tx: VersionedTransaction) => tx.message.compiledInstructions.find((i) => decodeCreateV2Data(i.data))!;

describe('input sanitization (unicode)', () => {
  it('never splits a surrogate pair when truncating', () => {
    const s = cleanText('a'.repeat(31) + '😀😀', 32);
    expect(Array.from(s)).toHaveLength(32);
    expect(s.endsWith('😀')).toBe(true);
    expect(/[\ud800-\udbff](?![\udc00-\udfff])/.test(s)).toBe(false);
    expect(() => new TextEncoder().encode(s)).not.toThrow();
  });
  it('strips additional invisible / spoofing characters', () => {
    expect(cleanText('E­l؜fㅤ\u{e0041}X', 32)).toBe('E l f X'.replace(/ /g, ' ').replace('E l f X', 'E l f  X').replace(/\s+/g, ' '));
    expect(sanitizeToken({ name: 'ㅤㅤ', ticker: 'AB', description: 'x' }).errors.name).toBeTruthy();
  });
});

describe('client transaction check (hostile server)', () => {
  it('accepts the normal SDK-built transaction, including a bounded priority fee', async () => {
    const a = await built(); expect(checkBuiltTransaction(a.tx, a.expected)).toBeNull();
    const b = await built(10_000); expect(checkBuiltTransaction(b.tx, b.expected)).toBeNull();
    const args = decodeCreateV2Data(createIx(a.tx).data)!;
    expect(args).toMatchObject({ exact: true, mayhemMode: false, cashback: false, creatorFeeBps: 0n, holderReward: false });
  });
  it('rejects an unbounded priority fee', async () => {
    const a = await built(50_000_000);
    expect(checkBuiltTransaction(a.tx, a.expected)).toMatch(/Priority fee/);
  });
  it('rejects mayhem mode / non-default coin options', async () => {
    const a = await built();
    const ix = createIx(a.tx);
    ix.data[ix.data.length - 11] = 1; // is_mayhem_mode
    expect(checkBuiltTransaction(a.tx, a.expected)).toMatch(/coin options/);
    expect(checkLaunchMessage(a.tx, { wallet: a.expected.wallet, mint: a.expected.mint, metadata_uri: URI, token: { name: 'Frosty Elf', ticker: 'FROST', description: 'x' } }).ok).toBe(false);
  });
  it('rejects extra remaining accounts on create_v2 (e.g. a token quote) and unknown compute-budget ops', async () => {
    const a = await built();
    const ix = createIx(a.tx); ix.accountKeyIndexes.push(0);
    expect(checkBuiltTransaction(a.tx, a.expected)).toMatch(/accounts/);
    const c = await built();
    const cb = c.tx.message.compiledInstructions[0]; cb.data = new Uint8Array([1, 0, 0, 1, 0]); // RequestHeapFrame
    expect(checkBuiltTransaction(c.tx, c.expected)).toMatch(/compute budget/);
  });
});

// ---- /api/launch/submit -------------------------------------------------------
async function intentFor(store: MemoryStore, nonce: string) {
  const a = await built();
  const intent: LaunchIntent = { nonce, wallet: a.expected.wallet, config: cfg, token: { name: 'Frosty Elf', ticker: 'FROST', description: 'x' }, metadata_uri: URI, portrait_url: 'https://p/x.png', mint: a.expected.mint, signature: null, status: 'built', fail_reason: null, expires_at: new Date(Date.now() + 1e6).toISOString() };
  await store.insertIntent(intent);
  return a;
}

describe('submit relay', () => {
  let store: MemoryStore;
  beforeEach(() => { store = new MemoryStore(); });

  it('does not bind a launch to a transaction with forged signatures', async () => {
    const a = await intentFor(store, 's1');
    a.tx.signatures[0] = new Uint8Array(64).fill(9); a.tx.signatures[1] = new Uint8Array(64).fill(9);
    expect(signaturesValid(a.tx)).toBe(false);
    const sent = vi.fn(async () => 'x');
    const r = await submitLaunchTx({ store, rpc: { ...rpcBase, sendRaw: sent } as unknown as Rpc }, 's1', Buffer.from(a.tx.serialize()).toString('base64'));
    expect(r.http).toBe(400);
    expect(sent).not.toHaveBeenCalled();
    expect((await store.getIntent('s1'))!.signature).toBeNull();
  });

  it('keeps the signature bound after an ambiguous send error (tx may still land)', async () => {
    const a = await intentFor(store, 's2');
    a.tx.sign([wallet, a.mint]);
    expect(signaturesValid(a.tx)).toBe(true);
    const rpc = { ...rpcBase, sendRaw: async () => { throw Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' }); } } as unknown as Rpc;
    const r = await submitLaunchTx({ store, rpc }, 's2', Buffer.from(a.tx.serialize()).toString('base64'));
    const sig = base58Encode(a.tx.signatures[0]);
    expect(r).toEqual({ http: 200, body: { status: 'submitted', signature: sig } });
    const i = (await store.getIntent('s2'))!;
    expect(i.signature).toBe(sig);
    expect(i.status).toBe('submitted');
  });

  it('unbinds after a definite RPC rejection', async () => {
    const a = await intentFor(store, 's3');
    a.tx.sign([wallet, a.mint]);
    const rpc = { ...rpcBase, sendRaw: async () => { throw Object.assign(new Error('rpc sendTransaction: Transaction simulation failed'), { rpcError: { code: -32002 } }); } } as unknown as Rpc;
    const r = await submitLaunchTx({ store, rpc }, 's3', Buffer.from(a.tx.serialize()).toString('base64'));
    expect(r.http).toBe(502);
    expect((await store.getIntent('s3'))!.signature).toBeNull();
  });
});

// ---- HTTP handlers: gating, nonce secrecy, content type ------------------------
type Captured = { status: number; body: any };
function fakeRes(out: Captured) {
  const res: any = { setHeader() { return res; }, status(s: number) { out.status = s; return res; }, send(b: string) { out.body = JSON.parse(b); return res; } };
  return res;
}
function fakeReq(url: string, body: unknown, headers: Record<string, string> = {}) {
  return { method: 'POST', url, query: {}, headers: { 'content-type': 'application/json', 'x-real-ip': '203.0.113.9', ...headers }, body } as any;
}
function png(w = 128, h = 128) {
  const b = Buffer.alloc(80); Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8); b.write('IHDR', 12); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20);
  return `data:image/png;base64,${b.toString('base64')}`;
}

describe('API handlers', () => {
  const saved = { ...process.env };
  let calls: string[];
  beforeEach(() => {
    calls = [];
    Object.assign(process.env, { SUPABASE_URL: 'https://p.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'svc', SOLANA_RPC_URL: 'https://rpc.example' });
    delete process.env.LAUNCH_ENABLED;
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      calls.push(String(url));
      if (String(url).includes('/rpc/rate_limit_take')) return new Response('true', { status: 200 });
      return new Response('', { status: 201 });
    }));
  });
  afterEach(() => { vi.unstubAllGlobals(); process.env = { ...saved }; });

  const prepBody = () => ({ wallet: wallet.publicKey.toBase58(), config: cfg, token: { name: 'Frosty Elf', ticker: 'FROST', description: 'x' }, portrait: png() });

  it('LAUNCH_ENABLED is enforced server-side on prepare, build and submit', async () => {
    for (const [path, body] of [['../../api/launch/prepare', prepBody()], ['../../api/launch/build', { nonce: 'n', mint: wallet.publicKey.toBase58() }], ['../../api/launch/submit', { nonce: 'n', transaction: 'AA==' }]] as const) {
      const h = (await import(path)).default; const out = {} as Captured;
      await h(fakeReq('/x', body), fakeRes(out));
      expect(out.status).toBe(503);
      expect(out.body.status).toBe('blocked');
    }
    expect(calls.some((u) => u.includes('/storage/'))).toBe(false);
  });

  it('does not leak the launch nonce in the public (on-chain) metadata URI', async () => {
    process.env.LAUNCH_ENABLED = 'true';
    const h = (await import('../../api/launch/prepare')).default; const out = {} as Captured;
    await h(fakeReq('/api/launch/prepare', prepBody()), fakeRes(out));
    expect(out.status).toBe(200);
    expect(out.body.nonce).toBeTruthy();
    expect(out.body.metadataUri).not.toContain(out.body.nonce);
    expect(out.body.portraitUrl).not.toContain(out.body.nonce);
    expect(calls.filter((u) => u.includes('/storage/')).every((u) => !u.includes(out.body.nonce))).toBe(true);
  });

  it('refuses CORS-simple content types that merely contain "application/json"', async () => {
    const p = (await import('../../api/launch/prepare')).default; const out = {} as Captured;
    await p(fakeReq('/api/launch/prepare', JSON.stringify(prepBody()), { 'content-type': 'text/plain;application/json' }), fakeRes(out));
    expect(out.status).toBe(415);
  });
});
