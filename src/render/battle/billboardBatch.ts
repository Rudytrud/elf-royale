// One draw call for many short-lived effect quads that each have their own colour, opacity, size and rotation
// (smoke puffs, impact flashes, ice bursts: camera-facing; ground rings: flat). Replaces one Sprite/Mesh + one cloned
// material per effect. Same texture, blending and render order as the materials they replace.
import * as THREE from 'three';

export class BillboardBatch {
  readonly mesh: THREE.Mesh;
  private geo: THREE.InstancedBufferGeometry;
  private pos: Float32Array; private sr: Float32Array; private col: Float32Array;
  private n = 0;
  constructor(parent: THREE.Object3D, map: THREE.Texture, blending: THREE.Blending, renderOrder: number, private flat = false, private cap = 256) {
    const base = new THREE.PlaneGeometry(1, 1);
    if (flat) base.rotateX(-Math.PI / 2);
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index; g.setAttribute('position', base.attributes.position); g.setAttribute('uv', base.attributes.uv);
    this.pos = new Float32Array(cap * 3); this.sr = new Float32Array(cap * 2); this.col = new Float32Array(cap * 4);
    g.setAttribute('iPos', new THREE.InstancedBufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('iSR', new THREE.InstancedBufferAttribute(this.sr, 2).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('iCol', new THREE.InstancedBufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.instanceCount = 0;
    this.geo = g;
    const mat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: map } },
      transparent: true, depthWrite: false, blending, toneMapped: false,
      vertexShader: `attribute vec3 iPos; attribute vec2 iSR; attribute vec4 iCol; varying vec2 vUv; varying vec4 vCol;
        void main(){ vUv = uv; vCol = iCol;
          ${flat
            ? 'vec3 w = iPos + vec3(position.x * iSR.x, position.y, position.z * iSR.x);'
            : `float c = cos(iSR.y), s = sin(iSR.y); vec2 p = vec2(c * position.x - s * position.y, s * position.x + c * position.y) * iSR.x;
               vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]); vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
               vec3 w = iPos + right * p.x + up * p.y;`}
          gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`,
      fragmentShader: `uniform sampler2D uMap; varying vec2 vUv; varying vec4 vCol;
        void main(){ vec4 t = texture2D(uMap, vUv); gl_FragColor = vec4(t.rgb * vCol.rgb, t.a * vCol.a); }`,
    });
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = renderOrder;
    parent.add(this.mesh);
  }
  begin() { this.n = 0; }
  push(p: THREE.Vector3, scale: number, rot: number, color: THREE.Color, opacity: number) {
    if (this.n >= this.cap) return;
    const i = this.n++;
    this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
    this.sr[i * 2] = scale; this.sr[i * 2 + 1] = rot;
    this.col[i * 4] = color.r; this.col[i * 4 + 1] = color.g; this.col[i * 4 + 2] = color.b; this.col[i * 4 + 3] = opacity;
  }
  end() {
    this.geo.instanceCount = this.n;
    if (this.n) for (const k of ['iPos', 'iSR', 'iCol']) (this.geo.attributes[k] as THREE.InstancedBufferAttribute).needsUpdate = true;
  }
}
