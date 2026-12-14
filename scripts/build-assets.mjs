// Asset pipeline: CC0 KayKit packs -> optimized GLBs in public/models.
// Characters: meshes only (animations stripped). Shared animation library: anims.glb.
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {prune, dedup} from '@gltf-transform/functions';
import fs from 'node:fs'; import path from 'node:path';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const V = '/home/claude/vendor';
const AD = `${V}/KayKit-Character-Pack-Adventures-1.0/addons/kaykit_character_pack_adventures`;
const SK = `${V}/KayKit-Character-Pack-Skeletons-1.0/addons/kaykit_character_pack_skeletons`;
const KEEP = ['Idle','Unarmed_Idle','2H_Melee_Idle','Running_A','Running_B','Walking_A','1H_Melee_Attack_Chop','1H_Melee_Attack_Slice_Diagonal','1H_Melee_Attack_Stab','2H_Melee_Attack_Chop','2H_Melee_Attack_Spin','2H_Melee_Attack_Slice','1H_Ranged_Shoot','2H_Ranged_Shoot','Spellcast_Shoot','Spellcast_Long','Spellcast_Raise','Unarmed_Melee_Attack_Punch_A','Unarmed_Melee_Attack_Kick','Block','Hit_A','Hit_B','Death_A','Death_B','Cheer','Throw','Dodge_Forward','Jump_Full_Short','Spawn_Ground'];
async function chars(src, names, outDir){
  for (const n of names){ const d = await io.read(`${src}/Characters/gltf/${n}.glb`);
    d.getRoot().listAnimations().forEach(a=>a.dispose());
    await d.transform(prune(), dedup()); await io.write(`${outDir}/${n.toLowerCase()}.glb`, d); }
}
await chars(AD, ['Knight','Rogue','Rogue_Hooded','Mage','Barbarian'], 'public/models/chars');
await chars(SK, ['Skeleton_Warrior','Skeleton_Minion','Skeleton_Mage'], 'public/models/chars');
// animation library from Skeleton_Warrior (superset, same Rig_Medium bone names)
{ const d = await io.read(`${SK}/Characters/gltf/Skeleton_Warrior.glb`);
  const keep = new Set([...KEEP,'Idle_Combat','Running_C','1H_Melee_Attack_Jump_Chop','Spellcast_Summon']);
  d.getRoot().listAnimations().forEach(a=>{ if(!keep.has(a.getName())) a.dispose(); });
  d.getRoot().listMeshes().forEach(m=>m.dispose());
  await d.transform(prune({keepLeaves:true}), dedup()); await io.write('public/models/anims.glb', d); }
// props (weapons/shields)
const props = fs.readdirSync(`${AD}/Assets/gltf`).filter(f=>f.endsWith('.gltf'));
for (const p of props){ const d = await io.read(`${AD}/Assets/gltf/${p}`); await io.write(`public/models/props/${p.replace('.gltf','.glb')}`, d); }
for (const p of ['Skeleton_Staff','Skeleton_Crossbow','Skeleton_Axe','Skeleton_Blade','Skeleton_Shield_Large_A']){ const d = await io.read(`${SK}/Assets/gltf/${p}.gltf`); await io.write(`public/models/props/${p.toLowerCase()}.glb`, d); }
console.log('done');
