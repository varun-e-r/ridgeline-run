// The city route: blocks of offices and flats along both sides of the road, shop signs that glow,
// and street lamps. Everything is joined into a few meshes, so it stays cheap to draw.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ROAD_HALF } from '../track/track.js';
import { makeRng } from './scenery.js';

const FLOOR = 3.4,
  BAY = 3.2; // one window: how tall a storey is, how wide a bay
// one window and the wall round it, repeated over every face
function facade() {
  const c = document.createElement('canvas'),
    g = c.getContext('2d');
  c.width = c.height = 64;
  g.fillStyle = '#bfbab2';
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#a9a49c';
  g.fillRect(0, 0, 64, 6);
  g.fillStyle = '#2a3036';
  g.fillRect(8, 14, 48, 40);
  const sheen = g.createLinearGradient(8, 14, 56, 54);
  sheen.addColorStop(0, 'rgba(160,185,205,0.55)');
  sheen.addColorStop(0.5, 'rgba(60,72,84,0.1)');
  sheen.addColorStop(1, 'rgba(140,165,185,0.35)');
  g.fillStyle = sheen;
  g.fillRect(8, 14, 48, 40);
  g.fillStyle = '#8f8a82';
  g.fillRect(31, 14, 2, 40);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
// which windows have a light on: a grid of 32 by 32 windows, each lit or not, warm or cool
function windowLights(rnd) {
  const S = 32,
    c = document.createElement('canvas'),
    g = c.getContext('2d');
  c.width = c.height = S * 8;
  g.fillStyle = '#000';
  g.fillRect(0, 0, S * 8, S * 8);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      if (rnd() > 0.38) continue;
      const warm = rnd() < 0.7,
        b = 0.55 + rnd() * 0.45;
      g.fillStyle = warm
        ? `rgba(255,${(190 + rnd() * 40) | 0},${(110 + rnd() * 50) | 0},${b})`
        : `rgba(${(180 + rnd() * 40) | 0},${(215 + rnd() * 30) | 0},255,${b})`;
      g.fillRect(x * 8 + 1, y * 8 + 2, 6, 5);
    }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / S, 1 / S);
  return t; // one window of the picture per window of the wall
}

export function buildCity(track, info, colliders) {
  const { N, px, pz } = track,
    { fx, fz } = info,
    rnd = makeRng(5150),
    ds = track.spacing;
  const group = new THREE.Group(),
    n = {};
  const blocks = [],
    signs = [],
    poles = [];
  const C = new THREE.Color(),
    M = new THREE.Matrix4(),
    Q = new THREE.Quaternion(),
    UP = new THREE.Vector3(0, 1, 0),
    V = new THREE.Vector3(),
    ONE = new THREE.Vector3(1, 1, 1);
  const clear = (x, z, gap) => {
    track.nearest(x, z, -1, n);
    return n.d > ROAD_HALF + gap;
  };
  const NEON = ['#ff2d6f', '#28e7ff', '#ffd23a', '#8a5bff', '#41ff8a', '#ff7a1a'];
  for (const side of [-1, 1]) {
    for (let i = Math.round(40 / ds); i < N - Math.round(40 / ds);) {
      const w = 12 + rnd() * 12,
        d = 12 + rnd() * 10,
        tall = 10 + Math.pow(rnd(), 1.7) * 62;
      const off = side * (ROAD_HALF + 7 + rnd() * 5 + d / 2),
        x = px[i] - fz[i] * off,
        z = pz[i] + fx[i] * off;
      const yaw = Math.atan2(fx[i], fz[i]) + Math.PI / 2; // the long side of the box runs along the road
      const corner = (a, b) => [
        x + (fx[i] * a * w) / 2 - (fz[i] * b * d) / 2,
        z + (fz[i] * a * w) / 2 + (fx[i] * b * d) / 2,
      ];
      const pts = [
        [0, 0],
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ].map(([a, b]) => corner(a, b));
      i += Math.round((w + 2 + rnd() * 6) / ds);
      if (rnd() < 0.08 || !pts.every(([a, b]) => clear(a, b, 5.5)) || pts.some(([a, b]) => colliders.blocked(a, b)))
        continue;
      let y = Infinity;
      for (const [a, b] of pts) y = Math.min(y, track.groundHeight(a, b));
      const geo = new THREE.BoxGeometry(w, tall + 3, d);
      // windows: one per bay and storey, on every side
      const uv = geo.attributes.uv,
        nor = geo.attributes.normal,
        pos = geo.attributes.position,
        sx = rnd() * 32,
        sy = rnd() * 32;
      for (let k = 0; k < uv.count; k++) {
        const ny = nor.getY(k),
          along = Math.abs(nor.getX(k)) > 0.5 ? pos.getZ(k) : pos.getX(k);
        if (Math.abs(ny) > 0.5) uv.setXY(k, 0.02, 0.02);
        else uv.setXY(k, along / BAY + sx, (pos.getY(k) + (tall + 3) / 2 - 3) / FLOOR + sy);
      }
      geo.translate(0, (tall + 3) / 2 - 3, 0);
      geo.applyMatrix4(M.compose(V.set(x, y, z), Q.setFromAxisAngle(UP, yaw), ONE));
      C.set(['#ffffff', '#e8e2d6', '#d6dde4', '#c9b9a4', '#b7b7b9', '#efe6cf'][Math.floor(rnd() * 6)]);
      const col = new Float32Array(pos.count * 3);
      for (let k = 0; k < pos.count; k++) C.toArray(col, k * 3);
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      blocks.push(geo);
      colliders.addZone(x, z, Math.hypot(w, d) / 2 + 2);
      // solid along the face that looks onto the road
      for (let a = -w / 2; a <= w / 2; a += 2.5)
        colliders.addCircle(x + fx[i] * a + (fz[i] * side * d) / 2, z + fz[i] * a - (fx[i] * side * d) / 2, 1.4);
      // a glowing shop sign over the ground floor
      if (rnd() < 0.55) {
        const sw = w * (0.35 + rnd() * 0.35),
          s = new THREE.PlaneGeometry(sw, 1.1).rotateY(side > 0 ? 0 : Math.PI);
        s.applyMatrix4(M.compose(V.set(0, 4.2, side * (d / 2 + 0.06)), Q.identity(), ONE)).applyMatrix4(
          M.compose(V.set(x, y, z), Q.setFromAxisAngle(UP, yaw), ONE),
        );
        C.set(NEON[Math.floor(rnd() * NEON.length)]);
        const sc = new Float32Array(s.attributes.position.count * 3);
        for (let k = 0; k < sc.length / 3; k++) C.toArray(sc, k * 3);
        s.setAttribute('color', new THREE.BufferAttribute(sc, 3));
        s.deleteAttribute('uv');
        s.deleteAttribute('normal');
        signs.push(s);
      }
    }
  }
  // street lamps, every 30 m, on alternate sides
  for (let i = 10, k = 0; i < N; i += Math.round(30 / ds), k++) {
    const side = k % 2 ? 1 : -1,
      off = side * (ROAD_HALF + 1.4),
      x = px[i] - fz[i] * off,
      z = pz[i] + fx[i] * off;
    if (colliders.blocked(x, z) && !clear(x, z, 1)) continue;
    poles.push({ x, y: track.groundHeight(x, z, i), z, yaw: Math.atan2(fx[i], fz[i]), side });
    colliders.addCircle(x, z, 0.22);
  }
  const rndL = makeRng(77);
  const mat = new THREE.MeshStandardMaterial({
    map: facade(),
    vertexColors: true,
    roughness: 0.75,
    metalness: 0.1,
    emissive: '#ffffff',
    emissiveMap: windowLights(rndL),
    emissiveIntensity: 0,
  });
  const chunks = new Map(); // cut into parts by where they are, so the ones out of view are not drawn
  for (const g of blocks) {
    g.computeBoundingSphere();
    const c = g.boundingSphere.center,
      key = `${Math.floor(c.x / 260)},${Math.floor(c.z / 260)}`;
    (chunks.get(key) ?? chunks.set(key, []).get(key)).push(g);
  }
  for (const list of chunks.values()) {
    const m = new THREE.Mesh(mergeGeometries(list), mat);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  }
  const signMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: THREE.DoubleSide });
  if (signs.length) group.add(new THREE.Mesh(mergeGeometries(signs), signMat));
  // lamp posts: pole and arm in one instanced shape, heads that glow
  const pole = mergeGeometries([
    new THREE.CylinderGeometry(0.07, 0.11, 8, 7).translate(0, 4, 0),
    new THREE.BoxGeometry(0.08, 0.08, 1.9).translate(0, 7.95, 0.95),
  ]);
  const head = new THREE.BoxGeometry(0.32, 0.12, 0.7).translate(0, 7.85, 1.7);
  const poleMat = new THREE.MeshStandardMaterial({ color: '#4a4f55', roughness: 0.6, metalness: 0.6 }),
    headMat = new THREE.MeshStandardMaterial({ color: '#f4efe2', emissive: '#ffd9a0', emissiveIntensity: 0.2 });
  const pm = new THREE.InstancedMesh(pole, poleMat, poles.length),
    hm = new THREE.InstancedMesh(head, headMat, poles.length);
  const glowPos = [];
  poles.forEach((p, k) => {
    // the arm reaches out over the road
    M.compose(V.set(p.x, p.y, p.z), Q.setFromAxisAngle(UP, p.yaw + (p.side > 0 ? Math.PI / 2 : -Math.PI / 2)), ONE);
    pm.setMatrixAt(k, M);
    hm.setMatrixAt(k, M);
    V.set(0, 7.7, 1.7).applyMatrix4(M);
    glowPos.push(V.x, V.y, V.z);
  });
  pm.castShadow = true;
  group.add(pm, hm);
  const gc = document.createElement('canvas'),
    gg = gc.getContext('2d');
  gc.width = gc.height = 64;
  const gr = gg.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,225,170,1)');
  gr.addColorStop(0.25, 'rgba(255,200,130,0.5)');
  gr.addColorStop(1, 'rgba(255,190,120,0)');
  gg.fillStyle = gr;
  gg.fillRect(0, 0, 64, 64);
  const glowGeo = new THREE.BufferGeometry();
  glowGeo.setAttribute('position', new THREE.Float32BufferAttribute(glowPos, 3));
  const glow = new THREE.Points(
    glowGeo,
    new THREE.PointsMaterial({
      map: new THREE.CanvasTexture(gc),
      size: 5,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0,
      toneMapped: false,
    }),
  );
  glow.frustumCulled = false;
  group.add(glow);
  group.userData.setNight = (k) => {
    mat.emissiveIntensity = 1.7 * k;
    headMat.emissiveIntensity = 0.2 + 5 * k;
    glow.material.opacity = k;
    signMat.color.setScalar(0.55 + 1.4 * k);
  };
  group.userData.counts = { blocks: blocks.length, signs: signs.length, lamps: poles.length };
  return group;
}
