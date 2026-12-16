// Frozen river: translucent animated water/ice shader with foam edges, stone banks and ice floes.
import * as THREE from 'three';
import { StaticBatcher, rbox, mat, snowPillow } from '../batcher';
import type { Mats } from '../materials';
import { mulberry32 } from '../textures';
import { ARENA } from '../../sim/config';
import { HALF_W } from '../coords';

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
    uDeep: { value: new THREE.Color(0x0e3466) },
    uWater: { value: new THREE.Color(0x2484c6) },
    uIce: { value: new THREE.Color(0x72c2ea) },
    uFrost: { value: new THREE.Color(0xe9f4fb) },
  };
  // Frozen river: cracked ice plates over dark water, a slow open channel down the middle, frosted banks.
  // Opaque (no blending cost on mobile); reflections are simulated with a sky gradient + fresnel.
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(len, width + 0.1, 1, 1),
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: /* glsl */ `
        varying vec2 vUv; varying vec3 vW;
        void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `
        uniform float uTime; uniform vec3 uDeep, uWater, uIce, uFrost;
        varying vec2 vUv; varying vec3 vW;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
        vec2 h2(vec2 p){ return fract(sin(vec2(dot(p,vec2(127.1,311.7)), dot(p,vec2(269.5,183.3)))) * 43758.5453); }
        float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
          return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
        float fbm(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<4;i++){ s+=a*n(p); p*=2.03; a*=0.5; } return s; }
        // voronoi: x = distance to nearest crack, y = cell random
        vec2 vor(vec2 p){ vec2 i=floor(p), f=fract(p); float d1=8.0, d2=8.0; float id=0.0;
          for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(float(x),float(y)); vec2 o=h2(i+g); vec2 r=g+o-f; float d=dot(r,r);
            if(d<d1){ d2=d1; d1=d; id=h(i+g); } else if(d<d2) d2=d; }
          return vec2(sqrt(d2)-sqrt(d1), id); }
        void main(){
          vec2 p = vW.xz;
          float edge = min(vUv.y, 1.0 - vUv.y);                 // 0 at the banks, 0.5 mid-river
          // meandering open-water channel in the middle
          float ch = 0.5 + (fbm(vec2(p.x * 0.18, 1.7)) - 0.5) * 0.28;
          float chW = 0.07 + 0.05 * fbm(vec2(p.x * 0.4, 5.1));
          float open = smoothstep(chW, chW * 0.45, abs(vUv.y - ch)) * smoothstep(0.35, 0.55, fbm(vec2(p.x * 0.3, 9.0)) + 0.15);
          // ice plates
          // two plate scales, domain-warped, and cracks that fade in and out so the pattern never repeats
          vec2 wp = p + vec2(fbm(p * 0.6) - 0.5, fbm(p * 0.6 + 7.3) - 0.5) * 1.4;
          vec2 v = vor(wp * vec2(1.05, 1.5) + vec2(2.0, 0.0));
          vec2 v2 = vor(wp * vec2(2.6, 3.2) + vec2(9.0, 4.0));
          float show = smoothstep(0.35, 0.65, fbm(p * 0.45 + v.y * 3.0));
          float crack = smoothstep(0.045, 0.0, v.x) * (0.35 + 0.65 * show) + smoothstep(0.03, 0.0, v2.x) * 0.35 * (1.0 - show);
          float plate = 0.9 + v.y * 0.1 + (fbm(p * 2.0) - 0.5) * 0.12;
          vec3 ice = mix(uIce * 0.82, uIce, fbm(p * 1.3)) * plate;
          ice = mix(ice, uDeep * 1.4, crack * 0.55);                        // cracks show the dark water below
          float bub = smoothstep(0.72, 0.8, fbm(p * 3.5 + 4.0)) * 0.18; ice += bub;  // trapped air
          ice = mix(ice, uWater, smoothstep(0.25, 0.5, edge) * 0.45);       // thinner, bluer ice toward the middle
          // slow open water
          float flow = uTime * 0.18;
          float r1 = fbm(p * vec2(0.8, 2.4) + vec2(flow, 0.0));
          vec3 water = mix(uDeep, uWater, r1 * 0.6);
          vec3 col = mix(ice, water, open);
          // frosted banks + snow lip
          float frost = smoothstep(0.09 + fbm(p * 2.2) * 0.06, 0.01, edge);
          col = mix(col, uFrost, frost);
          // simulated reflection: sky gradient + fresnel, soft glint on open water
          vec3 V = normalize(cameraPosition - vW);
          float fres = pow(1.0 - clamp(V.y, 0.0, 1.0), 3.0);
          col = mix(col, vec3(0.55, 0.68, 0.92), fres * 0.25 * (1.0 - frost));
          float gl = smoothstep(0.7, 0.86, fbm(p * vec2(1.0, 3.0) + vec2(uTime * 0.25, 0.0))) * open * 0.22;
          col += vec3(gl);
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  water.rotation.x = -Math.PI / 2;
  water.position.set(0, RIVER.waterY, (RIVER.z0 + RIVER.z1) / 2);
  water.receiveShadow = false;
  parent.add(water);

  // stone banks with rounded snowy curbs (both sides, full length)
  for (const side of [-1, 1]) {
    const z = side < 0 ? RIVER.z0 - 0.12 : RIVER.z1 + 0.12;
    for (let x = -RIVER.extent; x < RIVER.extent; x += 1.6) {
      b.add(rbox(1.58, 0.85, 0.36, 0.1), mat(x + 0.8, -0.37, z, 0, 0, 0), M.stone, { color: 0x9a9fb2, worldUV: 1.2, castShadow: false });
      // under a bridge end the flat curb hides the deck edge cleanly; elsewhere a soft drift
      const cx = x + 0.8, nearBridge = ARENA.bridges.some((br) => Math.abs(cx - (br.x - HALF_W)) < br.halfWidth + 1.0);
      if (nearBridge) b.add(rbox(1.62, 0.14, 0.5, 0.07, 2), mat(cx, 0.08, z + side * 0.06, 0, 0, 0), M.snow, { color: 0xf6f9ff, castShadow: false });
      else b.add(snowPillow(1.7, 0.2, 0.56, x * 1.7 + side), mat(cx, 0.09, z + side * 0.06, 0, 0, 0), M.snow, { color: 0xf6f9ff, castShadow: false });
    }
  }
  return { update: (t: number) => { uniforms.uTime.value = t; } };
}
