import { TOWER_SCALE } from '../arena/generatedEnv';
// Consumes SimState snapshots (20 Hz) and renders them smoothly: unit rigs, HP bars, projectiles,
// impact FX, damage numbers, tower bars and destruction, deploy previews.
import * as THREE from 'three';
import type { SimState, Unit, Projectile, SimEvent, Team, Tower, Vec2 } from '../../sim/types';
import { ARENA, CLASS_STATS } from '../../sim/config';
import type { CharacterConfig } from '../../game/characterConfig';
import type { ArenaScene } from '../arena/ArenaScene';
import { groundHeightAt } from '../arena/ArenaScene';
import { TEAM_COLORS } from '../arena/towers';
import { simToWorld, worldToSim, facingToRotY, vt, HALF_W, HALF_H } from '../coords';
import { ProxyBatch } from './instancedProxies';
import { setPropParent, setPropShadows, syncProps, addPropInstance } from './propInstancing';
import { glowTexture, dotTexture, ringTexture } from '../textures';
import { buildRig, type CharacterRig } from './adapters';
import { FX } from './fx';

export type SfxName = 'deploy' | 'sword' | 'bow' | 'magic' | 'cannon' | 'snowball' | 'towerHit' | 'collapse' | 'hit';

interface UnitView {
  id: number; team: Team; group: THREE.Group; rig: CharacterRig | null; shadow: THREE.Object3D;
  bar: THREE.Group; barFill: THREE.Object3D; frost: THREE.Object3D; stun?: THREE.Group;
  prev: THREE.Vector3; cur: THREE.Vector3; rotY: number; state: string; dead: boolean; fade: number; spawnTick: number;
  maxHp: number; hpShown: number; scale: number; seen: number;
  sep: THREE.Vector3; holder?: THREE.Group; squash: number; disc: THREE.Object3D; barBaseY: number; level: number;
}
interface ProjView { ribbon?: THREE.Mesh; hist?: THREE.Vector3[]; id: number; obj: THREE.Object3D; prev: THREE.Vector3; cur: THREE.Vector3; kind: Projectile['kind']; from: THREE.Vector3; to: THREE.Vector3; trail: THREE.Vector3[]; seen: number }
interface TowerBar { el: HTMLDivElement; fill: HTMLDivElement; num: HTMLSpanElement; tower: number; lastHp: number; flashAt?: number; tf?: string }

const BAR_W = 1.45; // reviews #1: bars were ~15x3 px on a phone
const DEBUG_HITBOX = typeof location !== 'undefined' && new URLSearchParams(location.search).get('hitbox') === '1';
const UNIT_VIS_SCALE = 2.7; // render-only presentation scale (gameplay radii unchanged); portrait x1.15
const tmp = new THREE.Vector3();
const TRAIL_COL: Record<string, number> = { arrow: 0xfff0c0, magic: 0xffd86a, cannonball: 0xff9a50, snowball: 0x9fe6ff, tower_bolt: 0x9fd0ff, castle_bolt: 0xffe08a };

export class BattleRenderer {
  group = new THREE.Group();
  fx = new FX();
  private units = new Map<number, UnitView>();
  private projs = new Map<number, ProjView>();
  private towerBars = new Map<number, TowerBar>();
  private stepCount = 0;
  private shadowMat: THREE.MeshBasicMaterial;
  private barGeo = new THREE.PlaneGeometry(1, 1);
  private discGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  private discMats = {
    // normal blending: an additive ring washes out to white on the bright stone/snow (reviews #1: teams unreadable)
    0: new THREE.MeshBasicMaterial({ map: ringTexture(), color: 0x2f8cff, transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false }),
    1: new THREE.MeshBasicMaterial({ map: ringTexture(), color: 0xff3a34, transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false }),
  };
  private barBg = new THREE.MeshBasicMaterial({ color: 0x0b1028, transparent: true, opacity: 0.95, depthTest: false, toneMapped: false });
  private barHi = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthTest: false, toneMapped: false });
  private barMats = { 0: new THREE.MeshBasicMaterial({ color: 0x5cb8ff, depthTest: false, transparent: true, toneMapped: false }), 1: new THREE.MeshBasicMaterial({ color: 0xff5a4e, depthTest: false, transparent: true, toneMapped: false }) };
  private starMat = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!;
    g.translate(32, 32); g.fillStyle = '#ffe14a'; g.strokeStyle = '#a86a00'; g.lineWidth = 4; g.beginPath();
    for (let i = 0; i < 10; i++) { const r = i % 2 ? 12 : 28, a = -Math.PI / 2 + i * Math.PI / 5; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    g.closePath(); g.stroke(); g.fill();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    return new THREE.SpriteMaterial({ map: t, depthWrite: false, toneMapped: false });
  })();
  private frostMat = new THREE.MeshBasicMaterial({ map: ringTexture(), color: 0x7fd8ff, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  private projMats: Record<string, THREE.Material>;
  private projGeos: Record<string, THREE.BufferGeometry>;
  private trailMat: THREE.SpriteMaterial;
  private trailRibbonMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  private smokeT = 0;
  private zones = new THREE.Group();
  private preview = new THREE.Group();
  private previewRing: THREE.Mesh;
  private previewGhost: THREE.Mesh;
  private dmgLayer: HTMLDivElement;
  private barLayer: HTMLDivElement;
  private overlayFloat: { el: HTMLDivElement; pos: THREE.Vector3; t: number }[] = [];
  private lastState: SimState | null = null;
  private time = 0;
  ended: { winner: Team | null } | null = null;
  /** true while the controller fast-forwards (screenshots): skip transient DOM numbers */
  fastForward = false;
  /** extra troop scale for small portrait screens (set by the controller on resize) */
  unitScaleMul = 1;
  /** real shadow casting for unit rigs (high tier) */
  private _unitShadows = false;
  get unitShadows() { return this._unitShadows; }
  set unitShadows(v: boolean) { this._unitShadows = v; setPropShadows(v); }

  constructor(private arena: ArenaScene, private overlay: HTMLElement, private getConfig: (id: string) => CharacterConfig | undefined, private sfx: (n: SfxName, vol?: number) => void = () => {}) {
    setPropParent(this.group);
    arena.scene.add(this.group);
    this.group.add(this.fx.group, this.zones, this.preview);
    this.shadowMat = new THREE.MeshBasicMaterial({ map: glowTexture('rgba(10,12,40,1)', 'rgba(10,12,40,0)'), transparent: true, opacity: 0.45, depthWrite: false });
    this.trailMat = new THREE.SpriteMaterial({ map: dotTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffffff });
    const em = (c: number, e: number, i = 1.6) => new THREE.MeshStandardMaterial({ color: c, emissive: e, emissiveIntensity: i, roughness: 0.4 });
    this.projMats = {
      arrow: em(0xffffff, 0x000000, 0), arrowRed: em(0xd8262c, 0x000000, 0), magic: new THREE.MeshBasicMaterial({ color: 0xfff1a8, toneMapped: false }),
      cannonball: new THREE.MeshStandardMaterial({ color: 0x23252f, roughness: 0.35, metalness: 0.6 }), snowball: new THREE.MeshStandardMaterial({ color: 0xf6faff, roughness: 0.7, emissive: 0x335577, emissiveIntensity: 0.3 }),
      bolt0: new THREE.MeshBasicMaterial({ color: 0x9fd0ff, toneMapped: false }), bolt1: new THREE.MeshBasicMaterial({ color: 0xffb0a0, toneMapped: false }), gold: em(0xffd04a, 0xaa7a10, 0.6),
    };
    const star = new THREE.OctahedronGeometry(0.16, 0);
    this.projGeos = {
      shaft: new THREE.CylinderGeometry(0.025, 0.025, 0.6, 6).rotateX(Math.PI / 2),
      tip: new THREE.ConeGeometry(0.05, 0.14, 6).rotateX(Math.PI / 2),
      star, ball: new THREE.SphereGeometry(0.17, 12, 10), snow: new THREE.SphereGeometry(0.14, 10, 8), bolt: new THREE.CapsuleGeometry(0.07, 0.45, 3, 6).rotateX(Math.PI / 2),
    };
    // deploy preview
    this.previewRing = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: ringTexture(), color: 0xffffff, transparent: true, depthWrite: false, toneMapped: false }));
    this.previewGhost = new THREE.Mesh(new THREE.CircleGeometry(0.5, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.25, depthWrite: false }));
    this.previewRing.position.y = 0.06; this.previewGhost.position.y = 0.05;
    this.preview.add(this.previewRing, this.previewGhost);
    this.preview.visible = false;
    // DOM overlay layers
    this.barLayer = document.createElement('div');
    this.barLayer.className = 'er-bars';
    this.dmgLayer = document.createElement('div');
    this.dmgLayer.className = 'er-dmg';
    overlay.append(this.barLayer, this.dmgLayer);
    for (const t of arena.towers.values()) t.figureAnchor.userData.baseY = t.figureAnchor.position.y;
    this.attachTowerFigures();
  }

  // ------------------------------------------------------------------ tower keepers (factory rigs)
  private towerRigs = new Map<string, { rig: CharacterRig; holder: THREE.Group }>();
  private attachTowerFigures() {
    for (const [key, tv] of this.arena.towers) {
      const team = tv.team;
      const color = team === 0 ? '#2f6fd8' : '#c4241f';
      const cfg: CharacterConfig = tv.kind === 'castle'
        ? { schema: 1, id: `tower:king:${team}`, name: 'King', combatClass: 'knight', look: { base: 'santa', outfit: 'royal_robe', outfitColor: color, armor: 'gold_trim', weapon: 'candy_sword', accessory: 'crown' } }
        : { schema: 1, id: `tower:archer:${team}`, name: 'Tower Archer', combatClass: 'archer', look: { base: 'elf', outfit: 'tunic', outfitColor: color, armor: 'leather', weapon: 'candy_bow', accessory: 'crown' } };
      buildRig(cfg).then((rig) => {
        if (!this.group.parent) { rig.dispose(); return; }
        const holder = new THREE.Group();
        holder.scale.setScalar((tv.kind === 'castle' ? 2.5 : 2.0) * (tv.kind === 'castle' ? TOWER_SCALE.castle : TOWER_SCALE.tower) * 1.12); // occupants follow the tower size, softened
        holder.rotation.y = team === 0 ? Math.PI * 0.0 : 0;
        rig.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = this.unitShadows; });
        holder.add(rig.root);
        rig.setTeamTint(null);
        rig.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = false; });
        holder.position.y = (tv.kind === 'castle' ? 0.75 : 0.45) * (tv.kind === 'castle' ? TOWER_SCALE.castle : TOWER_SCALE.tower); // stand on the battlements, above the merlons
        tv.figureAnchor.clear();
        tv.figureAnchor.add(holder);
        holder.updateMatrixWorld(true);
        if (!(rig as { fromFactory?: boolean }).fromFactory) addOutline(rig.root, 0.035);
        rig.play('idle');
        this.towerRigs.set(key, { rig, holder });
      }).catch(() => { /* keep the sculpted fallback figure */ });
    }
  }

  // ------------------------------------------------------------------ sim ingestion
  /** Call once after every sim step. */
  // online: a pulsing marker where your card is being placed, until it lands (the server schedules it ~0.7 s ahead)
  private placing = new Map<number, { obj: THREE.Mesh; until: number }>();
  setPlacing(seq: number, pos: Vec2, untilTick: number) {
    const old = this.placing.get(seq);
    if (old) { old.until = untilTick; return; }
    const m = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.78, 32), new THREE.MeshBasicMaterial({ color: 0x7fc0ff, transparent: true, opacity: 0.85, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    const w = simToWorld(pos.x, pos.y); m.position.set(w.x, 0.14, w.z);
    m.renderOrder = 5;
    this.group.add(m);
    this.placing.set(seq, { obj: m, until: untilTick });
  }
  private updatePlacing(tick: number) {
    for (const [k, p] of this.placing) {
      if (tick >= p.until) { p.obj.removeFromParent(); p.obj.geometry.dispose(); (p.obj.material as THREE.Material).dispose(); this.placing.delete(k); }
      else { const f = 0.9 + 0.15 * Math.sin(tick * 0.9); p.obj.scale.setScalar(f); }
    }
  }

  onStep(s: SimState) {
    this.updatePlacing(s.tick);
    if (DEBUG_HITBOX) this.drawHitboxes(s);
    this.stepCount++;
    const seen = this.stepCount;
    for (const u of s.units) {
      let v = this.units.get(u.id);
      if (!v) v = this.addUnit(u);
      v.seen = seen;
      v.prev.copy(v.cur);
      simToWorld(u.pos.x, u.pos.y, v.cur);
      if (u.state === 'dead' && !v.dead) this.killUnit(v);
      else if (!v.dead) {
        const want = u.state === 'moving' ? 'run' : u.state === 'attacking' ? 'idle' : 'idle';
        if (v.state !== want && u.state !== 'spawning') { v.state = want; v.rig?.play(want as 'run' | 'idle'); }
      }
      v.frost.visible = u.slowUntilTick > s.tick && !v.dead;
      const stunned = u.stunUntilTick > s.tick && !v.dead;
      if (stunned && !v.stun) {
        const g = new THREE.Group(); g.position.y = (v.barBaseY ?? 1.6) * 0.82;
        for (let i = 0; i < 3; i++) { const sp = new THREE.Sprite(this.starMat); sp.scale.setScalar(0.28); sp.position.set(Math.cos(i * 2.094) * 0.32, 0, Math.sin(i * 2.094) * 0.32); g.add(sp); }
        v.group.add(g); v.stun = g;
      }
      if (v.stun) { v.stun.visible = stunned; if (stunned) v.stun.rotation.y += 0.25; }
      if (stunned && v.state !== 'idle') { v.state = 'idle'; v.rig?.play('idle'); }
      v.hpShown = u.hp / u.maxHp;
      (v as UnitView & { rotTarget?: number }).rotTarget = facingToRotY(u.facing);
    }
    for (const [id, v] of this.units) if (v.seen !== seen) this.removeUnit(id);
    for (const p of s.projectiles) {
      let v = this.projs.get(p.id);
      if (!v) v = this.addProj(p);
      v.seen = seen;
      v.prev.copy(v.cur);
      simToWorld(p.pos.x, p.pos.y, v.cur);
      simToWorld(p.targetPos.x, p.targetPos.y, v.to);
    }
    for (const [id, v] of this.projs) if (v.seen !== seen) { for (const c of v.obj.children) (c.userData.projBatch as ProxyBatch | undefined)?.release(c); this.group.remove(v.obj); if (v.ribbon) { this.group.remove(v.ribbon); v.ribbon.geometry.dispose(); } this.projs.delete(id); }
    for (const e of s.events) this.handleEvent(s, e);
    this.lastState = s;
  }

  private addUnit(u: Unit): UnitView {
    const group = new THREE.Group();
    const cls = CLASS_STATS[u.combatClass];
    const scale = 1.0;
    const B = this.batches();
    const shadow = B.shadow.proxy();
    shadow.scale.setScalar(cls.radius * 2.6);
    shadow.position.y = 0.04;
    const frost = B.frost.proxy();
    frost.scale.setScalar(cls.radius * 2.8);
    frost.position.y = 0.06;
    frost.visible = false;
    const bar = new THREE.Group();
    const bg = B.barBg.proxy();
    bg.scale.set(BAR_W + 0.14, 0.44, 1);
    const fill = B.barFill[vt(u.team)].proxy();
    fill.scale.set(BAR_W, 0.3, 1);
    fill.position.z = 0.001;
    const hi = B.barHi.proxy();
    hi.scale.set(1, 0.3, 1); hi.position.set(0, 0.32, 0.001);
    fill.add(hi);
    bar.add(bg, fill);
    bar.position.y = 2.6 + (cls.radius > 0.7 ? 1.2 : cls.radius > 0.55 ? 0.5 : 0);
    bar.visible = false; // only shown once damaged
    const disc = B.disc[vt(u.team)].proxy();
    disc.scale.setScalar(Math.max(1.05, cls.radius * 2.9));
    disc.position.y = 0.05;
    group.add(shadow, disc, frost, bar);
    const cur = simToWorld(u.pos.x, u.pos.y);
    group.position.copy(cur);
    this.group.add(group);
    const v: UnitView & { rotTarget?: number } = { id: u.id, team: u.team, group, rig: null, shadow, bar, barFill: fill, frost, prev: cur.clone(), cur: cur.clone(), rotY: facingToRotY(u.facing), state: 'spawn', dead: false, fade: 1, spawnTick: u.spawnTick, maxHp: u.maxHp, hpShown: 1, scale, seen: 0, sep: new THREE.Vector3(((u.id * 37) % 7 - 3) * 0.1, 0, ((u.id * 53) % 7 - 3) * 0.1), squash: 0, disc, barBaseY: bar.position.y, level: 0 };
    this.units.set(u.id, v);
    const cfg = this.getConfig(u.characterId);
    if (cfg) {
      buildRig(cfg).then((rig) => {
        if (!this.units.has(u.id)) { rig.dispose(); return; }
        rig.setTeamTint(null); // our own team disc is drawn instead (and hidden on death)
        // no see-through ghosting: near-opaque transparent materials (ice etc.) render opaque & write depth
        rig.root.traverse((o) => {
          const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
          for (const mm of Array.isArray(m) ? m : m ? [m] : []) if (mm.transparent && mm.opacity > 0.6 && !(o as THREE.Mesh).userData.isOutline) { mm.transparent = false; mm.depthWrite = true; mm.needsUpdate = true; }
        });
        rig.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = this.unitShadows; });
        const holder = new THREE.Group();
        const sc = UNIT_VIS_SCALE * this.unitScaleMul;
        holder.scale.setScalar(sc);
        holder.add(rig.root);
        group.add(holder);
        holder.updateMatrixWorld(true);
        if (!(rig as { fromFactory?: boolean }).fromFactory) { addOutline(rig.root, 0.035); addPropOutlines(rig.root, 0.035); } // factory rigs carry their own outline
        const h = (rig as CharacterRig & { height?: number }).height;
        if (h && h > 0.2) { v.barBaseY = h * sc + 0.35; v.bar.position.y = v.barBaseY; }
        v.holder = holder;
        v.rig = rig;
        rig.play(v.dead ? 'death' : 'spawn');
        if (!v.dead && v.state !== 'spawn') rig.play(v.state as 'run');
      });
    }
    return v;
  }

  private killUnit(v: UnitView) {
    v.dead = true;
    v.rig?.play('death');
    v.bar.visible = false;
    v.frost.visible = false;
    v.disc.visible = false;
    tmp.copy(v.cur); tmp.y = 0.4;
    this.fx.puff(tmp, { size: 1.0, color: 0xf4f8ff, count: 4, life: 0.8, rise: 0.5, spread: 0.6 });
    this.fx.sparks(tmp, 0xcfe8ff, 6, 2, 0.14, 0.5);
  }
  private removeUnit(id: number) {
    const v = this.units.get(id)!;
    if (this._batches) { const B = this._batches; B.shadow.release(v.shadow); B.frost.release(v.frost); B.disc[vt(v.team)].release(v.disc); B.barBg.release(v.bar.children[0]); B.barFill[vt(v.team)].release(v.barFill); B.barHi.release(v.barFill.children[0]); }
    this.group.remove(v.group);
    v.rig?.dispose();
    this.units.delete(id);
  }

  private addProj(p: Projectile): ProjView {
    const g = new THREE.Group();
    const G = this.projGeos, M = this.projMats;
    switch (p.kind) {
      case 'arrow': { const sh = new THREE.Mesh(G.shaft, M.arrow); const sh2 = new THREE.Mesh(G.shaft, M.arrowRed); sh2.scale.set(1.15, 1.15, 0.33); sh2.position.z = -0.05; const tip = new THREE.Mesh(G.tip, M.gold); tip.position.z = 0.33; g.add(sh, sh2, tip); break; }
      case 'magic': { const s = new THREE.Mesh(G.star, M.magic); g.add(s); const halo = new THREE.Sprite(this.haloMat({ map: glowTexture('rgba(255,230,140,1)', 'rgba(200,120,255,0)'), blending: THREE.AdditiveBlending, depthWrite: false })); halo.scale.setScalar(1.0); g.add(halo); break; }
      case 'cannonball': { g.add(new THREE.Mesh(G.ball, M.cannonball)); const f = new THREE.Sprite(this.haloMat({ map: glowTexture('rgba(255,180,90,1)', 'rgba(255,90,20,0)'), blending: THREE.AdditiveBlending, depthWrite: false })); f.scale.setScalar(0.7); g.add(f); break; }
      case 'snowball': { g.add(new THREE.Mesh(G.snow, M.snowball)); const f = new THREE.Sprite(this.haloMat({ map: glowTexture('rgba(200,240,255,1)', 'rgba(120,200,255,0)'), blending: THREE.AdditiveBlending, depthWrite: false })); f.scale.setScalar(0.75); g.add(f); break; }
      case 'tower_bolt': case 'castle_bolt': {
        const b = new THREE.Mesh(G.bolt, vt(p.team) === 0 ? M.bolt0 : M.bolt1);
        if (p.kind === 'castle_bolt') b.scale.setScalar(1.4);
        g.add(b);
        const halo = new THREE.Sprite(this.haloMat({ map: glowTexture(vt(p.team) === 0 ? 'rgba(140,200,255,1)' : 'rgba(255,170,140,1)', 'rgba(0,0,0,0)'), blending: THREE.AdditiveBlending, depthWrite: false }));
        halo.scale.setScalar(p.kind === 'castle_bolt' ? 1.1 : 0.8); g.add(halo);
        break;
      }
    }
    // solid projectile parts -> instanced (one call per part type for all projectiles in flight)
    for (const m of [...g.children]) {
      const mesh = m as THREE.Mesh;
      if (!mesh.isMesh) continue;
      const proxy = new THREE.Object3D(); proxy.position.copy(mesh.position); proxy.scale.copy(mesh.scale); proxy.quaternion.copy(mesh.quaternion);
      this.projBatch(mesh.geometry, mesh.material as THREE.Material).add(proxy);
      proxy.userData.projBatch = this.projBatch(mesh.geometry, mesh.material as THREE.Material);
      g.remove(mesh); g.add(proxy);
    }
    const from = simToWorld(p.from.x, p.from.y);
    const cur = simToWorld(p.pos.x, p.pos.y);
    g.position.copy(cur);
    this.group.add(g);
    const v: ProjView = { id: p.id, obj: g, prev: cur.clone(), cur: cur.clone(), kind: p.kind, from, to: simToWorld(p.targetPos.x, p.targetPos.y), trail: [], seen: 0 };
    // launch height: towers fire from their tops
    let h0 = p.kind === 'tower_bolt' ? 3.3 : p.kind === 'castle_bolt' ? 4.2 : p.kind === 'cannonball' ? 0.7 : 0.9;
    if ((p.kind === 'tower_bolt' || p.kind === 'castle_bolt') && this.lastState) {
      // fire from the visible muzzle of the (rescaled) tower that launched it
      let best: Tower | null = null, bd = 1e9;
      for (const t of this.lastState.towers) { const d = (t.pos.x - p.from.x) ** 2 + (t.pos.y - p.from.y) ** 2; if (d < bd) { bd = d; best = t; } }
      const tv = best ? this.arena.towerAt(best.team, best.slot) : null;
      if (tv) h0 = tv.muzzle.getWorldPosition(new THREE.Vector3()).y;
    }
    (v as ProjView & { h0: number }).h0 = h0;
    g.position.y = (v as ProjView & { h0: number }).h0;
    // additive ribbon trail
    const N = 9;
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 2 * 3), 3));
    const col = new Float32Array(N * 2 * 3);
    const tc = new THREE.Color(TRAIL_COL[p.kind] ?? 0xffffff);
    for (let i = 0; i < N; i++) { const k = (1 - i / (N - 1)) ** 1.5; for (const j of [0, 1]) col.set([tc.r * k, tc.g * k, tc.b * k], (i * 2 + j) * 3); }
    rg.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const idx: number[] = [];
    for (let i = 0; i < N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    rg.setIndex(idx);
    const ribbon = new THREE.Mesh(rg, this.trailRibbonMat);
    ribbon.frustumCulled = false;
    ribbon.renderOrder = 14;
    this.group.add(ribbon);
    v.ribbon = ribbon;
    v.hist = [];
    this.projs.set(p.id, v);
    return v;
  }

  private entityPos(s: SimState, id: number): THREE.Vector3 | null {
    if (id >= 1 && id <= 6) { const t = s.towers[id - 1]; return t ? simToWorld(t.pos.x, t.pos.y) : null; }
    const v = this.units.get(id);
    return v ? v.cur.clone() : null;
  }

  private handleEvent(s: SimState, e: SimEvent) {
    if (this.fastForward && e.t !== 'tower_destroyed' && e.t !== 'end' && e.t !== 'death') return;
    switch (e.t) {
      case 'deploy': {
        const p = simToWorld(e.pos.x, e.pos.y);
        this.fx.ring(p, 1.4, vt(e.team) === 0 ? 0x7fc0ff : 0xff8a7a, 0.6, 0.3);
        this.fx.puff(p.setY(0.2), { size: 1.1, color: 0xe6dccb, count: 4, life: 0.7, rise: 0.35, spread: 1.2 });
        this.sfx('deploy', vt(e.team) === 0 ? 1 : 0.5);
        break;
      }
      case 'attack': {
        if (e.sourceId >= 1 && e.sourceId <= 6) {
          const t = s.towers[e.sourceId - 1];
          const tv = this.arena.towerAt(t.team, t.slot);
          const tr = this.towerRigs.get(`${t.team}${t.slot}`);
          const tp = this.entityPos(s, e.targetId);
          if (tr) {
            tr.rig.play('attack');
            if (tp && tv) tr.holder.rotation.y = Math.atan2(tp.x - tv.group.position.x, tp.z - tv.group.position.z);
          } else if (tv) tv.figureAnchor.position.y += 0.08;
          this.sfx(t.kind === 'castle' ? 'cannon' : 'bow', 0.25);
          break;
        }
        const v = this.units.get(e.sourceId);
        if (v && !v.dead) {
          v.rig?.play('attack');
          v.squash = 1;
          const u = s.units.find((x) => x.id === e.sourceId);
          const cls = u?.combatClass;
          const name: SfxName = cls === 'archer' ? 'bow' : cls === 'mage' ? 'magic' : cls === 'siege' ? 'cannon' : cls === 'support' ? 'snowball' : 'sword';
          this.sfx(name, vt(v.team) === 0 ? 0.55 : 0.4);
          if (e.melee) {
            const tp = this.entityPos(s, e.targetId);
            if (tp) { tp.lerp(v.cur, 0.35).setY(0.7); this.fx.sparks(tp, 0xfff1c0, 5, 2.2, 0.12, 0.3); }
          }
        }
        break;
      }
      case 'damage': {
        const isTower = e.targetId >= 1 && e.targetId <= 6;
        const p = simToWorld(e.pos.x, e.pos.y);
        if (isTower) {
          const t = s.towers[e.targetId - 1];
          const tvh = this.arena.towerAt(t.team, t.slot); p.y = tvh ? tvh.muzzle.getWorldPosition(new THREE.Vector3()).y * 0.75 : (t.kind === 'castle' ? 3.2 : 2.6);
          this.sfx('towerHit', 0.35);
          this.fx.puff(p, { size: 0.6, color: 0xe8e9f2, count: 1, life: 0.5, rise: 0.3, opacity: 0.6 });
        } else {
          const v = this.units.get(e.targetId);
          if (v && !v.dead) v.rig?.play('hit');
          p.y = 1.5;
        }
        this.fx.flash(p.clone(), e.crit ? 0xffd34a : 0xfff2c0, isTower ? 1.3 : 0.9);
        this.damageNumber(p, e.amount, e.crit, isTower);
        break;
      }
      case 'splash': {
        const p = simToWorld(e.pos.x, e.pos.y);
        const col = e.kind === 'magic' ? 0xffd86a : e.kind === 'cannonball' ? 0xffa050 : e.kind === 'slam' ? 0x8fdcff : e.kind === 'snowball' ? 0xcfeeff : 0xffffff;
        this.fx.ring(p, Math.max(0.6, e.radius), col, 0.5, 0.2, 0.9);
        if (e.kind === 'snowball' || e.kind === 'slam') this.fx.iceBurst(p.clone().setY(0.6), e.kind === 'slam' ? 2.2 : 1.2);
        if (e.kind === 'magic') this.fx.sparks(p.clone().setY(0.4), 0xffe08a, 12, 3, 0.18, 0.55);
        if (e.kind === 'cannonball') { this.fx.puff(p.clone().setY(0.3), { size: 1.1, color: 0xb8b2aa, count: 3, life: 0.8, rise: 0.8 }); this.fx.sparks(p.clone().setY(0.3), 0xffb060, 8, 3.5, 0.16, 0.4); this.fx.shake = Math.max(this.fx.shake, 0.15); }
        if (e.kind === 'slam') this.fx.puff(p.clone().setY(0.2), { size: 0.8, color: 0xdff4ff, count: 4, life: 0.7, rise: 0.2, spread: 1.6 });
        break;
      }
      case 'death': break; // handled via unit state for robustness
      case 'tower_destroyed': {
        const t = s.towers[e.towerId - 1];
        const tv = this.arena.towerAt(t.team, t.slot);
        tv?.collapse();
        const p = simToWorld(t.pos.x, t.pos.y);
        this.fx.debrisBurst(p, t.kind === 'castle' ? 22 : 14);
        this.fx.puff(p.clone().setY(1.0), { size: 2.0, color: 0xc9c6cc, count: 6, life: 1.4, rise: 1.2, spread: 2.2, opacity: 0.8 });
        this.fx.puff(p.clone().setY(0.4), { size: 1.6, color: 0xffffff, count: 4, life: 1.2, rise: 0.3, spread: 3 });
        this.fx.ring(p, 4, 0xffd08a, 0.8, 0.5);
        this.fx.shake = 0.35;
        this.sfx('collapse', 1);
        const bar = this.towerBars.get(e.towerId);
        if (bar) bar.el.classList.add('down');
        break;
      }
      case 'ability': {
        const v = this.units.get(e.unitId);
        if (!v) break;
        const p = v.cur.clone().setY(0.2);
        if (e.ability === 'frost_slam' || e.ability === 'frostbite') this.fx.ring(p, 2, 0x8fdcff, 0.6);
        else if (e.ability === 'ground_slam') { this.fx.ring(p, 2.3, 0xffffff, 0.55, 0.2, 1.0); this.fx.ring(p, 1.6, 0xb8e4ff, 0.4, 0.1, 0.8); this.fx.shake = Math.max(this.fx.shake, 0.22); this.fx.debrisBurst(p, 8); this.fx.puff(p.clone().setY(0.25), { size: 1.0, color: 0xeef6ff, count: 6, life: 0.9, rise: 0.25, spread: 2.2 }); }
        else if (e.ability === 'elf_charge' || e.ability === 'charge') this.fx.puff(p, { size: 0.6, color: 0xf4f8ff, count: 2, life: 0.5, rise: 0.2 });
        else if (e.ability === 'volley') this.fx.sparks(p.setY(1), 0xffd04a, 4, 1.5, 0.12, 0.3);
        break;
      }
      case 'end': this.ended = { winner: e.winner }; break;
    }
  }

  private damageNumber(p: THREE.Vector3, amount: number, crit: boolean, tower: boolean) {
    if (this.fastForward) return;
    // keep heavy fights readable (reviews #1): tower damage is read from the tower's bar, not a number; only crits and
    // big hits (>=100) on troops get a number; hits within ~1.4 tiles merge into one running total; max 3 on screen
    if (tower) return;
    if (!crit && amount < 100) return;
    for (const o of this.overlayFloat) {
      if (o.t < 0.5 && o.pos.distanceToSquared(p) < 2.0) {
        const tot = Number(o.el.dataset.total ?? o.el.textContent) + Math.round(amount);
        o.el.dataset.total = String(tot); o.el.textContent = String(tot); if (crit) o.el.classList.add('crit');
        o.t = Math.min(o.t, 0.12); return;
      }
    }
    if (this.overlayFloat.length >= 3) { const o = this.overlayFloat.shift()!; o.el.remove(); }
    const el = document.createElement('div');
    el.className = 'er-num' + (crit ? ' crit' : '') + (tower ? ' tower' : '');
    el.textContent = String(Math.round(amount));
    this.dmgLayer.appendChild(el);
    this.overlayFloat.push({ el, pos: p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.4, 0, 0)), t: 0 });
  }

  // ------------------------------------------------------------------ deploy UI helpers
  setDeployZones(rects: { x0: number; y0: number; x1: number; y1: number }[] | null) {
    this.zones.clear();
    if (!rects) return;
    const okMat = new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.2, depthWrite: false, toneMapped: false });
    const edgeMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75, depthWrite: false, toneMapped: false });
    const badMat = new THREE.MeshBasicMaterial({ color: 0xff2a3a, transparent: true, opacity: 0.22, depthWrite: false, toneMapped: false });
    for (const r of rects) {
      const w = r.x1 - r.x0, h = r.y1 - r.y0;
      const c = simToWorld((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h).rotateX(-Math.PI / 2), okMat);
      m.position.set(c.x, 0.045, c.z); m.renderOrder = 4;
      this.zones.add(m);
      for (const [ex, ez, ew, eh] of [[c.x, c.z - h / 2, w, 0.08], [c.x, c.z + h / 2, w, 0.08], [c.x - w / 2, c.z, 0.08, h], [c.x + w / 2, c.z, 0.08, h]]) {
        const e = new THREE.Mesh(new THREE.PlaneGeometry(ew, eh).rotateX(-Math.PI / 2), edgeMat);
        e.position.set(ex, 0.05, ez); e.renderOrder = 5;
        this.zones.add(e);
      }
    }
    // red layer over every invalid part (complement of the valid rects)
    const ys = new Set<number>([0, ARENA.height]);
    rects.forEach((r) => { ys.add(r.y0); ys.add(r.y1); });
    const ysorted = [...ys].sort((a, b) => a - b);
    for (let i = 0; i < ysorted.length - 1; i++) {
      const y0 = ysorted[i], y1 = ysorted[i + 1];
      const ym = (y0 + y1) / 2;
      const xs = new Set<number>([0, ARENA.width]);
      const cover = rects.filter((r) => ym > r.y0 && ym < r.y1);
      cover.forEach((r) => { xs.add(r.x0); xs.add(r.x1); });
      const xsorted = [...xs].sort((a, b) => a - b);
      for (let j = 0; j < xsorted.length - 1; j++) {
        const x0 = xsorted[j], x1 = xsorted[j + 1], xm = (x0 + x1) / 2;
        if (cover.some((r) => xm > r.x0 && xm < r.x1)) continue;
        const c = simToWorld(xm, ym);
        const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, y1 - y0).rotateX(-Math.PI / 2), badMat);
        m.position.set(c.x, 0.03 + (Math.abs(c.z) < 1.2 ? -0.3 : 0), c.z); m.renderOrder = 3;
        this.zones.add(m);
      }
    }
  }
  setDeployPreview(pos: { x: number; y: number } | null, valid: boolean, radius = 0.6) {
    if (!pos) { this.preview.visible = false; return; }
    this.preview.visible = true;
    const p = simToWorld(pos.x, pos.y);
    this.preview.position.set(p.x, groundHeightAt(p.x, p.z), p.z);
    const col = valid ? 0xffffff : 0xff4a4a;
    (this.previewRing.material as THREE.MeshBasicMaterial).color.set(col);
    (this.previewGhost.material as THREE.MeshBasicMaterial).color.set(valid ? 0x9fe8ff : 0xff4a4a);
    this.previewRing.scale.setScalar(radius * 2 + 0.6);
    this.previewGhost.scale.setScalar(radius * 2 + 0.2);
  }
  /** Screen (client px) -> sim coordinates on the ground plane, or null. */
  pick(clientX: number, clientY: number, rect: DOMRect): { x: number; y: number } | null {
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.arena.camera);
    const hit = new THREE.Vector3();
    if (!ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit)) return null;
    return worldToSim(hit); // honours the seat-1 view flip
  }

  celebrate(winner: Team | null) {
    for (const [k, tr] of this.towerRigs) if (winner !== null && Number(k[0]) === winner) { tr.holder.rotation.y = 0; tr.rig.play('cheer'); }
    for (const v of this.units.values()) if (!v.dead) v.rig?.play(winner === null ? 'idle' : v.team === winner ? 'cheer' : 'idle');
  }

  // ------------------------------------------------------------------ per-frame
  render(alpha: number, dt: number, width: number, height: number) {
    this.time += dt;
    const cam = this.arena.camera;
    const s = this.lastState;
    // render-only crowd separation: units that share a spot (bridges) are nudged apart on screen
    const live = [...this.units.values()].filter((v) => !v.dead);
    const push = new THREE.Vector3();
    for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
      const a = live[i], b = live[j];
      push.copy(a.cur).add(a.sep).sub(b.cur).sub(b.sep); push.y = 0;
      const d = push.length(), want = 1.45 * this.unitScaleMul;
      if (d < want) {
        if (d < 1e-3) push.set(Math.cos(a.id), 0, Math.sin(a.id)); else push.multiplyScalar(1 / d);
        const k = (want - d) * 0.5 * Math.min(1, dt * 14);
        a.sep.addScaledVector(push, k); b.sep.addScaledVector(push, -k);
      }
    }
    for (const v of live) {
      v.sep.multiplyScalar(1 - Math.min(1, dt * 0.5));
      if (v.sep.length() > 1.2) v.sep.setLength(1.2);
      // keep units between the bridge rails/posts while crossing
      const px = v.cur.x + v.sep.x, pz = v.cur.z + v.sep.z;
      if (Math.abs(pz) < 2.5) for (const br of ARENA.bridges) {
        const cx = br.x - HALF_W;
        if (Math.abs(px - cx) < 2.6) { const lim = br.halfWidth - 0.25; const cl = THREE.MathUtils.clamp(px - cx, -lim, lim); v.sep.x += cl - (px - cx); }
      }
    }
    for (const v of this.units.values()) {
      v.group.position.lerpVectors(v.prev, v.cur, alpha).add(v.sep);
      const gy = groundHeightAt(v.group.position.x, v.group.position.z);
      // drop-in during spawn
      let drop = 0;
      if (s) { const age = (s.tick - v.spawnTick + alpha) / 20; if (age < 0.5) drop = Math.max(0, (0.5 - age) / 0.5) ** 2 * 3; }
      v.group.position.y = gy;
      if (v.rig) {
        v.rig.root.position.y = drop;
        const target = (v as UnitView & { rotTarget?: number }).rotTarget ?? v.rotY;
        let d = target - v.rotY; d = Math.atan2(Math.sin(d), Math.cos(d));
        v.rotY += d * Math.min(1, dt * 10);
        v.rig.root.rotation.y = v.rotY;
        v.rig.update(dt);
      }
      v.shadow.scale.setScalar((CLASS_STATS_R(v) * 2.6) * (1 - Math.min(0.5, drop / 6)));
      if (v.holder) {
        // idle bob + attack squash/stretch (presentation only)
        const bob = v.state === 'idle' && !v.dead ? Math.sin(this.time * 3.2 + v.id) * 0.04 : 0;
        v.holder.position.y = bob;
        v.squash = Math.max(0, v.squash - dt / 0.28);
        const p = 1 - v.squash;
        const k = v.squash > 0 ? Math.sin(p * Math.PI * 2) * (1 - p) * 0.16 : 0;
        const base = UNIT_VIS_SCALE * this.unitScaleMul;
        v.holder.scale.set(base * (1 + k * 0.6), base * (1 - k), base * (1 + k * 0.6));
      }
      v.bar.visible = !v.dead && v.hpShown < 0.999;
      v.bar.quaternion.copy(cam.quaternion);
      v.barFill.scale.x = Math.max(0.06, BAR_W * v.hpShown);
      v.barFill.position.x = -(BAR_W - v.barFill.scale.x) / 2;
    }
    this.stackBars(width, height);
    this.smokeT += dt;
    if (this.smokeT > 0.4 && s) {
      this.smokeT = 0;
      for (const t of s.towers) if (t.destroyedTick >= 0 && s.tick - t.destroyedTick > 4 && s.tick - t.destroyedTick < 50) {
        const p = simToWorld(t.pos.x + (Math.random() - 0.5), t.pos.y + (Math.random() - 0.5));
        p.y = 0.9;
        this.fx.puff(p, { size: 1.0, color: 0x8a868e, count: 1, life: 1.6, rise: 1.0, spread: 0.6, opacity: 0.5 });
      }
      // charred stone + rubble as a tower loses HP (reviews #1: a half-dead tower looked untouched)
      for (const t of s.towers) if (t.destroyedTick < 0 && t.hp > 0) this.towerWear(t);
      // visible damage progression on standing towers: wisps of smoke below 60% HP, thicker smoke + embers below 30%
      for (const t of s.towers) {
        if (t.destroyedTick >= 0 || t.hp <= 0) continue;
        const f = t.hp / t.maxHp;
        if (f > 0.75 || Math.random() > (f < 0.3 ? 1 : f < 0.5 ? 0.8 : 0.5)) continue;
        const tv = this.arena.towerAt(t.team, t.slot as 'L' | 'R' | 'C');
        const top = tv ? tv.muzzle.getWorldPosition(new THREE.Vector3()) : simToWorld(t.pos.x, t.pos.y).setY(3);
        const p = simToWorld(t.pos.x + (Math.random() - 0.5) * 1.4, t.pos.y + (Math.random() - 0.5) * 1.4); p.y = top.y * 0.85;
        this.fx.puff(p, { size: f < 0.3 ? 1.2 : f < 0.5 ? 0.95 : 0.7, color: f < 0.3 ? 0x24212a : f < 0.5 ? 0x3d3944 : 0x57535e, count: f < 0.5 ? 2 : 1, life: 2.4, rise: 1.6, spread: 0.35, opacity: f < 0.3 ? 0.82 : 0.7 });
        if (f < 0.3 && Math.random() < 0.5) this.fx.sparks(p, 0xffa040, 3, 1.4, 0.1, 0.7);
      }
    }
    for (const v of this.projs.values()) {
      const pos = tmp.lerpVectors(v.prev, v.cur, alpha);
      const total = Math.max(0.01, v.from.distanceTo(v.to));
      const prog = Math.min(1, v.from.distanceTo(pos) / total);
      const h0 = (v as ProjView & { h0: number }).h0;
      const arc = v.kind === 'cannonball' ? 2.4 : v.kind === 'snowball' ? 1.0 : v.kind === 'arrow' ? 0.6 : 0.3;
      const y = h0 * (1 - prog) + 0.8 * prog + Math.sin(prog * Math.PI) * arc;
      const last = v.obj.position.clone();
      v.obj.position.set(pos.x, y, pos.z);
      const dir = v.obj.position.clone().sub(last);
      if (dir.lengthSq() > 1e-6) v.obj.lookAt(v.obj.position.clone().add(dir));
      if (v.kind === 'magic') v.obj.children[0].rotation.z += dt * 8;
      // ribbon trail (camera-facing strip through recent positions)
      if (v.ribbon && v.hist) {
        v.hist.unshift(v.obj.position.clone());
        if (v.hist.length > 9) v.hist.pop();
        const pa = v.ribbon.geometry.attributes.position as THREE.BufferAttribute;
        const width = v.kind === 'cannonball' ? 0.36 : v.kind === 'arrow' ? 0.16 : v.kind === 'tower_bolt' || v.kind === 'castle_bolt' ? 0.34 : 0.28; // reviews #1: 2x, readable on a phone
        const view = new THREE.Vector3();
        for (let i = 0; i < 9; i++) {
          const p0 = v.hist[Math.min(i, v.hist.length - 1)];
          const p1 = v.hist[Math.min(i + 1, v.hist.length - 1)];
          const d = p0.clone().sub(p1);
          if (d.lengthSq() < 1e-8) d.set(0, 0, 1);
          view.copy(cam.position).sub(p0);
          const side = d.cross(view).normalize().multiplyScalar(width * (1 - i / 9));
          pa.setXYZ(i * 2, p0.x + side.x, p0.y + side.y, p0.z + side.z);
          pa.setXYZ(i * 2 + 1, p0.x - side.x, p0.y - side.y, p0.z - side.z);
        }
        pa.needsUpdate = true;
      }
    }
    for (const tr of this.towerRigs.values()) tr.rig.update(dt);
    this.fx.update(dt);
    // camera shake
    if (this.fx.shake > 0) { cam.position.x += (Math.random() - 0.5) * this.fx.shake * 0.3; cam.position.y += (Math.random() - 0.5) * this.fx.shake * 0.3; }
    for (const t of this.arena.towers.values()) { const a = t.figureAnchor; a.position.y += (a.userData.baseY - a.position.y) * Math.min(1, dt * 8); }
    this.updateOverlay(width, height, dt);
  }

  /** Lift HP bars that would overlap on screen (clumped units on bridges). */
  private stackBars(w: number, h: number) {
    const vis: { v: UnitView; x: number; y: number; ppu: number }[] = [];
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    for (const v of this.units.values()) {
      if (!v.bar.visible) continue;
      a.copy(v.group.position); a.y += v.barBaseY;
      b.copy(a); b.y += 1;
      const pa = this.project(a, w, h), pb = this.project(b, w, h);
      vis.push({ v, x: pa.x, y: pa.y, ppu: Math.max(1, pa.y - pb.y) });
    }
    vis.sort((p, q) => q.y - p.y);
    const placed: { x: number; y: number; ppu: number }[] = [];
    for (const it of vis) {
      let level = 0, y = it.y;
      const bw = BAR_W * it.ppu * 1.05, bh = 0.36 * it.ppu;
      for (let guard = 0; guard < 6; guard++) {
        if (!placed.some((q) => Math.abs(q.x - it.x) < bw && Math.abs(q.y - y) < bh)) break;
        level++; y = it.y - level * bh * 1.15;
      }
      placed.push({ x: it.x, y, ppu: it.ppu });
      it.v.bar.position.y = it.v.barBaseY + level * 0.4;
    }
  }

  private project(p: THREE.Vector3, w: number, h: number) {
    tmp.copy(p).project(this.arena.camera);
    return { x: (tmp.x * 0.5 + 0.5) * w, y: (-tmp.y * 0.5 + 0.5) * h };
  }

  private updateOverlay(w: number, h: number, dt: number) {
    const s = this.lastState;
    if (s) for (const t of s.towers) this.updateTowerBar(t, w, h);
    for (let i = this.overlayFloat.length - 1; i >= 0; i--) {
      const o = this.overlayFloat[i];
      o.t += Math.min(dt, 0.1);
      const sp = this.project(o.pos, w, h);
      o.el.style.transform = `translate(${sp.x}px, ${sp.y - o.t * 60}px) translate(-50%,-50%)`;
      o.el.style.opacity = String(Math.max(0, 1 - Math.max(0, o.t - 0.45) / 0.35));
      if (o.t > 0.8) { o.el.remove(); this.overlayFloat.splice(i, 1); }
    }
  }

  private updateTowerBar(t: Tower, w: number, h: number) {
    let b = this.towerBars.get(t.id);
    if (!b) {
      const el = document.createElement('div');
      el.className = `er-tbar team${vt(t.team)} ${t.kind}`;
      el.innerHTML = `<span class="crown"><svg viewBox="0 0 24 20"><path d="M2 17 L1 5 L7 10 L12 2 L17 10 L23 5 L22 17 Z" fill="#ffd34a" stroke="#7d5212" stroke-width="1.6" stroke-linejoin="round"/><rect x="2" y="15.5" width="20" height="3.5" rx="1" fill="#e0a93b" stroke="#7d5212" stroke-width="1.2"/></svg></span><div class="track"><div class="fill"></div><span class="num"></span></div>`;
      this.barLayer.appendChild(el);
      b = { el, fill: el.querySelector('.fill') as HTMLDivElement, num: el.querySelector('.num') as HTMLSpanElement, tower: t.id, lastHp: -1 };
      this.towerBars.set(t.id, b);
    }
    const tv = this.arena.towerAt(t.team, t.slot);
    if (!tv) return;
    const wp = tv.barAnchor.getWorldPosition(new THREE.Vector3());
    const sp = this.project(wp, w, h);
    const tf = `translate(${Math.round(sp.x)}px, ${Math.round(sp.y)}px)`;
    if (b.tf !== tf) { b.tf = tf; b.el.style.transform = tf; }
    const hide = t.destroyedTick >= 0 || tv.destroyed;
    const disp = hide ? 'none' : '';
    if (b.el.style.display !== disp) b.el.style.display = disp;
    if (b.lastHp !== t.hp) {
      const nowMs = performance.now();
      if (b.lastHp > t.hp && nowMs - (b.flashAt ?? 0) > 120) { b.flashAt = nowMs; b.el.animate?.([{ filter: 'drop-shadow(0 2px 2px rgba(0,0,0,.55)) brightness(1.8)' }, { filter: 'drop-shadow(0 2px 2px rgba(0,0,0,.55)) brightness(1)' }], { duration: 220, easing: 'ease-out' }); }
      b.lastHp = t.hp;
      b.num.textContent = String(Math.max(0, Math.ceil(t.hp)));
      b.fill.style.width = `${Math.max(0, (t.hp / t.maxHp) * 100)}%`;
    }
  }

  /** ?hitbox=1 — draw the authoritative sim collision circles (towers yellow, units cyan) on the ground */
  private hitRings = new Map<number, THREE.Mesh>();
  private drawHitboxes(s: SimState) {
    const live = new Set<number>();
    const ring = (id: number, x: number, y: number, r: number, col: number) => {
      live.add(id);
      let m = this.hitRings.get(id);
      if (!m) {
        m = new THREE.Mesh(new THREE.RingGeometry(r - 0.06, r, 48), new THREE.MeshBasicMaterial({ color: col, depthTest: false, transparent: true, opacity: 0.9 }));
        m.rotation.x = -Math.PI / 2; m.renderOrder = 999; this.group.add(m); this.hitRings.set(id, m);
      }
      const w = simToWorld(x, y); m.position.set(w.x, 0.12, w.z);
    };
    for (const t of s.towers) if (t.destroyedTick < 0) ring(t.id, t.pos.x, t.pos.y, t.radius, 0xffe14a);
    for (const u of s.units) if (u.hp > 0) ring(u.id, u.pos.x, u.pos.y, u.radius, 0x4af0ff);
    for (const [id, m] of this.hitRings) if (!live.has(id)) { this.group.remove(m); m.geometry.dispose(); this.hitRings.delete(id); }
  }

  // ---- instanced indicator quads (one draw call per material for all units)
  private _batches: { shadow: ProxyBatch; frost: ProxyBatch; disc: Record<Team, ProxyBatch>; barBg: ProxyBatch; barFill: Record<Team, ProxyBatch>; barHi: ProxyBatch } | null = null;
  private batches() {
    if (!this._batches) {
      const g = this.group, flat = this.discGeo;
      this._batches = {
        shadow: new ProxyBatch(g, flat, this.shadowMat, 3),
        frost: new ProxyBatch(g, flat, this.frostMat, 4),
        disc: { 0: new ProxyBatch(g, flat, this.discMats[0], 3), 1: new ProxyBatch(g, flat, this.discMats[1], 3) },
        barBg: new ProxyBatch(g, this.barGeo, this.barBg, 30),
        barFill: { 0: new ProxyBatch(g, this.barGeo, this.barMats[0], 31), 1: new ProxyBatch(g, this.barGeo, this.barMats[1], 31) },
        barHi: new ProxyBatch(g, this.barGeo, this.barHi, 32),
      };
    }
    return this._batches;
  }
  private projBatches = new Map<string, ProxyBatch>();
  private projBatch(geo: THREE.BufferGeometry, mat: THREE.Material) {
    const k = geo.uuid + mat.uuid; let b = this.projBatches.get(k);
    if (!b) { b = new ProxyBatch(this.group, geo, mat, 0); this.projBatches.set(k, b); }
    b.mesh.castShadow = this.unitShadows;
    return b;
  }
  /** projectile halos: one shared material per look (was a new material + texture per projectile) */
  private haloMats = new Map<string, THREE.SpriteMaterial>();
  private haloMat(o: { map: THREE.Texture; blending: THREE.Blending; depthWrite: boolean }) {
    const k = o.map.uuid; let m = this.haloMats.get(k);
    if (!m) { m = new THREE.SpriteMaterial(o); this.haloMats.set(k, m); };
    return m;
  }
  /** after render(): copy every visible indicator proxy into its instance buffer */
  syncIndicators() {
    syncProps();
    for (const b of this.projBatches.values()) b.sync();
    const B = this._batches; if (!B) return;
    B.shadow.sync(); B.frost.sync(); B.disc[0].sync(); B.disc[1].sync(); B.barBg.sync(); B.barFill[0].sync(); B.barFill[1].sync(); B.barHi.sync();
  }

  /** per-tower damage look: stone darkens/scorches with lost HP; rubble chunks at the base below 60% and 30% */
  private wear = new Map<number, { mats: { m: THREE.MeshStandardMaterial; base: THREE.Color }[]; stage: number; level: number }>();
  private towerWear(t: Tower) {
    const tv = this.arena.towerAt(t.team, t.slot as 'L' | 'R' | 'C');
    if (!tv) return;
    let w = this.wear.get(t.id);
    if (!w) {
      // own material copies for this tower (same draw calls; the generated tower models share materials by default)
      const mats: { m: THREE.MeshStandardMaterial; base: THREE.Color }[] = [];
      tv.body.traverse((o) => {
        const mesh = o as THREE.Mesh; if (!mesh.isMesh || !(mesh.material as THREE.MeshStandardMaterial).isMeshStandardMaterial) return;
        const m = (mesh.material as THREE.MeshStandardMaterial).clone(); mesh.material = m; mats.push({ m, base: m.color.clone() });
      });
      w = { mats, stage: 0, level: 1 }; this.wear.set(t.id, w);
    }
    const f = t.hp / t.maxHp;
    // 100% -> 1.0, 30% -> 0.62, 0% -> 0.5 brightness, with a warm scorch tint
    const level = f >= 0.85 ? 1 : 0.5 + 0.5 * Math.max(0, (f - 0.0) / 0.85) ** 1.2;
    if (Math.abs(level - w.level) > 0.02) {
      w.level = level;
      const scorch = new THREE.Color(0.52, 0.42, 0.36);
      for (const { m, base } of w.mats) m.color.copy(base).multiplyScalar(level).lerp(scorch.clone().multiplyScalar(level * 0.6), (1 - level) * 0.6);
    }
    const stage = f < 0.3 ? 2 : f < 0.6 ? 1 : 0;
    if (stage > w.stage) {
      w.stage = stage;
      // a few stone chunks fall to the base
      const c = simToWorld(t.pos.x, t.pos.y);
      for (let i = 0; i < 4 + stage * 3; i++) {
        const a = Math.random() * Math.PI * 2, r = t.radius * (0.75 + Math.random() * 0.45);
        const rock = new THREE.Mesh(this.rubbleGeo, this.rubbleMat);
        rock.position.set(c.x + Math.cos(a) * r, 0.12, c.z + Math.sin(a) * r);
        rock.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
        rock.scale.setScalar(0.18 + Math.random() * 0.2); rock.receiveShadow = true;
        this.group.add(rock); this.rubble.push(rock);
      }
      this.sfx('towerHit', 0.5);
    }
  }
  private rubbleGeo = new THREE.DodecahedronGeometry(1, 0);
  private rubbleMat = new THREE.MeshStandardMaterial({ color: 0x77727c, roughness: 0.95 });
  private rubble: THREE.Mesh[] = [];

  /** world position of a tower (for camera push-in) */
  towerWorld(team: Team, slot: 'L' | 'R' | 'C') { const tv = this.arena.towerAt(team, slot); return tv ? tv.group.position.clone() : new THREE.Vector3(); }

  dispose() {
    for (const id of [...this.units.keys()]) this.removeUnit(id);
    this.barLayer.remove(); this.dmgLayer.remove();
    setPropParent(null);
    this.arena.scene.remove(this.group);
  }
}

/** Cheap inverted-hull outline: a back-face, normal-inflated dark copy of every mesh (skinned too). */
const outlineMat = (() => {
  const m = new THREE.MeshBasicMaterial({ color: 0x14122a, side: THREE.BackSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uOutline = { value: 0.03 };
    m.userData.shader = sh;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uOutline;').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += normalize(normal) * uOutline;');
  };
  return m;
})();
const outlineMats = new Map<number, THREE.MeshBasicMaterial>();
function outlineFor(thickness: number) {
  const k = Math.round(thickness * 1000);
  let m = outlineMats.get(k);
  if (!m) {
    m = outlineMat.clone();
    const t = thickness;
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uOutline = { value: t };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uOutline;').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += normalize(normal) * uOutline;');
    };
    m.customProgramCacheKey = () => 'outline' + k;
    outlineMats.set(k, m);
  }
  return m;
}
/** instanced props: outline each prop part with an instanced inverted hull (same look as addOutline) */
function addPropOutlines(root: THREE.Object3D, worldThickness: number) {
  root.updateMatrixWorld(true);
  const ws = new THREE.Vector3();
  root.traverse((o) => {
    const part = o.userData.propPart as { key: string; geo: THREE.BufferGeometry } | undefined;
    if (!part) return;
    o.getWorldScale(ws);
    const local = Math.min(0.2, worldThickness / Math.max(1e-3, (Math.abs(ws.x) + Math.abs(ws.y) + Math.abs(ws.z)) / 3));
    const k = Math.round(local * 200) / 200; // quantised: units of one type share one outline batch
    addPropInstance(`${part.key}#ol${k}`, part.geo, outlineFor(k), o, 0, true);
  });
}
export function addOutline(root: THREE.Object3D, worldThickness: number) {
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !m.userData.isOutline && m.geometry?.attributes.normal) meshes.push(m); });
  // budget: outline only the 5 biggest pieces (body silhouette), never every trinket
  const size = (m: THREE.Mesh) => { m.geometry.computeBoundingSphere(); const ws = m.getWorldScale(new THREE.Vector3()); return (m.geometry.boundingSphere?.radius ?? 0) * Math.max(ws.x, ws.y, ws.z); };
  meshes.sort((a, b) => size(b) - size(a));
  meshes.length = Math.min(meshes.length, 5);
  const ws = new THREE.Vector3();
  for (const m of meshes) {
    m.getWorldScale(ws);
    const local = worldThickness / Math.max(1e-3, (Math.abs(ws.x) + Math.abs(ws.y) + Math.abs(ws.z)) / 3);
    const mat = outlineFor(Math.min(local, 0.2));
    let o: THREE.Mesh;
    if ((m as THREE.SkinnedMesh).isSkinnedMesh) {
      const sm = m as THREE.SkinnedMesh;
      const so = new THREE.SkinnedMesh(sm.geometry, mat);
      so.bindMode = sm.bindMode;
      so.bind(sm.skeleton, sm.bindMatrix);
      o = so;
    } else o = new THREE.Mesh(m.geometry, mat);
    o.userData.isOutline = true;
    o.castShadow = false; o.receiveShadow = false;
    o.frustumCulled = m.frustumCulled;
    m.add(o);
  }
}

function CLASS_STATS_R(v: UnitView) { return v.shadow.userData.r ?? (v.shadow.userData.r = v.shadow.scale.x / 2.6); }
export { TEAM_COLORS };
