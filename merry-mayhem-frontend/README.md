# Merry Mayhem — frontend handoff
A separate, no-build frontend for the approved Christmas strategy game. No runtime paid dependencies, no separate game engine, no wallet secrets and no production changes.

## Preview
Serve the `dist/` directory using any static HTTP server (for example, `python3 -m http.server 8080 --directory dist`). Use the hash routes or navigation:
- `/#home`: cinematic homepage
- `/#play`: existing game entry points
- `/#explore`: starter roster, registered token list, search and class filters
- `/#character/elf`: character profile
- `/#create`: character draft editor and JSON export
- `/#deck`: deck builder, selection, reordering, persistence and JSON export
- `/#leaderboard`: verified-results interface

## What works today
Navigation; all ten starter-character displays; character and class search; deck add/remove/reorder/default/clear/local persistence; create-form fields, color and template selection, local drafts, export; wallet and launch service status dialogs; real battle-preview and demo links; no fabricated market information or ranking entries.

The portraits are existing supplied character renders except for the new Royal Polar Bear concept. The hero is original generated cinematic artwork. The battlefield image is the supplied approved *concept*, labeled accordingly. It is not footage of the actual build.

Cost and combat-role data are indicative design defaults, not verified live game balance. Missing Spirit costs are intentionally blank. Replace these with the authoritative registry and class configuration at integration, including model IDs and available cosmetic properties. The draft contains desired cosmetic selections but the base preview is still a static image. The actual model renderer, supported equipment options, launch signing, live market chart, live registry, leaderboards, and seamless deck/game handoff must be connected to the original repository.

## Claude integration (start from the separate frontend integration branch; reconcile with the latest overhaul before integrating)
1. Inspect the existing repo. Preserve original battle engine, camera, asset pipeline, gameplay configuration, APIs, database, wallet and transaction flows. Do not rewrite them or deploy to production.
2. Use the HTML/CSS and assets in `dist/` as the approved frontend design source. Convert the markup to your framework's existing components/routes if required. Namespace styles or scope them to the portal so battle HUD styles are not changed. Keep the responsive layout, typography, spacing, art and colors. Do not alter the supplied hero.
3. Replace temporary roster IDs and constants in `app.js` with actual game registry IDs and combat attributes, mapping old IDs where saved decks must be preserved. Do not change gameplay statistics to match design-only values. Remove any stale Krampus references safely.
4. Replace the links to the external preview in `config.js` with the existing in-app battle route. Bridge the local saved deck into the real game using the engine's actual accepted config (validate eight unique IDs and availability). Never trust client-controlled match results. Preserve guest play without wallet connection.
5. Mount the existing 3D model preview in the character profile and creator portrait containers. Map base model, class, color regions, compatible outfit/weapon/accessory options to existing model system. Validate combinations before saving. Render actual character changes. Replace static portrait preview note only after verified 3D controls work.
6. Connect existing wallet and supported launch flow to Create. Validate token metadata, show real fees, use wallet signing, verify confirmed transaction server-side and register the character idempotently. Never request private keys or use unapproved real SOL. All verified characters become immediately playable free for everyone.
7. Connect actual public verified character registry, market and leaderboard APIs to the interfaces. No sample token or leaderboard data in production. Handle real loading, empty, stale and error conditions and implement real market candles. Add new/trending/bonded token filters based on verified fields.
8. Verify all flows in actual browser on iPhone and desktop, including old decks migrated correctly, creator preview, battle deployment, mobile menu, launch verification, market data, rankings and failed API states. Run existing game tests. Use independent frontend visual, gameplay, mobile, integration/security and QA subagents where available; repeat review/fix/retest on every rejected gate. Do not declare completion based only on a successful build. Keep production unchanged pending explicit owner approval.

## Integration configuration and sample response shapes (proposed adapters, not existing API contracts)
`dist/config.js` centralizes battle, demonstration, registry, rankings, wallet and launch destinations. The battle/demo URLs are the supplied overhaul preview paths. All other endpoints are blank by default. Adapt to the real API; never invent endpoint addresses.

Registry URL accepts a JSON array of records; recommended fields:
```json
[{"id":"<actual-game-id>","name":"<verified-name>","role":"<verified-class>","cost":4,"portrait":"https://example.com/portrait.webp","tokenMint":"<verified-mint>","ticker":"<ticker>","desc":"<description>","ability":"<verified-ability>","market":{"priceUsd":null,"marketCapUsd":null,"liquidityUsd":null,"volume24hUsd":null,"bondingProgressPct":null,"bonded":false},"tradeUrl":""}]
```
This is an interface schema example, not a real launch. Use nullable fields for unavailable values. Real APIs must verify values and allow the appropriate origin, or provide a same-origin backend proxy.

Rankings URL accepts `{"players":[],"characters":[]}`, array entries with verified `name,matches,wins` in rank order. Competitive and practice data must be distinguished by the production service.

Deck exports `{schemaVersion:1,name,characterIds}`; creator exports `{schemaVersion:1,base,name,color,outfit,weapon,accessory,role,ticker,description}`. These are untrusted draft inputs, not signed requests or authoritative game configuration. Validate and normalize them in the existing engine/backend.

## Art inventory
- `hero.webp`: newly generated original key art using the approved user-owned character lineup and homepage as references.
- `bear.webp`: newly generated Royal Polar Bear character reference (not a 3D model).
- `crest.webp`: exact approved Merry Mayhem split-crown emblem, supplied by owner.
- `arena-concept.webp`: supplied approved gameplay concept illustration, explicitly labeled.
- Other character portraits: cropped from supplied textured-model lineup, excluding Krampus.

## Validation
JavaScript syntax verified with Node. Browser QA: desktop homepage loaded, character search reduced results to Polar Bear, character profile opened, deck removal/addition persisted, character creation selected Polar Bear and saved named draft, leaderboard tabs and play link rendered. Backend services and actual device-size gameplay are not validated within this frontend repository. The preview should not replace production until all integration tests are complete.

## Integration branch notes

The original repository (Rudytrud/elf-royale) deliberately keeps its project/repository name and existing production route names for compatibility. The public brand is now Merry Mayhem. The new site code lives under `merry-mayhem-frontend/` and is independent of the React/Vite game source. Existing `main` and `overhaul` code are not changed by this handoff.

The existing app is React 18, Vite 5, React Router, TypeScript, Zustand and Three.js. The repository build is `npm run build` (tsc + Vite), with Vercel output `dist` and existing `api/**/*.ts` functions. Port the approved portal page layout and brand assets into the current React components, preserving the original routes, database and game state. For a seamless integrated site, use the same Vercel app and internal battle route; do not iframe the existing game (the current Vercel config sets X-Frame-Options: DENY). Leave API, rewrites, environment variables and production deployment settings intact until verified.

The standalone frontend remains available as a design/interaction reference. Existing local storage keys retain their legacy prefix intentionally: do not wipe saved decks or drafts during rebrand. The default external battle and demo URLs continue to point to the supplied overhaul deployment until Claude wires the in-app route. Do not rename underlying contracts, DB objects or model IDs just for branding.

For a separate static Vercel preview if needed, use the subdirectory `merry-mayhem-frontend` as its project root and serve its committed `dist` folder (no build required). Do not change the existing production project's root directory. Once integration is verified, keep the main game deployment unchanged until the owner approves the release.
