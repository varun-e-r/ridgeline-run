// What makes the coast road a coast: a lighthouse whose beam sweeps round at night, a stone harbour
// with fishing boats, and sailing boats out at sea. Only built on the coast route.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ROAD_HALF, WATER_Y } from '../track/track.js';
import { makeRng } from './scenery.js';
import { glowTexture } from '../vehicles/carModel.js';
import { metres } from './photo.js';

const C = new THREE.Color();
function paint(geo, colour) {
  const g = geo.index ? geo.toNonIndexed() : geo,
    n = g.attributes.position.count,
    col = new Float32Array(n * 3);
  C.set(colour);
  for (let v = 0; v < n; v++) {
    col[v * 3] = C.r;
    col[v * 3 + 1] = C.g;
    col[v * 3 + 2] = C.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.deleteAttribute('uv');
  return g;
}
// A boat's hull from cross-sections: pointed bow at +z, flat stern. y = 0 is the waterline.
function hull(len, beam, high, deep) {
  const S = 12,
    pos = [],
    idx = [];
  for (let k = 0; k <= S; k++) {
    const t = k / S,
      z = (t - 0.5) * len,
      w =
        (beam / 2) *
        Math.pow(Math.max(0, 1 - Math.pow(Math.max(0, (t - 0.35) / 0.65), 2.4)), 0.8) *
        (0.82 + 0.18 * Math.min(1, t / 0.25)),
      top = high * (1 + 0.5 * t * t);
    pos.push(
      -w,
      top,
      z,
      -w * 0.8,
      0,
      z - t * 0.15 * high,
      0,
      -deep,
      z * 0.92,
      w * 0.8,
      0,
      z - t * 0.15 * high,
      w,
      top,
      z,
    );
    if (k < S)
      for (let p = 0; p < 4; p++) {
        const a = k * 5 + p;
        idx.push(a, a + 5, a + 1, a + 1, a + 5, a + 6);
      }
    if (k < S) {
      const a = k * 5;
      idx.push(a, a + 4, a + 5, a + 4, a + 9, a + 5);
    } // deck
  }
  idx.push(0, 1, 2, 0, 2, 4, 2, 3, 4); // stern
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const flat = g.toNonIndexed();
  flat.computeVertexNormals();
  return flat;
}
const box = (a, b, c, x, y, z) => new THREE.BoxGeometry(a, b, c).translate(x, y, z);
function fishingBoat(colour, trim) {
  return mergeGeometries([
    paint(hull(8.4, 2.9, 0.95, 0.7), colour),
    paint(box(2.5, 0.12, 7.0, 0, 1.08, -0.5), '#8a6f50'),
    paint(box(1.7, 1.75, 2.0, 0, 2.0, 0.7), '#eeece4'),
    paint(box(1.95, 0.12, 2.3, 0, 2.93, 0.7), trim),
    paint(box(1.74, 0.55, 1.6, 0, 2.3, 0.75), '#1b262c'),
    paint(box(1.3, 0.55, 2.04, 0, 2.3, 0.7), '#1b262c'),
    paint(new THREE.CylinderGeometry(0.05, 0.07, 3.4, 6).translate(0, 4.3, -0.5), '#5a4a38'),
    paint(new THREE.CylinderGeometry(0.04, 0.04, 3.2, 5).rotateX(1.05).translate(0, 3.6, -1.9), '#5a4a38'),
    paint(box(1.1, 0.5, 0.9, 0.4, 1.35, -2.6), '#3b6ea0'),
    paint(box(0.8, 0.4, 0.7, -0.6, 1.3, -1.7), '#c8622a'),
  ]);
}
function sailBoat(colour) {
  const sail = (pts) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3));
    g.computeVertexNormals();
    return g;
  };
  return mergeGeometries([
    paint(hull(9.5, 2.7, 0.9, 0.8), colour),
    paint(box(1.3, 0.5, 2.6, 0, 1.3, 0), '#f2f0ea'),
    paint(new THREE.CylinderGeometry(0.06, 0.08, 12.5, 6).translate(0, 7, 0.8), '#c9ccd0'),
    paint(
      sail([
        [0, 13, 0.7],
        [0, 2.1, 0.7],
        [0.7, 2.1, -3.9],
      ]),
      '#fbfaf5',
    ),
    paint(
      sail([
        [0, 11.6, 0.95],
        [0.5, 1.7, 1.0],
        [0, 1.6, 4.6],
      ]),
      '#f1efe8',
    ),
  ]);
}

export function buildCoast(track, info, colliders, centres, photo) {
  const { N, px, py, pz } = track,
    group = new THREE.Group(),
    rnd = makeRng(909);
  const painted = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide });
  const sea = (i, d) => [px[i] + info.fz[i] * d, pz[i] - info.fx[i] * d]; // d metres from the road, towards the sea
  const shore = (i) => {
    for (let d = ROAD_HALF + 4; d < 130; d += 1.5) {
      const [x, z] = sea(i, d);
      if (track.groundHeight(x, z) < WATER_Y) return d;
    }
    return 0;
  };
  const n = {},
    floats = [];
  const glowTex = glowTexture(),
    glow = (colour, size) => {
      const s = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTex,
          color: colour,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          fog: false,
        }),
      );
      s.scale.setScalar(size);
      return s;
    };
  const spots = {};

  // ----- the lighthouse, on the highest headland
  let light = null,
    beam = null,
    lampMat = null;
  {
    let best = null;
    for (let i = Math.round(N * 0.06); i < N * 0.94; i += 4) {
      const edge = shore(i);
      if (edge < 34) continue;
      const d = Math.min(edge - 16, 46),
        [x, z] = sea(i, d),
        y = track.groundHeight(x, z);
      track.nearest(x, z, -1, n);
      if (n.d < 20 || colliders.blocked(x, z) || y < 5) continue;
      const score = y + edge * 0.25;
      if (!best || score > best.score) best = { score, i, x, z, y };
    }
    if (best) {
      const { x, z } = best;
      let y = best.y;
      for (const [a, b] of [
        [3, 0],
        [-3, 0],
        [0, 3],
        [0, -3],
      ])
        y = Math.min(y, track.groundHeight(x + a, z + b));
      const H = 23,
        bands = [],
        r = (t) => 3.0 - 1.15 * t;
      for (let k = 0; k < 5; k++)
        bands.push(
          paint(
            new THREE.CylinderGeometry(r((k + 1) / 5), r(k / 5), H / 5, 28, 1, true).translate(
              0,
              (H / 5) * (k + 0.5),
              0,
            ),
            k % 2 ? '#b23327' : '#f0eee8',
          ),
        );
      const rails = [];
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2;
        rails.push(paint(box(0.05, 1.0, 0.05, Math.cos(a) * 2.5, H + 0.75, Math.sin(a) * 2.5), '#2b3138'));
      }
      const house = mergeGeometries([
        paint(box(6.4, 4.4, 5.0, 0, 1.0, 6.6), '#f0eee8'),
        paint(
          new THREE.CylinderGeometry(0.02, 4.4, 2.1, 4, 1)
            .rotateY(Math.PI / 4)
            .scale(1.08, 1, 0.86)
            .translate(0, 4.25, 6.6),
          '#5d4a44',
        ),
        paint(box(0.95, 2.0, 0.1, 0, 1.7, 9.13), '#27506b'),
        paint(box(1.0, 1.0, 0.1, 2, 1.9, 9.13), '#1b262c'),
        paint(box(1.0, 1.0, 0.1, -2, 1.9, 9.13), '#1b262c'),
      ]);
      const tower = new THREE.Mesh(
        mergeGeometries([
          ...bands,
          house,
          ...rails,
          paint(new THREE.CylinderGeometry(3.3, 3.6, 4, 28).translate(0, -1.4, 0), '#8f8a80'),
          paint(new THREE.CylinderGeometry(2.65, 2.2, 0.35, 28).translate(0, H + 0.17, 0), '#2b3138'),
          paint(new THREE.TorusGeometry(2.5, 0.05, 6, 32).rotateX(Math.PI / 2).translate(0, H + 1.25, 0), '#2b3138'),
          paint(new THREE.CylinderGeometry(0.1, 1.75, 1.5, 20).translate(0, H + 3.55, 0), '#b23327'),
          paint(new THREE.SphereGeometry(0.24, 10, 8).translate(0, H + 4.4, 0), '#2b3138'),
          ...[4.5, 10, 15.5].map((h, k) =>
            paint(
              box(0.7, 1.1, 0.2, 0, 0, 0)
                .rotateY(0)
                .translate(0, h, r(h / H) - 0.02),
              '#1b262c',
            ),
          ),
        ]),
        painted,
      );
      lampMat = new THREE.MeshStandardMaterial({
        color: '#dfe9ee',
        roughness: 0.08,
        metalness: 0.2,
        emissive: '#ffe9b0',
        emissiveIntensity: 0.15,
      });
      const lantern = new THREE.Mesh(
        new THREE.CylinderGeometry(1.35, 1.35, 2.5, 16).translate(0, H + 1.55, 0),
        lampMat,
      );
      light = new THREE.Group();
      light.position.set(x, y, z);
      light.rotation.y = Math.atan2(px[best.i] - x, pz[best.i] - z);
      for (const m of [tower, lantern]) {
        m.castShadow = m.receiveShadow = true;
        light.add(m);
      }
      // two beams, brightest at the lamp and fading out
      const L = 260,
        cones = [];
      for (const s of [1, -1]) {
        const g = new THREE.CylinderGeometry(0.8, 10, L, 28, 1, true).translate(0, -L / 2, 0);
        cones.push(g.rotateZ((s * Math.PI) / 2));
      }
      beam = new THREE.Mesh(
        mergeGeometries(cones),
        new THREE.ShaderMaterial({
          uniforms: { uK: { value: 0 } },
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
          vertexShader:
            'varying vec3 vN, vV; varying float vA; void main() { vA = abs(position.x) / 260.0; vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -p.xyz; gl_Position = projectionMatrix * p; }',
          // soft at its edges, and thinning out with distance
          fragmentShader:
            'uniform float uK; varying vec3 vN, vV; varying float vA; void main() { float e = pow(abs(dot(normalize(vN), normalize(vV))), 1.6); gl_FragColor = vec4(vec3(1.0, 0.92, 0.74) * uK * e * pow(1.0 - vA, 2.2), 1.0); }',
        }),
      );
      beam.position.y = H + 1.6;
      beam.frustumCulled = false;
      beam.visible = false;
      beam.halo = glow('#ffe6ac', 16);
      beam.halo.position.y = H + 1.6;
      light.add(beam, beam.halo);
      group.add(light);
      colliders.addCircle(x, z, 3.6);
      colliders.addZone(x, z, 13);
      spots.light = { i: best.i, x, y, z };
    }
  }

  // ----- the harbour: below the village that is nearer the water, or failing that the lowest stretch
  {
    let h = -1,
      low = 1e9;
    const wanted = centres.length
      ? centres.flatMap((c) => [-60, -40, -20, 0, 20, 40, 60].map((k) => (c + k + N) % N))
      : [];
    for (const list of [wanted, Array.from({ length: Math.floor(N / 10) }, (_, k) => k * 10)]) {
      for (const i of list) {
        const d = shore(i);
        if (!d || d > 62 || i < N * 0.04 || i > N * 0.95) continue;
        const s = py[i] * 1.5 + d * 0.3;
        if (s < low) {
          low = s;
          h = i;
        }
      }
      if (h >= 0) break;
    }
    if (h >= 0) {
      const d0 = shore(h),
        yaw = Math.atan2(info.fz[h], -info.fx[h]),
        [hx, hz] = sea(h, d0); // local +z is out to sea
      const g = new THREE.Group();
      g.position.set(hx, WATER_Y, hz);
      g.rotation.y = yaw;
      const stone = new THREE.MeshStandardMaterial({ ...photo.surf.stone, roughness: 1 });
      const pier = [
        metres(box(5.2, 7, 46, 0, -2.0, 15), 2),
        metres(box(26, 7, 5.2, 10.4, -2.0, 40.5), 2),
        metres(box(0.9, 1.0, 46, -2.1, 2.0, 15), 2),
        metres(box(26, 1.0, 0.9, 10.4, 2.0, 42.6), 2),
      ];
      const wall = new THREE.Mesh(mergeGeometries(pier), stone);
      wall.castShadow = wall.receiveShadow = true;
      g.add(wall);
      const bits = [];
      for (let k = 0; k < 8; k++)
        bits.push(paint(new THREE.CylinderGeometry(0.16, 0.2, 0.6, 10).translate(2.2, 1.8, 2 + k * 4.4), '#23282c'));
      for (let k = 0; k < 16; k++) {
        const a = -0.9 + rnd() * 1.6,
          b = 4 + rnd() * 30;
        bits.push(
          paint(
            box(0.8, 0.5, 0.6, 0, 0, 0)
              .rotateY(rnd() * 3)
              .translate(a, 1.76 + (rnd() < 0.3 ? 0.5 : 0), b),
            ['#a9854e', '#3b6ea0', '#c8622a', '#7f8d6b'][k % 4],
          ),
        );
      }
      bits.push(
        paint(new THREE.CylinderGeometry(0.75, 0.95, 4.6, 16).translate(21.5, 3.8, 40.3), '#3f7d58'),
        paint(new THREE.CylinderGeometry(0.1, 0.8, 0.8, 16).translate(21.5, 6.6, 40.3), '#e9e7e0'),
      );
      const small = new THREE.Mesh(mergeGeometries(bits), painted);
      small.castShadow = true;
      g.add(small);
      const green = glow('#58ff9a', 5);
      green.position.set(21.5, 6.4, 40.3);
      g.add(green);
      spots.green = green;
      const COL = [
        ['#2f6a8a', '#b23327'],
        ['#b23327', '#f0eee8'],
        ['#f0eee8', '#27506b'],
        ['#3f7d58', '#f0eee8'],
        ['#d9a12e', '#27506b'],
      ];
      COL.forEach(([a, b], k) => {
        const m = new THREE.Mesh(fishingBoat(a, b), painted);
        m.castShadow = true;
        const at = k < 3 ? [4.5, 9 + k * 10.5, 0.02 * k] : [11 + (k - 3) * 9, 24 - (k - 3) * 6, 0.9 + k * 0.6];
        m.position.set(at[0], 0, at[1]);
        m.rotation.set(0, at[2], 0, 'YXZ');
        g.add(m);
        floats.push({ m, ph: rnd() * 6, k: 1 });
      });
      group.add(g);
      colliders.addZone(hx, hz, 14);
      spots.harbour = { i: h, x: hx, z: hz };
    }
  }

  // ----- sailing boats, slowly going round the island
  const sails = [];
  ['#f4f2ec', '#27506b', '#f4f2ec', '#8c2f28', '#f4f2ec', '#2d3f36', '#f4f2ec'].forEach((c, k) => {
    const m = new THREE.Mesh(sailBoat(c), painted);
    m.rotation.order = 'YXZ';
    m.scale.setScalar(1.15);
    group.add(m);
    sails.push({
      m,
      a: (k / 7) * Math.PI * 2 + rnd() * 0.5,
      r: 1010 + rnd() * 260,
      dir: k % 2 ? 1 : -1,
      ph: rnd() * 6,
    });
  });

  let night = 0;
  group.userData = {
    spots,
    setNight(k) {
      night = k;
      if (lampMat) lampMat.emissiveIntensity = 0.15 + 5 * k;
    },
    update(t, p) {
      for (const f of floats) {
        f.m.position.y = 0.1 * Math.sin(t * 1.1 + f.ph);
        f.m.rotation.z = 0.045 * Math.sin(t * 1.4 + f.ph);
        f.m.rotation.x = 0.02 * Math.sin(t * 0.9 + f.ph);
      }
      for (const s of sails) {
        const a = s.a + (s.dir * t * 2.6) / s.r;
        s.m.position.set(Math.cos(a) * s.r, WATER_Y + 0.12 * Math.sin(t + s.ph), Math.sin(a) * s.r);
        s.m.rotation.set(
          0.02 * Math.sin(t * 0.8 + s.ph),
          Math.atan2(-Math.sin(a) * s.dir, Math.cos(a) * s.dir),
          0.16 + 0.03 * Math.sin(t * 0.7 + s.ph),
        );
      }
      if (beam) {
        beam.rotation.y = t * 0.62;
        beam.visible = night > 0.05;
        beam.material.uniforms.uK.value = 0.2 * night;
        // the lamp flashes as the beam swings past you
        const b = Math.atan2(-(p.z - light.position.z), p.x - light.position.x) - beam.rotation.y - light.rotation.y,
          face = Math.pow(Math.abs(Math.cos(b)), 60);
        beam.halo.material.opacity = night * (0.35 + 0.65 * face);
        beam.halo.scale.setScalar(12 + 34 * face);
      }
      if (spots.green) spots.green.material.opacity = night * (t % 3 < 1.5 ? 0.9 : 0.1);
    },
  };
  return group;
}
