# Test results

## Simulation

Command: `npx vite-node scripts/simulate.ts 50` (50 matches per difficulty pairing × 6 pairings = **300 accelerated AI-vs-AI matches**). Every match uses two random 8-card decks drawn from the 10 starters and a shuffled starting rotation. Sides alternate within each pairing to cancel any team-0/team-1 bias. Every tick, the runner checks for:
- **Stuck units:** a unit alive in the `moving` state with no 0.5-tile progress for more than 8 s.
- **Invalid targeting:** a target that is dead, destroyed or on the same team; a structure-only unit targeting a unit; an attack with no target.
- **River walking:** a unit centre off a bridge inside y 15–17.
- **NaNs** in positions, hp or Spirit, and Spirit outside 0–10.
- **Excessive overlap:** unit centres closer than 45 % of their combined radii, sampled every 1 s.
- **Over-long matches:** longer than 3:00 plus 60 s of overtime.
- **AI commands rejected** by `applyCommand`.

Final run (balance 1.1.0):

```
Balance 1.1.0 — 300 matches (50 per pairing) in 71.9s
Average duration 202.7s (min 159.5, max 240.0); avg crowns/match 1.11
Result reasons: crowns 152, overtime_tower 57, tiebreak_hp 88, castle 3

| Pairing (A vs B) | A wins | B wins | Draws | A win rate |
|---|---|---|---|---|
| hard vs easy | 49 | 1 | 0 | 98.0% |
| normal vs easy | 33 | 17 | 0 | 66.0% |
| hard vs normal | 36 | 14 | 0 | 72.0% |
| normal vs normal | 25 | 25 | 0 | 50.0% |
| hard vs hard | 25 | 25 | 0 | 50.0% |
| easy vs easy | 24 | 26 | 0 | 48.0% |

| Class | Deploys | Usage share | Deck win rate | Deploy win rate | Avg dmg/unit life |
|---|---|---|---|---|---|
| warrior | 2464 | 14.4% | 47.5% | 47.2% | 395 |
| archer | 2233 | 13.1% | 54.3% | 53.1% | 450 |
| knight | 1959 | 11.5% | 49.5% | 48.5% | 717 |
| tank | 781 | 4.6% | 48.7% | 50.8% | 265 |
| cavalry | 2173 | 12.7% | 51.7% | 51.4% | 855 |
| mage | 1199 | 7.0% | 50.7% | 49.2% | 925 |
| siege | 1148 | 6.7% | 49.7% | 60.5% | 345 |
| assassin | 2315 | 13.5% | 48.2% | 45.9% | 615 |
| heavy | 539 | 3.2% | 49.2% | 39.9% | 1202 |
| support | 2282 | 13.4% | 50.6% | 49.5% | 518 |

Abilities fired: backstab 4315, volley 8808, elf_charge 2229, charge 2443, charge_hit 2287, cleave 2680, frost_slam 1303

Issues: stuck units (>8s no progress while moving) 0, invalid targeting 0, river walking 0, NaN/bad values 0, excessive-overlap samples 1, matches over time limit 0, rejected AI commands 0; stuck-detector nudges 2
```

### Reading the results
- **No correctness issues:**
  - 0 stuck units, 0 invalid targets, 0 river violations, 0 NaNs, 0 over-long matches, 0 rejected AI commands.
  - The single overlap sample is a unit passing through another during the stuck detector's brief ghosting window, which is how it breaks a head-on bridge jam.
  - All abilities fire: elf_charge, volley, charge/charge_hit, frost_slam, backstab and cleave. Starfall and cannonball show up as splash events.
- **Difficulty ordering holds:**
  - Hard beats Easy 98 % (49/50).
  - Normal beats Easy 66 % (33/50). A separate 200-match run gave 70 %.
  - Hard beats Normal 72 % (36/50). A separate 200-match run gave 70 %.
  - Mirror pairings land at about 50 %.
- **Class balance:** deck win rates are 47.5–54.3 % and deploy win rates 39.9–60.5 %.
  - Siege's high deploy win rate is a selection effect: the AI plays it when it is already pressing.
  - Heavy's low one is because it is played as a 7-Spirit late answer.
  - No class is severely over or under. Archer, the strongest, was nerfed from 59.4 % to 54.3 %.
- **Duration:** about 203 s on average. AI-vs-AI is defensive, so 1.1 crowns per match and about 29 % of matches go to the hp tiebreak. This is a property of evenly matched AIs, not a deadlock. Every match reaches a result inside the time limit.

### Problems the simulation found and fixed
1. **Units kept a target that died later in the same tick** (1,436 invalid-target samples in 12 matches). Fix: an end-of-step pass clears dead targets and returns attackers to `moving`.
2. **Tanks were body-blocked on bridges by attacking units.** Fix: attackers' mass multiplier went from ×4 to ×1.5, so big units shove small ones.
3. **Head-on tank and siege deadlock on a bridge** (one stuck unit per 300 matches). Fix: a stuck unit that trips the detector twice within 9 s ghosts through other units for 2 s.
4. **Matches were too defensive** (37 % tiebreaks, 0.87 crowns). Fix: towers and castle weakened (see `GAME_DESIGN.md` balance changelog).
5. **Archer decks won 59 %.** Fix: archer nerfed. Warrior, knight and assassin got small buffs.
6. **Hard was no better than Normal** (≈ 52 %). Fix: Hard gained Spirit counting, punish windows and the defensive lookahead. Normal gained punish only.

## Unit tests (simulation, AI, deck)
`npx vitest run tests/unit/sim.test.ts tests/unit/ai.test.ts tests/unit/deck.test.ts` → **60 passed**.
- `sim.test.ts` (44): match setup; tampered costs ignored; Spirit regen, cap, double rate and spending; insufficient Spirit; invalid deploys (river, enemy half, out of bounds, tower, NaN); team-1 zone; pocket after a tower falls; bad hand index; one deploy per tick; duplicate `clientSeq`; match over; rotation order; spawn delay; per-step events; targeting priorities (structures / any / low-hp / sight / retarget on death); damage and every ability (shield_wall, elf_charge with knockback, backstab, cleave, mage projectile splash, frostbite slow, cavalry charge, frost_slam, volley); tower shooting; tower destruction, crown and castle activation; castle activation on damage; castle win; crowns win; overtime first-tower win; hp tiebreak and draw; bridge-only river crossing; crowd overlap; determinism.
- `ai.test.ts` (8): legal commands only for all three levels; determinism; Hard defends a threatened lane; Easy reacts slower than Hard; never spends Spirit it doesn't have; Hard beats Easy in most matches.
- `deck.test.ts` (8): starter deck valid; size, duplicate and unknown-id errors; average cost (including tampered costs and the empty deck); rotation preview matches the sim exactly; random decks are unique.
