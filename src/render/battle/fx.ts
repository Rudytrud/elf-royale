// Lightweight pooled battle FX: puffs, rings, sparks, debris. Readability first — small counts.
import * as THREE from 'three';
import { puffTexture, ringTexture, dotTexture, glowTexture, iceBurstTexture } from '../textures';
import { rbox } from '../batcher';
import { materials } from '../materials';
import { BillboardBatch } from './billboardBatch';

interface Puff { s: THREE.Sprite; life: number; max: number; v: THREE.Vector3; grow: number; op: number; spin?: number }
interface Ring { m: THREE.Mesh; life: number; max: number; r0: number; r1: number; op: number }
interface Spark { p: THREE.Vector3; v: THREE.Vector3; life: number; max: number; c: THREE.Color; size: number }
interface Debris { m: THREE.Mesh; v: THREE.Vector3; av: THREE.Vector3; life: number }

const MAX_SPARKS = 220;

export class FX {
  group = new THREE.Group();
  private puffs: Puff[] = [];
  private pool: THREE.Sprite[] = [];
  private flashMat = new THREE.SpriteMaterial({ map: glowTexture('rgba(255,250,220,1)', 'rgba(255,200,120,0)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  private iceMat = new THREE.SpriteMaterial({ map: iceBurstTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  private rings: Ring[] = [];
  private sparkList: Spark[] = [];
  private debris: Debris[] = [];
  private puffMat = new THREE.SpriteMaterial({ map: puffTexture(), transparent: true, depthWrite: false, color: 0xffffff });
  private ringMats = new Map<number, THREE.MeshBasicMaterial>();
  private ringGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  private sparkPts: THREE.Points;
  private sparkPos = new Float32Array(MAX_SPARKS * 3);
  private sparkCol = new Float32Array(MAX_SPARKS * 3);
  private sparkSize = new Float32Array(MAX_SPARKS);
  shake = 0;
  private debrisMat: THREE.MeshStandardMaterial | null = null;
  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.sparkPos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.sparkCol, 3));
    g.setAttribute('size', new THREE.BufferAttribute(this.sparkSize, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: dotTexture() }, uScale: { value: 600 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute float size; attribute vec3 color; varying vec3 vC; uniform float uScale;
        void main(){ vC = color; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = min(64.0, size * uScale / -mv.z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D uMap; varying vec3 vC; void main(){ vec4 t = texture2D(uMap, gl_PointCoord); gl_FragColor = vec4(vC * t.a, 1.0); }`,
    });
    this.sparkPts = new THREE.Points(g, mat);
    this.sparkPts.frustumCulled = false;
    this.sparkPts.renderOrder = 20;
    this.group.add(this.sparkPts);
  }
  private _b: { puff: BillboardBatch; flash: BillboardBatch; ice: BillboardBatch; ring: BillboardBatch } | null = null;
  private batches() {
    return this._b ??= {
      puff: new BillboardBatch(this.group, this.puffMat.map!, THREE.NormalBlending, 15),
      flash: new BillboardBatch(this.group, this.flashMat.map!, THREE.AdditiveBlending, 16),
      ice: new BillboardBatch(this.group, this.iceMat.map!, THREE.AdditiveBlending, 16),
      ring: new BillboardBatch(this.group, ringTexture(), THREE.AdditiveBlending, 4, true),
    };
  }
  setScale(px: number) { (this.sparkPts.material as THREE.ShaderMaterial).uniforms.uScale.value = px; }

  puff(pos: THREE.Vector3, o: { size?: number; color?: number; life?: number; rise?: number; count?: number; spread?: number; opacity?: number } = {}) {
    const n = o.count ?? 3;
    for (let i = 0; i < n; i++) {
      const s = this.take(this.puffMat);
      s.material.color.set(o.color ?? 0xffffff);
      const sp = o.spread ?? 0.35;
      s.position.copy(pos).add(new THREE.Vector3((Math.random() - 0.5) * sp, Math.random() * 0.2, (Math.random() - 0.5) * sp));
      const size = (o.size ?? 0.9) * (0.7 + Math.random() * 0.5);
      s.scale.setScalar(size);
      s.renderOrder = 15;
      this.puffs.push({ s, life: 0, max: (o.life ?? 0.7) * (0.8 + Math.random() * 0.4), v: new THREE.Vector3((Math.random() - 0.5) * 0.8, o.rise ?? 0.6, (Math.random() - 0.5) * 0.8), grow: size * 1.3, op: o.opacity ?? 0.9 });
    }
  }

  /** pooled sprite with its own material copy (so opacity/colour can vary per instance) */
  private take(src: THREE.SpriteMaterial): THREE.Sprite {
    // data-only sprite: drawn by the instanced batch of its source material (one draw call per effect type)
    const s = this.pool.pop() ?? new THREE.Sprite(src.clone());
    const m = s.material;
    m.map = src.map; m.blending = src.blending; m.color.set(0xffffff); m.opacity = 1; m.rotation = 0;
    s.userData.src = src;
    return s;
  }

  /** 3-frame-ish bright impact flash */
  flash(pos: THREE.Vector3, color = 0xfff2c0, size = 1.1) {
    const s = this.take(this.flashMat);
    s.material.color.set(color);
    s.position.copy(pos); s.scale.setScalar(size); s.renderOrder = 16;
    this.puffs.push({ s, life: 0, max: 0.12, v: new THREE.Vector3(), grow: size * 2, op: 1 });
  }
  /** ice shard burst for frost hits */
  iceBurst(pos: THREE.Vector3, size = 1.3) {
    const s = this.take(this.iceMat);
    s.position.copy(pos); s.scale.setScalar(size * 0.5); s.renderOrder = 16;
    s.material.rotation = Math.random() * 6;
    this.puffs.push({ s, life: 0, max: 0.38, v: new THREE.Vector3(), grow: size * 2.2, op: 1, spin: 2 });
  }

  ring(pos: THREE.Vector3, r1: number, color: number, life = 0.45, r0 = 0.2, op = 0.85) {
    let mat = this.ringMats.get(color);
    if (!mat) { mat = new THREE.MeshBasicMaterial({ map: ringTexture(), color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }); this.ringMats.set(color, mat); }
    const m = new THREE.Mesh(this.ringGeo, mat); // data only: drawn by the instanced ring batch
    m.position.copy(pos); m.position.y += 0.05;
    m.userData.op = 0;
    this.rings.push({ m, life: 0, max: life, r0, r1, op });
  }

  sparks(pos: THREE.Vector3, color: number, n = 8, speed = 2.5, size = 0.18, life = 0.45) {
    const c = new THREE.Color(color);
    for (let i = 0; i < n && this.sparkList.length < MAX_SPARKS; i++) {
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.9 + 0.2, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.5 + Math.random()));
      this.sparkList.push({ p: pos.clone(), v, life: 0, max: life * (0.7 + Math.random() * 0.6), c, size: size * (0.6 + Math.random() * 0.6) });
    }
  }

  debrisBurst(pos: THREE.Vector3, n = 14, color = 0xd4d6e2) {
    const M = materials();
    if (!this.debrisMat) this.debrisMat = new THREE.MeshStandardMaterial({ map: M.stone.map, normalMap: M.stone.normalMap, color: 0xdfe1ea, roughness: 0.9 });
    for (let i = 0; i < n; i++) {
      const s = 0.12 + Math.random() * 0.22;
      const m = new THREE.Mesh(rbox(s * 1.3, s, s, 0.03), this.debrisMat);
      m.castShadow = false; // short-lived debris: no shadow (lets the static shadow map stay cached)
      m.position.copy(pos).add(new THREE.Vector3((Math.random() - 0.5) * 1.6, 1 + Math.random() * 1.6, (Math.random() - 0.5) * 1.6));
      (m as THREE.Mesh).userData.c = color;
      this.group.add(m);
      this.debris.push({ m, v: new THREE.Vector3((Math.random() - 0.5) * 6, 3 + Math.random() * 4, (Math.random() - 0.5) * 6), av: new THREE.Vector3(Math.random() * 8, Math.random() * 8, Math.random() * 8), life: 0 });
    }
  }

  update(dt: number) {
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i];
      p.life += dt;
      const t = p.life / p.max;
      if (t >= 1) { if (this.pool.length < 80) this.pool.push(p.s); else p.s.material.dispose(); this.puffs.splice(i, 1); continue; }
      if (p.spin) p.s.material.rotation += p.spin * dt;
      p.s.position.addScaledVector(p.v, dt);
      p.v.multiplyScalar(1 - dt * 2);
      p.s.scale.setScalar(p.s.scale.x + p.grow * dt);
      p.s.material.opacity = p.op * (1 - t) * Math.min(1, t * 8);
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life += dt;
      const t = r.life / r.max;
      if (t >= 1) { this.rings.splice(i, 1); continue; }
      const e = 1 - Math.pow(1 - t, 3);
      const rad = r.r0 + (r.r1 - r.r0) * e;
      r.m.scale.set(rad * 2, 1, rad * 2);
      r.m.userData.op = r.op * (1 - t);
    }
    // instanced draw of every live puff / flash / ice burst / ring
    const B = this.batches();
    for (const b of [B.puff, B.flash, B.ice, B.ring]) b.begin();
    for (const p of this.puffs) {
      const src = p.s.userData.src as THREE.SpriteMaterial;
      const b = src === this.flashMat ? B.flash : src === this.iceMat ? B.ice : B.puff;
      b.push(p.s.position, p.s.scale.x, p.s.material.rotation, p.s.material.color, p.s.material.opacity);
    }
    for (const r of this.rings) B.ring.push(r.m.position, r.m.scale.x, 0, (r.m.material as THREE.MeshBasicMaterial).color, r.m.userData.op);
    for (const b of [B.puff, B.flash, B.ice, B.ring]) b.end();
    let n = 0;
    for (let i = this.sparkList.length - 1; i >= 0; i--) {
      const s = this.sparkList[i];
      s.life += dt;
      if (s.life >= s.max) { this.sparkList.splice(i, 1); continue; }
      s.v.y -= 5 * dt;
      s.p.addScaledVector(s.v, dt);
    }
    for (const s of this.sparkList) {
      const k = 1 - s.life / s.max;
      this.sparkPos.set([s.p.x, s.p.y, s.p.z], n * 3);
      this.sparkCol.set([s.c.r * k, s.c.g * k, s.c.b * k], n * 3);
      this.sparkSize[n] = s.size;
      n++;
    }
    const g = this.sparkPts.geometry;
    g.setDrawRange(0, n);
    (g.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (g.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    (g.attributes.size as THREE.BufferAttribute).needsUpdate = true;
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.life += dt;
      d.v.y -= 14 * dt;
      d.m.position.addScaledVector(d.v, dt);
      d.m.rotation.x += d.av.x * dt; d.m.rotation.y += d.av.y * dt;
      if (d.m.position.y < 0.08) { d.m.position.y = 0.08; d.v.multiplyScalar(0.4); d.v.y = Math.abs(d.v.y) * 0.3; d.av.multiplyScalar(0.5); }
      if (d.life > 2.4) d.m.scale.multiplyScalar(1 - dt * 3);
      if (d.life > 3.2) { this.group.remove(d.m); this.debris.splice(i, 1); }
    }
    this.shake = Math.max(0, this.shake - dt * 2.5);
  }
}
