// Air you can see. Every material in the game already fades into the fog; this makes that fog warmer and brighter
// towards the sun, and adds a thin veil that grows with distance, so far hills look far away.
// It changes three.js's own fog code, so it must be loaded before the first material is drawn.
import * as THREE from 'three';

// Plain objects on purpose: three.js copies colours and vectors for each material, but shares these with all.
const dir = { x: 0, y: 1, z: 0 },
  tint = { x: 0, y: 0, z: 0 };
const air = { x: 0, y: 0 };
const C = THREE.ShaderChunk;
C.fog_pars_vertex = '#ifdef USE_FOG\n  varying vec3 vFogPos;\n#endif\n';
C.fog_vertex = '#ifdef USE_FOG\n  vFogPos = mvPosition.xyz;\n#endif\n';
C.fog_pars_fragment = `#ifdef USE_FOG
  uniform vec3 fogColor;
  varying vec3 vFogPos;
  uniform float fogNear, fogFar;
  uniform vec3 hazeDir, hazeTint;
  uniform vec2 hazeAir;
#endif\n`;
C.fog_fragment = `#ifdef USE_FOG
  float fogDepth = length(vFogPos);
  float fogFactor = 1.0 - (1.0 - smoothstep(fogNear, fogFar, fogDepth)) * exp(-max(0.0, fogDepth - 25.0) * hazeAir.x);
  float hazeTo = max(0.0, dot(vFogPos / max(fogDepth, 0.001), (viewMatrix * vec4(hazeDir, 0.0)).xyz));
  vec3 hazeCol = 1.0 + hazeTint * hazeTo * hazeTo * hazeTo;
  #ifdef TONE_MAPPING
    hazeCol = pow(hazeCol, vec3(0.4545)); // this picture is already in screen colours
  #endif
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * hazeCol, fogFactor);
#endif\n`;
for (const lib of Object.values(THREE.ShaderLib))
  if (lib.uniforms?.fogColor) {
    lib.uniforms.hazeDir = { value: dir };
    lib.uniforms.hazeTint = { value: tint };
    lib.uniforms.hazeAir = { value: air };
  }

// sun: the direction to it. rgb: how much more of each colour there is that way. thick: share lost per metre
export function setHaze(sun, [r, g, b], thick) {
  Object.assign(dir, { x: sun.x, y: sun.y, z: sun.z });
  Object.assign(tint, { x: r, y: g, z: b });
  air.x = thick;
}
