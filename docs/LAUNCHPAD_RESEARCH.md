# Launchpad research — pump.fun token creation (as of 14 Dec 2026)

Status key: **VERIFIED** = confirmed against the cited source (package code, IDL, or official docs) in this session. **VERIFIED (offline)** = exercised locally without network. **UNVERIFIED / BLOCKER** = could not be confirmed; the code is gated behind `LAUNCH_ENABLED=false` until an owner-run devnet test confirms it.

The research shell could not reach Solana RPC endpoints, DexScreener or GeckoTerminal directly (the network proxy refuses those hosts), so on-chain facts come from the official SDK/IDL and the official docs, not from a live RPC call.

## 1. Supported creation interface

| Fact | Status | Source |
|---|---|---|
| Official SDK is the npm package `@pump-fun/pump-sdk`, latest **4.3.1** (modified 2026-10-22), repo `github.com/pump-fun/pump-sdk`, README "Official Pump program SDK". Deps: `@solana/web3.js ^1.98`, `@coral-xyz/anchor ^0.31`, `@solana/spl-token ^0.4`. | VERIFIED | `npm view @pump-fun/pump-sdk` + package tarball README |
| `createInstruction` (legacy `create`, SPL Token + Metaplex metadata) is marked `@deprecated Use createV2Instruction`. | VERIFIED | SDK `src/sdk.ts` |
| `createV2Instruction({ mint, name, symbol, uri, creator, user, mayhemMode, … })` builds `create_v2` (Token-2022, metadata stored in the mint's Token-2022 metadata extension). Works offline (`PUMP_SDK` singleton, no connection needed). | VERIFIED (offline) — built and decoded in `tests/unit/registry.test.ts` | SDK `src/sdk.ts`; DeepWiki overview of pump-public-docs ("create_v2 … Recommended", "create … Deprecated") |
| `create_v2` rejects `is_cashback_enabled = true` (6082 CashbackDeprecated); `is_holder_reward` is a trailing optional arg; a non-zero `creator_fee_bps` is ignored for SOL-quoted coins. We send defaults (no cashback, no holder reward, fee bps 0, `mayhemMode: false`). | VERIFIED | SDK README "Holder-reward coins…", "Configurable creator fee" |
| The SDK's ESM build fails to import under Node (`Named export 'BN' not found` from `@coral-xyz/anchor` via `@pump-fun/agent-payments-sdk`). The CJS build works. `api/_lib/pump.ts` loads it with `createRequire`. | VERIFIED (offline) | local Node 22 run |
| A REST "create token" API operated by pump.fun for third parties: **none found** in official sources. Third-party "pump APIs" (pumpdev, pumpportal, Mintlify clones) are not official and are not used. | VERIFIED (absence in official docs) | pump-public-docs index; search results |

## 2. Program IDs and accounts

| Fact | Status | Source |
|---|---|---|
| Pump program `6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P` (IDL `address`), PumpSwap AMM `pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA`, fee program `pfeeUxB6jkeY1Hxd7CsFCAjcbHA9rWtchMGdZ6VojVZ`, mayhem `MAyhSmzXzV1pTf7LsNkrNwkWKTo4ougAJ1PPg47MD4e`. | VERIFIED | SDK `src/sdk.ts`, `src/idl/pump.json` |
| `create_v2` discriminator `[214,144,76,236,95,139,49,180]`; args `name, symbol, uri (string), creator (pubkey), is_mayhem_mode (bool), is_cashback_enabled (OptionBool), creator_fee_bps (OptionU64), is_holder_reward (OptionBool)`. | VERIFIED | IDL |
| `create_v2` accounts: 0 mint (writable, **signer**), 1 mint_authority, 2 bonding_curve, 3 associated_bonding_curve, 4 global, 5 user (writable, **signer**, payer), 6 system, 7 token (Token-2022), 8 ATA program, 9 mayhem program, 10 global_params, 11 sol_vault, 12 mayhem_state, 13 mayhem_token_vault, 14 event_authority, 15 program. ⇒ two signers: the user's wallet and a fresh mint keypair. | VERIFIED | IDL + SDK-built instruction |
| Bonding curve PDA seeds `["bonding-curve", mint]` under the pump program. | VERIFIED | SDK `src/pda.ts`; cross-checked in `tests/unit/market.test.ts` |
| **Devnet**: pump-public-docs `PUMP_PROGRAM_README.md` states the program is at the same address on mainnet and devnet; the DeepWiki overview says both programs are deployed on devnet and mainnet and to test on devnet first. | VERIFIED by docs only — **not** confirmed by an RPC `getAccountInfo` from here (RPC host blocked). First step of the go-live checklist. | github.com/pump-fun/pump-public-docs (PUMP_PROGRAM_README.md), deepwiki.com/pump-fun/pump-public-docs |

## 3. Metadata URI

| Fact | Status | Source |
|---|---|---|
| `create_v2` takes a free-form `uri` string; the official docs and SDK state **no** format/host requirement for it. | VERIFIED (absence) | IDL; PUMP_PROGRAM_README (WebFetch summary: "does not list any") |
| pump.fun's own site uploads to an internal `pump.fun/api/ipfs` endpoint. It is undocumented/not for third parties ⇒ **not used**. | — | search results only (third-party tutorials) |
| Our choice: portrait PNG + metadata JSON in a **public Supabase Storage bucket**; URI = `{SUPABASE_URL}/storage/v1/object/public/launch-assets/metadata/{nonce}.json`. Upload path `POST {SUPABASE_URL}/storage/v1/object/{bucket}/{path}` with `x-upsert`. | VERIFIED | Supabase docs "Serving assets" (public URL format); `@supabase/storage-js` source (`${url}/object/${bucketId}/${path}`, `x-upsert`) |
| JSON shape `{name, symbol, description, image, showName, createdOn, website?, twitter?, telegram?}` (the common pump.fun-style off-chain metadata). | **UNVERIFIED** that pump.fun's website/indexers render an image from a non-IPFS https URI. **BLOCKER for go-live** — confirm on a devnet test coin (or switch to an IPFS pinning service the owner chooses). |

## 4. Fees and costs

| Fact | Status | Source |
|---|---|---|
| Trades on the curve pay 100 bps to the fee recipient; minimum pool migration fee 15,000,001 lamports. | VERIFIED (docs) | PUMP_PROGRAM_README |
| A separate creation fee for `create_v2`: **not mentioned** in the program docs. | UNVERIFIED — so the build endpoint **measures** the real cost with `simulateTransaction` (wallet post-balance) and shows it as "Account deposits and program charges"; any program charge is inside that number. |
| Network fee: `getFeeForMessage` (2 signatures). Priority fee optional (`PRIORITY_FEE_MICROLAMPORTS`, default 0). Elf Royale fee: 0. | VERIFIED (standard Solana RPC) | Solana JSON-RPC |
| Compute: SDK docs quote ~200–240k CU for heavy token-quoted creates; SOL-quoted create budget set to 300k (`CREATE_COMPUTE_UNIT_LIMIT`). | Partially verified — confirm `unitsConsumed` from the devnet simulation. |

## 5. Bonding curve, progress, graduation

| Fact | Status | Source |
|---|---|---|
| Layout after the 8-byte discriminator `[23,183,248,55,96,216,172,96]`: `virtual_token_reserves u64, virtual_quote(sol)_reserves u64, real_token_reserves u64, real_quote_reserves u64, token_total_supply u64, complete bool, creator pubkey, …` (newer fields appended; older curves decode with zeros). | VERIFIED — our decoder matches `PUMP_SDK.decodeBondingCurve` in a unit test | SDK `state.ts`, IDL |
| Initial reserves: virtual token 1,073,000,000,000,000; virtual SOL 30,000,000,000 lamports; real token 793,100,000,000,000; total supply 1,000,000,000,000,000 (6 decimals). | VERIFIED (docs) | PUMP_PROGRAM_README |
| Completion: `complete` becomes true at the end of the buy that brings `real_token_reserves` to 0; then anyone may `migrate` to PumpSwap. ⇒ **graduation = `complete == true`**. | VERIFIED (docs) | PUMP_PROGRAM_README; DeepWiki 7.3 |
| Bonding progress = `(793.1e12 − real_token_reserves) / 793.1e12`, 100% when complete. Market cap in SOL = `virtual_sol × supply / virtual_token` (same as SDK `bondingCurveMarketCap`). | Derived from the above. Note: the initial real reserves constant should ideally be read from `Global.initial_real_token_reserves`; documented constant used. |

## 6. Market data without keys

| Source | Status | Notes |
|---|---|---|
| DexScreener `GET https://api.dexscreener.com/token-pairs/v1/solana/{tokenAddress}` | Path VERIFIED in the official API reference index; response schema taken from the reference `Pair` schema (`priceUsd, priceNative, priceChange.h24, volume.h24, liquidity.usd, marketCap, fdv, url`); rate limit for this endpoint **not stated** (others: 60 rpm). Code tolerates any shape and returns `unavailable` rather than guessing. | docs.dexscreener.com/api/reference |
| On-chain curve via Solana RPC `getAccountInfo(bondingCurvePda)` | VERIFIED (standard RPC + SDK layout) | — |
| Candles: DexScreener has no documented OHLCV endpoint. GeckoTerminal/CoinGecko documents `/onchain/networks/{network}/pools/{pool}/ohlcv/{timeframe}` on the **pro** host; the free `api.geckoterminal.com` base path and its limit (page implies 10 calls/min) are **UNVERIFIED** ⇒ `/api/market` returns `candles: null`. | BLOCKER for the character-page chart — needs a verified candle source. | docs.coingecko.com/reference/pool-ohlcv-contract-address |

## 7. Wallet signing

- Transactions are built server-side, **unsigned**, as v0 messages with the user's wallet as fee payer. The browser generates the throwaway mint keypair, checks the returned transaction independently (`checkBuiltTransaction`: only ComputeBudget + pump `create_v2`, fee payer = wallet, mint/creator/uri/name/ticker match, exactly 2 signers), asks the wallet to `signTransaction`, re-checks, then adds the mint signature and relays through `/api/launch/submit`.
- Order "wallet signs first, extra signers after" follows Phantom's published guidance for multi-signer transactions (from general knowledge; not re-fetched this session).

## 8. Confirmation

- Registration polls `getTransaction(sig, {commitment:'confirmed'})` → structural verification → `pending` DB row; then `finalized` → `verified` (public). Not found after 120 s (≈ blockhash lifetime) ⇒ `not_found`.

## Blockers (must clear before `LAUNCH_ENABLED=true`)
1. Live confirmation that `6EF8…F6P` with `create_v2` works on **devnet** (one controlled devnet launch with a devnet-funded test wallet).
2. Confirm pump.fun UI/indexers display metadata/images hosted on Supabase Storage (else choose an IPFS pinning service).
3. Confirm no hidden creation charge beyond what the simulation shows (compare simulation vs. actual devnet balance delta) and record `unitsConsumed`.
4. Verified OHLCV source for candles (character page).
5. pump.fun platform terms for third-party launch frontends: not reviewed (no official page found in this session).

## Sources
- npm: `@pump-fun/pump-sdk` (https://www.npmjs.com/package/@pump-fun/pump-sdk), repo https://github.com/pump-fun/pump-sdk
- https://github.com/pump-fun/pump-public-docs and docs/PUMP_PROGRAM_README.md
- https://deepwiki.com/pump-fun/pump-public-docs
- https://docs.dexscreener.com/api/reference
- https://www.geckoterminal.com/dex-api, https://docs.coingecko.com/reference/pool-ohlcv-contract-address
- https://supabase.com/docs/guides/storage/serving/downloads ; `@supabase/storage-js` 2.120.0 source (StorageFileApi.ts)
