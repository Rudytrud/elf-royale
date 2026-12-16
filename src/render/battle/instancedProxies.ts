// Per-unit indicator quads (shadow blob, team disc, frost patch, health-bar parts) drawn as ONE InstancedMesh per
// material instead of one draw call per unit per part. Each unit keeps a lightweight Object3D "proxy" in its own
// hierarchy, so all existing positioning / scaling / visibility code is unchanged; once per frame the batch copies the
// world matrix of every visible proxy into its instance buffer. Same geometry, material and renderOrder as before,
// so the look is identical (bars still draw all backgrounds, then all fills, then all highlights).
import * as THREE from 'three';

export class ProxyBatch {
  readonly mesh: THREE.InstancedMesh;
  private proxies = new Set<THREE.Object3D>();
  private cap: number;
  constructor(private parent: THREE.Object3D, private geo: THREE.BufferGeometry, private mat: THREE.Material, renderOrder: number, cap = 128) {
    this.cap = cap;
    this.mesh = this.make(cap);
    this.mesh.renderOrder = renderOrder;
    parent.add(this.mesh);
  }
  private make(cap: number) {
    const m = new THREE.InstancedMesh(this.geo, this.mat, cap);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false; // instances span the whole arena
    m.count = 0;
    return m;
  }
  /** a placeholder Object3D that is positioned like the old mesh was */
  proxy(): THREE.Object3D { const o = new THREE.Object3D(); this.proxies.add(o); return o; }
  add(o: THREE.Object3D) { this.proxies.add(o); }
  release(o: THREE.Object3D) { this.proxies.delete(o); }
  sync() {
    let i = 0;
    if (this.proxies.size > this.cap) this.grow(Math.max(this.proxies.size, this.cap * 2));
    for (const p of this.proxies) {
      if (!visibleChain(p)) continue;
      p.updateWorldMatrix(true, false);
      this.mesh.setMatrixAt(i++, p.matrixWorld);
    }
    this.mesh.count = i;
    if (i) this.mesh.instanceMatrix.needsUpdate = true;
  }
  private grow(cap: number) {
    const old = this.mesh; const m = this.make(cap);
    m.renderOrder = old.renderOrder; m.castShadow = old.castShadow; m.receiveShadow = old.receiveShadow; m.userData = old.userData;
    this.parent.remove(old); old.dispose();
    (this as { mesh: THREE.InstancedMesh }).mesh = m; this.cap = cap;
    this.parent.add(m);
  }
  dispose() { this.parent.remove(this.mesh); this.mesh.dispose(); this.proxies.clear(); }
}

function visibleChain(o: THREE.Object3D | null): boolean {
  let n: THREE.Object3D | null = o; let attached = false;
  while (n) { if (!n.visible) return false; if (n.type === 'Scene') attached = true; n = n.parent; }
  return attached;
}
