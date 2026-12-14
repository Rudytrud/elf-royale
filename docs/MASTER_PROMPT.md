# ELF ROYALE — MASTER DEVELOPMENT PROMPT

## 1. Your role and objective

Act as a senior game development studio consisting of experienced 3D game developers, gameplay designers, UI/UX designers, Solana blockchain engineers, security engineers and QA testers.

Your objective is to build **Elf Royale**, a fully functional Christmas-themed 3D strategy game and Solana memecoin launchpad.

The gameplay is inspired by Clash Royale, but Elf Royale must have its own original characters, environments, assets, animations and branding.

This is not a website prototype or a proof of concept. Build a functional, interconnected product that can be deployed publicly.

I have attached approved visual references for the entire project. Study every image carefully before beginning development.

Do not reinterpret the visual direction, replace it with generic website templates or simplify the game into basic geometric shapes.

## 2. Approved product decisions

The following decisions are final:

- Project name: Elf Royale.
- Theme: Christmas fantasy kingdom.
- Graphics: Colorful, polished cartoon 3D.
- Gameplay: Manual troop deployment with automatic troop movement and combat.
- Platform: Desktop and mobile browser.
- Blockchain: Solana.
- Launchpad: Pump.fun integration, subject to verified supported interfaces.
- Every successfully launched token introduces a new playable character.
- Characters become playable immediately after their token launch is confirmed.
- All characters are free for everyone to use.
- Players do not need to own tokens to play.
- Players do not need to connect a wallet to play.
- Character combat statistics are independent of token price, market cap and holdings.
- Character creation uses customizable predefined 3D models.
- No AI-generated 3D models are required during token creation.
- No autonomous spectator mode is required for the initial release.

Do not change these decisions without explicit approval.

## 3. Visual references

The attached images represent our approved designs for:

1. Elf Royale branding and logo.
2. Homepage.
3. Gameplay battlefield.
4. Character customization interface.
5. Explore page.
6. Individual character and token page.
7. Deck builder.
8. Leaderboard.

Create a design-reference directory and organize the supplied images.

Before development, analyze each reference and document its:

- Layout.
- Color palette.
- Typography.
- Character proportions.
- Lighting.
- Materials and textures.
- Environmental details.
- Interface hierarchy.
- Buttons and interactive elements.
- Desktop and mobile adaptation.

Use these references as the visual source of truth.

Any illustrative prices, market caps, leaderboard statistics or other sample data shown in the references must not be presented as real production data.

## 4. Art direction

Elf Royale must look like a professionally developed mobile strategy game.

The visual identity consists of:

- Snow-covered medieval Christmas castles.
- Colorful cartoon 3D characters.
- Detailed miniature environments.
- Warm lantern lighting.
- Christmas trees and decorations.
- Deep midnight blue interface panels.
- Forest green and royal red accents.
- Antique gold interface details.
- Snow-covered rooftops.
- Wooden bridges.
- Festive banners.
- Smooth character animations.

Avoid:

- Generic SaaS dashboard styling.
- Excessive gradients.
- Neon crypto aesthetics.
- Abstract artwork.
- Random glowing particles.
- Low-quality procedural characters.
- Characters constructed from visibly basic geometric primitives.
- Excessive glassmorphism.
- Inconsistent character designs.
- Static images pretending to be interactive 3D gameplay.

The game must use actual animated 3D models.

Create or source appropriately licensed assets. Maintain an asset inventory documenting their origin, licensing and intended use.

Do not use copyrighted Clash Royale character models, branding, sounds or extracted game assets.

## 5. Technical architecture

Use a maintainable, modular architecture.

Recommended stack:

- Next.js.
- React.
- TypeScript.
- Three.js or React Three Fiber.
- Zustand for appropriate client state.
- PostgreSQL or Supabase.
- Solana wallet integration.
- Server-side blockchain verification.
- Supported market data providers.
- WebSockets for real-time multiplayer.
- Lightweight Charts or an equivalent candlestick chart library.
- Playwright for browser testing.
- Vitest for unit and integration testing.

Evaluate the stack before implementation and make justified adjustments where necessary.

Separate the following systems:

- Rendering engine.
- Combat simulation.
- Character asset system.
- Character customization.
- Deck management.
- AI opponent.
- Multiplayer server.
- Blockchain integration.
- Token registry.
- Market data.
- Player profiles.
- Leaderboards.
- Audio system.
- User interface.

Keep the combat simulation independent of the rendering engine.

Use a fixed simulation timestep to support predictable combat behavior and reliable testing.

## 6. Core gameplay

Build a real-time strategy battle system.

Each match consists of:

- Two opposing kingdoms.
- One main castle per kingdom.
- Two defensive towers per kingdom.
- Two attack lanes.
- Two bridges across a frozen river.
- Three-minute battle duration.
- Eight-character decks.
- Four active cards at a time.
- Regenerating Christmas Spirit.

Players manually select and deploy characters.

After deployment, characters automatically:

- Navigate the battlefield.
- Cross bridges.
- Identify enemies.
- Select targets.
- Engage in combat.
- Attack enemy towers.
- Use their assigned abilities.
- Continue advancing when targets are eliminated.

Destroying the enemy's main castle immediately wins the match.

If neither castle is destroyed, determine the winner using destroyed defensive towers. Implement overtime and a documented tiebreaker.

### Christmas Spirit

Replace traditional elixir with Christmas Spirit.

Initial proposed settings:

- Maximum Spirit: 10.
- Starting Spirit: 5.
- Regeneration: 1 Spirit approximately every 2.8 seconds.
- Double regeneration during the final minute.
- Character costs between 2 and 7 Spirit.

These values are initial balancing parameters. Test and adjust them based on gameplay quality.

Spirit must regenerate continuously during active matches and must not be exploitable through rapid input or client manipulation.

### Troop deployment

Support:

- Dragging a character card onto the battlefield.
- Selecting a card and tapping a valid deployment location.
- Desktop mouse controls.
- Mobile touchscreen controls.
- Valid deployment indicators.
- Invalid deployment feedback.
- Insufficient Spirit feedback.
- Immediate card rotation after successful deployment.

Prevent deployment outside valid areas.

## 7. Battlefield

Build the North Pole Kingdom arena.

The arena should closely follow the approved gameplay reference.

Include:

- Six functional towers.
- Snow-covered stone pathways.
- Frozen river.
- Two wooden bridges.
- Christmas trees.
- Decorative presents.
- Warm lanterns.
- Snow-covered buildings.
- Kingdom flags.
- Environmental snowfall.
- Clear battlefield boundaries.
- Destructible towers.

Use an angled top-down camera that provides a clear view of the entire battlefield.

Environmental decorations must not obstruct gameplay visibility.

Implement:

- Character shadows.
- Tower health bars.
- Projectile effects.
- Impact animations.
- Damage feedback.
- Tower destruction animations.
- Character death animations.
- Victory and defeat sequences.

Prioritize gameplay readability over unnecessary visual effects.

## 8. Original character collection

Create the following original character templates:

### Royal Elf

- Class: Warrior.
- Fast melee combat.
- Sword and shield.
- Low deployment cost.

### Gingerbread Archer

- Class: Archer.
- Ranged attacks.
- Candy cane bow.

### Nutcracker

- Class: Knight.
- Armored melee combat.
- High durability.

### Frost Golem

- Class: Tank.
- High health.
- Prioritizes enemy structures.

### Reindeer Rider

- Class: Cavalry.
- Fast movement.
- Charge ability.

### Santa King

- Class: Mage.
- Ranged magical attacks.
- Area damage.

### Toy Cannon

- Class: Siege.
- Long-range attacks.
- Prioritizes structures.

### The Grump

- Original mischievous Christmas monster.
- Class: Assassin.
- Fast attacks against vulnerable units.
- Must not reproduce the copyrighted Grinch character design.

### Krampus

- Class: Heavy fighter.
- High damage.
- Area attacks.

### Snowman

- Class: Support.
- Slowing and defensive abilities.

Each character requires:

- Game-ready 3D model.
- Appropriate rigging.
- Consistent proportions.
- Idle animation.
- Walking or running animation.
- Attack animation.
- Hit reaction.
- Death animation.
- Character portrait.
- Card artwork.
- Customizable materials.
- Appropriate sound effects.

The same character must look consistent across gameplay, character creation, Explore, deck builder and promotional imagery.

## 9. Combat system

Implement meaningful combat interactions.

Each combat class should have defined:

- Health.
- Attack damage.
- Attack interval.
- Movement speed.
- Attack range.
- Targeting priorities.
- Collision radius.
- Spirit cost.
- Special ability.

Implement:

- Melee combat.
- Ranged combat.
- Projectile travel.
- Area-of-effect attacks.
- Slowing effects.
- Charge attacks.
- Structure targeting.
- Target switching.
- Collision avoidance.
- Bridge navigation.
- Tower targeting.
- Damage calculations.

Characters should not overlap excessively, become permanently stuck, attack invisible targets or ignore nearby enemies incorrectly.

Keep statistics in a centralized, versioned configuration system.

Do not assign stronger combat statistics to tokens with higher market caps.

## 10. AI opponent

Build a genuinely competitive AI opponent.

The AI must use the same deployment rules, Spirit restrictions and combat mechanics as the human player.

It should evaluate:

- Current Spirit.
- Available cards.
- Enemy troop positions.
- Threatened towers.
- Defensive requirements.
- Offensive opportunities.
- Opponent deployment patterns.
- Character counters.
- Remaining match time.

Include three difficulty levels:

- Easy.
- Normal.
- Hard.

Higher difficulties should make better strategic decisions rather than receive hidden damage bonuses or unlimited Spirit.

Player versus AI must be fully functional before online multiplayer is considered complete.

## 11. Online multiplayer

Implement real-time player-versus-player battles after the core combat system is stable.

Requirements:

- Matchmaking.
- Private matches.
- Server-authoritative combat.
- Validated troop deployment.
- Server-controlled Spirit.
- Synchronization between clients.
- Disconnect handling.
- Reconnection.
- Match result verification.
- Latency handling.
- Prevention of duplicate deployment requests.
- Anti-cheat protections.

Do not trust the client to determine match results, damage, Spirit balances or leaderboard points.

If multiplayer cannot be deployed reliably, keep it explicitly marked as unavailable rather than simulating online opponents and presenting them as real players.

## 12. Character customization engine

Build the approved character creator interface.

Developers should be able to select a predefined character model and customize it.

Customization options include:

- Base model.
- Outfit.
- Outfit color.
- Armor.
- Weapon appearance.
- Accessories.
- Character name.
- Combat class.

Implement a real-time interactive 3D preview.

Users must be able to rotate the character and immediately see customization changes.

Use modular meshes, material variants and attachment points.

Validate compatibility between accessories, weapons, animations and base models.

Cosmetic selections must not provide combat advantages.

Weapons and combat classes must use compatible animations and attack behavior.

Automatically render a character portrait from the finalized configuration.

The same configuration must reproduce the customized character in actual gameplay.

## 13. Solana launchpad

The launchpad is a core feature, not an optional decorative page.

The creation process is:

1. Select a character template.
2. Customize the character.
3. Select a combat class.
4. Enter token information.
5. Preview the character and token artwork.
6. Connect a Solana wallet.
7. Review transaction details and costs.
8. Approve the token creation transaction.
9. Verify the confirmed token launch.
10. Register the character in Elf Royale.
11. Make the character immediately available to every player.

Token information includes:

- Name.
- Ticker.
- Description.
- Automatically rendered character artwork.
- Optional website.
- Optional X account.
- Optional Telegram.

### Pump.fun integration

Research current official Pump.fun documentation and supported token creation methods before implementing this feature.

Verify:

- Supported token creation interfaces.
- Metadata requirements.
- Transaction construction.
- Wallet signing requirements.
- Platform fees.
- Confirmation requirements.
- Bonding curve data.
- Graduation detection.
- Rate limits.
- Relevant platform restrictions.

Do not invent endpoints or assume that outdated APIs still work.

Use supported interfaces and documented integration methods.

Do not request users' private keys or seed phrases.

All user transactions must be explicitly reviewed and signed by the user's wallet.

Never store private keys in the database or frontend.

### Character registration

A character becomes playable only after its associated token creation has been verified.

Store:

- Unique character ID.
- Token mint address.
- Creator wallet.
- Token metadata.
- Base model.
- Customization configuration.
- Combat class.
- Character portrait.
- Creation timestamp.
- Verified transaction signature.
- Launch status.

Registration must be idempotent.

Handle failed transactions, rejected signatures, delayed confirmations and interrupted sessions.

Prevent duplicate character registrations.

Do not require bonding or token ownership before allowing players to use a successfully registered character.

Test blockchain functionality using appropriate test environments or controlled test transactions.

Do not spend real SOL or deploy real tokens without explicit authorization.

## 14. Homepage

Implement the approved homepage design.

Include:

- Elf Royale logo.
- Navigation.
- Cinematic Christmas kingdom.
- Original character lineup.
- Play Now button.
- Create Character button.
- Explore link.
- Leaderboard link.
- Deck Builder link.
- Connect Wallet button.
- Clear explanation of the gaming launchpad.

Primary messaging:

**Launch. Play. Battle.**

**The Christmas Gaming Launchpad on Solana.**

Use subtle animations such as:

- Character idle movement.
- Falling snow.
- Moving flags.
- Environmental lighting.
- Gentle camera movement.

Keep the homepage responsive and performant.

Do not require a wallet connection to access the game.

## 15. Explore page

Follow the approved Explore page reference.

Display all verified launched characters.

Each card should contain:

- Character portrait.
- Character name.
- Token ticker.
- Combat class.
- Spirit cost.
- Market cap.
- Trading volume.
- Price change.
- Bonding progress.
- Bonded status.
- Play button.
- Trade button.

Include filters for:

- New launches.
- Trending.
- Bonded.
- Combat class.
- Search by name.
- Search by ticker.
- Search by contract address.

Use real market data from verified sources.

Clearly define how Trending is calculated.

Do not fabricate token prices, volume or bonding progress.

If market data is unavailable, display an appropriate unavailable or loading state.

Built-in starter characters without associated tokens must be clearly identified as game characters, not launched coins.

## 16. Individual character page

Implement the approved three-section layout.

### Character showcase

- Interactive 3D character.
- Idle animations.
- Rotation controls.
- Character name.
- Ticker.
- Combat class.
- Add to Deck button.

### Trading information

- Live token price.
- Candlestick chart.
- Market cap.
- Liquidity.
- Trading volume.
- Price change.
- Bonding progress.
- Contract address.
- Copy address button.
- Trade button.
- External market links.

### Combat information

- Health.
- Damage.
- Attack interval.
- Movement speed.
- Spirit cost.
- Special ability.
- Battles played.
- Win rate.
- Creator information.
- Launch timestamp.

The character's appearance must be loaded from its actual registered customization configuration.

## 17. Deck builder

Follow the approved deck builder design.

Requirements:

- Eight unique characters per deck.
- Four active cards during battle.
- Predictable card rotation.
- Average Spirit cost calculation.
- Character search.
- Combat class filters.
- Character statistics.
- Character ability descriptions.
- Add and remove characters.
- Reorder cards.
- Save decks.
- Rename decks.
- Duplicate decks.
- Delete decks.
- Reset decks.

Provide a functional starter deck.

Allow guest players to save decks locally without connecting a wallet.

Every verified launched character must be available in the deck builder.

Do not require token holdings.

## 18. Leaderboard

Implement two separate ranking systems.

### Player rankings

Track:

- Completed matches.
- Victories.
- Defeats.
- Win rate.
- Ranking points.
- Current winning streak.
- Highest winning streak.

### Character rankings

Track:

- Battles participated in.
- Deployment frequency.
- Win rate when included in a deck.
- Unique players using the character.
- Total deployments.

Clearly distinguish AI practice statistics from competitive multiplayer statistics.

Only verified server-side results should affect public competitive rankings.

Implement minimum sample requirements for win-rate rankings.

Do not use token price, market cap or volume to determine gameplay rankings.

Do not populate production leaderboards with fictional players.

## 19. Sound design

Implement professional, appropriately licensed sound effects.

Include:

- Troop deployment.
- Sword attacks.
- Projectile attacks.
- Magical abilities.
- Tower damage.
- Tower destruction.
- Interface interactions.
- Victory.
- Defeat.
- Christmas-themed background music.
- Subtle environmental ambience.

Provide independent music and sound-effect volume controls.

Respect browser autoplay restrictions.

Avoid excessively repetitive or distracting sounds.

## 20. Mobile optimization

Mobile support is mandatory.

Test on common iPhone and Android viewport sizes.

Ensure:

- Touch-friendly troop deployment.
- Responsive card selection.
- Readable health bars.
- Accessible buttons.
- Proper safe-area spacing.
- No horizontal overflow.
- No accidental page scrolling during gameplay.
- No clipped menus.
- Responsive character customization.
- Responsive token charts.
- Appropriate loading states.

Optimize rendering using:

- Instanced meshes where appropriate.
- Shared materials.
- Texture compression.
- Asset caching.
- Lazy loading.
- Appropriate shadow resolution.
- Level-of-detail techniques.
- Device-dependent pixel ratios.
- Reduced effects on lower-performance devices.

Target smooth gameplay at 60 FPS on capable devices and a stable 30 FPS on supported lower-performance devices.

Measure actual performance instead of claiming optimization without testing.

## 21. Mandatory development phases

Complete development in the following order.

### Phase 1 — Foundation

- Analyze all visual references.
- Establish architecture.
- Define database schema.
- Establish asset pipeline.
- Implement shared design system.
- Create application routes.

### Phase 2 — Playable game

- Build battlefield.
- Implement original character models.
- Implement animations.
- Implement troop deployment.
- Implement combat.
- Implement Spirit regeneration.
- Implement AI.
- Implement complete match lifecycle.

### Phase 3 — Character engine

- Implement modular customization.
- Implement real-time 3D preview.
- Implement character portrait rendering.
- Implement reusable character configurations.
- Verify customized characters work in battle.

### Phase 4 — Launchpad

- Verify supported blockchain interfaces.
- Implement wallet connection.
- Implement token creation.
- Implement transaction verification.
- Implement character registration.
- Implement live market data.

### Phase 5 — Website

- Implement homepage.
- Implement Explore.
- Implement character pages.
- Implement deck builder.
- Implement leaderboard.
- Connect every page to the appropriate functional system.

### Phase 6 — Multiplayer

- Implement authoritative multiplayer server.
- Implement matchmaking.
- Implement synchronization.
- Implement reconnect handling.
- Implement competitive rankings.

### Phase 7 — Quality assurance

- Run independent critics.
- Fix identified problems.
- Repeat tests.
- Optimize performance.
- Verify production deployment readiness.

Do not skip core gameplay to prioritize superficial website polish.

## 22. Mandatory independent critic system

After implementing each major phase, review the work from independent perspectives.

Where supported, use separate agents or subagents for these reviews. Otherwise, conduct isolated review passes with separate reports.

Critics must inspect actual implementation, screenshots, gameplay recordings, source code and test results.

Do not allow critics to approve work based only on descriptions of what was supposedly implemented.

### Critic 1 — Visual design director

Compare implementation screenshots against the approved mockups.

Evaluate:

- Visual fidelity.
- Character quality.
- Environmental quality.
- Lighting.
- Typography.
- Spacing.
- Color consistency.
- Interface hierarchy.
- Animation quality.
- Professional appearance.

Identify anything that looks generic, unfinished, inconsistent or artificially generated.

### Critic 2 — Senior game designer

Play and evaluate complete matches.

Review:

- Combat responsiveness.
- Character behavior.
- Strategic depth.
- AI intelligence.
- Deployment mechanics.
- Card rotation.
- Spirit balance.
- Character counters.
- Match pacing.
- Enjoyment.
- Replayability.

Identify boring, frustrating, exploitable or broken mechanics.

### Critic 3 — 3D technical artist

Review:

- Model quality.
- Rigging.
- Animations.
- Character proportions.
- Material consistency.
- Texture quality.
- Lighting.
- Collision behavior.
- Asset optimization.
- Customization compatibility.

Reject placeholder geometry or visually inconsistent models.

### Critic 4 — Mobile specialist

Test actual mobile layouts and touch interactions.

Review:

- Frame rate.
- Loading times.
- Touch controls.
- Readability.
- Viewport adaptation.
- Memory usage.
- Battery-intensive effects.
- Device compatibility.

### Critic 5 — Blockchain engineer

Review:

- Wallet integration.
- Transaction construction.
- Token creation.
- Metadata.
- Confirmation handling.
- Character registration.
- Market data accuracy.
- Bonding progress.
- Error recovery.

Verify integrations using supported interfaces and appropriate test transactions.

### Critic 6 — Security engineer

Review:

- Client trust assumptions.
- Server-side validation.
- Transaction safety.
- Authentication.
- Authorization.
- Database permissions.
- Input sanitization.
- Rate limiting.
- Anti-cheat mechanisms.
- Secret management.
- Duplicate transaction handling.

### Critic 7 — QA engineer

Test every user-facing feature.

Identify:

- Broken buttons.
- Missing functionality.
- Incorrect calculations.
- Console errors.
- Navigation problems.
- Race conditions.
- Loading failures.
- Invalid states.
- Regression bugs.

## 23. Mandatory iterative improvement loops

Run a minimum of three complete global critic-and-fix cycles after the integrated MVP is working.

Each cycle must include:

1. Run the application.
2. Capture screenshots of every major page.
3. Record actual gameplay.
4. Run automated tests.
5. Run complete AI matches.
6. Test character customization.
7. Test deck management.
8. Test blockchain integration in an appropriate environment.
9. Run all applicable independent critics.
10. Document identified issues.
11. Assign issue severity.
12. Implement fixes.
13. Rerun relevant tests.
14. Verify previous fixes have not introduced regressions.
15. Capture updated evidence.

### Cycle 1 — Functionality

Focus on whether every system actually works.

Fix all critical gameplay, navigation, customization, integration and data issues.

### Cycle 2 — Visual quality and gameplay

Focus on:

- Matching approved visual references.
- Improving character quality.
- Improving animations.
- Improving battlefield appearance.
- Improving combat behavior.
- Improving AI strategy.
- Improving responsiveness.
- Improving overall enjoyment.

### Cycle 3 — Production readiness

Focus on:

- Security.
- Performance.
- Mobile compatibility.
- Multiplayer reliability.
- Error handling.
- Blockchain verification.
- Data accuracy.
- Deployment stability.

Run additional targeted cycles whenever acceptance criteria are not satisfied.

Do not stop simply because three cycles have been completed.

Do not claim success for untested features.

If an external dependency, unavailable asset, missing credential or unsupported integration prevents completion, document the blocker precisely.

Continue implementing and testing unaffected features.

## 24. Quality scoring

After each global cycle, provide an evidence-based score from 0 to 100 for:

- Visual fidelity.
- Character quality.
- Gameplay quality.
- Animation quality.
- Character customization.
- Launchpad functionality.
- Mobile experience.
- Performance.
- Security.
- Overall completeness.

Target at least 90/100 in each applicable category.

Scores are secondary to objective acceptance criteria.

Do not award high scores to incomplete or untested functionality.

Every score must include supporting evidence and remaining deficiencies.

## 25. Automated testing requirements

Create automated tests covering:

- Spirit regeneration.
- Spirit spending.
- Invalid deployment.
- Card rotation.
- Unit targeting.
- Damage calculations.
- Character abilities.
- Tower destruction.
- Match completion.
- Overtime.
- Deck validation.
- Average Spirit calculation.
- Character configuration serialization.
- Character registration.
- Duplicate transaction prevention.
- Failed transaction handling.
- Market data failure handling.
- Leaderboard calculations.
- Multiplayer command validation.

Run at least 100 accelerated simulated matches to identify:

- Stuck units.
- Invalid targeting.
- Combat deadlocks.
- Excessive match duration.
- Broken abilities.
- Severe character imbalance.
- Invalid match results.

Run browser end-to-end tests for all major user flows.

Perform visual regression testing on desktop and mobile.

## 26. Final acceptance criteria

The project is not complete until the applicable requirements below have been demonstrated.

- Users can enter the game without connecting a wallet.
- Users can complete a full battle against AI.
- All starter characters are functional.
- Characters navigate and attack correctly.
- Spirit regeneration and card rotation work.
- Victory and defeat are calculated correctly.
- Users can create and save decks.
- Users can customize characters in actual 3D.
- Customizations appear correctly during gameplay.
- Supported token creation has been verified.
- Confirmed token launches register characters correctly.
- Registered characters become available immediately.
- All characters remain free to play.
- Market information is real or explicitly unavailable.
- Character statistics reflect actual gameplay.
- Leaderboards do not contain fabricated production data.
- Desktop and mobile layouts function correctly.
- No known critical security vulnerabilities remain.
- No known critical or high-severity functional bugs remain.
- No nonfunctional buttons are presented as working.
- Production builds complete successfully.
- Automated tests pass.
- Deployment instructions are complete.

Do not hide unfinished functionality behind misleading interfaces.

## 27. Required deliverables

Provide:

- Complete source code.
- Functional frontend.
- Functional game engine.
- Backend services.
- Database schema and migrations.
- Original or licensed game assets.
- Asset licensing inventory.
- Environment variable template.
- Local development instructions.
- Production deployment instructions.
- Automated test suite.
- Screenshots of every completed page.
- Gameplay recordings.
- Mobile test results.
- Performance measurements.
- Blockchain integration test results.
- Security review.
- Critic reports for every cycle.
- Issue log.
- Final acceptance checklist.
- Remaining limitations and blockers.

Maintain the following documentation throughout development:

- DEVELOPMENT_PLAN.md
- GAME_DESIGN.md
- ARCHITECTURE.md
- ASSET_INVENTORY.md
- CRITIC_REPORTS.md
- TEST_RESULTS.md
- SECURITY_REVIEW.md
- DEPLOYMENT.md
- FINAL_ACCEPTANCE.md

## 28. Execution instructions

Begin by inspecting the attached reference images and existing repository, if one is provided.

Create a detailed implementation plan.

Then proceed through development autonomously.

Do not stop after producing a plan.

Do not stop after building a landing page.

Do not stop after implementing placeholder gameplay.

Do not repeatedly ask for approval on ordinary implementation decisions.

Ask questions only when a material product decision, required credential, paid service, irreversible action or external dependency genuinely requires my involvement.

Use available development tools to run, inspect, test and improve the actual application.

Preserve all approved product decisions.

The final goal is a polished, genuinely playable Christmas strategy game integrated with a functional Solana character launchpad.

Build Elf Royale as if it were being released by a professional independent game studio.

Begin development now.