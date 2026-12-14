# Deployment — Vercel + new Supabase project

Nothing has been deployed. Launches stay **off** (`LAUNCH_ENABLED=false`) until the devnet checklist below passes.

## 1. Supabase (new project, free tier is enough)
1. Create a new project. Copy **Project URL** and the **service_role** key (Settings → API). Never put the service_role key in client code or in a `VITE_*` variable.
2. SQL editor → run `supabase/migrations/0001_init.sql` (idempotent). It creates tables, enums, RLS policies, the `rate_limit_take()` function and the public `launch-assets` storage bucket.
3. Check: Table editor → `characters` has RLS **enabled**; `select * from characters` as `anon` returns only `status='verified'` rows.

## 2. Vercel
1. Import the GitHub repo (`Rudytrud/elf-royale`). Framework: Vite. `vercel.json` sets build/output, SPA rewrites and function limits.
2. Environment variables (Production + Preview) from `.env.example`:
   `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET=launch-assets`, `SOLANA_RPC_URL` (devnet first), `SOLANA_NETWORK=devnet`, `LAUNCH_ENABLED=false`.
3. Deploy, then check: `GET /api/launch/status` → `{"enabled":false,"reasons":["launch_disabled"]…}`; `GET /api/roster` → `{"characters":[],"configured":true}`; `GET /api/leaderboard` → empty lists.

## 3. Devnet go-live checklist (owner-run, no real SOL)
1. Set `SOLANA_RPC_URL=https://api.devnet.solana.com`, `SOLANA_NETWORK=devnet`, `LAUNCH_ENABLED=true` on a **Preview** deployment only.
2. Switch a test wallet to devnet and fund it from a devnet faucet.
3. /create → step 4 → Review launch. Compare the itemised total with the wallet's balance change after the launch. Approve.
4. Watch the tracker reach *Registered*; confirm the row in `characters` is `verified`, the coin appears in `/api/roster`, and the mint/bonding curve exist on a devnet explorer.
5. Open the metadata URI and confirm pump.fun-compatible tools show the image (research blocker #2).
6. Only then consider mainnet: change `SOLANA_RPC_URL` to a mainnet RPC (a keyed provider is fine; it stays server-side) and `SOLANA_NETWORK=mainnet-beta`. Mainnet launches spend real SOL from the creator's wallet — requires the owner's explicit go-ahead.

## 4. Housekeeping
- Schedule (Supabase cron) `delete from launch_intents where status in ('prepared','built') and expires_at < now() - interval '1 day';` and `delete from rate_limits where updated_at < now() - interval '1 day';`.
- Rotate the service_role key if it is ever exposed.
