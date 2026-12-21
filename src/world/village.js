// The two villages. Every house is built from real parts (plastered or stone walls, window frames,
// sills, shutters, a tiled roof with thickness, gutters, chimney pots), all covered in photographs of
// the real materials. Each village is then joined into a handful of meshes, so it stays cheap to draw.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ROAD_HALF, WATER_Y, COAST, THEME } from '../track/track.js';
import { makeRng } from './scenery.js';
import { metres } from './photo.js';

// What you see through a window: a dark room behind curtains, and the same with a lamp on.
function curtains() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 96;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 40, 4, 32, 48, 60);
  gr.addColorStop(0, '#ffdf9e');
  gr.addColorStop(1, '#b5702c');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 96);
  for (const [x0, dir] of [
    [0, 1],
    [64, -1],
  ])
    for (let k = 0; k < 6; k++) {
      g.fillStyle = k % 2 ? '#d9a86a' : '#c08d50';
      g.fillRect(x0 + dir * k * 3 - (dir < 0 ? 3 : 0), 0, 3, 96);
    }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildVillages(track, info, colliders, photo) {
  if (THEME === 'kerala') {
    const g = new THREE.Group();
    g.userData = { centres: [], smokes: [], wallMats: [] };
    return g;
  } // a real-map route has its own buildings
  const { N, px, pz } = track;
  const { fx, fz, curv } = info;
  const rnd = makeRng(4242);
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  // find the two straightest stretches, well away from the start and from each other
  const SPAN = Math.round(110 / track.spacing),
    scores = [];
  for (let i = 300; i < N - 300; i += 10) {
    let s = 0;
    for (let k = -SPAN; k <= SPAN; k += 4) s = Math.max(s, Math.abs(curv[(i + k + N) % N]));
    scores.push([s, i]);
  }
  scores.sort((a, b) => a[0] - b[0]);
  const centres = [];
  for (const [, i] of scores) {
    if (centres.every((c) => Math.min(Math.abs(c - i), N - Math.abs(c - i)) > N / 4)) centres.push(i);
    if (centres.length === 2) break;
  }

  const real = (name, o = {}) =>
    new THREE.MeshStandardMaterial({ ...photo.surf[name], roughness: 0.92, vertexColors: true, ...o });
  const pane = { color: '#141b21', roughness: 0.06, metalness: 0.25, envMapIntensity: 1.5 };
  const mats = {
    plaster: real('plaster'),
    stone: real('stone'),
    tiles: real('tiles'),
    slate: real('slate'),
    concrete: real('concrete'),
    paint: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65 }),
    glass: new THREE.MeshStandardMaterial(pane),
    lit: new THREE.MeshStandardMaterial({
      ...pane,
      emissive: '#ffffff',
      emissiveMap: curtains(),
      emissiveIntensity: 0,
    }),
  };
  mats.plaster.color.setScalar(1.45);
  mats.stone.color.setScalar(1.35);
  mats.slate.color.setScalar(1.2); // the photos were taken in flat light
  const SIZE = { plaster: 2, stone: 2, tiles: 2.6, slate: 1.5, concrete: 2.7, paint: 1 };

  const group = new THREE.Group(),
    smokes = [];
  const M = new THREE.Matrix4(),
    E = new THREE.Euler(),
    Q = new THREE.Quaternion(),
    ONE = new THREE.Vector3(1, 1, 1),
    V = new THREE.Vector3(),
    C = new THREE.Color();

  for (const c of centres) {
    const bins = {};
    for (let k = -4; k <= 4; k++)
      for (const sgn of [-1, 1]) {
        if (THEME === 'city') continue; // the city has its own buildings
        if (rnd() < (COAST && sgn < 0 ? 0.65 : 0.22)) continue; // leave gaps, and on the coast a view of the sea
        const i = (c + k * Math.round(19 / track.spacing) + Math.floor((rnd() - 0.5) * 4) + N) % N;
        const w = 7.4 + rnd() * 3.2,
          d = 6.2 + rnd() * 1.8,
          two = rnd() < 0.6,
          h = two ? 5.5 : 3.1,
          roofH = d * (0.36 + rnd() * 0.12);
        const off = (ROAD_HALF + 4.5 + d / 2 + rnd() * 6) * sgn;
        const x = px[i] - fz[i] * off,
          z = pz[i] + fx[i] * off;
        if (colliders.blocked(x, z)) continue;
        let y = Infinity;
        for (const [ox, oz] of [
          [0, 0],
          [w / 2, d / 2],
          [-w / 2, d / 2],
          [w / 2, -d / 2],
          [-w / 2, -d / 2],
        ])
          y = Math.min(y, track.groundHeight(x + ox, z + oz));
        if (y < WATER_Y + 1.5) continue;
        const yaw = Math.atan2(fz[i] * sgn, -fx[i] * sgn) + (rnd() - 0.5) * 0.12; // the front door faces the road
        const place = new THREE.Matrix4().compose(
          new THREE.Vector3(x, y + 0.35, z),
          new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw),
          ONE,
        );

        // adds one part to the pile for its material, in the house's own space
        const add = (mat, geo, colour = '#ffffff', at = [0, 0, 0], turn = [0, 0, 0]) => {
          const g = mat === 'glass' || mat === 'lit' ? geo.toNonIndexed() : metres(geo, SIZE[mat]);
          g.applyMatrix4(M.compose(V.set(...at), Q.setFromEuler(E.set(...turn)), ONE)).applyMatrix4(place);
          C.set(colour);
          const n = g.attributes.position.count,
            col = new Float32Array(n * 3);
          for (let v = 0; v < n; v++) {
            col[v * 3] = C.r;
            col[v * 3 + 1] = C.g;
            col[v * 3 + 2] = C.b;
          }
          g.setAttribute('color', new THREE.BufferAttribute(col, 3));
          (bins[mat] ||= []).push(g);
        };
        const box = (a, b, e) => new THREE.BoxGeometry(a, b, e);

        const stoneHouse = rnd() < 0.3,
          wall = stoneHouse ? 'stone' : 'plaster';
        const wallCol = stoneHouse
          ? pick(['#ffffff', '#e8ddcc', '#d8d4cc'])
          : pick(['#fffaf0', '#f3dcb8', '#ecc9a0', '#dfe2d6', '#f2e2ae', '#e9c8b4']);
        const trim = pick(['#f4f1e8', '#f4f1e8', '#5c4632', '#3b4a44']),
          shut = pick(['#3f6a52', '#6e2f28', '#39566e', '#5c4632', '#7b8a86']);
        const roof = rnd() < 0.68 ? 'tiles' : 'slate',
          roofCol = roof === 'tiles' ? pick(['#ffffff', '#e6cfc0', '#cdb3a4']) : '#ffffff';

        add(wall, box(w, h + 2.5, d), wallCol, [0, (h + 2.5) / 2 - 2.5, 0]); // carries on below ground, so it never floats
        add('stone', box(w + 0.12, 3, d + 0.12), '#cfcac0', [0, -1.05, 0]); // stone footing
        if (!stoneHouse && rnd() < 0.5)
          for (const sx of [-1, 1])
            for (let q = 0; q * 0.5 < h - 0.3; q++)
              add('stone', box(q % 2 ? 0.5 : 0.75, 0.46, 0.1), '#e2dccf', [
                sx * (w / 2 - (q % 2 ? 0.22 : 0.345)),
                0.7 + q * 0.5,
                d / 2,
              ]); // corner stones

        // gable ends
        for (const sx of [-1, 1]) {
          const g = new THREE.BufferGeometry(),
            e = (sx * w) / 2;
          const tri =
            sx > 0 ? [e, h, d / 2, e, h, -d / 2, e, h + roofH, 0] : [e, h, -d / 2, e, h, d / 2, e, h + roofH, 0];
          g.setAttribute('position', new THREE.Float32BufferAttribute(tri, 3));
          g.computeVertexNormals();
          g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0], 2));
          add(wall, g, wallCol);
        }
        // the roof: two slabs with real thickness, a ridge, barge boards, gutters and a downpipe
        const pitch = Math.atan2(roofH, d / 2),
          OVER = 0.5,
          slope = d / 2 / Math.cos(pitch) + OVER,
          T = 0.14;
        for (const s of [1, -1]) {
          const mid = slope / 2,
            zc = Math.cos(pitch) * mid + (Math.sin(pitch) * T) / 2,
            yc = h + roofH - Math.sin(pitch) * mid + (Math.cos(pitch) * T) / 2 + 0.01;
          // the tiles are laid on before the slab is tilted, so their rows run level along the roof
          add(
            roof,
            box(w + 0.8, slope, T),
            roofCol,
            [0, yc, s * zc],
            [s > 0 ? pitch - Math.PI / 2 : Math.PI / 2 - pitch, s > 0 ? 0 : Math.PI, 0],
          );
          for (const sx of [-1, 1])
            add('paint', box(0.05, 0.2, slope), trim, [sx * (w / 2 + 0.41), yc - 0.07, s * zc], [s * pitch, 0, 0]);
          const gy = h + roofH - Math.sin(pitch) * slope,
            gz = s * (Math.cos(pitch) * slope + 0.07);
          add('paint', new THREE.CylinderGeometry(0.075, 0.075, w + 0.8, 7, 1, false).rotateZ(Math.PI / 2), '#3a3d40', [
            0,
            gy,
            gz,
          ]);
          add('paint', new THREE.CylinderGeometry(0.045, 0.045, gy + 0.6, 6), '#3a3d40', [
            w / 2 - 0.18,
            gy / 2 - 0.3,
            s * (d / 2 + 0.08),
          ]);
        }
        add(
          roof,
          new THREE.CylinderGeometry(0.13, 0.13, w + 0.82, 8).rotateZ(Math.PI / 2),
          roof === 'tiles' ? '#d9b8a6' : '#b8bcc0',
          [0, h + roofH + 0.1, 0],
        );

        // chimney with a cap and two clay pots
        const cx = (rnd() < 0.5 ? -1 : 1) * w * 0.3,
          cz = -d * 0.12,
          top = h + roofH + 0.95;
        add('stone', box(0.95, roofH + 1.1, 0.62), '#c9b8a8', [cx, top - (roofH + 1.1) / 2, cz]);
        add('concrete', box(1.1, 0.1, 0.76), '#ffffff', [cx, top + 0.03, cz]);
        for (const e of [-0.22, 0.22])
          add('paint', new THREE.CylinderGeometry(0.1, 0.13, 0.42, 9), '#a8563a', [cx + e, top + 0.28, cz]);
        if (rnd() < 0.4) smokes.push(new THREE.Vector3(cx, top + 0.5, cz).applyMatrix4(place));

        // a window: panes set back behind a raised frame, glazing bars, a sill and shutters
        const win = (u, v, ww, wh, side, shutters) => {
          // side 0 front, 1 right, 2 back, 3 left; u along the wall, v up it
          const ry = (side * Math.PI) / 2,
            dist = side % 2 ? w / 2 : d / 2,
            sn = Math.sin(ry),
            cs = Math.cos(ry);
          const put = (mat, geo, col, a, b, out) =>
            add(mat, geo, col, [cs * a + sn * (dist + out), b, -sn * a + cs * (dist + out)], [0, ry, 0]);
          put(rnd() < 0.55 ? 'lit' : 'glass', new THREE.PlaneGeometry(ww, wh), '#ffffff', u, v, 0.015);
          for (const e of [-1, 1]) {
            put('paint', box(0.09, wh + 0.18, 0.1), trim, u + e * (ww / 2 + 0.045), v, 0.04);
            put('paint', box(ww, 0.09, 0.1), trim, u, v + e * (wh / 2 + 0.045), 0.04);
            if (shutters) {
              put('paint', box(ww * 0.5, wh + 0.1, 0.045), shut, u + e * (ww * 0.75 + 0.12), v, 0.035);
              for (let q = 0; q < 7; q++)
                put(
                  'paint',
                  box(ww * 0.4, 0.05, 0.02),
                  shut,
                  u + e * (ww * 0.75 + 0.12),
                  v - wh / 2 + (q + 0.6) * (wh / 7.2),
                  0.065,
                );
            }
          }
          put('paint', box(0.045, wh, 0.05), trim, u, v, 0.03);
          put('paint', box(ww, 0.04, 0.045), trim, u, v + wh * 0.16, 0.03);
          put('concrete', box(ww + 0.4, 0.08, 0.2), '#ffffff', u, v - wh / 2 - 0.13, 0.08);
        };
        const cols = w > 9 ? 3 : 2,
          doorCol = cols === 3 ? 1 : -1;
        for (let floor = 0; floor < (two ? 2 : 1); floor++) {
          const v = 1.55 + floor * 2.55;
          for (let q = 0; q < cols; q++) {
            if (floor === 0 && q === doorCol) continue;
            win(((q + 0.5) / cols - 0.5) * (w - 0.8), v, 0.95, 1.25, 0, true);
          }
          for (const side of [1, 3]) if (rnd() < 0.75) win((rnd() - 0.5) * d * 0.3, v, 0.85, 1.15, side, false);
          for (let q = 0; q < 2; q++) win((q - 0.5) * w * 0.5, v, 0.9, 1.15, 2, false);
        }
        if (rnd() < 0.5) for (const side of [1, 3]) win(0, h + roofH * 0.36, 0.6, 0.75, side, false); // attic
        // the door, its frame, a step, and a little roof over it
        add('paint', box(1.0, 2.1, 0.08), shut, [0, 1.1, d / 2 + 0.03]);
        for (const [a, b] of [
          [-0.24, 1.65],
          [0.24, 1.65],
          [-0.24, 0.7],
          [0.24, 0.7],
        ])
          add('paint', box(0.34, 0.7, 0.03), shut, [a, b, d / 2 + 0.08]);
        add('paint', new THREE.SphereGeometry(0.04, 8, 6), '#c9a44a', [0.4, 1.05, d / 2 + 0.11]);
        for (const e of [-1, 1]) add('paint', box(0.12, 2.25, 0.16), trim, [e * 0.56, 1.12, d / 2 + 0.04]);
        add('paint', box(1.24, 0.13, 0.16), trim, [0, 2.24, d / 2 + 0.04]);
        add('concrete', box(1.6, 0.6, 0.9), '#ffffff', [0, -0.22, d / 2 + 0.45]);
        if (rnd() < 0.6) add(roof, box(1.9, 0.07, 1.0), roofCol, [0, 2.58, d / 2 + 0.46], [0.36, 0, 0]);

        // some have a lean-to at one end
        if (rnd() < 0.4) {
          const s = rnd() < 0.5 ? -1 : 1,
            lw = 2.7,
            ld = d * 0.75,
            lh = 2.2;
          add(wall, box(lw, lh + 2.5, ld), wallCol, [s * (w / 2 + lw / 2), (lh - 2.5) / 2, 0]);
          add(
            roof,
            box(lw + 0.45, ld + 0.4, 0.1).rotateX(-Math.PI / 2),
            roofCol,
            [s * (w / 2 + lw / 2 + 0.15), lh + 0.3, 0],
            [0, 0, -s * 0.22],
          );
          for (let q = 0; q < 5; q++)
            add('paint', box(0.41, 1.95, 0.06), q % 2 ? shut : '#6d5a47', [
              s * (w / 2 + lw / 2) + (q - 2) * 0.42,
              1.0,
              ld / 2 + 0.03,
            ]);
          const a = s * (w / 2 + lw / 2);
          colliders.addCircle(x + Math.cos(yaw) * a, z - Math.sin(yaw) * a, 1.9);
        }

        colliders.addZone(x, z, Math.max(w, d) * 0.5 + 6.5); // no trees or grass inside or right beside it
        for (const e of [-0.3, 0, 0.3])
          colliders.addCircle(x + Math.cos(yaw) * w * e, z - Math.sin(yaw) * w * e, d * 0.52);
      }
    for (const [name, list] of Object.entries(bins)) {
      const mesh = new THREE.Mesh(mergeGeometries(list), mats[name]);
      mesh.castShadow = name !== 'glass' && name !== 'lit';
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  }
  group.userData.centres = centres;
  group.userData.smokes = smokes;
  group.userData.wallMats = [mats.lit];
  return group;
}
