
## Creator & launchpad

Process note: the brief called for a separate critic sub-agent per round and a separate security-review sub-agent. No sub-agent tool was available in the launchpad engineer's session, so the rounds below are **self-critiques** made by comparing the screenshots side by side with `design-reference/04-character-creator.png` under the "brutally harsh AAA art director" rubric. Scores are deliberately conservative; an independent critic pass is still owed.

### Round 1 — shots/create/r1.png, r1-mobile-full.png, r1-step4.png
Scores: fidelity 5.5 · 3D preview 4.5 · typography 7 · layout 6 · polish 5 · mobile 6.
- Pedestal read as a giant flat white blob of snow "teeth"; character too small/too zoomed in turns; no stone visible.
- Bottom wardrobe row cut off at 900 px; base grid cropped to 2.5 rows with dead space below.
- Wardrobe tiles were placeholder glyphs, nothing like the mockup's illustrated outfit thumbnails.
- Step 4 form labels sat inline beside inputs (global `.field` rule leak).
- Mobile: base models came after customization; "Try in battle" hidden under the sticky CONTINUE.
Fixes: own carved octagonal stone plinth + lathe snow cap; fixed bench row height (everything fits 1600×900); 2×5 base grid fills its panel; wardrobe tiles now factory renders of the character wearing each option; scoped field layout; mobile order stage → base → name/class → wardrobe → actions.

### Round 2 — shots/create/r2.png, r2-mobile.png, r2-step4.png, r2-step4-mobile-full.png
Scores: fidelity 6.5 · 3D preview 6 · typography 7.5 · layout 7.5 · polish 6.5 · mobile 7.
- Teal spotlight behind the pedestal invisible (ellipse too small) — fixed (wider radial).
- Snow cap flat/unshaded — fixed with vertex-colour rim shading and soft drifts.
- Launch panel said nothing about launches being closed until the user clicked — added an upfront "Launches open soon" notice plus a 4-step "how launching works" list.

### Round 3 — shots/create/r3.png
Scores: fidelity 7 · 3D preview 6.5 · typography 7.5 · layout 7.5 · polish 7 · mobile 7. Not yet 8+.
Remaining flaws:
- Wardrobe thumbnails are crops of full-body renders: outfits still read as "the same elf's face"; the mockup shows isolated garment art. Needs per-part icon renders from the factory (isolated mesh shots).
- Pedestal snow is still smoother/plainer than the mockup's chunky cobbled slab; no rim light on the stone.
- Title is a single ribbon; mockup has the big ELF ROYALE crest-title above the ribbon (the nav crest covers branding, so this was left).
- The 3D preview is the same idle pose; mockup's hero pose (sword raised) would need a factory pose clip.
- Headless software-GL renders thumbnails slowly; first paint shows glyph placeholders for a few seconds.

### Security review (self, see docs/SECURITY_REVIEW.md)
Fixed: signature-squatting / cross-intent failure in `/api/launch/register` (regression test added); client-IP source for rate limiting. Accepted/mitigated: per-instance memory fallback limiter, anonymous storage uploads (gated + rate-limited + validated).

## Characters

Process note: the brief asked for a separate critic sub-agent per round. No sub-agent/Agent tool was available in the character technical artist's session, so these rounds are **self-critiques**. Each was written from the screenshots only, compared side by side with `design-reference/02, 04, 05, 07`, and scored against the "harsh AAA tech-art director" rubric (silhouette, proportion, materials, readability, Christmas identity, match to reference). Scores are deliberately conservative, and an independent critic pass is still needed. The reference art is painted 2D, so no score reaches 8+ for "match to reference".

### Round 0 (calibration): shots/chars/r0-lineup.png, r0-full.png, r0-var-elf.png
Blocking bugs found: inverted lathe normals (pedestals and hats rendered dark), shield facing backwards, a cache-key collision that put giant pink cannon cheeks on three faces, Santa's beard covering his eyes, the golem as a shapeless white marshmallow, and the Grump's "mane" reading like a beret. All of these were fixed before round 1.

### Round 1: shots/chars/r1-lineup.png, r1-portraits.png
| Character | Score | Main flaws |
|---|---|---|
| Royal Elf | 7.5 | Closest to the reference. The idle sword points forward instead of raised. The KayKit face is less expressive than the painted one. |
| Gingerbread Archer | 7.5 | The cookie head is strong. In idle the bow sits horizontal. |
| Nutcracker | 6 | The beard and side hair hide the face. |
| Frost Golem | 6 | Crystals are oversized "wings", the body is a soft blob and the face is small. |
| Santa King | 6 | Beard and brows bury the face, and the robe is barely visible. |
| Reindeer Rider | 6 | The rider is small and the mount is generic. |
| Krampus | 5 | The brow blob reads as a cap brim, the whole body is near-black and the eyes look orange. |
| The Grump | 5 | The brow cap and side puffs look like a hat and buns. |
| Snowman | 7.5 | Clean. The balls are a little plain. |
| Toy Cannon | 7 | Reads well, but the portrait framing cropped it. |
Fixes: portrait framing rewritten (wide units framed by bounding box); brow blobs replaced with tapered angry brows; Krampus eyes now true red, horns thicker with an outward curl, fur lightened; Nutcracker and Santa beards reduced; golem crystals scaled down.

### Round 2: shots/chars/r2-lineup.png, r2-portraits.png, r2-attacks.png
| Character | Score |
|---|---|
| Royal Elf | 7.5 |
| Gingerbread Archer | 7.5 |
| Nutcracker | 7 |
| Frost Golem | 7 |
| Santa King | 6.5 |
| Reindeer Rider | 6.5 |
| Krampus | 6 |
| The Grump | 6 |
| Snowman | 7.5 |
| Toy Cannon | 7.5 |
Verified: weapons follow the 1H/2H clips (elf chop, Krampus overhead axe) and the cannon recoils. Remaining flaws: Santa's beard still dominates the torso in the lineup; the Grump's shoulder fur puffs; Krampus's body is a dark mass. Fixes: smaller Santa beard, Grump shoulder pads replaced by fur tufts, back row of the lineup re-framed.

### Round 3 (final): shots/chars/r3-lineup.png, r3-portraits.png
| Character | Score |
|---|---|
| Royal Elf | 7.5 |
| Gingerbread Archer | 8 |
| Nutcracker | 7 |
| Frost Golem | 7 |
| Santa King | 6.5 |
| Reindeer Rider | 6.5 |
| Krampus | 6 |
| The Grump | 6.5 |
| Snowman | 7.5 |
| Toy Cannon | 7.5 |
Stopped at round 3 because of the shared-CPU budget. Not every character reached 8, and the remaining weaknesses are listed in ASSET_INVENTORY.md and the agent report.

## Website

Critic method note: the brief asked for a separate screenshot-only critic subagent. This agent's toolset had **no Agent/subagent tool**, so every round was critiqued by the UI agent itself, strictly from the screenshots placed side by side with the approved mockups (`design-reference/02,05,06,07,08`), using the requested rubric (fidelity, typography, spacing, colour, hierarchy, polish, mobile). Scores are therefore self-assessed and should be treated as optimistic by ~0.5–1 point; an independent critic pass is still recommended.

Screens: desktop 1600×900, mobile 390×844 (`scripts/shot.mjs`, viewport only). Files: `shots/site/r{1..4}-<page>.png` and `-m.png`; mocked-API launched-character checks: `shots/site/test-*.png`.

| Page | R1 | R2 | R3 | R4 (final) |
|---|---|---|---|---|
| Home | 5 | 6.5 | 7.5 | 7.5 |
| Explore | 7 | 7 | 7.5 | 7.5 |
| Character (starter) | 6 | 6.5 | 7 | 7.5 |
| Character (launched, mocked API) | – | – | 8 | 8 |
| Deck builder | 6.5 | 7 | 6.5 (regression) | 7.5 |
| Leaderboard | 7 | 7 | 7 | 7.5 |
| Mobile (all pages) | 6.5 | 7 | 7 | 7.5 |

### Round 1
- Home: the 3D lineup was not drawn within the capture window (characters still loading on software WebGL), leaving an empty wall: a hard fail vs 02. Wall bricks oversized and too bright; hero copy good.
- Aurora rendered as hard vertical "barcode" stripes. Page subtitles fight the castle art behind them.
- Character: back link hidden under the logo crest; model tiny on an oversized cloud-like pedestal; centre panel text-heavy vs 06's chart.
- Decks: page much taller than 07; detail portrait small. Leaderboard: laurels looked like coiled springs; empty states read as an error ("unavailable").
- Mobile: home lineup tiny; Explore "New Launches" pill wrapped to two lines.

### Round 2 (fixes: pre-rendered lineup poster as loading state + no-WebGL fallback, aurora blur, page-head scrim, back-link offset, bigger 3D stage, honest-but-designed leaderboard copy, proper laurels)
- Home now shows characters immediately (poster), but the waving 3D banners read as big flat red squares and the lineup was too small/too far right, Krampus colliding with the headline.
- Character: head cropped at top of canvas; pedestal still reads as a snow cloud.

### Round 3 (fixes: camera/lineup re-composition, hero elf scaled up, banners pushed back, pedestal rebuilt with gold trim + fewer lumps, camera target raised, starter panel gained battle facts + deck status)
- Home matches 02's composition closely (lineup left, headline right, feature strip over the wall).
- Launched character page (mocked data) matches 06 almost one-to-one: price, change chip, MC/Vol/Liq, timeframe pills, candlestick + volume, bonding bar, contract + copy, Trade/View on DEX.
- Decks: the rotation explainer column collapsed (regression from moving the tip text). Mobile: lineup still small.

### Round 4 (final; fixes: decks validation moved into the header row, tip moved under the rotation text, collection grid denser, phone lineup shows the five central characters larger, hero copy scrim on mobile, compact deck list on mobile)
Remaining weaknesses (honest):
- The backdrop is clean vector art; it is rich (aurora, castle, banners, lights, pines, lamps) but flatter than the painterly mockups.
- Gift boxes only appear in the snow strip at the end of each page, not pinned in viewport corners like the mockups.
- With no launched coins yet, Explore/Leaderboard are mostly starter cards and designed empty states, so they look emptier than the mockups (by design: no fabricated data).
- Character page for starters uses an explanatory panel in the chart slot; less visually dense than 06.
- Software-WebGL capture is slow; real-device frame rate not measured here.

## Arena & battle

> Critic method note: the brief asked for a separate critic subagent (Agent tool). No agent-spawning tool was available in this builder's environment, so each round below is a **screenshot-only self-critique** run with the exact brief ("brutally harsh AAA art director… 8+ only if it would pass in a shipped top-grossing mobile game"), judging only the PNGs against `design-reference/03-battlefield.png` and the genre benchmark — not the code. Treat scores as indicative, not independent.

### Round 1 — `shots/arena/round1-desktop.png`, `shots/arena/round1-mobile.png` (demo seed 20251225, freeze 45 s)
| Category | Score |
|---|---|
| Environment richness | 5 |
| Materials / textures | 4 |
| Lighting | 4 |
| Readability | 5 |
| HUD fidelity to reference | 6 |
| Character presence | 3 |
| Overall polish | 4 |

Cheap / primitive / unlike reference:
- Desktop camera crops the enemy castle and its HP bars at the top edge (framing solver not converging).
- Lighting is flat, washed-out cool white; no dusk mood, weak warm-vs-cool contrast; lantern glow pools barely read.
- Outer snow terrain is an empty flat lavender plane; pines read as stacked "wedding-cake" discs with striped snow rings.
- Floor flagstones read as graph paper (dark grout grid, little stone variation); no contact shadows/AO at tower and wall bases.
- Bridges have odd white diagonal streaks (snow strips read as scratches).
- Troops are tiny and few at t=45 s; HP bars nearly invisible (3 px tall); damage numbers pile up in vertical stacks.
- Cards look dark/grey (unaffordable state too heavy); mobile shows white "ghost" rings where unit rigs had not loaded yet.
- Cabin roofs read as white boxes (inverted roof slabs, fixed during the round).
Fixes: Newton-based camera fit with measured HUD bands; dusk lighting (warm key, lavender fill, purple fog); contact-shadow decals under towers/walls/bridges; cobbled walkway outside the walls; pines rebuilt (tip snow clumps, varied greens); plank streaks removed; troops ×1.5 with 3× taller billboarded HP bars; damage numbers suppressed during fast-forward and timed in real dt; lighter "poor" card state; assets preloaded behind the loading screen.

### Round 2 — `shots/arena/round2-desktop.png`, `shots/arena/round2-mobile.png` (demo seed 7, freeze 30 s — busiest opening)
| Environment | Materials | Lighting | Readability | HUD fidelity | Characters | Polish |
|---|---|---|---|---|---|---|
| 6 | 5 | 5.5 | 6.5 | 7 | 5.5 | 5.5 |
- Picket fences read as long dark "power lines" across the snow (removed).
- Floor still reads as a flat tile grid with little depth; no snow banking inside the wall foot.
- Card names collide with the cost droplet ("Sant King"); reference cards carry no names.
- Mobile crown counters crowd the right wall; mobile troops too small.
- Exterior is large empty lavender snow on desktop; tree shadows very saturated blue.
Fixes: removed fences; stronger floor normals + warmer per-stone variety; low snow banks along the inner wall foot (outside the deploy margin); card names moved to screen-reader text; mobile crown badges shrunk; portrait troops ×1.15; tower archers/kings now real factory rigs (elf archer, Santa king) that aim and attack.

### Round 3 — `shots/arena/round3-desktop.png`, `shots/arena/round3-mobile.png`
| Environment | Materials | Lighting | Readability | HUD fidelity | Characters | Polish |
|---|---|---|---|---|---|---|
| 6 | 5.5 | 6 | 6.5 | 7 | 5.5 | 6 |
- Tower/wall stone reads cold grey-blue next to the reference's warm cream stone.
- Castle king is oversized and reads as a white beard blob with a floating staff ring.
- Grout lines still dark: the playfield looks like graph paper at a distance.
- Troops clump on the bridges with overlapping HP bars.
Fixes: warm cream stone tint on towers and walls; lighter snow-packed grout; king scaled down.

### Round 4 — `shots/arena/round4-desktop.png`, `shots/arena/round4-mobile.png` (+ verification shots `extra-zones-mobile.png`, `extra-collapse.png`, `extra-result-mobile.png`)
| Environment | Materials | Lighting | Readability | HUD fidelity | Characters | Polish |
|---|---|---|---|---|---|---|
| 6.5 | 6 | 6 | 6.5 | 7 | 6 | 6 |
Stopped at the 4-round cap; no category reached 8. Remaining weaknesses:
- Desktop round-4 shot: the tray covered the player castle gate because the HUD was measured before the tray reached full height. Fixed after the round by re-framing on a tray ResizeObserver (verified in `shots/arena/final-desktop.png`, which is not a scored round).
- No real bloom/post-processing (skipped for SwiftShader/mobile cost); lantern glow is additive sprites and decals, so it is weaker than the painted reference.
- Floor flagstones are a single generated texture: no per-tile geometry, no puddles or ice patches, uniform scale.
- The outer terrain is mostly flat lavender snow on 16:9 (no cliffs, height or village depth); pines are lathe stacks.
- Troops are small relative to the painted reference, and HP bars overlap when units clump on bridges.
- The camera is necessarily taller and narrower than the painted mockup (its arena proportions are not geometrically achievable at 50–60° pitch).

### Independent critic round 1 (coordinator-run, judged from the r3 shots)
Elf 6.5 · Gingerbread 6.5 · Nutcracker 4.5 · Frost Golem 5.0 · Reindeer Rider 5.0 · Santa 4.0 · Toy Cannon 6.5 · Grump 3.5 · Krampus 4.0 · Snowman 6.5 (average about 4.9).

### Fix round for independent round 2: shots/chars/r4-lineup.png, r4-portraits.png, r4-battle.png (colour and grayscale at about 1 tile ≈ 80 px)
Global changes:
- New sculpted face system: big eyes (white, coloured iris, pupil, glowing catch-light), brows with a per-character expression, mouth and cheek blush.
- Head scaled 1.15x and hands/weapons 1.3x.
- Gold and steel now fully metallic, lit by a RoomEnvironment reflection map.
- Fur is fully rough with sheen; ice crystals are see-through physical ice with a cyan glow; reds and greens are more saturated.
- Stronger rim light plus a navy inverted-hull outline.
- Darker lab floor.
- Static parts are merged per bone/joint and per material to cut draw calls.
- Bug fixed: every code-built tube was inside out; the new outlines exposed it.

Per character:
- Santa now wears a red Santa hat with a gold circlet, has a smaller pointed beard, a curled moustache and jolly brows, and carries a 1.3x staff with a glowing snowflake.
- The Grump is redesigned as a soot-grey "humbug coal-collector" gnome: patched nightcap, unibrow scowl, striped scarf up to the nose, coal sack, twin candle-snuffers. No horns, not green.
- Krampus is 1.32x scale and hunched, with layered shaggy fur, a goat muzzle, ram horns that read from the front, a lolling tongue, chains with brass bells, cloven hooves, glowing eyes and a rusty axe.
- Nutcracker has a hinged white jaw with teeth that clacks on attack, a handlebar moustache, side-hair puffs, wide eyes with arched brows, and a sabre only (no shield).
- Frost Golem is now a faceted blue-grey rock brute with translucent ice clusters, cyan eye slits, an ice-fang jaw and cold mist at the feet.
- The reindeer is the hero of its unit: 1.6x legs, 1.4x head and antlers with 4 tines, 5 big bells plus holly, red/gold saddle. The rider wears a flight cap and goggles.
- Elf: longer drooping hat, green eyes with a smirk, gold-rimmed pauldron, longer sword.
- Snowman: head 1.25x, bigger coal eyes, cheeks, longer carrot, fringed scarf, white mitten.
- Gingerbread: bolder candy bow, candy-cane arrows and quiver, thicker icing.
- Toy Cannon: gift-box base, gold gift-wrap spiral, wind-up key that turns at idle, 2x ribbon bow, bauble ammo stack.

### Independent round 2 fixes (independent critic scored 6.5/10) — shots/create/r4-desktop.png, r4-mobile.png, r4-step4.png
- Base Model tiles: fresh factory renders of the reworked models (bust framing, face ~40% from top), square tiles ~15% larger in a snap-scroll column with bottom fade, 22px dark name strip, per-character radial backdrop.
- Outfit strip: right-edge mask fade instead of a hard clip.
- "Try in battle": own row, gold-outline secondary button, same width as CONTINUE, 8px gap above it; footnote moved off the panel (12px margin, 13px, 70% white).
- Stage: model ~60–65% of stage height, top spotlight cone, castle silhouette with lit windows behind the pedestal, gold bands on the stone plinth, warm key + cool rim lights, `scene.environment = characterEnvironment(renderer)` so gold reflects.
- Left rail: mini summary card under the stepper (portrait, name, base, class, colour).
- Step 4: numbered 14px icon rows for the launch steps; Back / Try in battle in a footer bar spanning all columns.
- Mobile: ribbon spaced below the crest; Base Model is a clean 3-column grid.

### Independent critic round 2 (judged from the r4 shots)
Snowman 6.5 · Toy Cannon 6.5 · Gingerbread 6 · Elf 5.5 · Nutcracker 4.5 · Santa 4.5 · Rider 4.5 · Grump 4 · Krampus 4 · Golem 3.

### Fix round for independent round 3: shots/chars/r5-lineup.png, r5-portraits.png, r5-battle.png (colour and grayscale)
Bugs:
- Santa's staff head rebuilt as closed capped tube arms, a gold orb and a glowing gem.
- Staff, lance and bow are now held in the hand but kept upright every frame (`gripUpright`).
- Krampus's shag no longer gets an outline.
- Golem mist discs removed.
- Snowman scarf tail is draped outside the ball surface (fixes the red specks).
- Grump's scarf stripe rings (the "spring") removed.
- Nutcracker jaw moved up into the face.
- Lance angled forward and up so it clears the collar.
- Weapons are counter-scaled (×0.82, ×0.78 for Krampus's axe).

Global:
- Outline width is now constant in world units across characters, and parts thinner than 0.03 tiles are skipped.
- Toon shading: soft 3-band shading ramp, cool fresnel rim, height-based AO gradient on the skinned meshes, and a warm-top/cool-bottom hemisphere light.
- Gold now has clearcoat.

Characters:
- Santa: full beard (1.25–1.35x), 15% wider body, small fur-trimmed cape; the white front strip is gone.
- Nutcracker: shako at 0.72 height tilted back, bigger face and eyes, long white hair, moustache plus beard on the hinged jaw, straight gold-hilted sword.
- Golem: back to smooth, chunky snow-fur, blue body with dark underside, saturated emissive blue crystals, eyes pushed forward, small snow cap.
- Krampus: angry lids, red glowing eyes, fangs, thicker chains, light horns.
- Grump: droopy red Santa-style cap with dirty-white band and pom, coal sack over the right shoulder, coal shovel plus coal lump, shorter robe.
- Elf: chest strap, shield turned toward camera, hat 20% shorter with a bigger pom, crown on the brim.
- Reindeer: longer neck and body, tapered legs with knee bend, 3 bells, no lashes, warm-brown antlers. Rider raised and 0.86 scale.
- Gingerbread: 1.1x, vertical bow in the left hand with the arrow nocked.
- Cannon: box 1.2x, ribbon bow moved to the box front, barrel clear.
- Snowman: coal-dot smile, draped scarf.

Known weakness: the golem still reads light from the 57° battle camera, partly because the rim light and environment map lift its colour.

### Independent critic (run by the coordinator, screenshots only) on the round-4/final shots
Environment 4 · Materials 3 · Lighting 3.5 · Readability 4 · HUD 5 · Character presence 2.5 · Polish 3.5 · Mobile 6 (desktop 4). These replace the self-scores above as the scores of record.

### Round 5 (fix round for independent round 2) — `shots/arena/round5-desktop.png`, `round5-mobile.png`, `round5-collapse.png`, `round5-result-mobile.png`
Changes in this round:
- Framing: 32° FOV at 50° pitch on desktop and 36°/57° on mobile. The result push-in is clamped inside the arena, so no house roofs fill the frame. The desktop hand panel is 55vw. A chat-bubble button bottom-left opens a local-only emote picker (labelled "on your screen only").
- Units: presentation scale ×1.85 (render only; ×1.15 more on portrait), team-coloured ground ring, inverted-hull outline (skinned meshes too), idle bob and attack squash/stretch. Unit HP bars appear only once damaged; they are narrower and stack to avoid overlap.
- Lighting/grade: warm key #FFE2B8 2.2 from the upper-left, hemisphere #BFD8FF/#F5E6D0 0.6, ACES exposure 1.1, shadow frustum fitted to the arena. Outer pines cast no shadows and get blob decals instead. Lamp pools are #FFB54A additive decals. 4 real point lights (bridges + king towers). Composer: half-res Unreal bloom (threshold 0.85, high tier only) plus a grade pass (sat 1.15, warm highlights, teal shadows) on high and medium. White fog starts past the far end of the terrace.
- Ground: Voronoi cobblestones (light grey-blue, dark AO grout, lighter lanes, snow drifts at the edges). The arena sits on a terrace with 3-unit stone retaining walls above a dune-shaped lower snowfield with a forest. The snow texture has sparkle. The river is confined to the terrace and ends in frozen ice cascades. Pines were rebuilt with drooping 7-point tiers and snow on top.
- Bridges: wider planks and wooden rails, with lanterns on all four corners.
- Towers: light-grey stone, painted team trim on the crenellations, gold crown plaques and wreaths. The king tower is now a squat square-bastion fortress (silo domes removed). Destroyed towers leave a charred stump, scorch decal, rubble and a smoke loop. Factory elf archers and the Santa king stand on top, outlined.
- Tower HP bars: crown icon plus a thick outlined bar with an inner highlight and the number inside it (no floating number).
- Cards: bevelled gold/teal frame with gloss, radial painted background, bust portraits from `renderPortrait({framing:'bust'})`. Unaffordable cards are desaturated and darkened; the selected card lifts 8 px with a gold glow.
- FX: glowing projectile heads, additive ribbon trails, impact flashes, ice-burst sprites, team deploy ring plus dust puff. Puff sprites are pooled.
- Mobile: crown counters moved under the timer; dimmed modal and confetti on victory.
Awaiting the next independent critic pass.

### Website — independent critic round 1 (coordinator-run, on r4): Home 6.5, Explore 6, Character 6, Deck Builder 6.5, Leaderboard 6.5
### Website — fix round r5 (independent round 2), shots `shots/site/r5-*.png`
Fixed:
- **G1 portraits:** a new site portrait renderer (`src/ui/data/portraitRenderer.ts`) frames head and shoulders, with the face about 40% from the top (centred on the head bone). It adds 22% transparent headroom so hats and crowns break out above deck and collection cards, and puts a radial class-colour backdrop behind each character.
- **G2:** the "Game character" chip is now a dark navy chip with an ice border and 11px caps.
- **G3:** title vignette plus a pill-backed subtitle; the "+" sparkle glyphs are removed from the backdrop.
- **G4:** the mobile logo (80px) now sits inside a 78px header bar.
- **G5:** stage lighting is a warm key light, two #9fd4ff rim lights, the factory's `characterEnvironment` as `scene.environment`, and a gold/teal additive glow under the hero elf and the pedestal.
- **G6:** player-voice copy throughout.
- **G7:** logo: gold gradient (#fff3a8→#f6b21a→#c97a0a), dark outline, bigger ELF, holly on the ribbon ends.
- **Home:** lineup re-spaced (+12%), Elf 15% larger, Santa pushed back, camera pulled back so the snowman isn't cropped and Krampus's axe stays out of the CTA column. Feature strip sits on a dark band with balanced two-line copy; CTAs have a 3px rim. On mobile the lineup sits directly under the CTAs at ~110% viewport width, with a larger Elf. Posters regenerated with the new models.
- **Explore:**
  - Styled starter block: FREE STARTER, "No token · free to play", ice bar, "Always unlocked".
  - Row order is now name → class+spirit → ability → starter/market block.
  - New "end of results / Clear search" row, and 42px controls.
  - On mobile: two-column compact cards and a sticky compact filter bar.
- **Character:**
  - The starter centre panel is now a hero empty state: gift illustration, FREE STARTER, "No coin. No price. Just play.", and four stat tiles.
  - Single set of prev/next arrows. The drag hint fades after the first drag; the arrow keys rotate the model.
  - Thumbnail strip appears on mobile only. "—" shown for missing practice stats.
  - Chart: price-scale margins fixed, 28px timeframe chips, and the TradingView attribution moved from the logo on the candles to a visible link under the chart.
- **Decks:**
  - In-deck collection cards are full colour with a green check.
  - Class chips wrap with search on its own row, so no chip is clipped.
  - Sticky bottom action bar, plain drop icon in the Spirit badge.
  - Labelled Copy/Delete inside the active row, plus locked "Arena Deck" / "Event Deck" slots marked "Coming soon with online battles".
  - Next ghost card at 60% with a gold NEXT label; on mobile the status and Spirit share one row.
- **Leaderboard:**
  - "Rankings open with online battles. Only server-verified matches count." An amber card with Retry appears only for real errors (network failure or 5xx).
  - Shimmering ghost rows with medals at 35%, equal panel heights, footnote moved outside the panels.
  - Season banner reads "Season 1 · Winter Royale — Starts with online battles", with greyed reward placeholders and no countdown.
  - Header art about 1.6x, overflowing the panel tops; mobile sort chips scroll horizontally at 36px.
