# Elf Royale — Game Design (simulation rules)

Source of truth for numbers: `src/sim/config.ts` (`BALANCE_VERSION` **1.1.0**). Code: `src/sim/sim.ts` (rules), `src/ai/ai.ts` (opponent), `src/game/deck.ts` (decks). Everything below is implemented and covered by `tests/unit/sim.test.ts`, `ai.test.ts`, `deck.test.ts`.

## 1. Arena and match flow
- Arena 18 × 32 tiles. Team 0 (player) owns the bottom half (y < 15), team 1 the top (y > 17). The frozen river covers y 15–17; the only crossings are two bridges centred at x = 3.5 and x = 14.5 (half-width 1.25).
- Each side has a left and right **tower** (2000 hp, 75 dmg / 0.8 s, range 7.5) and a **castle** (3600 hp, 95 dmg / 1.0 s, range 7). The castle is **inactive** until it takes damage or one of its side towers falls.
- The simulation runs at a fixed **20 Hz** (`MATCH.tickRate`) and is fully deterministic: seeded PRNG (mulberry32, state in `SimState.rngState`), no `Math.random`, no wall-clock time. Same seed + same commands at the same ticks = same match.
- Match length 3:00. 0:00–2:00 `regular`, 2:00–3:00 `double` (double Spirit), then `overtime` if needed, then `ended`.

## 2. Winning, overtime and tiebreak
1. **Castle destroyed** → immediate win, 3 crowns (reason `castle`). Both castles in the same tick → draw.
2. At **3:00**, more crowns (towers destroyed) wins (reason `crowns`).
3. Tied crowns → **60 s overtime** (double Spirit). The first tower destroyed decides it (reason `overtime_tower`).
4. Still tied after overtime → **tiebreak by weakest tower**: for each team take the lowest hp % among its standing towers (castle included). The team whose weakest tower is *lower* loses (reason `tiebreak_hp`). `MatchResult.lowestTowerHp` reports both values.
5. Exactly equal → **draw** (`winner: null`, reason `draw`).

## 3. Christmas Spirit
- Start 5, max 10, regen 1 per 2.8 s, applied **continuously** every tick as a float (no rounding exploits). Double rate in the final minute and in overtime.
- Spirit lives only in the sim. `applyCommand` checks it; the client can't add Spirit, and the cost always comes from `CLASS_STATS[combatClass].cost` (a tampered `CardDef.cost` is ignored).

## 4. Deploying and card rotation
- Deploy zone: own half, 0.5-tile margin (team 0: x 0.5–17.5, y 0.5–14.5), not on a standing tower. When an enemy **side tower** falls, a pocket opens on that lane's half of the field, 5 tiles past the river (`SIM.pocketDepth`). `deployZones(state, team)` returns the rectangles to draw.
- `applyCommand` validates in this order: match over → duplicate `clientSeq` → hand index → rate limit (one deploy per team per tick) → position → Spirit. A rejected command changes nothing.
- Rotation: the deck keeps its saved order (option `shuffle: true` shuffles with the seed). Cards 1–4 start in the hand, card 5 is `next`, 6–8 are queued. Playing slot *i* puts `next` into slot *i*, and the played card goes to the back of the queue, so it comes back after exactly four more plays. `rotateAfterPlay` in `deck.ts` uses the same rule for previews.
- Units spawn **1 s** after the deploy (`state: 'spawning'`). They can be hit while spawning but do nothing.

## 5. Units: movement, targeting, combat
- **Stats only from `CLASS_STATS[combatClass]`.** Cosmetics and token/market data never touch combat.
- **Lane pathing:** units walk toward their target. If it's across the river, they go to whichever bridge gives the shorter total path, cross straight over, then carry on. A hard rule keeps unit centres off the river except inside a bridge corridor.
- **Default target:** the nearest standing enemy tower by path distance, with a bias toward the unit's own lane tower. Once that tower falls, the unit heads for the castle.
- **Target acquisition** (sight 5.5 tiles, edge distance):
  - `any`: the nearest enemy unit in sight. A tower in sight wins if it's nearer.
  - `structures` (tank, siege): only ever towers.
  - `low-hp` (assassin): the enemy unit in sight with the lowest hp %. Towers only if no units are in sight.
  - `ground-units-first`: units first, towers as a fallback.
- **Retargeting:** a unit that's already attacking a target in reach is *committed* and stays on it. Moving units re-evaluate every tick, with 0.5-tile hysteresis so they don't flicker between targets, which means a closer threat pulls them off a tower. Dead or destroyed targets are dropped the same tick, so nothing aims at corpses.
- **Attacks:** an attack lands when edge distance ≤ range. There's a 0.2 s wind-up on first contact, then attacks repeat every `interval`. Melee damage applies instantly. Ranged attacks fire homing projectiles that travel at their own speed. Splash hits every enemy (units and towers) within the radius.
- **Slow:** 35 % off movement speed *and* attack speed for 2 s.
- **Collision:** soft circle separation weighted by mass (radius², ×1.5 while attacking, ×4 while spawning, so big units shove small ones). Units steer tangentially around towers and sidestep stationary or slower units ahead. Towers are solid.
- **Stuck detector:** if a moving unit makes less than 0.6 tiles of progress in 3 s, it gets a seeded sideways nudge. If it's stuck again within 9 s, it ignores unit–unit collision for 2 s, which breaks head-on jams on bridges.
- **Towers** lock onto the nearest enemy unit in range and stay on it until it dies or leaves range. Castles fire only while active.

## 6. Abilities (ids in `config.ts`)
| Class | Ability | Effect (constants in `SIM`) |
|---|---|---|
| Warrior | `elf_charge` | Within 4 tiles of its first target it dashes (×2 speed). The first hit deals 180 % and knocks the target back 0.8 tiles (units with radius ≥ 0.75 are immune). |
| Archer | `volley` | Every 4th shot fires a second arrow at another enemy in range, or the same one. |
| Knight | `shield_wall` | Takes 30 % less damage while above 50 % hp. |
| Tank | `frost_slam` | Every slam on a structure slows enemy units within 2 tiles. |
| Cavalry | `charge` | After 2.5 tiles of uninterrupted movement: ×1.5 speed, and the next hit deals ×2. |
| Mage | `starfall` | Projectile bursts in a 1.5-tile splash. |
| Siege | `cannonball` | Targets structures from 6.5 tiles away with a 1.0-tile splash. |
| Assassin | `backstab` | ×2 damage against units below 50 % hp. Hunts the lowest-hp unit. |
| Heavy | `cleave` | Every swing hits all enemies in a 1.2-tile arc in front of it. |
| Support | `frostbite` | Snowballs slow their target for 2 s. |

Events the renderer gets for these: `ability` (with the ability id, plus `charge_hit`), `splash` (`cleave`, `slam`, or the projectile kind), `knockback`, `slow`, and `damage` with `crit: true` for boosted hits.

## 7. Balance table (v1.1.0)
| Class | HP | Dmg | Interval | Speed | Range | Cost | Count | Targets |
|---|---|---|---|---|---|---|---|---|
| Warrior | 480 | 90 | 1.2 | 1.5 | 0.8 | 2 | 1 | any |
| Archer | 240 | 50 | 1.1 | 1.2 | 5.0 | 3 | 2 | any |
| Knight | 1100 | 128 | 1.2 | 1.0 | 0.9 | 4 | 1 | any |
| Tank | 3200 | 160 | 1.6 | 0.75 | 1.0 | 6 | 1 | structures |
| Cavalry | 900 | 150 | 1.3 | 2.0 | 0.9 | 4 | 1 | any |
| Mage | 520 | 140 | 1.6 | 1.0 | 5.0 | 5 | 1 | any |
| Siege | 700 | 260 | 2.5 | 0.6 | 6.5 | 5 | 1 | structures |
| Assassin | 450 | 95 | 0.7 | 1.8 | 0.8 | 3 | 1 | low-hp |
| Heavy | 1800 | 220 | 1.7 | 0.9 | 1.1 | 7 | 1 | any |
| Support | 700 | 55 | 1.2 | 0.9 | 4.5 | 3 | 1 | any |

### Balance changelog
- **1.0.0**: initial values.
- **1.1.0** (from 300-match AI simulation, see `docs/TEST_RESULTS.md` § Simulation):
  - Towers 2400 → 2000 hp and 90 → 75 dmg; castle 4000 → 3600 hp and 110 → 95 dmg. Before this, 37 % of matches went to the tiebreak and the average was 0.87 crowns per match. Afterwards: 1.1 crowns, with more decisions by crowns.
  - Archer 260 → 240 hp, 70 → 50 dmg, interval 1.0 → 1.1, range 5.5 → 5.0. Decks with archers won 59 %; now 54 %.
  - Warrior 450 → 480 hp, 85 → 90 dmg; knight 120 → 128 dmg; assassin 420 → 450 hp. All three were slightly under 48 %.

## 8. AI opponent (`src/ai/ai.ts`)
`createAI(level, team)` returns a controller. You call `decide(state)` once per tick before `step()` and pass any returned command to `applyCommand`, exactly like a human input.

**What it can see:** only what a player can see — the board, tower hp, and its own hand and Spirit. It never reads the opponent's hand or Spirit. It estimates the opponent's Spirit by counting visible deploys (start 5, plus regen, minus each card's cost), the way a skilled human does. It gets no stat or resource bonuses.

**Each think step:**
1. **Perception:** an enemy unit only counts once it has been visible for at least `reactionTicks`.
2. **Threat per lane:** the sum of enemy unit value (cost per body × hp %) heading at its side, weighted ×1.5 once across the river, minus its own defenders in that lane.
3. **Defend** the most threatened lane:
   - It scores each affordable card with a counter table: splash against swarms; high damage or a pull against tanks; fast melee against ranged and siege; tank and siege cards are never used to defend.
   - Placement depends on the defender. Ranged units go behind the tower. Melee units go straight at structure-hunters and ranged units. Against `any`-targeting units it drops a defender toward the middle to **pull** them into both towers' range.
   - It waits if it can't afford a sensible answer and the tower isn't in immediate danger.
4. **Counter-push:** it adds a support unit (ranged first) behind its own surviving tank, heavy, knight or cavalry as that unit nears the river.
5. **Build pushes** once Spirit reaches the attack threshold:
   - Tanks and heavies go in at the back, siege and fast melee at the bridge, ranged units behind them. Once a tower has fallen, melee also uses the pocket.
   - It picks the lane by: the punish lane, then the weaker enemy tower, then the lane the opponent defends less (it tracks the opponent's spend per lane).
   - The threshold drops in double Spirit and when it's behind late in the match, and rises when it's ahead.
6. **Punish** (normal/hard): right after an opponent spends 5+ Spirit, or when the opponent's estimated Spirit is below 2.5, it attacks the other lane.
7. **No leaking** (normal/hard): with 9.7+ Spirit it plays its cheapest card.

**Difficulty** changes the quality of decisions only:
| | Easy | Normal | Hard |
|---|---|---|---|
| Reaction | 2.5 s (50 ticks) | 1.2 s | 0.5 s |
| Think interval / min gap between deploys | 0.5 s / 2.5 s | 0.2 s / 1 s | 0.1 s / 0.4 s |
| Placement noise | ±2 tiles | ±0.6 | ±0.15 |
| Counter choice | best pick 35 % of the time, ignores 40 % of threats | 75 % | always the best pick |
| Attack threshold (double Spirit) | 10 (9.5) | 8.5 (6.5) | 7.5 (5) |
| Spirit discipline | leaks (idles 55 % of the time), no support pushes | leak guard, support, punish | same as Normal, plus Spirit efficiency |
| Lookahead | none | none | Tries its top 3 counters × 3 placements in a 6 s forward simulation of a **copy of the visible board**, with the opponent's Spirit zeroed and no enemy deploys assumed. Keeps the best trade; waits if waiting scores higher. |

**Determinism:** the AI's RNG is seeded from `state.seed`, its team and its level (override with `opts.seed`), so the same match replays identically.

Measured results: see `docs/TEST_RESULTS.md` § Simulation. Hard beats Easy 98 %, Normal beats Easy 66 %, Hard beats Normal 72 %.
- **1.2.0** (Dec 16, readability): melee units approach a target via spread "attack slots" around it instead of its centre, so allies no longer pile onto one side (melee pile-up 72.6 % → 40.2 % of pairs; stuck/pass-through workaround events → 0). 1000-match hard-AI comparison vs 1.1.0: every class's inclusion win rate within ±0.6 pts (heavy 47.9 → 47.5 %), i.e. no measurable class shift. Evidence: `overhaul/evidence/2026-12-16_perf/H_readability/bal1000_*.json`.
