// What falls from the sky: rain, snow and lightning. Drops and flakes hang in the world, not on the
// camera, so you drive through them; their places are worked out on the graphics card.
import * as THREE from 'three';

const wrap = (v, b) => v - Math.floor(v / b) * b;

export function createRain(scene) {
  const COUNT = 3200,
    BOX = new THREE.Vector3(34, 18, 34),
    FALL = 13;
  const seed = new Float32Array(COUNT * 6),
    end = new Float32Array(COUNT * 2);
  for (let i = 0; i < COUNT; i++) {
    const a = [Math.random(), Math.random(), Math.random()];
    seed.set(a, i * 6);
    seed.set(a, i * 6 + 3);
    end[i * 2 + 1] = 1;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(seed, 3));
  geo.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
  const u = {
    uCam: { value: new THREE.Vector3() },
    uOff: { value: new THREE.Vector3() },
    uBox: { value: BOX },
    uStreak: { value: new THREE.Vector3() },
    uAmount: { value: 0 },
    uLight: { value: 1 },
  };
  const lines = new THREE.LineSegments(
    geo,
    new THREE.ShaderMaterial({
      uniforms: u,
      transparent: true,
      depthWrite: false,
      vertexShader: `uniform vec3 uCam, uOff, uBox, uStreak; attribute float aEnd; varying float vA;
      void main() {
        vec3 r = mod(position * uBox - uOff, uBox) - uBox * 0.5;
        float d = length(r.xz);
        vA = (1.0 - aEnd * 0.8) * smoothstep(0.6, 2.2, d) * (1.0 - smoothstep(11.0, 16.5, d));
        gl_Position = projectionMatrix * viewMatrix * vec4(uCam + r + uStreak * aEnd, 1.0);
      }`,
      fragmentShader:
        'uniform float uAmount, uLight; varying float vA; void main() { gl_FragColor = vec4(vec3(0.80, 0.86, 0.93) * uLight, vA * uAmount * 0.42); }',
    }),
  );
  lines.frustumCulled = false;
  lines.visible = false;
  lines.renderOrder = 6;
  scene.add(lines);
  const move = new THREE.Vector3();
  return {
    // amount 0..1, light 0..1
    set(amount, light = 1) {
      lines.visible = amount > 0.04;
      u.uAmount.value = Math.min(1, 0.25 + amount * 0.75);
      u.uLight.value = light;
      geo.setDrawRange(0, 2 * Math.round(COUNT * Math.min(1, amount)));
    },
    // carX/carZ speed: the faster you go, the more the rain slants towards you
    update(dt, camera, vx = 0, vz = 0) {
      if (!lines.visible) return;
      move.y += FALL * dt;
      move.x -= 1.1 * dt;
      const c = camera.position;
      u.uCam.value.copy(c);
      u.uOff.value.set(wrap(c.x + move.x, BOX.x), wrap(c.y + move.y, BOX.y), wrap(c.z, BOX.z));
      u.uStreak.value.set(vx * 0.024 - 0.03, FALL * 0.05, vz * 0.024);
    },
  };
}

export function createSnow(scene) {
  const COUNT = 5200,
    BOX = new THREE.Vector3(36, 16, 36);
  const seed = new Float32Array(COUNT * 3);
  for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(seed, 3));
  const u = {
    uCam: { value: new THREE.Vector3() },
    uOff: { value: new THREE.Vector3() },
    uBox: { value: BOX },
    uTime: { value: 0 },
    uScale: { value: 600 },
    uLight: { value: 1 },
  };
  const flakes = new THREE.Points(
    geo,
    new THREE.ShaderMaterial({
      uniforms: u,
      transparent: true,
      depthWrite: false,
      vertexShader: `uniform vec3 uCam, uOff, uBox; uniform float uTime, uScale; varying float vA;
      void main() {
        vec3 p = position * uBox;
        p.x += sin(uTime * 0.9 + position.y * 40.0) * 0.5; p.z += cos(uTime * 0.7 + position.x * 50.0) * 0.5;
        vec3 r = mod(p - uOff, uBox) - uBox * 0.5;
        float d = length(r);
        vA = smoothstep(0.5, 1.8, d) * (1.0 - smoothstep(11.0, 17.5, d));
        vec4 mv = viewMatrix * vec4(uCam + r, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(uScale * (0.03 + 0.03 * fract(position.z * 91.0)) / max(0.3, -mv.z), 1.0, 14.0);
      }`,
      fragmentShader:
        'uniform float uLight; varying float vA; void main() { float a = smoothstep(0.5, 0.15, length(gl_PointCoord - 0.5)) * vA; if (a < 0.02) discard; gl_FragColor = vec4(vec3(0.95, 0.97, 1.0) * uLight, a * 0.9); }',
    }),
  );
  flakes.frustumCulled = false;
  flakes.visible = false;
  flakes.renderOrder = 6;
  scene.add(flakes);
  let t = 0;
  return {
    set(on, light = 1) {
      flakes.visible = on;
      u.uLight.value = light;
    },
    update(dt, camera, height) {
      if (!flakes.visible) return;
      t += dt;
      const c = camera.position;
      u.uCam.value.copy(c);
      u.uTime.value = t;
      u.uOff.value.set(wrap(c.x - t * 0.8, BOX.x), wrap(c.y + t * 1.5, BOX.y), wrap(c.z - t * 0.3, BOX.z));
      u.uScale.value = height / (2 * Math.tan((camera.fov * Math.PI) / 360));
    },
  };
}

// Lightning: a forked bolt far off, the whole scene lit for a moment, and thunder after as long as the
// sound takes to arrive. flash(k) lights the scene; thunder(distance) plays the sound.
export function createStorm(scene, flash, thunder) {
  const MAX = 220,
    pos = new Float32Array(MAX * 12),
    idx = [];
  for (let i = 0; i < MAX; i++) idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(idx);
  const bolt = new THREE.Mesh(
    geo,
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(4, 4.4, 6),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    }),
  );
  bolt.frustumCulled = false;
  bolt.visible = false;
  scene.add(bolt);
  // some people are hurt by flashing pictures: if their computer is set to show less movement, one soft glow only
  const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  let wait = 9,
    t = -1,
    rolls = [],
    was = 0;
  function fork(x, y, z, ax, az, w, depth, n) {
    while (y > 0 && n.i < MAX) {
      const len = 22 + Math.random() * 26,
        side = (Math.random() - 0.5) * 46 * (depth ? 1.3 : 1);
      const nx = x + ax * side,
        nz = z + az * side,
        ny = y - len;
      const o = n.i++ * 12,
        W = w * 0.5;
      pos.set(
        [
          x - ax * W,
          y,
          z - az * W,
          x + ax * W,
          y,
          z + az * W,
          nx - ax * W,
          ny,
          nz - az * W,
          nx + ax * W,
          ny,
          nz + az * W,
        ],
        o,
      );
      if (depth < 2 && Math.random() < 0.22) fork(nx, ny, nz, ax, az, w * 0.5, depth + 1, n);
      if (depth && Math.random() < 0.18) return;
      x = nx;
      y = ny;
      z = nz;
    }
  }
  function strike(camera, dist = 450 + Math.random() * 1100) {
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    const a = Math.atan2(dir.x, dir.z) + (Math.random() - 0.5) * 1.5,
      x = camera.position.x + Math.sin(a) * dist,
      z = camera.position.z + Math.cos(a) * dist;
    const n = { i: 0 };
    fork(x, 420, z, Math.cos(a), -Math.sin(a), 1.2 + dist * 0.0032, 0, n);
    geo.setDrawRange(0, n.i * 6);
    geo.attributes.position.needsUpdate = true;
    t = 0;
    rolls.push({ in: dist / 340, dist });
  }
  return {
    strike,
    reset() {
      wait = 6 + Math.random() * 10;
      t = -1;
      rolls = [];
      bolt.visible = false;
      if (was) {
        was = 0;
        flash(0);
      }
    },
    update(dt, rain, camera) {
      if (rain > 0.6) {
        wait -= dt;
        if (wait < 0) {
          wait = 11 + Math.random() * 26;
          strike(camera);
        }
      }
      for (const r of rolls) {
        r.in -= dt;
        if (r.in <= 0 && !r.done) {
          r.done = true;
          thunder(r.dist);
        }
      }
      rolls = rolls.filter((r) => !r.done);
      if (t < 0) return;
      t += dt;
      const soft = calm?.matches;
      const k = soft
        ? 0.25 * Math.sin(Math.min(1, t / 0.9) * Math.PI)
        : t < 0.09
          ? 1
          : t < 0.16
            ? 0.15
            : t < 0.26
              ? 0.75
              : Math.max(0, 0.75 - (t - 0.26) * 2.2);
      bolt.visible = k > 0.1;
      bolt.material.opacity = soft ? 0.4 : Math.min(1, k * 1.2);
      flash(k);
      was = k;
      if (t > 1) {
        t = -1;
        bolt.visible = false;
        was = 0;
        flash(0);
      }
    },
  };
}
