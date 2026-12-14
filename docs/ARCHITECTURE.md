# Architecture — launchpad, data and API

```
Browser (Vite/React)                         Vercel functions (/api, Node, TS)            External
─────────────────────                        ────────────────────────────────            ────────
/create  ─ useCreator (draft, localStorage)
         ─ PreviewStage (three.js, characterFactory)
         ─ LaunchPanel ── GET  /api/launch/status ──► env kill switch
                       ── POST /api/launch/prepare ─► validate/sanitize ─► Supabase Storage (PNG + JSON)
                                                                       └► launch_intents
                       ── POST /api/launch/build ───► @pump-fun/pump-sdk createV2Instruction ─► RPC (blockhash, fee, simulate)
           client check (checkBuiltTransaction) → wallet.signTransaction → + mint key signature
                       ── POST /api/launch/submit ──► re-check signed tx ─► RPC sendTransaction
                       ── POST /api/launch/register (poll) ─► RPC getTransaction confirmed → verify → characters(pending)
                                                                              finalized → characters(verified)
useRoster()  ── GET /api/roster (verified only) ─► Supabase PostgREST
useMarket()  ── GET /api/market?mint= ──────────► DexScreener + RPC bonding-curve account
leaderboard  ── GET /api/leaderboard ───────────► player_stats / character_stats (competitive, server-verified)
```

## Modules
- `src/solana/launchShared.ts` — pure, shared by browser, API and tests: program constants, input sanitisation, config validation (+ parts-registry hook), `create_v2` / bonding-curve decoders, progress math, API types.
- `src/solana/wallet.ts` — zustand wallet store (Phantom / Solflare / Backpack injected providers). Only `connect`, `disconnect`, `signTransaction`. It is the single wallet store for the site (the nav re-exports it via `src/ui/data/wallet.ts`).
- `src/solana/launchClient.ts` — API calls, independent transaction check, interrupted-session resume (`elfroyale.pendingLaunch`: nonce, mint address, signature — no secrets).
- `src/data/roster.ts` — `useRoster()`: starters + verified launched characters, cached (memory + localStorage, 5 min), offline ⇒ starters only. `src/data/market.ts` — `useMarket(mint)`. `src/data/customCharacters.ts` — unlaunched "Try in battle" previews (`elfroyale.customCharacters`, ids `custom:*`).
- `api/_lib/*` — env, http wrapper (method/origin/body-size/rate-limit/error handling), PostgREST store (+ MemoryStore for tests), JSON-RPC client, SDK transaction builder, verifier, registration service, metadata upload, market aggregation. Files under `api/_lib` are not routed by Vercel.

## Launch state machine
`prepared → built → submitted → registered` (or `failed`). Character rows: `pending` (confirmed + verified structurally) → `verified` (finalized; visible via RLS and `/api/roster`). Registration is idempotent on `signature` (unique) and `mint` (unique).

## ESM note
`package.json` is `"type": "module"`; Vercel compiles `api/**/*.ts` to ESM without bundling, so server-side relative imports use explicit `.js` extensions (TypeScript `moduleResolution: bundler` maps them to `.ts`). Run `vercel dev` once before the first deploy to confirm.

## Cosmetics never change stats
Stats shown in the creator come from `CLASS_STATS[combatClass]` only; the parts registry validates weapon/class/rig compatibility and the same rules run on the server (`setPartsValidator`).
