// The sky itself: the photo by day, coloured as a sunset in the evening and dimmed at night, with the sun where
// the light comes from. The same colours are baked, blurred, into the picture that lights and is mirrored by
// everything, so a wet road or a car door shows the sky that is really above it.
import * as THREE from 'three';

const SKY = /* glsl */ `
  uniform sampler2D uPhoto;
  uniform vec3 uSun, uNoon;   // where the sun is now, and where it is in the photo
  uniform float uBright, uDusk, uGlow, uTurn, uDisc;
  vec3 skyAt(vec3 d) {
    float cs = cos(uTurn), sn = sin(uTurn);
    vec3 q = vec3(cs * d.x + sn * d.z, d.y, cs * d.z - sn * d.x);
    vec3 c = texture2D(uPhoto, vec2(atan(q.z, q.x) * 0.15915494 + 0.5, asin(clamp(q.y, -1.0, 1.0)) * 0.31830989 + 0.5)).rgb;
    float away = 1.0 - uDusk;
    if (uDusk <= 0.0 && uDisc >= 1.0) return c * uBright;
    // the midday sun has gone from its place in the photo
    float noon = max(dot(q, uNoon), 0.0), gone = 1.0 - uDisc;
    c = mix(c, min(c, vec3(0.75)), gone);
    c *= 1.0 - gone * 0.55 * pow(noon, 14.0);
    float light = dot(c, vec3(0.3, 0.55, 0.15));
    float cloud = smoothstep(0.42, 0.86, min(c.r, min(c.g, c.b)) / (max(c.r, max(c.g, c.b)) + 0.001));
    float up = max(d.y, 0.0);
    float side = 0.5 + 0.5 * dot(normalize(d.xz + 1e-5), normalize(uSun.xz));
    float near = max(dot(d, uSun), 0.0);
    vec3 low = mix(vec3(0.50, 0.30, 0.38), vec3(1.55, 0.56, 0.17), pow(side, 2.5));
    vec3 mid = mix(vec3(0.27, 0.24, 0.40), vec3(0.88, 0.47, 0.32), pow(side, 2.0));
    vec3 top = vec3(0.10, 0.15, 0.32);
    vec3 e = mix(low, mid, smoothstep(0.0, 0.17, up));
    e = mix(e, top, smoothstep(0.1, 0.72, up));
    // clouds are lit from below: gold and pink towards the sun, slate blue away from it
    vec3 lit = mix(vec3(0.34, 0.26, 0.38), vec3(1.5, 0.62, 0.34), pow(side, 1.6)) * (0.12 + 1.25 * light * light);
    e = mix(e, lit, cloud * 0.72 * smoothstep(0.03, 0.16, up));
    e += vec3(1.5, 0.62, 0.2) * (0.4 * pow(near, 10.0) + 0.9 * pow(near, 90.0) + 1.6 * pow(near, 900.0)) * smoothstep(-0.12, 0.05, uSun.y);
    e += vec3(34.0, 17.0, 6.0) * pow(smoothstep(0.9988, 0.9998, near), 3.0) * smoothstep(-0.02, 0.02, uSun.y);
    return mix(c * uBright, e * uGlow, uDusk);
  }`;

export function createSkyDome(scene, renderer, photo, noon) {
  photo.wrapS = THREE.RepeatWrapping; // the drift of the clouds crosses the edge of the picture
  const uniforms = {
    uPhoto: { value: photo },
    uSun: { value: noon.clone() },
    uNoon: { value: noon.clone() },
    uBright: { value: 1 },
    uDusk: { value: 0 },
    uGlow: { value: 1 },
    uTurn: { value: 0 },
    uDisc: { value: 1 },
  };
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(10, 32, 20),
    new THREE.ShaderMaterial({
      uniforms,
      side: THREE.BackSide,
      depthTest: false,
      depthWrite: false,
      fog: false,
      // always round the eye, whichever camera is looking
      vertexShader:
        'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 vD;\n${SKY}
        void main() {
          gl_FragColor = vec4(skyAt(normalize(vD)), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  dome.name = 'sky';
  dome.frustumCulled = false;
  dome.renderOrder = -10;
  scene.add(dome);

  // ----- the picture everything is lit by
  const flat = new THREE.WebGLRenderTarget(1024, 512, {
    type: THREE.HalfFloatType,
    depthBuffer: false,
    generateMipmaps: false,
  });
  flat.texture.mapping = THREE.EquirectangularReflectionMapping;
  const bakeU = {
    ...uniforms,
    uTurn: { value: 0 },
    uGrey: { value: new THREE.Color() },
    uCover: { value: 0 },
    uGain: { value: 1 },
  };
  const quad = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms: bakeU,
      depthTest: false,
      depthWrite: false,
      vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `varying vec2 at;\nuniform vec3 uGrey; uniform float uCover, uGain;\n${SKY}
        void main() {
          float a = (at.x - 0.5) * 6.2831853, b = (at.y - 0.5) * 3.14159265;
          vec3 d = vec3(cos(b) * cos(a), sin(b), cos(b) * sin(a));
          vec3 c = skyAt(d) * uGain;
          vec3 lid = uGrey * (0.75 + 0.4 * max(d.y, 0.0)) * (d.y < 0.0 ? 0.5 : 1.0);
          gl_FragColor = vec4(min(mix(c, lid, uCover), vec3(60000.0)), 1.0);
        }`,
    }),
  );
  quad.frustumCulled = false;
  const eye = new THREE.Camera(),
    pmrem = new THREE.PMREMGenerator(renderer);
  let baked = null,
    last = '';
  function bake() {
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(flat);
    renderer.render(quad, eye);
    renderer.setRenderTarget(before);
    baked = pmrem.fromEquirectangular(flat.texture, baked);
  }
  bake();
  scene.environment = baked.texture;

  return {
    envMap: baked.texture,
    dome,
    // L: from lightAt(). dim: how bright the sky is under the clouds. cover: 0 clear .. 1 grey all over
    setLook(L, sun, dim, cover) {
      uniforms.uSun.value.copy(sun);
      uniforms.uBright.value = L.sky * dim;
      uniforms.uDusk.value = L.dusk;
      uniforms.uGlow.value = L.glow * dim;
      uniforms.uDisc.value = Math.max(0, 1 - (1 - L.height) * 6);
      // it takes the graphics card a moment, so only when there is something to see
      const key = [L.dusk, L.sky, L.height].map((v) => Math.round(v * 16)).join() + Math.round(cover * 5);
      if (key === last) return;
      last = key;
      bakeU.uCover.value = cover;
      bakeU.uGrey.value.setRGB(0.52, 0.56, 0.62);
      // kept near the brightness of day: how bright it really is, is set by environmentIntensity
      bakeU.uGain.value = 1 / Math.max(0.02, (L.sky * (1 - L.dusk) + L.glow * 0.75 * L.dusk) * dim);
      bake();
    },
    turn(a) {
      uniforms.uTurn.value = a;
    },
  };
}
