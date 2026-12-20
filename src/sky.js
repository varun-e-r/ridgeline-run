// What is beyond the landscape: stars and a moon at night, ranges of mountains fading into the
// haze, and birds wheeling overhead by day. All of it travels with the car, as far things seem to.
import * as THREE from 'three';
import { makeRng } from './scenery.js';

export function createSky(scene, sunDir) {
  const group = new THREE.Group();
  scene.add(group);
  const rnd = makeRng(1234);

  // ----- stars: brighter ones fewer, none below the horizon
  const SP = [], SC = [];
  for (let i = 0; i < 1800; i++) {
    const a = rnd() * Math.PI * 2, y = 0.03 + rnd() * 0.97, r = Math.sqrt(1 - y * y), R = 2600;
    SP.push(Math.cos(a) * r * R, y * R, Math.sin(a) * r * R);
    const b = 0.25 + Math.pow(rnd(), 4) * 0.75, warm = rnd();
    SC.push(b * (0.85 + warm * 0.15), b * 0.92, b * (1 - warm * 0.2));
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(SP, 3));
  starGeo.setAttribute('color', new THREE.Float32BufferAttribute(SC, 3));
  const starMat = new THREE.PointsMaterial({ size: 1.5, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0, fog: false, depthWrite: false, toneMapped: false });
  const stars = new THREE.Points(starGeo, starMat);
  stars.frustumCulled = false; stars.renderOrder = -2;
  group.add(stars);

  // ----- the moon, where the sun is by day, so the night's shadows fall away from it
  const mc = document.createElement('canvas');
  mc.width = mc.height = 256;
  {
    const g = mc.getContext('2d');
    const halo = g.createRadialGradient(128, 128, 40, 128, 128, 128);
    halo.addColorStop(0, 'rgba(190,205,235,0.5)'); halo.addColorStop(1, 'rgba(190,205,235,0)');
    g.fillStyle = halo; g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#eef0ea'; g.beginPath(); g.arc(128, 128, 46, 0, Math.PI * 2); g.fill();
    g.save(); g.beginPath(); g.arc(128, 128, 46, 0, Math.PI * 2); g.clip();
    for (let i = 0; i < 16; i++) { g.fillStyle = `rgba(120,125,130,${0.12 + rnd() * 0.2})`; g.beginPath(); g.arc(90 + rnd() * 76, 90 + rnd() * 76, 5 + rnd() * 17, 0, Math.PI * 2); g.fill(); }
    g.restore();
  }
  const moonTex = new THREE.CanvasTexture(mc);
  moonTex.colorSpace = THREE.SRGBColorSpace;
  const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: moonTex, transparent: true, opacity: 0, fog: false, depthWrite: false, toneMapped: false }));
  moon.position.copy(sunDir).multiplyScalar(2500);
  moon.scale.setScalar(330);
  moon.renderOrder = -1;
  group.add(moon);

  // ----- two ranges of mountains on the horizon; the further one paler, as haze makes it
  const ranges = [];
  for (const [R, tall, seed, depth] of [[2350, 330, 3, 0.55], [2750, 520, 8, 0.3]]) {
    const r2 = makeRng(seed), ph = [r2() * 6, r2() * 6, r2() * 6, r2() * 6];
    const SEG = 160, pos = [], idx = [];
    for (let k = 0; k <= SEG; k++) {
      const a = (k / SEG) * Math.PI * 2;
      const h = tall * (0.38 + 0.26 * Math.sin(a * 3 + ph[0]) + 0.17 * Math.sin(a * 7 + ph[1]) + 0.11 * Math.sin(a * 13 + ph[2]) + 0.08 * Math.abs(Math.sin(a * 29 + ph[3])));
      pos.push(Math.cos(a) * R, -120, Math.sin(a) * R, Math.cos(a) * R, Math.max(40, h), Math.sin(a) * R);
      if (k < SEG) { const o = k * 2; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    const mat = new THREE.MeshBasicMaterial({ color: '#8fa0b4', fog: false, side: THREE.DoubleSide, toneMapped: true });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false; mesh.renderOrder = -1;
    group.add(mesh);
    ranges.push({ mat, depth });
  }

  // ----- birds: a loose flock circling high up, each one two flapping triangles
  const BIRDS = 14;
  const birdPos = new Float32Array(BIRDS * 18);
  const birdGeo = new THREE.BufferGeometry();
  birdGeo.setAttribute('position', new THREE.BufferAttribute(birdPos, 3));
  const birds = new THREE.Mesh(birdGeo, new THREE.MeshBasicMaterial({ color: '#1b1d20', side: THREE.DoubleSide }));
  birds.frustumCulled = false;
  scene.add(birds);
  const flock = Array.from({ length: BIRDS }, () => ({ r: 45 + rnd() * 70, a: rnd() * 6.28, h: 48 + rnd() * 34, sp: 0.1 + rnd() * 0.07, ph: rnd() * 6.28, flap: 6 + rnd() * 3 }));
  const centre = new THREE.Vector3();
  let seeded = false, wantBirds = true;

  const rock = new THREE.Color('#5b6878'), tmp = new THREE.Color();
  return {
    // night 0..1, fogColor = the colour of the haze now, clear 0..1 (0 = overcast, raining or fog)
    setLook(night, fogColor, clear) {
      starMat.opacity = Math.max(0, night * 1.25 - 0.25) * clear;
      moon.material.opacity = Math.max(0, night * 1.3 - 0.3) * (0.25 + 0.75 * clear);
      // mountains take the colour of the haze, with a little of their own rock showing through
      const light = Math.max(fogColor.r, fogColor.g, fogColor.b);
      for (const r of ranges) r.mat.color.copy(fogColor).lerp(tmp.copy(rock).multiplyScalar(light * 1.1), r.depth);
      wantBirds = night < 0.5 && clear > 0.5;
    },
    setDetail(q) { birds.userData.off = q === 0; },
    // t = seconds, p = where the car is
    update(t, p) {
      group.position.set(p.x, 0, p.z);
      birds.visible = wantBirds && !birds.userData.off;
      if (!birds.visible) return;
      if (!seeded) { centre.copy(p); seeded = true; }
      centre.lerp(p, 0.004);                       // the flock drifts after the car, never quite over it
      for (let b = 0; b < BIRDS; b++) {
        const f = flock[b], a = f.a + t * f.sp, o = b * 18;
        const x = centre.x + Math.cos(a) * f.r + 70, y = centre.y + f.h + Math.sin(t * 0.4 + f.ph) * 3, z = centre.z + Math.sin(a) * f.r + 40;
        const fx = -Math.sin(a), fz = Math.cos(a), rx = fz, rz = -fx;                 // flying round the circle
        const wing = Math.sin(t * f.flap + f.ph) * 0.55, S = 0.95;
        for (const [side, at] of [[-1, 0], [1, 9]]) {
          birdPos.set([x + fx * 0.35, y, z + fz * 0.35, x - fx * 0.35, y, z - fz * 0.35, x + rx * side * S - fx * 0.15, y + wing * S, z + rz * side * S - fz * 0.15], o + at);
        }
      }
      birdGeo.attributes.position.needsUpdate = true;
    },
  };
}
