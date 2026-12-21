// Places along the route: street lamps and a church and filling station in the villages, power
// lines beside the road, a grandstand, pit building and advertising boards at the start, and
// landmarks further off (a radio mast, wind turbines, a jetty on the lake, hay bales in the fields).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ROAD_HALF, WATER_Y, WORLD_RADIUS, THEME } from '../track/track.js';
import { makeRng } from './scenery.js';
import { metres } from './photo.js';

function radialTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const board = (text, bg, fg, w = 512, h = 128, size = 72) =>
  canvasTexture(w, h, (g) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.fillStyle = fg;
    g.font = `800 ${size}px system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 4);
  });

export function buildPlaces(track, info, colliders, centres, photo) {
  const { N, px, py, pz } = track;
  const ds = track.spacing;
  const group = new THREE.Group();
  const rnd = makeRng(9090);
  const J = (i) => ((Math.round(i) % N) + N) % N;
  const at = (i, lat) => {
    const j = J(i);
    const x = px[j] - info.fz[j] * lat,
      z = pz[j] + info.fx[j] * lat;
    return [x, track.groundHeight(x, z, j), z];
  };
  const face = (i, sgn) => Math.atan2(info.fz[J(i)] * sgn, -info.fx[J(i)] * sgn); // local +z towards the road
  const add = (geo, mat, x, y, z, yaw = 0, parent = group) => {
    const m = new THREE.Mesh(mat.userData?.size ? metres(geo, mat.userData.size) : geo, mat);
    m.position.set(x, y, z);
    m.rotation.y = yaw;
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const inst = (geo, mat, mats, shadow = true) => {
    if (!mats.length) return null;
    const m = new THREE.InstancedMesh(geo, mat, mats.length);
    mats.forEach((mm, k) => m.setMatrixAt(k, mm));
    m.castShadow = shadow;
    m.receiveShadow = shadow;
    group.add(m);
    return m;
  };
  const M = (x, y, z, yaw = 0, sx = 1, sy = 1, sz = 1) =>
    new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw),
      new THREE.Vector3(sx, sy, sz),
    );

  const steel = new THREE.MeshStandardMaterial({ color: '#3a4047', roughness: 0.5, metalness: 0.6 });
  const real = (name, size, o = {}) => {
    const m = new THREE.MeshStandardMaterial({ ...photo.surf[name], roughness: 0.95, ...o });
    m.userData.size = size;
    return m;
  };
  const concrete = real('concrete', 2.7);
  const white = real('plaster', 2);
  const wood = new THREE.MeshStandardMaterial({ color: '#5a4636', roughness: 1 });
  const slate = real('slate', 1.5, { side: THREE.DoubleSide });
  const glowTex = radialTexture();
  const nightMats = []; // [material, property, value by day, value at night]
  const lampPoints = []; // lamp heads that glow at night

  // ---------- street lamps through the villages ----------
  {
    const post = mergeGeometries([
      new THREE.CylinderGeometry(0.06, 0.09, 6.2, 8).translate(0, 3.1, 0),
      new THREE.BoxGeometry(0.07, 0.07, 1.9).translate(0, 6.15, 0.9),
    ]);
    const head = new THREE.BoxGeometry(0.28, 0.1, 0.6).translate(0, 6.08, 1.7);
    const headMat = new THREE.MeshStandardMaterial({
      color: '#f4ead0',
      emissive: '#ffd9a0',
      emissiveIntensity: 0.05,
      roughness: 0.4,
    });
    nightMats.push([headMat, 'emissiveIntensity', 0.05, 5]);
    const pool = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const poolMat = new THREE.MeshBasicMaterial({
      map: glowTex,
      color: '#ffcf8a',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -5,
      polygonOffsetUnits: -5,
    });
    nightMats.push([poolMat, 'opacity', 0, 0.42]);
    const posts = [],
      pools = [];
    const STEP = Math.round(26 / ds);
    for (const c of centres) {
      for (let k = -5; k <= 5; k++) {
        const i = c + k * STEP,
          sgn = k % 2 ? 1 : -1;
        const [x, y, z] = at(i, sgn * (ROAD_HALF + 2.5));
        posts.push(M(x, y - 0.2, z, face(i, sgn)));
        colliders.addCircle(x, z, 0.18);
        const [lx, , lz] = at(i, sgn * (ROAD_HALF + 0.8));
        lampPoints.push(lx, y + 5.95, lz);
        // the pool of light on the road, tilted to lie along the slope
        const j = J(i),
          f = new THREE.Vector3(info.fx[j], (py[(j + 1) % N] - py[(j - 1 + N) % N]) / (2 * ds), info.fz[j]).normalize();
        const r = new THREE.Vector3(info.fz[j], 0, -info.fx[j]),
          u = new THREE.Vector3().crossVectors(f, r).normalize();
        const [cx, , cz] = at(i, sgn * 1.6);
        pools.push(
          new THREE.Matrix4()
            .makeBasis(r, u, f)
            .scale(new THREE.Vector3(17, 1, 17))
            .setPosition(cx, py[j] + 0.07, cz),
        );
      }
    }
    inst(post, steel, posts);
    inst(head, headMat, posts, false);
    const pm = inst(pool, poolMat, pools, false);
    if (pm) pm.renderOrder = 2;
  }

  // ---------- a church in the first village, a filling station in the second ----------
  const HOUSE_STEP = Math.round(19 / ds);
  const freeSpot = (c, lat, need) => {
    for (const k of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5])
      for (const sgn of [1, -1]) {
        const i = c + k * HOUSE_STEP + 4,
          [x, y, z] = at(i, sgn * lat);
        if (colliders.blocked(x, z) || y < WATER_Y + 1.5 || Math.abs(y - py[J(i)]) > 3.5) continue;
        let low = y;
        for (const [ox, oz] of [
          [need, need],
          [-need, need],
          [need, -need],
          [-need, -need],
        ])
          low = Math.min(low, track.groundHeight(x + ox, z + oz));
        if (low < WATER_Y + 1.2 || y - low > 3) continue;
        return { i, sgn, x, y: low, z };
      }
    return null;
  };
  if (centres[0] !== undefined) {
    const s = freeSpot(centres[0], ROAD_HALF + 26, 8);
    if (s) {
      const g = new THREE.Group();
      g.position.set(s.x, s.y + 0.3, s.z);
      g.rotation.y = face(s.i, s.sgn);
      const lit = canvasTexture(256, 256, (c) => {
        c.fillStyle = '#000';
        c.fillRect(0, 0, 256, 256);
        c.fillStyle = '#ffcf7a';
        for (const x of [40, 112, 184]) {
          c.beginPath();
          c.roundRect(x, 70, 32, 110, [16, 16, 0, 0]);
          c.fill();
        }
      });
      const wallTex = canvasTexture(1024, 1024, (c) => {
        c.scale(4, 4);
        for (let a = 0; a < 9; a++)
          for (let b = 0; b < 5; b++) c.drawImage(photo.surf.stone.map.image, a * 30.1, b * 51.2, 30.2, 51.3); // 2 m squares on a 17 m wall
        for (const x of [40, 112, 184]) {
          c.fillStyle = '#6b6457';
          c.beginPath();
          c.roundRect(x - 5, 64, 42, 122, [21, 21, 0, 0]);
          c.fill();
          c.fillStyle = '#1d2a3a';
          c.beginPath();
          c.roundRect(x, 70, 32, 110, [16, 16, 0, 0]);
          c.fill();
        }
      });
      const wall = new THREE.MeshStandardMaterial({
        map: wallTex,
        roughness: 0.95,
        emissive: '#ffffff',
        emissiveMap: lit,
        emissiveIntensity: 0,
      });
      nightMats.push([wall, 'emissiveIntensity', 0, 1.6]);
      const plain = real('stone', 2);
      add(new THREE.BoxGeometry(8, 10, 17).translate(0, 2.5, 0), plain, 0, 0, -3, 0, g);
      for (const e of [-1, 1])
        add(new THREE.PlaneGeometry(17, 10), wall, e * 4.02, 2.5, -3, (e * Math.PI) / 2, g).castShadow = false;
      // the pitched roof of the nave
      const W = 4.5,
        y0 = 7.4,
        y1 = 11.6,
        z0 = -12,
        z1 = 6;
      const roof = new THREE.BufferGeometry();
      roof.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(
          [
            -W,
            y0,
            z1,
            W,
            y0,
            z1,
            0,
            y1,
            z1,
            -W,
            y0,
            z0,
            0,
            y1,
            z0,
            W,
            y0,
            z0,
            -W,
            y0,
            z0,
            -W,
            y0,
            z1,
            0,
            y1,
            z1,
            -W,
            y0,
            z0,
            0,
            y1,
            z1,
            0,
            y1,
            z0,
            W,
            y0,
            z1,
            W,
            y0,
            z0,
            0,
            y1,
            z0,
            W,
            y0,
            z1,
            0,
            y1,
            z0,
            0,
            y1,
            z1,
          ],
          3,
        ),
      );
      roof.computeVertexNormals();
      add(roof, slate, 0, 0, 0, 0, g);
      add(new THREE.BoxGeometry(4.4, 18, 4.4).translate(0, 6.5, 0), plain, 0, 0, 7.6, 0, g);
      add(new THREE.ConeGeometry(3.4, 7.5, 4).rotateY(Math.PI / 4).translate(0, 19.2, 0), slate, 0, 0, 7.6, 0, g);
      add(new THREE.BoxGeometry(1.5, 2.6, 0.2), wood, 0, 1.3, 9.85, 0, g);
      // the clock face
      const dial = canvasTexture(256, 256, (c) => {
        c.fillStyle = '#f1ecdc';
        c.fillRect(0, 0, 256, 256);
        c.translate(128, 128);
        c.strokeStyle = '#1b1b1d';
        c.lineCap = 'round';
        c.lineWidth = 10;
        c.beginPath();
        c.arc(0, 0, 119, 0, 7);
        c.stroke();
        for (let k = 0; k < 12; k++) {
          c.lineWidth = k % 3 ? 5 : 10;
          c.beginPath();
          c.moveTo(0, -104);
          c.lineTo(0, -84);
          c.stroke();
          c.rotate(Math.PI / 6);
        }
        for (const [a, l, w] of [
          [5.3, 52, 11],
          [1.05, 82, 7],
        ]) {
          c.save();
          c.rotate(a);
          c.lineWidth = w;
          c.beginPath();
          c.moveTo(0, 12);
          c.lineTo(0, -l);
          c.stroke();
          c.restore();
        }
      });
      add(
        new THREE.CircleGeometry(1.1, 24),
        new THREE.MeshStandardMaterial({ map: dial, roughness: 0.6 }),
        0,
        12.5,
        9.83,
        0,
        g,
      ).castShadow = false;
      group.add(g);
      colliders.addZone(s.x, s.z, 17);
      const ax = Math.cos(g.rotation.y),
        az = -Math.sin(g.rotation.y),
        fx = Math.sin(g.rotation.y),
        fz = Math.cos(g.rotation.y);
      for (const e of [-10, -5, 0, 5, 8]) colliders.addCircle(s.x + fx * e, s.z + fz * e, 4.6);
      void ax;
      void az;
    }
  }
  if (centres[1] !== undefined) {
    const s = freeSpot(centres[1], ROAD_HALF + 13, 8);
    if (s) {
      const g = new THREE.Group();
      g.position.set(s.x, s.y + 0.25, s.z);
      g.rotation.y = face(s.i, s.sgn);
      const red = new THREE.MeshStandardMaterial({ color: '#c2301f', roughness: 0.6 });
      add(new THREE.BoxGeometry(17, 3, 15).translate(0, -1.45, 0), concrete, 0, 0, -1, 0, g); // the forecourt
      add(new THREE.BoxGeometry(11, 0.45, 7.5), white, 0, 4.9, 2, 0, g); // the canopy
      add(new THREE.BoxGeometry(11.1, 0.2, 7.6), red, 0, 4.72, 2, 0, g);
      const under = new THREE.MeshStandardMaterial({ color: '#fffdf2', emissive: '#fff4d6', emissiveIntensity: 0.05 });
      nightMats.push([under, 'emissiveIntensity', 0.05, 3.5]);
      add(new THREE.BoxGeometry(9, 0.06, 5.5), under, 0, 4.6, 2, 0, g).castShadow = false;
      for (const x of [-4.6, 4.6])
        for (const z of [-0.8, 4.8]) add(new THREE.CylinderGeometry(0.13, 0.13, 4.7, 10), steel, x, 2.35, z, 0, g);
      add(new THREE.BoxGeometry(6.5, 0.2, 1.1), concrete, 0, 0.15, 2, 0, g); // the pump island
      for (const x of [-1.7, 1.7]) {
        add(new THREE.BoxGeometry(0.75, 1.55, 0.5), white, x, 1.0, 2, 0, g);
        add(new THREE.BoxGeometry(0.76, 0.35, 0.51), red, x, 1.45, 2, 0, g);
      }
      // the shop behind, with a lit glass front
      const glassMat = new THREE.MeshStandardMaterial({
        color: '#2a3a46',
        roughness: 0.15,
        metalness: 0.4,
        emissive: '#ffe9bf',
        emissiveIntensity: 0,
      });
      nightMats.push([glassMat, 'emissiveIntensity', 0, 1.8]);
      add(new THREE.BoxGeometry(10, 3.4, 5), white, 0, 1.7, -5.5, 0, g);
      add(new THREE.BoxGeometry(8.4, 2.1, 0.1), glassMat, 0, 1.45, -2.96, 0, g).castShadow = false;
      add(new THREE.BoxGeometry(10.2, 0.6, 5.2), red, 0, 3.6, -5.5, 0, g);
      // the price sign by the road
      add(new THREE.CylinderGeometry(0.12, 0.12, 6.5, 8), steel, 7.4, 3.25, 5.6, 0, g);
      const signMat = new THREE.MeshStandardMaterial({
        map: board('TARN FUEL', '#c2301f', '#ffffff', 512, 256, 78),
        emissive: '#ffffff',
        emissiveIntensity: 0,
        roughness: 0.6,
      });
      signMat.emissiveMap = signMat.map;
      nightMats.push([signMat, 'emissiveIntensity', 0, 0.9]);
      add(
        new THREE.BoxGeometry(2.6, 1.3, 0.18),
        [steel, steel, steel, steel, signMat, signMat],
        7.4,
        6.1,
        5.6,
        Math.PI / 2,
        g,
      );
      group.add(g);
      colliders.addZone(s.x, s.z, 15);
      const rot = (x, z) => [
        s.x + Math.cos(g.rotation.y) * x + Math.sin(g.rotation.y) * z,
        s.z - Math.sin(g.rotation.y) * x + Math.cos(g.rotation.y) * z,
      ];
      for (const [x, z, r] of [
        [-4.6, -0.8, 0.3],
        [4.6, -0.8, 0.3],
        [-4.6, 4.8, 0.3],
        [4.6, 4.8, 0.3],
        [-1.7, 2, 0.6],
        [1.7, 2, 0.6],
        [7.4, 5.6, 0.3],
        [-3.2, -5.5, 2.8],
        [0, -5.5, 2.8],
        [3.2, -5.5, 2.8],
      ]) {
        const [wx, wz] = rot(x, z);
        colliders.addCircle(wx, wz, r);
      }
    }
  }
  // the name of each village on a board as you come into it
  ['ALDERFORD', 'STONEBECK'].forEach((name, v) => {
    if (centres[v] === undefined) return;
    const mat = new THREE.MeshStandardMaterial({
      map: board(name, '#f2f0e6', '#16181b', 512, 128, 70),
      roughness: 0.7,
    });
    for (const [k, sgn] of [
      [-6.2, 1],
      [6.2, -1],
    ]) {
      const i = centres[v] + k * HOUSE_STEP,
        [x, y, z] = at(i, sgn * (ROAD_HALF + 2.2)),
        yaw = Math.atan2(info.fx[J(i)], info.fz[J(i)]) + (k < 0 ? Math.PI : 0);
      add(new THREE.BoxGeometry(2.4, 0.62, 0.06), [steel, steel, steel, steel, mat, steel], x, y + 1.75, z, yaw);
      for (const e of [-0.95, 0.95])
        add(
          new THREE.CylinderGeometry(0.04, 0.04, 2.1, 6),
          steel,
          x + Math.cos(yaw) * e,
          y + 1.0,
          z - Math.sin(yaw) * e,
        );
      colliders.addCircle(x, z, 0.25);
    }
  });

  // ---------- power lines along the road ----------
  {
    const pole = mergeGeometries([
      new THREE.CylinderGeometry(0.09, 0.14, 8.6, 7).translate(0, 4.3, 0),
      new THREE.BoxGeometry(0.1, 0.1, 2.0).translate(0, 7.9, 0),
    ]);
    const poles = [],
      wire = [];
    const STEP = Math.round(42 / ds),
      LAT = -(ROAD_HALF + 4.1);
    let last = null;
    for (let i = 70; i < N - 80; i += STEP) {
      const j = J(i),
        [x, y, z] = at(i, LAT);
      if (track.off?.(j) || colliders.blocked(x, z) || y < WATER_Y + 1 || Math.abs(y - py[j]) > 2.5) {
        last = null;
        continue;
      }
      const yaw = face(i, -1);
      poles.push(M(x, y - 0.3, z, yaw));
      colliders.addCircle(x, z, 0.22);
      const ends = [-0.9, 0.9].map((e) => new THREE.Vector3(x + Math.sin(yaw) * e, y + 7.75, z + Math.cos(yaw) * e));
      if (last && i - last.i === STEP) {
        for (let w = 0; w < 2; w++)
          for (let k = 0; k < 8; k++) {
            const a = k / 8,
              b = (k + 1) / 8,
              sag = (t) => -1.1 * 4 * t * (1 - t);
            const p0 = last.ends[w].clone().lerp(ends[w], a),
              p1 = last.ends[w].clone().lerp(ends[w], b);
            wire.push(p0.x, p0.y + sag(a), p0.z, p1.x, p1.y + sag(b), p1.z);
          }
      }
      last = { i, ends };
    }
    inst(pole, wood, poles);
    if (wire.length) {
      const wg = new THREE.BufferGeometry();
      wg.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3));
      group.add(
        new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: '#15171a', transparent: true, opacity: 0.8 })),
      );
    }
  }

  const stands = []; // where people stand on the steps of the grandstand
  // ---------- the start: advertising boards, a grandstand, the pit building, a timing tower ----------
  {
    // boards along the foot of the crowd, where the fence already is
    const adTex = canvasTexture(2048, 128, (g) => {
      const panels = [
        ['TARN OILS', '#12233f', '#ffffff'],
        ['VIREO', '#f2f0e6', '#b3261b'],
        ['WREN TYRES', '#f0b429', '#17191c'],
        ['RIDGELINE RUN', '#17191c', '#f2f0e6'],
        ['ALDER BRAKES', '#b3261b', '#ffffff'],
        ['STONEBECK', '#1f5b3a', '#ffffff'],
      ];
      const w = 2048 / panels.length;
      panels.forEach(([text, bg, fg], k) => {
        g.fillStyle = bg;
        g.fillRect(k * w, 0, w, 128);
        g.fillStyle = fg;
        g.font = '800 54px system-ui, sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(text, k * w + w / 2, 68);
        g.fillStyle = 'rgba(0,0,0,0.35)';
        g.fillRect(k * w, 0, 3, 128);
      });
    });
    adTex.wrapS = THREE.RepeatWrapping;
    const pos = [],
      uv = [],
      idx = [];
    for (const [i0, i1, sgn] of [
      [N - 50, N - 6, 1],
      [N - 50, N - 6, -1],
      [8, 40, -1],
    ]) {
      const base = pos.length / 3;
      for (let i = i0; i <= i1; i++) {
        const [x, y, z] = at(i, sgn * (ROAD_HALF + 3.3)),
          u = (((i - i0) * ds) / 30) * -sgn;
        pos.push(x, y - 0.1, z, x, y + 0.95, z);
        uv.push(u, 0, u, 1);
        if (i < i1) {
          const a = base + (i - i0) * 2;
          idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const ads = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ map: adTex, roughness: 0.6, side: THREE.DoubleSide }),
    );
    ads.castShadow = ads.receiveShadow = true;
    group.add(ads);

    // grandstand behind the crowd on one side of the start straight
    {
      const i = N - 28,
        sgn = 1,
        [x, y, z] = at(i, sgn * (ROAD_HALF + 14.5));
      const g = new THREE.Group();
      g.position.set(x, Math.min(y, at(i, sgn * (ROAD_HALF + 19))[1]) + 0.2, z);
      g.rotation.y = face(i, sgn);
      const LEN = 46,
        seat = [
          new THREE.MeshStandardMaterial({ color: '#2456a6', roughness: 0.7 }),
          new THREE.MeshStandardMaterial({ color: '#c9d2dc', roughness: 0.7 }),
        ];
      for (let t = 0; t < 7; t++) {
        add(
          new THREE.BoxGeometry(LEN, 3 + t * 0.62, 1.25).translate(0, (3 + t * 0.62) / 2 - 2.4, 0),
          concrete,
          0,
          0,
          3.6 - t * 1.25,
          0,
          g,
        );
        add(
          new THREE.BoxGeometry(LEN - 1, 0.28, 0.55),
          seat[t % 2],
          0,
          0.72 + t * 0.62,
          3.5 - t * 1.25,
          0,
          g,
        ).castShadow = false;
      }
      add(new THREE.BoxGeometry(LEN, 8.6, 0.3), steel, 0, 3.2, -5.2, 0, g); // back wall
      const roofG = new THREE.BoxGeometry(LEN + 1.5, 0.25, 11).rotateX(-0.09);
      add(roofG, steel, 0, 7.9, -0.4, 0, g);
      for (let e = -LEN / 2 + 1; e <= LEN / 2 - 1; e += (LEN - 2) / 5)
        add(new THREE.CylinderGeometry(0.13, 0.13, 8.2, 8), steel, e, 3.6, 4.4, 0, g);
      // people on the steps, in three blocks so that those out of view cost nothing
      g.updateMatrixWorld(true);
      const v = new THREE.Vector3();
      for (let block = 0; block < 3; block++) {
        const spots = [];
        for (let k = 0; k < 40; k++) {
          const t = Math.floor(((k + 0.5) / 40) * 7),
            e = -LEN / 2 + 1.2 + (block + ((k * 0.618 + t * 0.37) % 1)) * ((LEN - 2.4) / 3);
          v.set(e, 0.6 + t * 0.62, 4.08 - t * 1.25).applyMatrix4(g.matrixWorld);
          if (
            track.groundHeight(v.x, v.z, J(i + e / ds)) > v.y + 0.05 ||
            track.groundHeight(v.x, v.z, J(i - e / ds)) > v.y + 0.05
          )
            continue; // a step buried in the bank
          spots.push([v.x, v.y, v.z, g.rotation.y + Math.sin(k * 2.4) * 0.25]);
        }
        stands.push(spots);
      }
      group.add(g);
      colliders.addZone(x, z, 26);
    }
    // the pit building beside the pit box
    {
      const i = 26,
        sgn = 1,
        [x, y, z] = at(i, sgn * (ROAD_HALF + 10.5));
      const g = new THREE.Group();
      g.position.set(x, y + 0.15, z);
      g.rotation.y = face(i, sgn);
      const LEN = 40;
      const doors = canvasTexture(2048, 256, (c) => {
        c.fillStyle = '#d7d9d6';
        c.fillRect(0, 0, 2048, 256);
        c.fillStyle = '#b3261b';
        c.fillRect(0, 0, 2048, 46);
        for (let k = 0; k < 8; k++) {
          const x0 = k * 256 + 28;
          c.fillStyle = '#15181c';
          c.fillRect(x0, 78, 200, 178);
          c.fillStyle = '#2a2f36';
          for (let r = 0; r < 5; r++) c.fillRect(x0, 78 + r * 12, 200, 2);
          c.fillStyle = '#ffffff';
          c.font = '800 34px system-ui, sans-serif';
          c.textAlign = 'center';
          c.fillText(String(k + 1), k * 256 + 128, 36);
        }
      });
      const front = new THREE.MeshStandardMaterial({ map: doors, roughness: 0.8 });
      add(
        new THREE.BoxGeometry(LEN, 7, 7).translate(0, 1.25, 0),
        [white, white, white, white, front, white],
        0,
        0,
        0,
        0,
        g,
      );
      add(new THREE.BoxGeometry(LEN + 1, 0.3, 9.4), steel, 0, 4.9, 0.9, 0, g);
      add(new THREE.BoxGeometry(LEN * 0.5, 2.4, 5), white, 0, 6.2, -0.8, 0, g); // the control room on top
      const win = new THREE.MeshStandardMaterial({
        color: '#1e2a36',
        roughness: 0.1,
        metalness: 0.5,
        emissive: '#cfe3ff',
        emissiveIntensity: 0,
      });
      nightMats.push([win, 'emissiveIntensity', 0, 1.2]);
      add(new THREE.BoxGeometry(LEN * 0.5 - 1, 1.2, 0.1), win, 0, 6.4, 1.72, 0, g).castShadow = false;
      group.add(g);
      colliders.addZone(x, z, 24);
      for (let e = -LEN / 2 + 3; e <= LEN / 2 - 3; e += 5.6)
        colliders.addCircle(x + Math.cos(g.rotation.y) * e, z - Math.sin(g.rotation.y) * e, 3.6);
    }
    // the timing tower by the line
    {
      const i = 3,
        sgn = 1,
        [x, y, z] = at(i, sgn * (ROAD_HALF + 7.5)),
        yaw = face(i, sgn);
      add(new THREE.BoxGeometry(2.4, 14, 2.4).translate(0, 5.5, 0), steel, x, y, z, yaw);
      const screen = new THREE.MeshStandardMaterial({
        map: board('1  2  3', '#0c0f12', '#ffd21f', 256, 512, 120),
        roughness: 0.4,
        emissive: '#ffffff',
        emissiveIntensity: 0.35,
      });
      screen.emissiveMap = screen.map;
      nightMats.push([screen, 'emissiveIntensity', 0.35, 1.2]);
      add(
        new THREE.BoxGeometry(2.0, 5.5, 0.1),
        screen,
        x + Math.sin(yaw) * 1.26,
        y + 9,
        z + Math.cos(yaw) * 1.26,
        yaw,
      ).castShadow = false;
      colliders.addCircle(x, z, 1.5);
    }
  }

  // ---------- landmarks further off ----------
  const turbines = [];
  const mastLights = [];
  {
    // the highest ground away from the road: the mast takes the top, turbines the next ridges
    const tops = [],
      n = {};
    const R = WORLD_RADIUS + 40;
    for (let x = -R; x <= R; x += 45)
      for (let z = -R; z <= R; z += 45) {
        if (Math.hypot(x, z) > R) continue;
        track.nearest(x, z, -1, n);
        if (n.d < 70) continue;
        const h = track.groundHeight(x, z);
        if (h > WATER_Y + 12) tops.push([h, x, z]);
      }
    tops.sort((a, b) => b[0] - a[0]);
    const picked = [];
    for (const t of tops) {
      if (picked.every((p) => Math.hypot(p[1] - t[1], p[2] - t[2]) > 130)) picked.push(t);
      if (picked.length === 6) break;
    }
    picked.forEach(([h, x, z], k) => {
      colliders.addZone(x, z, 9);
      if (k === 0) {
        // a lattice radio mast with red warning lamps
        const lattice = new THREE.Mesh(
          new THREE.CylinderGeometry(0.35, 2.2, 52, 4, 13, true).translate(0, 26, 0),
          new THREE.MeshBasicMaterial({ color: '#b9372a', wireframe: true }),
        );
        lattice.position.set(x, h - 0.5, z);
        group.add(lattice);
        add(new THREE.CylinderGeometry(0.08, 0.08, 58, 5).translate(0, 29, 0), steel, x, h - 0.5, z);
        add(new THREE.BoxGeometry(3.2, 2.6, 3.2).translate(0, 1.3, 0), concrete, x + 4, h - 0.3, z + 3);
        mastLights.push(x, h + 57.5, z, x, h + 30, z);
      } else if (THEME !== 'kerala') {
        // no wind farms on the Kerala coast
        const yaw = 0.7;
        add(new THREE.CylinderGeometry(0.85, 1.7, 46, 14).translate(0, 23, 0), white, x, h - 0.6, z);
        add(new THREE.BoxGeometry(1.9, 1.9, 5.2), white, x, h + 45.6, z, yaw);
        const rotor = new THREE.Group();
        rotor.position.set(x + Math.sin(yaw) * 3.1, h + 45.6, z + Math.cos(yaw) * 3.1);
        rotor.rotation.order = 'YXZ';
        rotor.rotation.y = yaw;
        const blade = new THREE.CylinderGeometry(0.12, 0.75, 21, 6).scale(1, 1, 0.28).translate(0, 10.5, 0);
        for (let b = 0; b < 3; b++) {
          const m = new THREE.Mesh(blade, white);
          m.rotation.z = (b / 3) * Math.PI * 2;
          m.castShadow = true;
          rotor.add(m);
        }
        rotor.add(new THREE.Mesh(new THREE.SphereGeometry(0.95, 12, 10), white));
        group.add(rotor);
        turbines.push({ rotor, speed: 0.75 + rnd() * 0.35, phase: rnd() * 6 });
      }
    });

    // a jetty on the lake, on the shore nearest the road, with a rowing boat tied up
    let bestShore = null;
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 12) {
      let r = 20;
      while (r < 420 && track.groundHeight(Math.cos(a) * r, Math.sin(a) * r) < WATER_Y + 0.25) r += 3;
      if (r >= 420 || r <= 23) continue;
      const x = Math.cos(a) * r,
        z = Math.sin(a) * r;
      track.nearest(x, z, -1, n);
      if (n.d > 16 && (!bestShore || n.d < bestShore.d)) bestShore = { a, r, d: n.d };
    }
    if (bestShore) {
      const { a, r } = bestShore,
        yaw = Math.atan2(-Math.cos(a), -Math.sin(a)); // out over the water
      const g = new THREE.Group();
      g.position.set(Math.cos(a) * r, WATER_Y, Math.sin(a) * r);
      g.rotation.y = yaw;
      add(new THREE.BoxGeometry(1.8, 0.14, 17), wood, 0, 0.62, 7, 0, g);
      for (let zz = 0; zz <= 15; zz += 3)
        for (const xx of [-0.85, 0.85]) add(new THREE.CylinderGeometry(0.09, 0.09, 3.2, 6), wood, xx, -0.6, zz, 0, g);
      const hull = new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(0.75, 0.55, 2.1);
      add(
        hull,
        new THREE.MeshStandardMaterial({ color: '#2f6a8a', roughness: 0.7, side: THREE.DoubleSide }),
        1.9,
        0.38,
        12,
        0.15,
        g,
      );
      add(new THREE.BoxGeometry(1.3, 0.06, 0.3), wood, 1.9, 0.3, 12, 0.15, g);
      group.add(g);
      colliders.addZone(g.position.x, g.position.z, 8);
    }

    // round hay bales left in the fields
    const bale = new THREE.CylinderGeometry(0.8, 0.8, 1.35, 16).rotateZ(Math.PI / 2).translate(0, 0.78, 0);
    const bales = [];
    for (let tries = 0; tries < 400 && bales.length < 70; tries++) {
      const i = Math.floor(rnd() * N),
        [x, y, z] = at(i, (rnd() < 0.5 ? -1 : 1) * (ROAD_HALF + 16 + rnd() * 50));
      track.nearest(x, z, -1, n);
      if (n.i < 0 || track.off?.(i) || n.d < ROAD_HALF + 14 || colliders.blocked(x, z) || y < WATER_Y + 3 || y > 70)
        continue;
      const slope = Math.abs(track.groundHeight(x + 4, z) - y) + Math.abs(track.groundHeight(x, z + 4) - y);
      if (slope > 1.1) continue; // only where the ground is level enough to mow
      colliders.addZone(x, z, 9);
      const yaw0 = rnd() * 6.28;
      for (let k = 0, c = 2 + Math.floor(rnd() * 4); k < c; k++) {
        const bx = x + (rnd() - 0.5) * 11,
          bz = z + (rnd() - 0.5) * 11;
        bales.push(M(bx, track.groundHeight(bx, bz) - 0.06, bz, yaw0 + (rnd() - 0.5) * 0.5));
        colliders.addCircle(bx, bz, 0.85);
      }
    }
    inst(bale, new THREE.MeshStandardMaterial({ color: '#c9b26a', roughness: 1 }), bales);
  }

  // every lamp head and warning light is one soft dot, drawn in a single pass
  const dots = (arr, colour, size) => {
    if (!arr.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    const mat = new THREE.PointsMaterial({
      map: glowTex,
      color: colour,
      size,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const p = new THREE.Points(g, mat);
    p.frustumCulled = false;
    group.add(p);
    return mat;
  };
  const lampGlow = dots(lampPoints, '#ffd9a0', 4.5);
  const mastGlow = dots(mastLights, '#ff2a1a', 9);
  if (lampGlow) nightMats.push([lampGlow, 'opacity', 0, 0.95]);
  let night = 0;

  group.userData.stands = stands;
  group.userData.setNight = (k) => {
    night = k;
    for (const [mat, key, day, dark] of nightMats) mat[key] = day + (dark - day) * k;
  };
  group.userData.update = (t) => {
    for (const w of turbines) w.rotor.rotation.z = t * w.speed + w.phase;
    if (mastGlow) mastGlow.opacity = (0.25 + 0.75 * night) * (t % 1.6 < 0.8 ? 1 : 0.1);
  };
  return group;
}
