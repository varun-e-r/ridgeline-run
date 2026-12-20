// Finishing touches on the picture: glow round bright lights, a soft blur at the edges at speed,
// and slightly darker corners. Only used on the High quality setting.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const LensShader = {
  uniforms: { tDiffuse: { value: null }, uSpeed: { value: 0 }, uVignette: { value: 0.3 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uSpeed; uniform float uVignette; varying vec2 vUv;
    void main() {
      vec2 d = vUv - vec2(0.5, 0.56);
      float r2 = dot(d, d);
      // streak the picture outwards from the middle, more towards the edges and with speed
      float amount = uSpeed * smoothstep(0.03, 0.42, r2) * 0.07;
      vec3 c = vec3(0.0);
      for (int i = 0; i < 8; i++) c += texture2D(tDiffuse, vUv - d * amount * (float(i) / 7.0)).rgb;
      c /= 8.0;
      c *= 1.0 - uVignette * smoothstep(0.08, 0.6, r2);
      gl_FragColor = vec4(c, 1.0);
    }`,
};

export function createPost(renderer, scene, camera) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.22, 0.6, 1.4);
  composer.addPass(bloom);
  const lens = new ShaderPass(LensShader);
  composer.addPass(lens);
  composer.addPass(new OutputPass());
  return {
    bloom,
    setSize(w, h, pixelRatio) { composer.setPixelRatio(pixelRatio); composer.setSize(w, h); },
    // speed: 0..1 how much edge blur; glow: strength of the light bloom
    render(speed = 0, glow = 0.22) { lens.uniforms.uSpeed.value = speed; bloom.strength = glow; composer.render(); },
  };
}
