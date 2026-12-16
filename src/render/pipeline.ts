// One rendering pipeline for the battlefield, shared by the game and the diagnostic lab (lab.html?mode=diag),
// so lab comparisons reflect exactly what the game renders.
//
// Root-cause notes (rendering investigation, Dec 16):
//  - EffectComposer render targets default to samples = 0, so `antialias: true` on the renderer did nothing
//    whenever post-processing was on: every edge (snow caps, merlons, foliage) rendered aliased. The scene
//    pass now renders into a multisampled target (samples = msaa) when WebGL2 is available.
//  - A display-space colour grade (saturation x1.2, contrast x1.08, applied after tone mapping) pushed
//    character fabrics into over-saturation, crushed dark stone and foliage toward black, and clipped faces
//    and snow edges. It is removed from the default pipeline (kept as an opt-in for comparisons).
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

export interface PipelineOptions {
  /** MSAA samples for the scene pass (0 = off). */
  msaa: number;
  /** Subtle bloom on genuinely emissive things (lanterns, windows) only. */
  bloom: boolean;
  /** Legacy display-space grade (diagnostics only). */
  grade: boolean;
  /** gentle warm/cool world grade inside the output pass (default on; ?wgrade=0 to compare) */
  warmGrade?: boolean;
  exposure: number;
  /** 'neutral' keeps stylised albedo hues; 'aces' shifts reds to orange and crushes dark greens */
  tone: 'neutral' | 'aces';
}

export const DEFAULT_PIPELINE: PipelineOptions = { msaa: 4, bloom: true, grade: false, warmGrade: true, exposure: 1.0, tone: 'neutral' };

/** Legacy grade kept only so the lab can show its effect side by side. */
const GradeShader = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
    void main(){ vec3 c = texture2D(tDiffuse, vUv).rgb; float l = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(vec3(l), c, 1.2);
      c = (c - 0.5) * 1.08 + 0.5;
      c += vec3(0.035, 0.018, -0.02) * smoothstep(0.55, 1.0, l);
      c += vec3(-0.02, 0.012, 0.03) * (1.0 - smoothstep(0.0, 0.45, l));
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0); }`,
};

export function configureRenderer(r: THREE.WebGLRenderer, o: { pixelRatio: number; shadows: boolean; exposure: number; tone?: 'neutral' | 'aces' }) {
  r.setPixelRatio(o.pixelRatio);
  r.shadowMap.enabled = o.shadows;
  r.shadowMap.type = THREE.PCFShadowMap; // PCF honours shadow.radius (PCFSoft ignores it): soft, tunable penumbra
  r.toneMapping = o.tone === 'aces' ? THREE.ACESFilmicToneMapping : THREE.NeutralToneMapping;
  r.toneMappingExposure = o.exposure;
  r.outputColorSpace = THREE.SRGBColorSpace;
}

export function buildComposer(r: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, o: PipelineOptions) {
  const size = r.getDrawingBufferSize(new THREE.Vector2());
  const rt = new THREE.WebGLRenderTarget(Math.max(1, size.x), Math.max(1, size.y), { type: THREE.HalfFloatType, samples: r.capabilities.isWebGL2 ? o.msaa : 0 });
  const c = new EffectComposer(r, rt);
  c.addPass(new RenderPass(scene, camera));
  let bloom: UnrealBloomPass | null = null;
  if (o.bloom) {
    // the scene target is linear HDR: lit snow reaches ~2.0, so the threshold sits above it and only
    // lantern/window emissives (intensity >= 3) bloom — no veil over the snow
    bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.25, 0.3, 1.8);
    c.addPass(bloom);
  }
  const out = new OutputPass();
  if (o.warmGrade) {
    // gentle world grade folded into the output pass (no extra full-screen pass): warm highlights, cool shadows,
    // +8% saturation, +3% contrast — pulls the cool world toward the warm UI (creative-director review #1, item 9)
    const m = out.material as THREE.ShaderMaterial;
    m.fragmentShader = m.fragmentShader.replace(/(#ifdef SRGB_TRANSFER[\s\S]*?#endif)/, `$1
      { vec3 c = gl_FragColor.rgb; float l = dot(c, vec3(0.299, 0.587, 0.114));
        c = mix(vec3(l), c, 1.08);
        c = (c - 0.5) * 1.03 + 0.5;
        c += vec3(0.028, 0.014, -0.014) * smoothstep(0.5, 1.0, l);
        c += vec3(-0.012, 0.004, 0.02) * (1.0 - smoothstep(0.0, 0.4, l));
        gl_FragColor.rgb = clamp(c, 0.0, 1.0); }`);
    m.needsUpdate = true;
  }
  c.addPass(out);
  if (o.grade) c.addPass(new ShaderPass(GradeShader));
  else {
    // Single HDR target (validated: identical pixels). Scene -> bloom (in place) -> output (to screen) never needs the
    // composer's second full-size MSAA HalfFloat buffer; keep the read buffer fixed and replace the idle one with a
    // 1x1 placeholder (~41 MB of GPU memory at 1.5x on a large phone).
    out.needsSwap = false;
    // EffectComposer renders the scene into readBuffer (= renderTarget2) and only writes to writeBuffer on swaps.
    const cc = c as unknown as { renderTarget1: THREE.WebGLRenderTarget; renderTarget2: THREE.WebGLRenderTarget; writeBuffer: THREE.WebGLRenderTarget; readBuffer: THREE.WebGLRenderTarget };
    cc.renderTarget2.dispose(); // its clone of rt was never allocated on the GPU yet; drop it and read from rt itself
    const dummy = new THREE.WebGLRenderTarget(1, 1);
    dummy.setSize = () => dummy; // composer.setSize() must not grow it
    cc.renderTarget2 = rt; cc.readBuffer = rt;
    cc.renderTarget1 = dummy; cc.writeBuffer = dummy;
  }
  return { composer: c, bloom };
}
