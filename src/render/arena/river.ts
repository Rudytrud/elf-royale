// Frozen river: translucent animated water/ice shader with foam edges, stone banks and ice floes.
import * as THREE from 'three';
import { StaticBatcher, rbox, mat } from '../batcher';
import type { Mats } from '../materials';
import { mulberry32 } from '../textures';

export const RIVER = { z0: -1.45, z1: 1.45, waterY: -0.3, extent: 9.9 };

export function buildRiver(parent: THREE.Object3D, b: StaticBatcher, M: Mats) {
  const len = RIVER.extent * 2;
  const width = RIVER.z1 - RIVER.z0;
  // riverbed (dark, slightly visible through the water)
  const bed = new THREE.Mesh(new THREE.PlaneGeometry(len, width + 0.6), new THREE.MeshStandardMaterial({ color: 0x14305a, roughness: 1 }));
  bed.rotation.x = -Math.PI / 2;
  bed.position.y = -0.75;
  bed.receiveShadow = true;
  parent.add(bed);

  const uniforms = {
    uTime: { value: 0 },
    uDeep: { value: new THREE.Color(0x05607e) },
    uShallow: { value: new THREE.Color(0x1fb3c9) },
    uIce: { value: new THREE.Color(0xe8f7ff) },
  };
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(len, width + 0.1, 1, 1),
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec2 vUv; varying vec3 vW;
        void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `
        uniform float uTime; uniform vec3 uDeep, uShallow, uIce;
        varying vec2 vUv; varying vec3 vW;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
        float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
          return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
        float fbm(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<4;i++){ s+=a*n(p); p*=2.03; a*=0.5; } return s; }
        void main(){
          vec2 p = vW.xz;
          float edge = min(vUv.y, 1.0 - vUv.y);           // 0 at banks
          float flow = uTime * 0.35;
          float r1 = fbm(p * vec2(0.9, 2.2) + vec2(flow, 0.0));
          float r2 = fbm(p * vec2(2.4, 4.0) - vec2(flow * 1.6, flow * 0.3));
          vec3 col = mix(uShallow, uDeep, smoothstep(0.0, 0.45, edge) * 0.85);
          col += (r1 - 0.5) * 0.18 + (r2 - 0.5) * 0.10;
          // glints
          float gl = smoothstep(0.74, 0.9, fbm(p * vec2(1.2, 3.0) + vec2(uTime * 0.6, uTime * 0.1))) * 0.5;
          col += vec3(gl);
          // ice sheets (frozen patches)
          float iceN = fbm(p * 0.55 + vec2(3.1, 7.7));
          float ice = smoothstep(0.6, 0.66, iceN) * 0.8;
          col = mix(col, uIce * (0.86 + r1 * 0.2), ice * 0.82);
          // foam along the banks
          float foamN = fbm(p * vec2(3.0, 6.0) + vec2(flow * 2.0, 0.0));
          float foam = smoothstep(0.16 + foamN * 0.14, 0.04, edge);
          col = mix(col, vec3(0.96, 0.99, 1.0), foam);
          vec3 V = normalize(cameraPosition - vW); float fres = pow(1.0 - clamp(V.y, 0.0, 1.0), 3.0);
          col = mix(col, vec3(0.85, 0.95, 1.0), fres * 0.35);
          float alpha = mix(0.86, 0.98, max(ice, foam));
          gl_FragColor = vec4(col, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  water.rotation.x = -Math.PI / 2;
  water.position.set(0, RIVER.waterY, (RIVER.z0 + RIVER.z1) / 2);
  water.renderOrder = 1;
  parent.add(water);

  // stone banks with rounded snowy curbs (both sides, full length)
  for (const side of [-1, 1]) {
    const z = side < 0 ? RIVER.z0 - 0.12 : RIVER.z1 + 0.12;
    for (let x = -RIVER.extent; x < RIVER.extent; x += 1.6) {
      b.add(rbox(1.58, 0.85, 0.36, 0.1), mat(x + 0.8, -0.37, z, 0, 0, 0), M.stone, { color: 0xb9bdcc, worldUV: 1.2, castShadow: false });
    }
  }
  // ice floes
  const r = mulberry32(77);
  const floeGeo = new THREE.CylinderGeometry(0.5, 0.56, 0.16, 7);
  const floes = new THREE.InstancedMesh(floeGeo, M.ice, 12);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < floes.count; i++) {
    let x: number;
    do { x = (r() - 0.5) * 2 * 8.8; } while (Math.abs(Math.abs(x) - 5.5) < 2.0); // keep clear of bridges
    const s = 0.35 + r() * 0.55;
    m4.copy(mat(x, RIVER.waterY + 0.01, (r() - 0.5) * 2.0, 0, r() * 6, 0, s * (1 + r() * 0.6), 1, s));
    floes.setMatrixAt(i, m4);
  }
  floes.castShadow = false;
  floes.receiveShadow = true;
  parent.add(floes);
  return { update: (t: number) => { uniforms.uTime.value = t; } };
}
