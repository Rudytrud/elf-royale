# Builder brief (read first)

Project: Elf Royale — Christmas-themed Clash-Royale-like 3D strategy game + Solana character launchpad. Full spec: `docs/MASTER_PROMPT.md`. Visual source of truth: `design-reference/*.png`, analysed in `docs/DESIGN_SYSTEM.md`.

## Decisions for this build (from the owner)
- Scope: battle vs AI, character creator, deck builder, Explore, character pages, leaderboard. Launchpad flow is wired (wallet connect, review screen, server verification + registration code) but NO real token is launched. Online multiplayer shows as "Coming soon" — never simulate fake online opponents.
- 3D characters: CC0 KayKit rigged models (already converted in `public/models/`) reworked into original Christmas characters with materials, recolours and code-built attachments (hats, beards, ears, horns, antlers, armour, weapons). Shared animation library `public/models/anims.glb` (Rig_Medium bone names; clips: Idle, Running_A/B/C, Walking_A, 1H/2H melee attacks, 1H/2H_Ranged_Shoot, Spellcast_*, Hit_A/B, Death_A/B, Cheer, Throw, Spawn_Ground, Block, ...). Character meshes in `public/models/chars/*.glb` (knight, rogue, rogue_hooded, mage, barbarian, skeleton_*). Weapons/shields in `public/models/props/*.glb`.
- Non-humanoids (Frost Golem, Snowman, Toy Cannon, reindeer mount) may be code-built, but must be SCULPTED-looking (lathe profiles, beveled/rounded geometry, smooth shading, layered detail, proper materials) — never visibly raw boxes/cylinders.
- Do NOT copy Clash Royale assets/branding/characters; do not reproduce the Grinch design for The Grump (make him an original stout, horned, purple-gray furry gremlin with a red tattered coat — NOT green, NOT the Grinch's face shape).
- Critic loop: harsh screenshot-only critic per area, max 4 rounds.
- Hosting later: GitHub Rudytrud/elf-royale + Vercel + new Supabase. Do not deploy anything yourself.

## Tech conventions
- Vite + React 18 + TypeScript + three.js r170 + zustand. Routes in `src/main.tsx`: `/`, `/play`, `/battle`, `/create`, `/explore`, `/character/:id`, `/decks`, `/leaderboard`.
- Simulation is pure TS in `src/sim/` (no DOM/three imports), fixed 20 Hz timestep, deterministic with seeded RNG. Contracts: `src/sim/types.ts`, balance in `src/sim/config.ts` (versioned). Character config schema: `src/game/characterConfig.ts`; starters: `src/game/starters.ts`.
- Character rendering goes through ONE factory (`src/assets/characterFactory.ts`, built by the character-asset agent): `buildCharacter(config): Promise<CharacterRig>` used by battle, creator, homepage, pages, portraits.
- Design tokens: `src/ui/tokens.css`. Fonts: Lilita One (display), Nunito (UI), self-hosted via @fontsource.
- Screenshots: `node scripts/shot.mjs <url> <out.png> [w] [h] [waitMs] [mobile]` (headless Chrome, software WebGL — slow; keep shot counts sensible). Dev server: `npx vite --port <yourPort> --host 127.0.0.1` (pick a unique port per agent; kill it when done). Put screenshots in `shots/<area>/`.
- Machine has 2 CPU cores and no GPU, shared with other agents: don't run long busy loops, close browsers, kill your dev servers.
- Never fabricate market data, leaderboard entries, battle counts or win rates. Starter characters are labelled "Game character" (no ticker / no market data).
- Tests: vitest in `tests/unit/`. Keep `npx tsc` clean for files you own.
- Don't edit files owned by another agent except to fix a compile error at an interface — note it in your final report.
