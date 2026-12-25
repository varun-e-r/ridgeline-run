// The finish of a car's paint: depth and a lacquer that shows at an angle, mud thrown up by the wheels, scratches
// down to the primer and bare metal where it has been knocked, and drops of rain on the lacquer.
import * as THREE from 'three';

export const rainOn = { value: 0 }; // 0..1, for every car at once

const NOISE = /* glsl */ `
  float rrH(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
  float rrN(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(rrH(i), rrH(i + vec3(1,0,0)), f.x), mix(rrH(i + vec3(0,1,0)), rrH(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(rrH(i + vec3(0,0,1)), rrH(i + vec3(1,0,1)), f.x), mix(rrH(i + vec3(0,1,1)), rrH(i + vec3(1,1,1)), f.x), f.y), f.z); }`;

// what is shared by all the painted parts of one car
export function newFinish(dims, axles) {
  return {
    dirt: { value: 0 },
    hurt: { value: 0 },
    cabin: { value: -99 }, // from the driver's seat: paint behind this point is the inside of the car, and is trim
    inv: { value: new THREE.Matrix4() },
    size: { value: new THREE.Vector4(dims.halfW, dims.top, axles[0], axles[1]) },
  };
}

const plain = new WeakMap(); // each finished material, and what it was before
export function giveFinish(m, fin) {
  const before = m.onBeforeCompile,
    key = m.customProgramCacheKey.call(m);
  plain.set(m, { before, key, fin });
  m.onBeforeCompile = function (shader, r) {
    before.call(this, shader, r);
    Object.assign(shader.uniforms, {
      uDirt: fin.dirt,
      uHurt: fin.hurt,
      uCabin: fin.cabin,
      uCarInv: fin.inv,
      uCarSize: fin.size,
      uRain: rainOn,
    });
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'uniform mat4 uCarInv; varying vec3 vRR;\nvoid main() {')
      .replace(
        '#include <project_vertex>',
        '#include <project_vertex>\n  vRR = (uCarInv * modelMatrix * vec4(transformed, 1.0)).xyz;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        'void main() {',
        `uniform float uDirt, uHurt, uCabin, uRain; uniform vec4 uCarSize; varying vec3 vRR;\n${NOISE}\nvoid main() {`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
  float mud = 0.0, bare = 0.0, trimmed = 0.0;
  if (vRR.z < uCabin && abs(vRR.x) < uCarSize.x * 0.86) {
    trimmed = 1.0;
    diffuseColor.rgb = vec3(0.03, 0.031, 0.034) * (0.8 + 0.4 * rrN(vRR * 260.0));
  } else {
    if (uHurt > 0.01) {
      // long scrapes, in patches that spread as the damage grows
      float where = rrN(vRR * vec3(2.2, 3.0, 1.7) + 4.0);
      float patch1 = smoothstep(0.86 - 0.55 * uHurt, 1.0 - 0.45 * uHurt, where);
      float line = max(smoothstep(0.7, 0.8, rrN(vec3(vRR.x * 4.0, vRR.y * 85.0, vRR.z * 2.4))),
                       smoothstep(0.76, 0.84, rrN(vec3(vRR.x * 6.0, vRR.y * 34.0 + vRR.z * 9.0, vRR.z * 5.0))));
      bare = line * patch1;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.42, 0.43) * (0.7 + 0.6 * where), bare * 0.9);
      diffuseColor.rgb *= 1.0 - 0.3 * patch1 * uHurt;
    }
    if (uDirt > 0.01) {
      float h = vRR.y / min(uCarSize.y, 1.5);
      float low = 1.0 - smoothstep(0.12, 0.72, h);
      float f = (vRR.z - uCarSize.z + 0.6) / 0.55, b = (vRR.z - uCarSize.w + 0.6) / 0.55;
      float thrown = (exp(-f * f) + exp(-b * b)) * (1.0 - smoothstep(0.35, 0.85, h));
      float n = rrN(vRR * 5.0) * 0.55 + rrN(vRR * 17.0) * 0.3 + rrN(vRR * 60.0) * 0.15;
      float much = uDirt * (0.18 + 0.75 * low + 0.6 * thrown);
      mud = clamp(smoothstep(0.42, 0.78, much + (n - 0.5) * 0.85) * 0.94 + uDirt * 0.2 * n, 0.0, 1.0);
      float dry = mix(1.0, 0.55, uRain);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.088, 0.064, 0.042) * (0.65 + 0.7 * n) * dry, mud);
    }
  }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
  roughnessFactor = mix(mix(mix(roughnessFactor, 0.38, bare), 0.95, mud), 0.9, trimmed);`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
  metalnessFactor = mix(metalnessFactor, 0.7, bare) * (1.0 - mud) * (1.0 - trimmed);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
  {
    // paint is deeper in colour where you see it at an angle
    float facing = clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0);
    float depth = mix(0.62, 1.12, smoothstep(0.05, 0.85, facing));
    diffuseColor.rgb *= mix(depth, 1.0, max(mud, trimmed));
  }`,
      )
      .replace(
        '#include <clearcoat_normal_fragment_maps>',
        `#include <clearcoat_normal_fragment_maps>
  #ifdef USE_CLEARCOAT
  if (uRain > 0.02 && trimmed < 0.5) {
    // drops: small bumps in the lacquer, only worth drawing close by
    float nearK = 1.0 - smoothstep(6.0, 16.0, length(vViewPosition));
    if (nearK > 0.0) {
      vec3 q = vRR * 62.0;
      float a = rrN(q), e = 0.35;
      vec3 bump = vec3(rrN(q + vec3(e, 0, 0)) - a, rrN(q + vec3(0, e, 0)) - a, rrN(q + vec3(0, 0, e)) - a) / e;
      float drop = smoothstep(0.55, 0.72, a) * nearK * uRain * (1.0 - mud);
      clearcoatNormal = normalize(clearcoatNormal - (viewMatrix * vec4(bump, 0.0)).xyz * drop * 0.5);
    }
  }
  #endif`,
      )
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
  #ifdef USE_CLEARCOAT
  material.clearcoat *= (1.0 - mud) * (1.0 - bare * 0.8) * (1.0 - trimmed);
  #endif`,
      );
  };
  m.customProgramCacheKey = () => `finish${key}`;
  m.needsUpdate = true;
}

// The paint has to know where on the car it is, whichever way the car stands: worked out as each part is drawn.
export function followCar(mesh, car, fin) {
  mesh.onBeforeRender = () => fin.inv.value.copy(car.matrixWorld).invert();
}

// A part that has come off keeps the mud and scratches it had. root: the car it was on.
export function looseFinish(mesh, from, root) {
  const was = plain.get(mesh.material);
  if (!was) return;
  const m = mesh.material.clone();
  m.envMap = mesh.material.envMap;
  m.onBeforeCompile = was.before;
  m.customProgramCacheKey = () => was.key;
  const fin = {
    ...was.fin,
    dirt: { value: was.fin.dirt.value },
    hurt: { value: was.fin.hurt.value },
    cabin: { value: -99 },
    inv: { value: new THREE.Matrix4() },
  };
  giveFinish(m, fin);
  const onCar = new THREE.Matrix4().copy(root.matrixWorld).invert().multiply(from.matrixWorld);
  mesh.material = m;
  mesh.userData.ownPaint = true;
  mesh.onBeforeRender = () => fin.inv.value.copy(mesh.matrixWorld).invert().premultiply(onCar);
}
