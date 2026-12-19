// Full launch pipeline against a local fork of Solana devnet (Surfpool): real pump.fun program and accounts,
// free test SOL. Exercises the same server code the site uses: build (create_v2) -> wallet+mint signatures
// -> submit relay (checks) -> register (on-chain verification) -> character row verified.
import { createRequire } from 'node:module';
import { Keypair, VersionedTransaction } from '@solana/web3.js';
import { MemoryStore } from '../../api/_lib/store';
import { JsonRpc } from '../../api/_lib/rpc';
import { buildCreateTx } from '../../api/_lib/pump';
import { submitLaunchTx } from '../../api/_lib/submit';
import { registerLaunch } from '../../api/_lib/register';
import { STARTERS } from '../../src/game/starters';

const req = createRequire(import.meta.url);
const { Surfnet } = req('/home/claude/devnet/node_modules/@solana/surfpool');

const results: [string, boolean, string?][] = [];
const check = (name: string, ok: boolean, info = '') => { results.push([name, ok, info]); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${info}`); };

const surf = Surfnet.startWithConfig({ remoteRpcUrl: 'https://api.devnet.solana.com', offline: false, blockProductionMode: 'clock', slotTimeMs: 400 });
const rpc = new JsonRpc(surf.rpcUrl);
const wallet = Keypair.generate();
surf.fundSol(wallet.publicKey.toBase58(), 2_000_000_000);
const store = new MemoryStore();
try {
  const cfg = { ...STARTERS[0].config, id: 'custom:test1', name: 'Tinsel Tester' };
  const nonce = 'e2e-' + Date.now();
  await store.insertIntent({ nonce, wallet: wallet.publicKey.toBase58(), config: cfg as any, token: { name: 'Tinsel Tester', ticker: 'TINSEL', description: 'devnet test', website: '', x: '', telegram: '' } as any,
    metadata_uri: 'https://merrymayhem.fun/api/asset/meta/test.json', portrait_url: 'https://merrymayhem.fun/api/asset/test.png', mint: null, signature: null, status: 'prepared', fail_reason: null, expires_at: new Date(Date.now() + 1800_000).toISOString() } as any);

  const mint = Keypair.generate();
  const built = await buildCreateTx(rpc, { wallet: wallet.publicKey.toBase58(), mint: mint.publicKey.toBase58(), name: 'Tinsel Tester', ticker: 'TINSEL', uri: 'https://merrymayhem.fun/api/asset/meta/test.json', computeUnitLimit: 300_000, priorityMicroLamports: 0 });
  check('build: create_v2 simulates on the devnet fork', !built.simulationError, built.simulationError ?? `total ${(built.totalLamports / 1e9).toFixed(5)} SOL`);
  await store.updateIntent(nonce, { mint: mint.publicKey.toBase58(), status: 'built' });

  const tx = VersionedTransaction.deserialize(Buffer.from(built.transaction, 'base64'));
  tx.sign([wallet, mint]); // what the player's wallet + the browser-held mint key do
  const tampered = VersionedTransaction.deserialize(Buffer.from(built.transaction, 'base64'));
  const bad = await submitLaunchTx({ store, rpc }, nonce, Buffer.from(tampered.serialize()).toString('base64'));
  check('submit refuses an unsigned transaction', bad.http >= 400, JSON.stringify(bad.body));
  const sub = await submitLaunchTx({ store, rpc }, nonce, Buffer.from(tx.serialize()).toString('base64'));
  check('submit relays the signed launch', sub.http === 200, JSON.stringify(sub.body));
  const sig = (sub.body as any).signature;

  let reg: any = null;
  for (let i = 0; i < 40; i++) {
    reg = await registerLaunch({ store, rpc }, nonce, sig);
    if (reg.body.status === 'registered' || reg.body.status === 'failed') break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  check('register verifies the on-chain launch and records the character', reg?.body.status === 'registered', JSON.stringify(reg?.body));
  const ch = await store.getCharacterByMint(mint.publicKey.toBase58());
  check('character row is verified with id tok:<mint>', ch?.status === 'verified' && ch.config.id === `tok:${mint.publicKey.toBase58()}`, ch?.status);
  const acct = await rpc.getAccountInfo(mint.publicKey.toBase58());
  check('mint account exists on chain', !!acct, acct?.owner);
  const again = await registerLaunch({ store, rpc }, nonce, sig);
  check('registering twice is idempotent', again.body.status === 'registered');
  const dupe = await submitLaunchTx({ store, rpc }, nonce, Buffer.from(tx.serialize()).toString('base64'));
  check('the same launch cannot be submitted twice', dupe.http >= 400 || (dupe.body as any).signature === sig, JSON.stringify(dupe.body));
} catch (e) {
  check('pipeline ran without errors', false, String((e as Error)?.stack || e));
} finally {
  surf.stop();
}
const failed = results.filter((r) => !r[1]).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
