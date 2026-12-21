// Tyre smoke, dust and skid marks.
import * as THREE from 'three';

export function createEffects(scene) {
  // ---------- puffs of smoke and dust ----------
  const MAX = 600;
  const pos = new Float32Array(MAX * 3);
  const data = new Float32Array(MAX * 3); // size (m), alpha, tint (0 = white smoke, 1 = brown dust)
  const vel = new Float32Array(MAX * 3);
  const life = new Float32Array(MAX),
    span = new Float32Array(MAX),
    alpha0 = new Float32Array(MAX);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aData', new THREE.BufferAttribute(data, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uScale: { value: 600 }, uLight: { value: 1 } },
    vertexShader: `
      attribute vec3 aData; uniform float uScale; varying float vAlpha; varying float vTint;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = aData.x * uScale / max(0.1, -mv.z);
        vAlpha = aData.y; vTint = aData.z;
      }`,
    fragmentShader: `
      uniform float uLight; varying float vAlpha; varying float vTint;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.08, d) * vAlpha;
        if (a < 0.004) discard;
        vec3 col = mix(vec3(0.82, 0.83, 0.85), vec3(0.50, 0.42, 0.31), min(vTint, 1.0)) * uLight;
        if (vTint > 2.5) { // nitro flame, in the colour its driver chose
          vec3 n = vTint < 3.5 ? vec3(0.2, 0.7, 4.0) : vTint < 4.5 ? vec3(0.2, 3.4, 0.7) : vTint < 5.5 ? vec3(2.2, 0.4, 4.0) : vTint < 6.5 ? vec3(4.0, 0.35, 0.15) : vec3(4.0, 2.1, 0.2);
          col = mix(n, n * 0.4 + 2.4, smoothstep(0.3, 0.0, d));
        }
        else if (vTint > 1.5) col = mix(vec3(3.0, 0.9, 0.15), vec3(4.0, 3.0, 1.6), smoothstep(0.3, 0.0, d)); // exhaust flame
        gl_FragColor = vec4(col, a);
      }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 5;
  scene.add(points);
  let cursor = 0;

  function emit(x, y, z, vx, vy, vz, size, seconds, tint, alpha = 0.35) {
    const i = cursor;
    cursor = (cursor + 1) % MAX;
    pos[i * 3] = x;
    pos[i * 3 + 1] = y;
    pos[i * 3 + 2] = z;
    vel[i * 3] = vx;
    vel[i * 3 + 1] = vy;
    vel[i * 3 + 2] = vz;
    data[i * 3] = size;
    data[i * 3 + 1] = alpha;
    data[i * 3 + 2] = tint;
    life[i] = span[i] = seconds;
    alpha0[i] = alpha;
  }

  // ---------- skid marks: a ribbon of dark strips left on the road ----------
  const SEG = 900;
  const sPos = new Float32Array(SEG * 12),
    sCol = new Float32Array(SEG * 16);
  const sIdx = [];
  for (let i = 0; i < SEG; i++) sIdx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2);
  const sGeo = new THREE.BufferGeometry();
  sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
  sGeo.setAttribute('color', new THREE.BufferAttribute(sCol, 4));
  sGeo.setIndex(sIdx);
  const skids = new THREE.Mesh(
    sGeo,
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -6,
      polygonOffsetUnits: -6,
    }),
  );
  skids.frustumCulled = false;
  scene.add(skids);
  let sCursor = 0;
  const lastPt = [null, null];

  // Call each frame for each rear wheel. strength 0 ends the current mark.
  function skid(wheel, x, y, z, rx, rz, strength) {
    if (strength <= 0) {
      lastPt[wheel] = null;
      return;
    }
    const half = 0.11;
    const cur = {
      lx: x - rx * half,
      lz: z - rz * half,
      rx: x + rx * half,
      rz: z + rz * half,
      y: y + 0.035,
      a: strength,
    };
    const prev = lastPt[wheel];
    if (prev) {
      const dist = Math.hypot(x - (prev.lx + prev.rx) / 2, z - (prev.lz + prev.rz) / 2);
      if (dist < 0.25) return; // wait until the wheel has moved a little
      if (dist < 4) {
        const o = sCursor * 12,
          c = sCursor * 16;
        sPos.set([prev.lx, prev.y, prev.lz, prev.rx, prev.y, prev.rz, cur.lx, cur.y, cur.lz, cur.rx, cur.y, cur.rz], o);
        for (let k = 0; k < 4; k++) {
          sCol[c + k * 4] = sCol[c + k * 4 + 1] = sCol[c + k * 4 + 2] = 0.02;
          sCol[c + k * 4 + 3] = (k < 2 ? prev.a : cur.a) * 0.6;
        }
        sCursor = (sCursor + 1) % SEG;
        sGeo.attributes.position.needsUpdate = true;
        sGeo.attributes.color.needsUpdate = true;
      }
    }
    lastPt[wheel] = cur;
  }

  return {
    emit,
    skid,
    update(dt, viewportHeight, fovDeg, light = 1) {
      mat.uniforms.uScale.value = viewportHeight / (2 * Math.tan((fovDeg * Math.PI) / 360));
      mat.uniforms.uLight.value = light;
      for (let i = 0; i < MAX; i++) {
        if (life[i] <= 0) continue;
        life[i] -= dt;
        const k = Math.max(0, life[i] / span[i]);
        pos[i * 3] += vel[i * 3] * dt;
        pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
        pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        vel[i * 3] *= 1 - 1.5 * dt;
        vel[i * 3 + 2] *= 1 - 1.5 * dt;
        data[i * 3] += dt * 1.6; // puffs grow as they drift
        data[i * 3 + 1] = alpha0[i] * k * k; // and fade away
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.aData.needsUpdate = true;
    },
  };
}
