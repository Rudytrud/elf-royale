# Elf Royale — Design reference analysis & design system

Source of truth: `design-reference/01..08`. `zz-genre-benchmark-not-for-copying.jpg` is a Clash Royale screenshot used ONLY as a genre/readability benchmark — never copy its assets, layout chrome or branding.
All prices, market caps, battle counts, win rates and player names in the mockups are illustrative and must never appear as real data.

## Global language (all screens)
- **Backdrop**: night-time snowy medieval Christmas castle, red snowflake banners on gold poles, aurora (green/teal) in a deep navy starry sky, snow-laden pines, warm amber window light, gift boxes in the bottom corners, snow drifts framing the bottom edge. Backdrop is a rich illustrated scene, never a flat gradient.
- **Palette**: night navy `#060c1f–#24407f` for panels; antique gold `#e0a93b` (highlights `#ffe7a3`, shadows `#7d5212`) for borders, titles, rank medals; forest green `#2a9d3f` = primary/positive (Play, Save, Connect Wallet); royal red `#c4241f` = secondary/creation (Create Character, Trade, selected tab); Spirit purple `#a832d8` for cost droplets; ice blue `#bfe6ff` for frost/tank.
- **Typography**: chunky rounded display face with a gold gradient fill, dark brown outline and drop shadow for titles (Lilita One); clean rounded sans (Nunito 700/800) for UI; numbers bold and right-aligned in tables.
- **Panels**: navy panels with a 2px lighter-navy bevel, inner darker inset, rounded 14–20px, with SNOW CAPS piled on the top edge of major panels. Soft outer shadow. No glassmorphism, no neon.
- **Buttons**: 3D "candy" buttons — vertical gradient body, 2–3px gold rim, darker bottom lip (pressed-depth), white bold label with dark text-shadow, leading icon. Green (primary), red (secondary/trade), navy with gold rim (tertiary/inactive tab). Selected tab = red or gold-rim pill.
- **Cards**: portrait art in a rounded frame with gold rim (selected) or navy rim; purple Spirit droplet badge top-right with the cost number; name plate below.
- **Nav**: top bar — logo crest top-left (overlapping the bar), centered text links (Play, Launchpad, Explore, Deck Builder, Leaderboard) with gold underline / red pill for the active page, green Connect Wallet button with wallet icon top-right.

## 01 Logo
Crest: gold crown with red gem on top; "ELF" in cream carved-stone letters on a wooden board; "ROYALE" in big gold 3D letters on a red ribbon banner with gold rim; green shield bottom with crossed candy canes and snowflakes; holly + berries flanking. Use as an SVG/PNG crest; small version in nav.

## 02 Homepage
Layout: full-bleed hero (castle + aurora), lineup of 8 characters standing on a snowy stone wall in the middle-left (Snowman, Nutcracker, Gingerbread, Royal Elf hero front-and-center large, Santa, Reindeer, Krampus). Right column: "LAUNCH / PLAY / BATTLE" stacked huge gold display type with a small crown + arrow flourish above, subtitle "The Christmas Gaming Launchpad on Solana", then large green "Play Now" (gamepad icon) and red "Create Character" (rocket icon). Bottom strip: four feature columns separated by thin gold dividers — icon (gold), gold title, white two-line description: Launch a Coin / Battle for Glory / Grow the Ecosystem / Compete & Win.
Mobile: hero art crops to center lineup, headline above buttons full-width, features become 2x2.

## 03 Battlefield
Angled top-down (~55–60° pitch) view of the whole arena; light snow-covered stone tile floor; frozen bright-blue river with ice chunks across the middle; two wooden plank bridges with lantern posts; enemy (red banners) castle top-center with a crowned king figure, two red towers; player castle bottom-center (blue/gold) with two blue towers. Tower HP bars with crown icon + number (red for enemy, blue for ally) above towers. Perimeter: low stone walls with garlands and fairy lights, snowy cabins with lit windows, market stall with striped awning, Christmas trees, presents, lantern posts, a snowman, candy canes. Warm lantern glow vs cool blue snow.
HUD: Elf Royale crest top-left, "Time Left 2:45" panel top-right (navy panel, gold border). Bottom: card tray (navy panel) with 4–5 cards (portrait, purple cost droplet), chat bubble button left, Spirit bar below: purple droplet with big number, segmented magenta bar (10 segments), "Max: 10".
Troops: small (~1 tile) chunky cartoon characters with HP bars above them (red enemy, blue ally).

## 04 Character creator
Header banner "ELF ROYALE / CREATE YOUR CHARACTER" on the castle wall. Left: vertical stepper (1 Character, 2 Customize, 3 Combat Class, 4 Launch Token), active step = red arrow-tab. Left-center: Base Model grid 2x3 portraits. Center: big character on a snowy stone pedestal on a teal-dark backdrop with rotate-left/right buttons. Right: Character Name input (pencil), Combat Class selector with arrows (green pill), stat rows Health / Damage / Spirit Cost with icons. Bottom: category tabs Outfit / Armor / Weapon / Accessory / Color (active red), item carousel with arrows, color swatches row (green, red, blue, gold, purple, black), big green CONTINUE button.

## 05 Explore
Title "Explore Characters" + subtitle. Filter row: New Launches (active red), Trending, Bonded pills; "All Classes" dropdown; search "name, ticker or CA". Grid 4x2 of cards: large portrait left, name + $TICKER + green % change, class chip + Spirit droplet, MC and Vol lines, Bonding % with green progress bar OR gold "Bonded ✓" badge, green Play and red Trade buttons.

## 06 Character page
Three columns: (1) character on pedestal with back link, name, $TICKER + verified badge, class chip + cost, green Add to Deck, variant thumbnails; (2) trading panel: big price, 24h change chip, MC/Vol/Liq, timeframe pills 1H/4H/1D/7D, candlestick chart with volume, Bonding Progress bar, Contract Address with copy, green Trade button + outline "View on DEX"; (3) Combat Stats card (Health, Damage, Attack Speed, Spirit Cost), Special Ability card (icon + name + text), Battles Played / Win Rate, Created By / Launched.

## 07 Deck builder
Left "My Decks" list (selected red with crown + check), "+ Create Deck". Center: deck name + pencil, Avg. Spirit Cost pill; 8 card row; "Battle Rotation (Active in Battle)" with cycle icon, 4 active cards, explanatory text. Filter pills by class + search. Collection row of cards. Right: selected character detail (portrait, name, ticker, class, cost, stats, special ability, "Add to Deck"). Bottom: Reset Deck, green Save Deck, Save As.

## 08 Leaderboard
Two side-by-side panels: Player Rankings (trophy) and Character Rankings (crossed swords), each with sort pills, table (#, avatar, name, numbers, streak flame chip / popularity chip), gold/silver/bronze laurel medals for top 3. Bottom season strip (Season, ends in countdown, Top Rewards). Production: empty-state rows until verified results exist; AI practice stats labelled separately; no fake players.

## Responsive rules
- ≤ 760px: nav collapses to logo + menu button + wallet icon; multi-column pages stack; tables become cards; card grids 2-up; tap targets ≥ 44px; respect safe areas; no horizontal scroll.
- Battle on mobile: portrait-first, arena fills width, card tray + spirit bar pinned to bottom safe area; page scroll and pinch-zoom disabled during play.
