// The sky photo. A real sky is far brighter near the sun than an ordinary picture can hold, and the original
// file with that brightness is 5 MB. Here it is an ordinary picture for light up to TOP, plus a small patch
// with the true brightness round the sun, put back together on the graphics card.
import * as THREE from 'three';

const DIR = 'assets/textures/';
const W = 2048,
  H = 1024,
  TOP = 4;
const PATCH = { x: 1140, y: 156, w: 184, h: 124 }; // where the sun patch goes, counted from the top left
const SUN = { col: 1218, row: 239 }; // the brightest point
export const HORIZON = [0.4661, 0.5051, 0.6216]; // the average colour just above the horizon

// so the game's sunlight and shadows line up with the sun you see
export function sunDirection() {
  const phi = ((SUN.col + 0.5) / W - 0.5) * Math.PI * 2,
    theta = (0.5 - (SUN.row + 0.5) / H) * Math.PI;
  return new THREE.Vector3(Math.cos(theta) * Math.cos(phi), Math.sin(theta), Math.cos(theta) * Math.sin(phi));
}

export async function loadSky(renderer) {
  const [photo, bytes] = await Promise.all([
    new THREE.TextureLoader().loadAsync(`${DIR}kloofendal_sky.webp`),
    new THREE.FileLoader().setResponseType('arraybuffer').loadAsync(`${DIR}kloofendal_sky_sun.bin`),
  ]);
  photo.generateMipmaps = false;
  photo.minFilter = THREE.LinearFilter;
  const sun = new THREE.DataTexture(new Uint16Array(bytes), PATCH.w, PATCH.h, THREE.RGBAFormat, THREE.HalfFloatType);
  sun.needsUpdate = true;

  const target = new THREE.WebGLRenderTarget(W, H, {
    type: THREE.HalfFloatType,
    depthBuffer: false,
    generateMipmaps: false,
  });
  const material = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: { photo: { value: photo }, sun: { value: sun } },
    vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform sampler2D photo, sun;
      varying vec2 at;
      void main() {
        vec3 c = pow(texture2D(photo, at).rgb, vec3(2.2)) * ${TOP.toFixed(1)};
        ivec2 p = ivec2(gl_FragCoord.x, ${H}.0 - gl_FragCoord.y) - ivec2(${PATCH.x}, ${PATCH.y});
        if (p.x >= 0 && p.y >= 0 && p.x < ${PATCH.w} && p.y < ${PATCH.h}) c = texelFetch(sun, p, 0).rgb;
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  const before = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  renderer.render(quad, new THREE.Camera());
  renderer.setRenderTarget(before);
  for (const thing of [photo, sun, material, quad.geometry]) thing.dispose();

  target.texture.mapping = THREE.EquirectangularReflectionMapping;
  return target.texture;
}
