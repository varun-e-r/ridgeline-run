// Festival days on the Indian routes.
//   Diwali: little oil lamps along the roadside and fireworks over the town at night.
//   Onam:   pookalam, the round flower carpets laid out in front of houses.
//   Holi:   colour powder splashed over the road, and clouds of it thrown in the air.
//   Pooram: a temple procession of decorated elephants walking along the road (see makeParade).
import * as THREE from 'three';
import { ROAD_HALF, WATER_Y } from '../track/track.js';
import { ROAD_LIFT } from '../vehicles/car.js';

export const FESTIVALS = ['None', 'Diwali', 'Onam', 'Holi', 'Pooram'];

function rng(seed) {
  let s = seed >>> 0;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
}

// a point beside the road at sample i, `off` metres out (negative: the other side)
function beside(track, info, i, off) {
  const x = track.px[i] - info.fz[i] * off,
    z = track.pz[i] + info.fx[i] * off;
  return [x, track.groundHeight(x, z, i), z];
}

function pookalamTex(k) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d'),
    R = rng(k * 7 + 3);
  const cols = ['#f7d21c', '#ff8a12', '#e8331f', '#f4f1ea', '#8a2be2', '#2e9a3a', '#ff5fa2', '#b3122a'];
  g.translate(128, 128);
  const rings = 6 + Math.floor(R() * 3);
  for (let r = rings; r > 0; r--) {
    const rad = (r / rings) * 124,
      col = cols[Math.floor(R() * cols.length)],
      petals = 8 + 4 * Math.floor(R() * 4);
    g.fillStyle = col;
    g.beginPath();
    g.arc(0, 0, rad, 0, Math.PI * 2);
    g.fill();
    if (r > 1 && R() < 0.75) {
      // petals of another colour round the ring
      g.fillStyle = cols[Math.floor(R() * cols.length)];
      for (let p = 0; p < petals; p++) {
        g.save();
        g.rotate((p / petals) * Math.PI * 2);
        g.beginPath();
        g.ellipse(0, rad * 0.86, rad * 0.09 + 3, (rad / rings) * 0.9 + 4, 0, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
    }
  }
  g.globalAlpha = 0.25;
  for (let n = 0; n < 900; n++) {
    g.fillStyle = cols[Math.floor(R() * cols.length)];
    const a = R() * Math.PI * 2,
      d = Math.sqrt(R()) * 122;
    g.fillRect(Math.cos(a) * d, Math.sin(a) * d, 2, 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function blotTex(col) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d'),
    R = rng(col.charCodeAt(1) * 13 + col.charCodeAt(3));
  for (let k = 0; k < 26; k++) {
    const a = R() * Math.PI * 2,
      d = k < 4 ? R() * 12 : 14 + R() * 40,
      x = 64 + Math.cos(a) * d,
      y = 64 + Math.sin(a) * d,
      r = k < 4 ? 22 + R() * 10 : 3 + R() * 9;
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, col);
    grd.addColorStop(0.6, col + 'dd');
    grd.addColorStop(1, col + '00');
    g.fillStyle = grd;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 0.9;
  g.fillStyle = col;
  for (let k = 0; k < 400; k++) {
    const a = R() * Math.PI * 2,
      d = R() * 58;
    g.fillRect(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 1.5, 1.5);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
let dotTex = null;
function dot() {
  if (dotTex) return dotTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d'),
    grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.35, 'rgba(255,255,255,0.8)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  dotTex = new THREE.CanvasTexture(c);
  return dotTex;
}

// bursts of particles: fireworks (glowing, falling) or colour powder (soft, drifting)
function makeBursts(scene, count, size, glow) {
  const list = [];
  for (let b = 0; b < count; b++) {
    const n = glow ? 170 : 220,
      pos = new Float32Array(n * 3),
      vel = new Float32Array(n * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      size,
      map: dot(),
      transparent: true,
      depthWrite: false,
      blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending,
      opacity: 0,
      color: '#ffffff',
      toneMapped: !glow,
      fog: !glow,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    pts.visible = false;
    scene.add(pts);
    list.push({ pts, pos, vel, n, glow, age: 99, life: 1 });
  }
  return list;
}
function fire(B, x, y, z, speed, col, life, up = 0) {
  B.age = 0;
  B.life = life;
  B.pts.visible = true;
  B.pts.material.color.set(col);
  B.pts.material.opacity = 1;
  for (let k = 0; k < B.n; k++) {
    const u = Math.random() * 2 - 1,
      a = Math.random() * Math.PI * 2,
      r = Math.sqrt(1 - u * u),
      s = speed * (0.75 + Math.random() * 0.25);
    const j = B.glow ? 0 : 0.35;
    B.pos[k * 3] = x + (Math.random() - 0.5) * j;
    B.pos[k * 3 + 1] = y + (Math.random() - 0.5) * j;
    B.pos[k * 3 + 2] = z + (Math.random() - 0.5) * j;
    B.vel[k * 3] = Math.cos(a) * r * s;
    B.vel[k * 3 + 1] = u * s + up;
    B.vel[k * 3 + 2] = Math.sin(a) * r * s;
  }
  B.pts.geometry.attributes.position.needsUpdate = true;
}
function moveBurst(B, dt, gravity, drag) {
  if (B.age >= B.life) {
    B.pts.visible = false;
    return;
  }
  B.age += dt;
  const k = Math.exp(-drag * dt);
  for (let j = 0; j < B.n; j++) {
    B.vel[j * 3] *= k;
    B.vel[j * 3 + 1] = B.vel[j * 3 + 1] * k - gravity * dt;
    B.vel[j * 3 + 2] *= k;
    B.pos[j * 3] += B.vel[j * 3] * dt;
    B.pos[j * 3 + 1] += B.vel[j * 3 + 1] * dt;
    B.pos[j * 3 + 2] += B.vel[j * 3 + 2] * dt;
  }
  B.pts.geometry.attributes.position.needsUpdate = true;
  B.pts.material.opacity = Math.max(0, 1 - (B.age / B.life) ** 2);
}

export function buildFestival(kind, scene, track, info, colliders) {
  const group = new THREE.Group(),
    R = rng(track.N * 31 + kind);
  const api = { group, kind, update() {}, setNight() {}, dispose() {} };
  const { N, spacing: ds } = track;
  const off = (i) => track.off?.(i);
  let night = 0;
  const bursts = [];
  if (kind === 1) {
    // Diwali: rows of little clay lamps by the houses and walls, every few metres, in clusters
    const lamps = [];
    for (let i = 0; i < N; i += Math.round(45 / ds)) {
      if (R() < 0.3 || off(i)) continue;
      for (const side of [-1, 1]) {
        if (R() < 0.3) continue;
        for (let k = 0; k < 30 / ds; k += 2.2 / ds) {
          const j = Math.floor(i + k) % N,
            [x, y, z] = beside(track, info, j, side * (ROAD_HALF + 1.4 + R() * 0.3));
          if (y < WATER_Y + 0.6 || off(j) || Math.abs(y - track.py[j]) > 1.2) continue;
          lamps.push([x, y, z]);
        }
      }
    }
    if (lamps.length) {
      const clay = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(0.09, 0.05, 0.06, 8),
        new THREE.MeshStandardMaterial({ color: '#9a4a24', roughness: 0.9 }),
        lamps.length,
      );
      const flameM = new THREE.MeshBasicMaterial({ color: '#ffb240', toneMapped: false });
      const flame = new THREE.InstancedMesh(
        new THREE.SphereGeometry(0.035, 6, 5).scale(1, 1.8, 1),
        flameM,
        lamps.length,
      );
      const T = new THREE.Matrix4();
      lamps.forEach(([x, y, z], k) => {
        clay.setMatrixAt(k, T.makeTranslation(x, y + 0.03, z));
        flame.setMatrixAt(k, T.makeTranslation(x, y + 0.12, z));
      });
      const glowPos = new Float32Array(lamps.length * 3);
      lamps.forEach(([x, y, z], k) => glowPos.set([x, y + 0.14, z], k * 3));
      const gg = new THREE.BufferGeometry();
      gg.setAttribute('position', new THREE.BufferAttribute(glowPos, 3));
      const glowM = new THREE.PointsMaterial({
        size: 0.7,
        map: dot(),
        color: '#ff9a2a',
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        opacity: 0,
        toneMapped: false,
      });
      const glow = new THREE.Points(gg, glowM);
      group.add(clay, flame, glow);
      api.setNight = (n) => {
        night = n;
        flameM.color.set('#ffb240').multiplyScalar(0.6 + n * 3);
        glowM.opacity = 0.15 + n * 0.85;
      };
    }
    bursts.push(...makeBursts(scene, 7, 1.4, true));
    api.lamps = lamps.length;
  } else if (kind === 2) {
    // Onam: flower carpets in front of houses, and on the pavement in town
    const mats = Array.from(
      { length: 6 },
      (_, k) =>
        new THREE.MeshStandardMaterial({
          map: pookalamTex(k),
          roughness: 0.95,
          polygonOffset: true,
          polygonOffsetFactor: -1,
        }),
    );
    let n = 0;
    for (let i = 0; i < N; i += Math.round(32 / ds)) {
      if (R() < 0.25 || off(i)) continue;
      const side = R() < 0.5 ? -1 : 1,
        d = 2.4 + R() * 1.4,
        [x, y, z] = beside(track, info, i, side * (ROAD_HALF + 1.6 + d / 2 + R() * 0.8));
      if (y < WATER_Y + 0.6 || Math.abs(y - track.py[i]) > 1.2) continue;
      const m = new THREE.Mesh(new THREE.CircleGeometry(d / 2, 40).rotateX(-Math.PI / 2), mats[n % 6]);
      m.position.set(x, y + 0.05, z);
      m.rotation.y = R() * 6;
      m.receiveShadow = true;
      group.add(m);
      n++;
    }
    api.carpets = n;
  } else if (kind === 3) {
    // Holi: colour splashed over the road and the verges
    const cols = ['#ff2f8f', '#2fd05a', '#ffd21f', '#2f7cff', '#b03cff', '#ff7a1a'];
    const mats = cols.map(
      (c) =>
        new THREE.MeshBasicMaterial({
          map: blotTex(c),
          transparent: true,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -3,
          opacity: 0.85,
        }),
    );
    let n = 0;
    for (let i = 0; i < N; i += Math.round(11 / ds)) {
      if (R() < 0.3 || off(i)) continue;
      const lat = (R() * 2 - 1) * (ROAD_HALF + 2.5),
        [x, , z] = beside(track, info, i, lat);
      const y = Math.abs(lat) < ROAD_HALF + 0.3 ? track.py[i] + ROAD_LIFT + 0.01 : track.groundHeight(x, z, i);
      const s = 2 + R() * 3,
        m = new THREE.Mesh(
          new THREE.PlaneGeometry(s, s * (0.6 + R() * 0.8)).rotateX(-Math.PI / 2),
          mats[n % mats.length],
        );
      m.position.set(x, y + 0.035, z);
      m.rotation.y = R() * 6;
      m.renderOrder = 2;
      group.add(m);
      n++;
    }
    bursts.push(...makeBursts(scene, 6, 0.55, false));
    api.blots = n;
  }

  let wait = 1;
  const P = new THREE.Vector3();
  // camPos: where the camera is; fx, fz: which way the car faces
  api.update = (dt, s) => {
    wait -= dt;
    if (kind === 1) {
      for (const B of bursts) moveBurst(B, dt, 4.5, 0.9);
      // fireworks over the town ahead: often at night, rarely in daylight
      if (wait < 0) {
        wait = night > 0.3 ? 0.5 + Math.random() * 1.6 : 6 + Math.random() * 8;
        const B = bursts.find((b) => b.age >= b.life);
        if (B && s) {
          const a = s.yaw + (Math.random() - 0.5) * 1.6,
            d = 110 + Math.random() * 220;
          P.set(s.x + Math.sin(a) * d, 0, s.z + Math.cos(a) * d);
          P.y = track.groundHeight(P.x, P.z) + 55 + Math.random() * 60;
          fire(
            B,
            P.x,
            P.y,
            P.z,
            16 + Math.random() * 10,
            ['#ff4a3a', '#ffd24a', '#5aff7a', '#4ab0ff', '#ff6af0', '#ffffff'][Math.floor(Math.random() * 6)],
            2.4,
          );
          api.boom = Math.max(0.1, 1 - d / 380);
        }
      }
    } else if (kind === 3) {
      for (const B of bursts) moveBurst(B, dt, -0.15, 1.8);
      // someone at the roadside throws a handful of colour
      if (wait < 0 && s) {
        wait = 1.2 + Math.random() * 2.5;
        const B = bursts.find((b) => b.age >= b.life);
        if (B) {
          const n = {};
          track.nearest(s.x, s.z, s.idx ?? -1, n);
          const i = (n.i + Math.round((25 + Math.random() * 40) / ds) * (s.speed < 0 ? -1 : 1) + N) % N,
            side = Math.random() < 0.5 ? -1 : 1;
          const [x, y, z] = beside(track, info, i, side * (ROAD_HALF + 1.5));
          fire(
            B,
            x,
            y + 1.6,
            z,
            4.5,
            ['#ff2f8f', '#2fd05a', '#ffd21f', '#2f7cff', '#b03cff', '#ff7a1a'][Math.floor(Math.random() * 6)],
            3.2,
            1.2,
          );
        }
      }
    }
  };
  api.dispose = () => {
    for (const B of bursts) {
      scene.remove(B.pts);
      B.pts.geometry.dispose();
      B.pts.material.dispose();
    }
    group.traverse((o) => {
      if (o.isMesh) {
        o.geometry.dispose();
        for (const m of [].concat(o.material)) {
          m.map?.dispose();
          m.dispose();
        }
      }
    });
  };
  return api;
}

// ---------- Pooram: elephants in procession, each in a golden face-cloth with a parasol held high ----------
const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.7, ...o });
function elephant(k) {
  const g = new THREE.Group(),
    skin = std({ color: '#4a4542', roughness: 0.95 }),
    gold = std({ color: '#d4a12a', metalness: 0.75, roughness: 0.3 });
  const add = (geo, m, p = g) => {
    const o = new THREE.Mesh(geo, m);
    o.castShadow = true;
    p.add(o);
    return o;
  };
  add(new THREE.SphereGeometry(1, 16, 12).scale(1.15, 1.05, 1.6).translate(0, 2.45, 0), skin);
  const head = new THREE.Group();
  head.position.set(0, 2.9, 1.55);
  g.add(head);
  add(new THREE.SphereGeometry(0.75, 14, 10).scale(1, 1.05, 0.95), skin, head);
  for (const s of [-1, 1])
    add(new THREE.SphereGeometry(0.7, 10, 8).scale(0.15, 1, 0.85).translate(s * 0.72, -0.05, -0.25), skin, head); // ears
  // the trunk, in a gentle curve
  const trunk = new THREE.Group();
  trunk.position.set(0, -0.35, 0.6);
  head.add(trunk);
  let p = trunk;
  const segs = [];
  for (let j = 0; j < 6; j++) {
    const s = new THREE.Group();
    s.position.y = j ? -0.32 : 0;
    p.add(s);
    add(new THREE.CylinderGeometry(0.2 - j * 0.022, 0.22 - j * 0.022, 0.34, 8).translate(0, -0.17, 0), skin, s);
    s.rotation.x = 0.12;
    segs.push(s);
    p = s;
  }
  for (const s of [-1, 1])
    add(
      new THREE.ConeGeometry(0.07, 0.55, 6).rotateX(Math.PI * 0.62).translate(s * 0.28, -0.45, 0.55),
      std({ color: '#efe7d2' }),
      head,
    ); // tusks
  // the nettipattam: a golden cloth down the forehead and trunk
  const np = new THREE.Shape();
  np.moveTo(-0.5, 0.5);
  np.lineTo(0.5, 0.5);
  np.lineTo(0.38, -0.6);
  np.lineTo(0, -1.25);
  np.lineTo(-0.38, -0.6);
  np.closePath();
  add(new THREE.ShapeGeometry(np).translate(0, 0.1, 0.78), gold, head);
  // a bright cloth over the back, and the men sitting on top with the parasol
  add(
    new THREE.BoxGeometry(2.0, 0.08, 2.0).translate(0, 3.42, -0.1),
    std({ color: ['#b3122a', '#1f4fa0', '#2e7d32'][k % 3] }),
  );
  const umb = ['#e8331f', '#f7d21c', '#2e9a3a', '#8a2be2', '#ff5fa2', '#1f6fd0'][k % 6];
  for (const [z, tall] of [
    [0.6, true],
    [-0.4, false],
  ]) {
    const man = new THREE.Group();
    man.position.set(0, 3.45, z);
    g.add(man);
    add(new THREE.BoxGeometry(0.34, 0.5, 0.22).translate(0, 0.25, 0), std({ color: '#f4f1ea' }), man);
    add(new THREE.SphereGeometry(0.11, 8, 6).translate(0, 0.62, 0), std({ color: '#6b4a34' }), man);
    if (tall) {
      add(new THREE.CylinderGeometry(0.025, 0.025, 2.2, 5).translate(0, 1.35, 0), std({ color: '#8a6a2a' }), man);
      add(
        new THREE.ConeGeometry(0.8, 0.45, 20, 1, true).translate(0, 2.45, 0),
        std({ color: umb, side: THREE.DoubleSide }),
        man,
      );
      add(new THREE.TorusGeometry(0.8, 0.04, 6, 24).rotateX(Math.PI / 2).translate(0, 2.23, 0), gold, man);
    }
  }
  const legs = [];
  for (const [x, z] of [
    [-0.55, 0.85],
    [0.55, 0.85],
    [-0.55, -0.85],
    [0.55, -0.85],
  ]) {
    const l = new THREE.Group();
    l.position.set(x, 1.7, z);
    g.add(l);
    add(new THREE.CylinderGeometry(0.3, 0.32, 1.7, 10).translate(0, -0.85, 0), skin, l);
    legs.push(l);
  }
  add(new THREE.CylinderGeometry(0.04, 0.05, 1.0, 5).rotateX(0.2).translate(0, 2.2, -1.65), skin); // tail
  return { g, legs, segs };
}
// The procession drives in the traffic as one long, very slow vehicle: three elephants in a line.
export function makeParade(k) {
  const car = new THREE.Group(),
    els = [];
  for (let e = 0; e < 3; e++) {
    const E = elephant(k + e);
    E.g.position.z = 5.5 - e * 5.5;
    E.g.scale.setScalar(0.92);
    car.add(E.g);
    els.push(E);
  }
  let step = 0;
  return {
    car,
    wheels: [],
    lights: { set() {} },
    dims: { noseZ: 8.2, tailZ: -8.2, halfW: 1.3, top: 6.2 },
    wheelR: 1,
    cruise: 1.25,
    kind: 'cart',
    parade: true,
    anim(dt, v) {
      step += dt * (0.5 + v * 1.4);
      els.forEach((E, i) => {
        E.legs.forEach((l, j) => {
          l.rotation.x = Math.sin(step + i * 0.9 + (j === 0 || j === 3 ? 0 : Math.PI)) * Math.min(0.28, v * 0.25);
        });
        E.segs.forEach((s, j) => {
          s.rotation.x = 0.1 + Math.sin(step * 0.6 + i + j * 0.4) * 0.08;
        });
      });
    },
  };
}
