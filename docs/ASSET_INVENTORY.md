# Asset inventory

All third-party 3D assets are **CC0 1.0** (public domain) by **Kay Lousberg (KayKit)**, https://kaylousberg.com. Source packs are in `/home/claude/vendor/KayKit-*` (KayKit Character Pack: Adventures 1.0 and Skeletons 1.0; GitHub mirror: https://github.com/KayKit-Game-Assets). They are converted by `scripts/build-assets.mjs` (gltf-transform: prune + dedup; animations stripped from character meshes).

| Asset | Origin | Licence | Use |
|---|---|---|---|
| public/models/chars/rogue.glb | KayKit Adventures: Rogue | CC0 | Skeleton and body/arms/legs for Royal Elf, Gingerbread, Reindeer Rider (rider), The Grump |
| public/models/chars/rogue_hooded.glb | KayKit Adventures: Rogue_Hooded | CC0 | Kept for future variants (currently unused) |
| public/models/chars/knight.glb | KayKit Adventures: Knight | CC0 | Nutcracker body/arms/legs. Knight_Head is re-bound onto the Elf and Rider skeletons. Grip transforms (1H sword, shield) |
| public/models/chars/mage.glb | KayKit Adventures: Mage | CC0 | Santa King body/arms/legs. Grip transforms (staff, wand). Cape mesh for "Royal Cape" on mage bases |
| public/models/chars/barbarian.glb | KayKit Adventures: Barbarian | CC0 | Krampus body. Bearded Barbarian_Head re-bound for Nutcracker, Santa and The Grump. Frost Golem skeleton (meshes hidden). Grip transform (2H axe) |
| public/models/chars/skeleton_*.glb | KayKit Skeletons | CC0 | Not used by characters (kept for future enemies) |
| public/models/anims.glb | KayKit Skeletons: Skeleton_Warrior animation set (Rig_Medium) | CC0 | Shared clip library for all skinned characters (Idle, Running_A, 1H/2H melee, ranged, spellcast, Throw, Hit, Death, Cheer, Spawn_Ground) |
| public/models/props/*.glb | KayKit Adventures/Skeletons props | CC0 | 1H_Crossbow (the "Toy Crossbow" weapon, taken from rogue.glb). Other props kept for other areas |
| KayKit palette atlases (embedded PNG) | KayKit | CC0 | Recoloured at runtime per look (`recolorAtlas`, 8×4 swatch grid) |

## Original code-built assets (this project, `src/assets/`)
| Asset | File | Use |
|---|---|---|
| Elf hat, Santa hat, shako, top hat, crowns, holly, elf ears, goat/small horns, antler band, gingerbread cookie head, icing trims/smile, gumdrop buttons, beards/moustache, cheeks, brows, fur tufts, gremlin ears, scarves, fur collars/cuffs, coat skirts (incl. tattered), belt buckle, mittens | sculpt.ts | Character dressing (outfits/accessories) |
| Pauldrons (leather/gold epaulette/plate/fur/ice), breastplate, chains, ice crystal clusters | sculpt.ts | Armor options |
| Royal sword, guard sabre, candy-cane sword, rider sabre, heater shield with snowflake/star emblem, icicle daggers, great axe, peppermint maul, candy-cane bow + string + arrows, quiver, snowflake staff, star wand, candy lance, snowballs | sculpt.ts | Weapon options |
| Snowman (3 displaced snowballs, coal, carrot, scarf, twig arms) | creatures.ts | Snowman base, procedural animation |
| Toy cannon (carriage, spoked wheels, lathed barrel, bands, trunnions, ribbon bow, flag) | creatures.ts | Toy Cannon base, procedural recoil |
| Reindeer mount (lathed torso, neck/head, antlers, 4-jointed legs, saddle, harness, bells) | creatures.ts | Reindeer Rider mount, procedural gallop |
| Frost Golem frost-fur/ice shell (displaced, vertex-coloured, rigidly attached to Rig_Medium bones), glowing eyes, fangs | creatures.ts | Frost Golem |
| Candy stripe and striped paint canvas textures | sculpt.ts / creatures.ts | Generated at runtime |
| Face system (eyes/iris/pupil/catch-light, expression brows, mouths, blush), shaggy layered fur, ram horns, handlebar moustache, nightcap, coal sack, candle-snuffer, flight cap and goggles, Santa circlet | sculpt.ts | Round-2 character identity |
| Gift-box cannon base, gift-wrap spiral, wind-up key, bauble ammo; faceted ice-rock golem and cold mist | creatures.ts | Toy Cannon / Frost Golem |
| Per-bone static merge + inverted-hull outline | optimize.ts | Draw calls / battle readability |
| RoomEnvironment PMREM (three.js example, MIT) | materials.ts `characterEnvironment` | Metal reflections |
| Pedestals, riser (dev lab only) | src/pages/dev/CharLab.tsx | /dev/chars |

No Clash Royale or other copyrighted assets are used. The Grump is an original purple-grey horned gremlin, not the Grinch.
