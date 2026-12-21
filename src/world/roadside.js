// The smaller things beside the road: painted grid slots, a covered stretch of road (a rock-fall
// gallery), a café, bus shelters, field fences, tyre walls, distance markers and parked cars.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ROAD_HALF, WATER_Y } from '../track/track.js';
import { makeRng } from './scenery.js';
import { metres } from './photo.js';
import { buildFromTemplate } from '../vehicles/carModel.js';

const GRID = Array.from({ length: 8 }, (_, k) => [10 + 7 * k, k % 2 ? 1.8 : -1.8]); // the same places race.js starts the cars from

export function buildRoadside(track, info, colliders, centres, photo, knock) {
  const { N, px, py, pz } = track;
  const ds = track.spacing;
  const group = new THREE.Group();
  const rnd = makeRng(5150);
  const J = (i) => ((Math.round(i) % N) + N) % N;
  const at = (i, lat) => {
    const j = J(i);
    const x = px[j] - info.fz[j] * lat,
      z = pz[j] + info.fx[j] * lat;
    return [x, track.groundHeight(x, z, j), z];
  };
  const along = (i) => Math.atan2(info.fx[J(i)], info.fz[J(i)]);
  const face = (i, sgn) => Math.atan2(info.fz[J(i)] * sgn, -info.fx[J(i)] * sgn); // local +z towards the road
  const M = (x, y, z, yaw = 0, s = 1) =>
    new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw),
      new THREE.Vector3(s, s, s),
    );
  const add = (geo, mat, x, y, z, yaw = 0, parent = group) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.y = yaw;
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const inst = (geo, mat, list) => {
    if (!list.length) return;
    const m = new THREE.InstancedMesh(geo, mat, list.length);
    list.mesh = m;
    list.forEach((q, k) => m.setMatrixAt(k, q));
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  };
  const sign = (w, h, draw) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    draw(c.getContext('2d'));
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  const nightMats = [];
  const steel = new THREE.MeshStandardMaterial({ color: '#4a5158', roughness: 0.5, metalness: 0.6 });
  const wood = new THREE.MeshStandardMaterial({ color: '#6d5a47', roughness: 1 });
  const placed = { gallery: 0, fence: 0, tyres: 0, shelters: 0, cafe: false };

  // a strip of paint or wall that follows the road between two samples
  const ribbon = (i0, i1, profile, mat, uvLen = 6) => {
    const pos = [],
      uv = [],
      idx = [],
      P = profile.length;
    for (let i = i0; i <= i1; i++) {
      const j = J(i);
      let run = 0;
      profile.forEach(([lat, up], k) => {
        if (k) run += Math.hypot(lat - profile[k - 1][0], up - profile[k - 1][1]);
        pos.push(px[j] - info.fz[j] * lat, py[j] + up, pz[j] + info.fx[j] * lat);
        uv.push(((i - i0) * ds) / uvLen, run / uvLen);
      });
      if (i < i1)
        for (let k = 0; k < P - 1; k++) {
          const a = (i - i0) * P + k;
          idx.push(a, a + 1, a + P, a + 1, a + P + 1, a + P);
        }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
    return m;
  };

  // ---------- grid slots: a bracket painted at the nose of each starting place ----------
  {
    const paint = new THREE.MeshStandardMaterial({
      color: '#e8e6de',
      roughness: 0.7,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
      side: THREE.DoubleSide,
    });
    const slot = mergeGeometries([
      new THREE.PlaneGeometry(2.3, 0.14).rotateX(-Math.PI / 2).translate(0, 0, 2.5),
      new THREE.PlaneGeometry(0.14, 1.5).rotateX(-Math.PI / 2).translate(-1.08, 0, 1.8),
      new THREE.PlaneGeometry(0.14, 1.5).rotateX(-Math.PI / 2).translate(1.08, 0, 1.8),
    ]);
    for (const [back, lat] of GRID) {
      const j = J(-back),
        m = add(slot, paint, px[j] - info.fz[j] * lat, py[j] + 0.055, pz[j] + info.fx[j] * lat);
      m.rotation.order = 'YXZ';
      m.rotation.y = along(j);
      m.rotation.x = -Math.atan((py[J(j + 1)] - py[J(j - 1)]) / (2 * ds));
      m.castShadow = false;
    }
  }

  // ---------- the gallery: a concrete roof over the road, a wall on one side and pillars on the other ----------
  {
    const LEN = Math.round(74 / ds);
    const gapTo = (a, b) => Math.min(Math.abs(a - b), N - Math.abs(a - b)) * ds;
    let best = null;
    for (let i = Math.round(N * 0.08); i < N * 0.94 - LEN; i += 4) {
      const mid = i + LEN / 2;
      if (track.off?.(i) || track.off?.(Math.round(i + LEN) % N)) continue;
      if (centres.some((c) => gapTo(c, mid) < 190)) continue;
      const f = i / N;
      if ((f > 0.27 && f < 0.31 + 130 / N) || (f > 0.6 && f < 0.64 + 130 / N)) continue; // the footbridges
      let bend = 0,
        side = 0,
        drop = 0;
      for (let k = -6; k <= LEN + 6; k += 3) {
        bend = Math.max(bend, Math.abs(info.curv[J(i + k)]));
        const l = at(i + k, -12)[1] - py[J(i + k)],
          r = at(i + k, 12)[1] - py[J(i + k)];
        side += r - l;
        drop = Math.max(drop, Math.abs(l), Math.abs(r));
      }
      if (bend > 1 / 260) continue;
      const score = Math.abs(side) - drop * 0.5; // wants a hillside above on one side
      if (!best || score > best.score) best = { i, sgn: side >= 0 ? 1 : -1, score };
    }
    if (best) {
      const { i, sgn } = best,
        W = 6.5,
        H = 5.6;
      const tex = sign(512, 512, (g) => {
        for (const a of [0, 256]) for (const b of [0, 256]) g.drawImage(photo.surf.concrete.map.image, a, b, 256, 256);
        g.fillStyle = 'rgba(40,40,38,0.5)';
        for (const x of [0, 256]) g.fillRect(x, 0, 3, 512); // joints between the pours
        for (let k = 0; k < 40; k++) {
          g.fillStyle = `rgba(45,48,40,${0.05 + rnd() * 0.12})`;
          g.fillRect(rnd() * 512, rnd() * 300, 4 + rnd() * 22, 120 + rnd() * 260);
        } // damp streaks
      });
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      const concrete = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, side: THREE.DoubleSide });
      const s = (v) => v * sgn;
      // the inside is lit by its own lamps as well as by the open side
      const inner = concrete.clone();
      inner.emissive = new THREE.Color('#ffe6c4');
      inner.emissiveMap = tex;
      nightMats.push([inner, 0.28, 0.16]);
      ribbon(
        i,
        i + LEN,
        [
          [s(W), -1],
          [s(W), H],
          [s(-W), H],
          [s(-W - 0.4), H],
        ],
        inner,
      );
      ribbon(
        i,
        i + LEN,
        [
          [s(-W - 0.4), H],
          [s(-W - 0.4), H + 0.7],
          [s(W + 0.8), H + 1.5],
          [s(W + 0.8), -1],
        ],
        concrete,
      );
      // closed ends for the thickness of the roof and wall
      for (const e of [i, i + LEN]) {
        const j = J(e),
          p = ([lat, up]) => [px[j] - info.fz[j] * lat, py[j] + up, pz[j] + info.fx[j] * lat];
        const q = (a, b, c, d) => [...p(a), ...p(b), ...p(c), ...p(a), ...p(c), ...p(d)];
        const g = new THREE.BufferGeometry();
        g.setAttribute(
          'position',
          new THREE.Float32BufferAttribute(
            [
              ...q([s(W), -1], [s(W), H], [s(W + 0.8), H + 1.5], [s(W + 0.8), -1]),
              ...q([s(-W - 0.4), H], [s(-W - 0.4), H + 0.7], [s(W + 0.8), H + 1.5], [s(W), H]),
            ],
            3,
          ),
        );
        g.computeVertexNormals();
        const end = new THREE.Mesh(
          g,
          new THREE.MeshStandardMaterial({ color: '#85857f', roughness: 0.95, side: THREE.DoubleSide }),
        );
        end.castShadow = true;
        group.add(end);
      }
      const pillars = [],
        lamps = [];
      for (let k = 1; k < LEN; k += Math.round(6.5 / ds)) {
        const j = J(i + k),
          [x, , z] = at(i + k, s(-W + 0.1));
        pillars.push(M(x, py[j] + H / 2 - 0.6, z, along(j)));
        colliders.addCircle(x, z, 0.5);
      }
      inst(new THREE.BoxGeometry(0.6, H + 1.2, 0.8), concrete, pillars);
      const lampMat = new THREE.MeshStandardMaterial({ color: '#fff6e0', emissive: '#ffe2b0', emissiveIntensity: 1.2 });
      nightMats.push([lampMat, 1.2, 5]);
      for (let k = 4; k < LEN - 2; k += Math.round(9 / ds)) {
        const j = J(i + k);
        lamps.push(M(px[j], py[j] + H - 0.1, pz[j], along(j)));
      }
      inst(new THREE.BoxGeometry(0.3, 0.12, 1.6), lampMat, lamps);
      for (let k = 0; k <= LEN; k++) {
        const [x, , z] = at(i + k, s(W + 0.45));
        colliders.addCircle(x, z, 0.6);
        if (k % 4 === 0) {
          const j = J(i + k);
          colliders.addZone(px[j], pz[j], 15);
        }
      }
      placed.gallery = J(i + LEN / 2);
    }
  }

  // ---------- in the villages: a café and a bus shelter ----------
  const STEP = Math.round(19 / ds);
  const spot = (c, lat, r) => {
    for (const k of [1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6])
      for (const sgn of [-1, 1]) {
        const i = c + k * STEP - 5,
          [x, y, z] = at(i, sgn * lat);
        if (y < WATER_Y + 1.3 || Math.abs(y - py[J(i)]) > 1.6) continue;
        if (
          [
            [0, 0],
            [r, 0],
            [-r, 0],
            [0, r],
            [0, -r],
          ].some(([a, b]) => colliders.blocked(x + a, z + b))
        )
          continue;
        return { i, sgn, x, y, z };
      }
    return null;
  };
  centres.forEach((c, v) => {
    const b = spot(c, ROAD_HALF + 4.2, 0);
    if (b) {
      const g = new THREE.Group();
      g.position.set(b.x, b.y, b.z);
      g.rotation.y = face(b.i, b.sgn);
      const pane = new THREE.MeshStandardMaterial({
        color: '#b8d0d8',
        transparent: true,
        opacity: 0.28,
        roughness: 0.05,
        metalness: 0.3,
        side: THREE.DoubleSide,
      });
      add(
        new THREE.BoxGeometry(3.6, 0.2, 1.7),
        new THREE.MeshStandardMaterial({ color: '#9a9b97', roughness: 1 }),
        0,
        0,
        0,
        0,
        g,
      );
      add(new THREE.BoxGeometry(3.7, 0.1, 1.8), steel, 0, 2.45, 0, 0, g);
      for (const x of [-1.7, 1.7])
        for (const z of [-0.7, 0.7]) add(new THREE.BoxGeometry(0.07, 2.4, 0.07), steel, x, 1.25, z, 0, g);
      add(new THREE.PlaneGeometry(3.4, 1.9), pane, 0, 1.3, -0.72, 0, g).castShadow = false;
      add(new THREE.PlaneGeometry(1.4, 1.9), pane, -1.7, 1.3, 0, Math.PI / 2, g).castShadow = false;
      add(new THREE.BoxGeometry(2.4, 0.08, 0.4), wood, 0, 0.55, -0.4, 0, g);
      const t = sign(128, 160, (q) => {
        q.fillStyle = '#1d4f91';
        q.fillRect(0, 0, 128, 160);
        q.fillStyle = '#fff';
        q.font = '800 46px system-ui, sans-serif';
        q.textAlign = 'center';
        q.fillText('BUS', 64, 96);
      });
      add(new THREE.BoxGeometry(0.06, 2.8, 0.06), steel, 2.4, 1.4, 0.5, 0, g);
      add(
        new THREE.BoxGeometry(0.5, 0.62, 0.05),
        new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 }),
        2.4,
        2.6,
        0.5,
        0,
        g,
      );
      group.add(g);
      colliders.addCircle(b.x, b.z, 1.4);
      colliders.addZone(b.x, b.z, 4);
      placed.shelters++;
    }
    if (v > 0) return;
    const s = spot(c, ROAD_HALF + 11, 5) || spot(c, ROAD_HALF + 18, 5);
    if (!s) return;
    const g = new THREE.Group();
    g.position.set(s.x, s.y, s.z);
    g.rotation.y = face(s.i, s.sgn);
    const wall = new THREE.MeshStandardMaterial({ ...photo.surf.plaster, color: '#f0dcb6', roughness: 0.95 });
    const win = new THREE.MeshStandardMaterial({
      color: '#2b3a44',
      roughness: 0.1,
      metalness: 0.4,
      emissive: '#ffd79a',
      emissiveIntensity: 0,
    });
    nightMats.push([win, 0, 1.7]);
    add(metres(new THREE.BoxGeometry(9, 6, 5.5), 2), wall, 0, 0.9, -1.6, 0, g);
    add(new THREE.BoxGeometry(9.5, 0.25, 6), steel, 0, 4, -1.6, 0, g);
    for (const x of [-2.6, 2.6]) add(new THREE.BoxGeometry(3, 1.8, 0.08), win, x, 1.5, 1.17, 0, g).castShadow = false;
    add(new THREE.BoxGeometry(1.1, 2.3, 0.1), wood, 0, 1.15, 1.17, 0, g);
    const stripes = sign(512, 64, (q) => {
      for (let k = 0; k < 16; k++) {
        q.fillStyle = k % 2 ? '#f3efe4' : '#2f6b4a';
        q.fillRect(k * 32, 0, 32, 64);
      }
    });
    add(
      new THREE.BoxGeometry(8.8, 0.06, 2).rotateX(0.25),
      new THREE.MeshStandardMaterial({ map: stripes, roughness: 0.9 }),
      0,
      2.85,
      2.1,
      0,
      g,
    );
    const name = new THREE.MeshStandardMaterial({
      map: sign(512, 96, (q) => {
        q.fillStyle = '#2f6b4a';
        q.fillRect(0, 0, 512, 96);
        q.fillStyle = '#f3efe4';
        q.font = '700 58px Georgia, serif';
        q.textAlign = 'center';
        q.fillText('Alder Café', 256, 67);
      }),
      roughness: 0.7,
    });
    add(new THREE.BoxGeometry(4.4, 0.8, 0.08), name, 0, 3.4, 1.2, 0, g);
    const white = new THREE.MeshStandardMaterial({ color: '#ece8dd', roughness: 0.7, side: THREE.DoubleSide });
    for (const x of [-3, 0.9, 3.4]) {
      add(new THREE.CylinderGeometry(0.45, 0.45, 0.05, 18), white, x, 0.75, 3.6, 0, g);
      add(new THREE.CylinderGeometry(0.03, 0.03, 2.5, 6), steel, x, 1.25, 3.6, 0, g);
      add(
        new THREE.ConeGeometry(1.25, 0.5, 8, 1, true),
        new THREE.MeshStandardMaterial({ color: '#b5402c', roughness: 0.9, side: THREE.DoubleSide }),
        x,
        2.5,
        3.6,
        0,
        g,
      );
      for (const e of [-0.75, 0.75]) {
        add(new THREE.BoxGeometry(0.4, 0.05, 0.4), wood, x + e, 0.45, 3.6, 0, g);
        add(new THREE.BoxGeometry(0.05, 0.9, 0.4), wood, x + e * 1.25, 0.45, 3.6, 0, g);
      }
    }
    group.add(g);
    colliders.addZone(s.x, s.z, 9);
    for (const e of [-3, 0, 3])
      colliders.addCircle(
        s.x + Math.cos(g.rotation.y) * e - Math.sin(g.rotation.y) * 1.6,
        s.z - Math.sin(g.rotation.y) * e - Math.cos(g.rotation.y) * 1.6,
        2.9,
      );
    placed.cafe = J(s.i);
  });

  // ---------- post-and-rail fences round the fields ----------
  {
    const posts = [],
      rails = [],
      spots = [],
      SPAN = Math.max(1, Math.round(2.6 / ds));
    for (const sgn of [-1, 1]) {
      let i = 60 + Math.floor(rnd() * 80);
      while (i < N - 90) {
        const n = 10 + Math.floor(rnd() * 34),
          LAT = ROAD_HALF + 10.5;
        let last = null;
        for (let k = 0; k < n; k++) {
          const a = i + k * SPAN,
            [x, y, z] = at(a, sgn * LAT);
          if (
            track.off?.(J(a)) ||
            colliders.blocked(x, z) ||
            y < WATER_Y + 1 ||
            Math.abs(info.curv[J(a)]) > 1 / 90 ||
            (last && Math.abs(y - last[1]) > 1.2)
          ) {
            last = null;
            continue;
          }
          posts.push(M(x, y + 0.5, z, along(a)));
          spots.push([x, y, z, posts.length - 1, last ? rails.length : -1]);
          if (last)
            for (const h of [0.45, 0.95]) {
              const p0 = new THREE.Vector3(last[0], last[1] + h, last[2]),
                d = new THREE.Vector3(x, y + h, z).sub(p0),
                L = d.length();
              rails.push(
                new THREE.Matrix4().compose(
                  p0.addScaledVector(d, 0.5),
                  new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.normalize()),
                  new THREE.Vector3(1, 1, L),
                ),
              );
            }
          last = [x, y, z];
        }
        i += n * SPAN + Math.round((90 + rnd() * 320) / ds);
      }
    }
    inst(new THREE.BoxGeometry(0.11, 1.3, 0.11), wood, posts);
    inst(new THREE.BoxGeometry(0.04, 0.12, 1), wood, rails);
    placed.fence = posts.length;
    // a post goes down with the two rails nailed to it
    for (const [x, y, z, p, r] of spots)
      knock.push({
        x,
        y: y - 0.15,
        z,
        r: 0.25,
        half: [0.07, 0.65, 0.07],
        mass: 0.05,
        metal: false,
        parts: [
          [posts.mesh, p],
          ...(r >= 0
            ? [
                [rails.mesh, r],
                [rails.mesh, r + 1],
              ]
            : []),
        ],
      });
  }

  // ---------- tyre walls at both ends of the pits and either side of the start ----------
  {
    const black = [],
      painted = [];
    const tyre = new THREE.TorusGeometry(0.24, 0.12, 8, 16).rotateX(Math.PI / 2);
    for (const [i0, lat, sgn] of [
      [N - 56, 3.5, 1],
      [N - 56, 3.5, -1],
      [43, 3.5, -1],
      [44, 3.9, 1],
    ])
      for (let k = 0; k < 5; k++) {
        const [x, y, z] = at(i0 + (k * 0.72) / ds, sgn * (ROAD_HALF + lat));
        for (let h = 0; h < 4; h++) {
          const l = h % 2 ? painted : black;
          l.push(M(x, y + 0.12 + h * 0.23, z));
          knock.push({
            x,
            y: y + h * 0.23,
            z,
            r: 0.36,
            half: [0.34, 0.12, 0.34],
            mass: 0.022,
            metal: false,
            parts: [[l, l.length - 1]],
          });
        }
      }
    inst(tyre, new THREE.MeshStandardMaterial({ color: '#17181a', roughness: 0.95 }), black);
    inst(tyre, new THREE.MeshStandardMaterial({ color: '#d9d8d2', roughness: 0.9 }), painted);
    for (const it of knock) for (const p of it.parts) if (p[0].mesh) p[0] = p[0].mesh;
    placed.tyres = black.length + painted.length;
  }

  // ---------- a small stone with the distance on it, every kilometre ----------
  for (let km = 1; km * 1000 < track.length - 200; km++) {
    const i = Math.round((km * 1000) / ds),
      [x, y, z] = at(i, ROAD_HALF + 1.7);
    const t = sign(128, 160, (g) => {
      g.fillStyle = '#e9e7de';
      g.fillRect(0, 0, 128, 160);
      g.fillStyle = '#b3261b';
      g.fillRect(0, 0, 128, 44);
      g.fillStyle = '#17191c';
      g.font = '800 72px system-ui, sans-serif';
      g.textAlign = 'center';
      g.fillText(String(km), 64, 124);
    });
    const stone = new THREE.MeshStandardMaterial({ color: '#e9e7de', roughness: 0.9 }),
      mk = new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 });
    add(new THREE.BoxGeometry(0.42, 0.8, 0.2), [stone, stone, stone, stone, stone, mk], x, y + 0.3, z, along(i));
    colliders.addCircle(x, z, 0.25);
  }

  // ---------- parked cars: only once the traffic models have been loaded for another reason ----------
  let parked = false;
  group.userData.park = (templates) => {
    if (parked || !templates.length) return;
    parked = true;
    centres.forEach((c, v) =>
      [
        [-3, 1],
        [-1, -1],
        [2, 1],
        [4, -1],
      ].forEach(([k, sgn], n) => {
        const i = c + k * STEP + 7,
          j = J(i),
          [x, y, z] = at(i, sgn * (ROAD_HALF + 1.9));
        if (Math.abs(y - py[j]) > 0.5) return;
        const { car, lights } = buildFromTemplate(templates[(v + n) % templates.length], 0);
        car.position.set(x, y + 0.03, z);
        car.rotation.set(
          -Math.atan((py[J(j + 1)] - py[J(j - 1)]) / (2 * ds)) * sgn,
          along(i) + (sgn < 0 ? Math.PI : 0),
          0,
        );
        car.traverse((o) => {
          if (o.isSprite) o.visible = false;
          else if (o.isMesh && o.name !== 'ground-shadow') o.castShadow = true;
        });
        lights.set({});
        group.add(car);
        for (const e of [-1.2, 0, 1.2]) colliders.addCircle(x + info.fx[j] * e, z + info.fz[j] * e, 0.85);
      }),
    );
  };
  group.userData.setNight = (k) => {
    for (const [m, day, dark] of nightMats) m.emissiveIntensity = day + (dark - day) * k;
  };
  group.userData.placed = placed;
  return group;
}
