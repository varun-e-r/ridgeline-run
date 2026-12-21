// Landmarks of the real-map routes, each where it really stands: the Kovalam and Alappuzha lighthouses, the Napier
// Museum, the cricket grounds at Wankhede and Chepauk, Chepauk Palace and the Immaculate Conception
// church in Panaji, the Chinese fishing nets and the old churches of Fort Kochi, Hawa Mahal in Jaipur, India Gate, Vidhana Soudha in Bengaluru, and the rock memorial and Thiruvalluvar statue off Kanyakumari. Simple shapes in their own colours, big enough to know from the road.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ROAD_HALF, REAL, WATER_Y } from '../track/track.js';

// [latitude, longitude, kind, size: [width, depth] in metres]
const LANDMARKS = [
  [8.38289, 76.97965, 'lighthouse', [7, 7]],
  [8.50893, 76.95513, 'napier', [52, 30]],
  [18.93855, 72.82573, 'stadium', [190, 165]],
  [13.06279, 80.27925, 'stadium', [200, 185]],
  [13.06417, 80.28159, 'palace', [70, 24]],
  [15.49858, 73.82972, 'church', [30, 17]],
  [9.96815, 76.24205, 'nets', [60, 14]],
  [9.96585, 76.24253, 'chapel', [16, 36]],
  [26.92393, 75.82674, 'hawa', [50, 14]],
  [28.61291, 77.22951, 'gate', [30, 10]],
  [12.9796, 77.5907, 'soudha', [150, 70]],
  [8.07803, 77.55543, 'memorial', [60, 40]],
  [8.07756, 77.55405, 'statue', [22, 22]],
  [9.4938, 76.3215, 'lighthouse', [7, 7]],
];

function canvasTex(w, h, draw, repeat = false) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, ...o });
function mesh(geo, mat, shadow = true) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = shadow;
  m.receiveShadow = true;
  return m;
}

// ---- the lighthouse: a tapering tower in red and white bands, a gallery and a lantern that turns at night
function lighthouse(_size, night) {
  const g = new THREE.Group(),
    H = 36;
  const bands = canvasTex(64, 256, (c, w, h) => {
    for (let k = 0; k < 8; k++) {
      c.fillStyle = k % 2 ? '#c8281e' : '#f4f1ea';
      c.fillRect(0, (k * h) / 8, w, h / 8);
    }
  });
  g.add(mesh(new THREE.CylinderGeometry(2.2, 3.3, H, 24, 1).translate(0, H / 2, 0), std({ map: bands })));
  g.add(mesh(new THREE.CylinderGeometry(3.1, 3.1, 0.35, 24).translate(0, H + 0.2, 0), std({ color: '#2b2f33' })));
  const rail = new THREE.TorusGeometry(3.0, 0.05, 4, 32).rotateX(Math.PI / 2);
  g.add(mesh(rail.clone().translate(0, H + 1.2, 0), std({ color: '#2b2f33' }), false));
  const glass = std({
    color: '#9fc3d6',
    metalness: 0.2,
    roughness: 0.1,
    emissive: '#ffe9a8',
    emissiveIntensity: 0,
    transparent: true,
    opacity: 0.85,
  });
  g.add(mesh(new THREE.CylinderGeometry(1.5, 1.5, 2.6, 16).translate(0, H + 1.7, 0), glass, false));
  g.add(
    mesh(
      new THREE.SphereGeometry(1.6, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, H + 3.0, 0),
      std({ color: '#c8281e' }),
    ),
  );
  g.add(mesh(new THREE.BoxGeometry(2.6, 3.2, 3.6).translate(0, 1.6, 3.6), std({ color: '#f4f1ea' }))); // the keeper's room at the foot
  // the beam: two long faint cones that sweep round after dark
  const beamMat = new THREE.MeshBasicMaterial({
    color: '#fff2c4',
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });
  const beam = new THREE.Group();
  beam.position.y = H + 1.7;
  for (const s of [1, -1]) {
    const c = new THREE.Mesh(
      new THREE.ConeGeometry(9, 320, 16, 1, true).translate(0, -160, 0).rotateZ((s * Math.PI) / 2),
      beamMat,
    );
    beam.add(c);
  }
  g.add(beam);
  night.push((k, t) => {
    glass.emissiveIntensity = 3 * k;
    beamMat.opacity = 0.09 * k;
    beam.visible = k > 0.02;
    beam.rotation.y = t * 0.9;
  });
  return { g, r: 4.5 };
}

// ---- the Napier Museum: a long hall with banded walls of red, white and ochre and steep Kerala roofs
function napier([W, D]) {
  const g = new THREE.Group();
  const banded = canvasTex(
    256,
    256,
    (c, w, h) => {
      const cols = ['#b3402a', '#efe6d2', '#c98a3c', '#efe6d2'];
      for (let k = 0; k < 16; k++) {
        c.fillStyle = cols[k % 4];
        c.fillRect(0, (k * h) / 16, w, h / 16);
      }
      c.fillStyle = 'rgba(40,25,15,0.85)';
      for (let x = 20; x < w; x += 64) {
        c.beginPath();
        c.moveTo(x, h);
        c.lineTo(x, h * 0.45);
        c.arc(x + 12, h * 0.45, 12, Math.PI, 0);
        c.lineTo(x + 24, h);
        c.fill();
      } // pointed arches
    },
    true,
  );
  banded.repeat.set(W / 12, 1);
  const wall = std({ map: banded });
  const roof = std({ color: '#7a2f1c', roughness: 0.8 });
  const hall = (w, d, h, x, z, ridge) => {
    const b = mesh(new THREE.BoxGeometry(w, h, d).translate(x, h / 2, z), wall);
    g.add(b);
    // a steep gabled roof with deep eaves, ridge along the length
    const shape = new THREE.Shape([
      new THREE.Vector2(-d / 2 - 1.2, 0),
      new THREE.Vector2(d / 2 + 1.2, 0),
      new THREE.Vector2(0, ridge),
    ]);
    const r = new THREE.ExtrudeGeometry(shape, { depth: w + 2, bevelEnabled: false })
      .translate(0, 0, -(w + 2) / 2)
      .rotateY(Math.PI / 2)
      .translate(x, h, z);
    g.add(mesh(r, roof));
  };
  hall(W, D * 0.55, 9, 0, 0, 7.5);
  hall(D * 0.42, D, 11, -W * 0.3, 0, 8);
  hall(D * 0.42, D, 11, W * 0.3, 0, 8);
  for (const x of [-W * 0.45, W * 0.45]) {
    // little towers with pointed roofs at the ends
    g.add(mesh(new THREE.BoxGeometry(5, 15, 5).translate(x, 7.5, D * 0.28), wall));
    g.add(mesh(new THREE.ConeGeometry(4.2, 6, 4).rotateY(Math.PI / 4).translate(x, 18, D * 0.28), roof));
  }
  return { g, r: Math.hypot(W, D) / 2 };
}

// ---- a cricket ground: tiered stands round an oval, a white roof edge, and floodlight towers
function stadium([W, D], night) {
  const g = new THREE.Group(),
    seg = 72,
    rx = W / 2,
    rz = D / 2;
  const pos = [],
    col = [],
    idx = [];
  const seat = new THREE.Color(),
    tiers = ['#1f5fa8', '#e0e0e0', '#c8281e', '#f2c230', '#2e8b57'];
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2,
      c = Math.cos(a),
      s = Math.sin(a);
    seat.set(tiers[Math.floor((i / seg) * 10) % tiers.length]);
    // inner foot of the stand, top of the stand, top of the outer wall, foot of the outer wall
    for (const [k, h, sh] of [
      [0.78, 3, 1],
      [1, 24, 1],
      [1, 24, 0.55],
      [1, 0, 0.55],
    ]) {
      pos.push(c * rx * k, h, s * rz * k);
      const m = sh;
      col.push(seat.r * m + (1 - m) * 0.72, seat.g * m + (1 - m) * 0.7, seat.b * m + (1 - m) * 0.66);
    }
    if (i < seg) {
      const o = i * 4;
      for (const q of [0, 2]) idx.push(o + q, o + q + 4, o + q + 1, o + q + 1, o + q + 4, o + q + 5);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  g.add(mesh(geo, std({ vertexColors: true, side: THREE.DoubleSide })));
  g.add(
    mesh(
      new THREE.CircleGeometry(1, 48)
        .scale(rx * 0.8, rz * 0.8, 1)
        .rotateX(-Math.PI / 2)
        .translate(0, 0.25, 0),
      std({ color: '#3f8f3a' }),
      false,
    ),
  ); // the outfield
  g.add(
    mesh(new THREE.PlaneGeometry(3, 22).rotateX(-Math.PI / 2).translate(0, 0.3, 0), std({ color: '#c9b48a' }), false),
  ); // the pitch
  const lamp = std({ color: '#ffffff', emissive: '#fff6dc', emissiveIntensity: 0.2 }),
    steel = std({ color: '#8a8f94', metalness: 0.6, roughness: 0.4 });
  const towers = [];
  for (const a of [0.6, 2.2, 3.75, 5.35]) {
    const x = Math.cos(a) * rx * 1.04,
      z = Math.sin(a) * rz * 1.04;
    towers.push(new THREE.CylinderGeometry(0.6, 1.1, 50, 8).translate(x, 25, z));
    const head = mesh(new THREE.BoxGeometry(9, 5, 1).translate(0, 0, 0), lamp, false);
    head.position.set(x, 50, z);
    head.lookAt(0, 0, 0);
    g.add(head);
  }
  g.add(mesh(mergeGeometries(towers), steel));
  night.push((k) => {
    lamp.emissiveIntensity = 0.2 + 5 * k;
  });
  return { g, r: Math.max(rx, rz) * 1.05, ring: [rx, rz] };
}

// ---- Chepauk Palace: red and white, with arcades, and domes on its towers
function palace([W, D]) {
  const g = new THREE.Group();
  const face = canvasTex(
    256,
    128,
    (c, w, h) => {
      c.fillStyle = '#b5452f';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#f2ead8';
      c.fillRect(0, h * 0.47, w, 6);
      c.fillRect(0, 0, w, 6);
      c.fillStyle = 'rgba(30,20,15,0.9)';
      for (let y of [h * 0.1, h * 0.58])
        for (let x = 10; x < w; x += 42) {
          c.beginPath();
          c.moveTo(x, y + 40);
          c.lineTo(x, y + 14);
          c.arc(x + 12, y + 14, 12, Math.PI, 0);
          c.lineTo(x + 24, y + 40);
          c.fill();
        }
    },
    true,
  );
  face.repeat.set(W / 18, 1);
  const wall = std({ map: face }),
    white = std({ color: '#f2ead8' });
  g.add(mesh(new THREE.BoxGeometry(W, 13, D).translate(0, 6.5, 0), wall));
  for (const x of [-W / 2, -W / 6, W / 6, W / 2]) {
    const big = x === -W / 6 || x === W / 6 ? 1.3 : 1;
    g.add(mesh(new THREE.BoxGeometry(6 * big, 17, 6 * big).translate(x, 8.5, D / 2 - 2), wall));
    g.add(
      mesh(
        new THREE.SphereGeometry(3.4 * big, 16, 10).scale(1, 1.25, 1).translate(x, 17 + 2.6 * big, D / 2 - 2),
        white,
      ),
    );
    g.add(mesh(new THREE.ConeGeometry(0.3, 2.2, 6).translate(x, 17 + 6.4 * big, D / 2 - 2), white, false));
  }
  return { g, r: Math.hypot(W, D) / 2 };
}

// ---- the Immaculate Conception church: a white baroque front with two bell towers, on a terrace of steps
function church([W, D]) {
  const g = new THREE.Group();
  const front = canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#f7f5ef';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = '#d9d4c6';
    c.lineWidth = 3;
    for (let y = 64; y < h; y += 64) {
      c.beginPath();
      c.moveTo(0, y);
      c.lineTo(w, y);
      c.stroke();
    }
    c.fillStyle = '#2f4a63';
    c.fillRect(w * 0.42, h * 0.62, w * 0.16, h * 0.38);
    c.beginPath();
    c.arc(w * 0.5, h * 0.62, w * 0.08, Math.PI, 0);
    c.fill(); // the door
    for (const x of [0.2, 0.8]) {
      c.fillRect(w * x - 9, h * 0.3, 18, 34);
      c.beginPath();
      c.arc(w * x, h * 0.3, 9, Math.PI, 0);
      c.fill();
    }
    c.beginPath();
    c.arc(w * 0.5, h * 0.33, 16, 0, Math.PI * 2);
    c.fill(); // the round window
  });
  const plaster = std({ color: '#f7f5ef' }),
    dark = std({ color: '#2f4a63' });
  const tw = 6,
    body = W - 2 * tw;
  g.add(
    mesh(new THREE.BoxGeometry(body, 17, D).translate(0, 8.5 + 5, -D / 2), [
      plaster,
      plaster,
      plaster,
      plaster,
      std({ map: front }),
      plaster,
    ]),
  );
  const gable = new THREE.Shape([
    new THREE.Vector2(-body / 2, 0),
    new THREE.Vector2(body / 2, 0),
    new THREE.Vector2(0, 6),
  ]);
  g.add(mesh(new THREE.ExtrudeGeometry(gable, { depth: 1, bevelEnabled: false }).translate(0, 22, -0.6), plaster));
  g.add(
    mesh(new THREE.BoxGeometry(1.2, 2.6, 0.3).translate(0, 29.2, 0), dark, false),
    mesh(new THREE.BoxGeometry(0.3, 1.2, 0.3).translate(0, 29.4, 0.1).rotateZ(0), dark, false),
  ); // the cross
  g.add(mesh(new THREE.BoxGeometry(0.35, 1.0, 0.31).rotateZ(Math.PI / 2).translate(0, 29.4, 0), dark, false));
  for (const x of [-(body / 2 + tw / 2), body / 2 + tw / 2]) {
    g.add(mesh(new THREE.BoxGeometry(tw, 25, tw).translate(x, 12.5 + 5, -tw / 2), plaster));
    g.add(mesh(new THREE.BoxGeometry(2, 3.4, tw + 0.1).translate(x, 25, -tw / 2), dark, false)); // the bell openings
    g.add(mesh(new THREE.BoxGeometry(tw + 0.1, 3.4, 2).translate(x, 25, -tw / 2), dark, false));
    g.add(
      mesh(
        new THREE.SphereGeometry(tw * 0.42, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(x, 30, -tw / 2),
        plaster,
      ),
    );
  }
  // the terrace and its flights of steps
  g.add(mesh(new THREE.BoxGeometry(W + 6, 5, 14).translate(0, 2.5, 6), plaster));
  for (let k = 0; k < 10; k++)
    g.add(
      mesh(
        new THREE.BoxGeometry(12, 0.5, 0.9).translate(0, 0.25 + k * 0.5, 13 + 0.9 * 10 - k * 0.9 - 0.45 + 0.45),
        plaster,
        false,
      ),
    );
  return { g, r: Math.hypot(W, D + 14) / 2 + 2 };
}

// ---- the Chinese fishing nets of Fort Kochi: a row of great teak frames leaning out over the water,
// each with a square net hung from its tip and a row of stones on ropes as the counterweight
function nets([W]) {
  const g = new THREE.Group();
  const teak = std({ color: '#5b4028', roughness: 0.95 }),
    rope = std({ color: '#3a2c20' });
  const net = new THREE.MeshStandardMaterial({
    color: '#2a2622',
    transparent: true,
    opacity: 0.55,
    side: THREE.DoubleSide,
    roughness: 1,
    alphaMap: canvasTex(
      64,
      64,
      (c, w, h) => {
        c.fillStyle = '#000';
        c.fillRect(0, 0, w, h);
        c.strokeStyle = '#fff';
        c.lineWidth = 2;
        for (let k = 0; k <= w; k += 8) {
          c.beginPath();
          c.moveTo(k, 0);
          c.lineTo(k, h);
          c.moveTo(0, k);
          c.lineTo(w, k);
          c.stroke();
        }
      },
      true,
    ),
  });
  net.alphaMap.repeat.set(4, 4);
  const count = 4;
  for (let k = 0; k < count; k++) {
    const f = new THREE.Group();
    f.position.set((k - (count - 1) / 2) * (W / count), 0, 0);
    f.rotation.y = (k - 1.5) * 0.08;
    // the platform on stilts at the water's edge
    f.add(mesh(new THREE.BoxGeometry(4, 0.25, 6).translate(0, 1.4, -1), teak));
    for (const [x, z] of [
      [-1.8, -3.8],
      [1.8, -3.8],
      [-1.8, 1.8],
      [1.8, 1.8],
    ])
      f.add(mesh(new THREE.CylinderGeometry(0.12, 0.14, 8, 6).translate(x, -2.6, z), teak, false));
    // the main boom: two long poles leaning out over the water, tied at the tip
    const arm = new THREE.Group();
    arm.position.set(0, 1.6, 1);
    arm.rotation.x = 0.55 + (k % 2) * 0.12;
    f.add(arm);
    for (const x of [-1.1, 1.1])
      arm.add(mesh(new THREE.CylinderGeometry(0.11, 0.2, 18, 6).translate(0, 9, 0).rotateZ(-x * 0.06), teak));
    arm.add(
      mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.4, 6).rotateZ(Math.PI / 2).translate(0, 17.6, 0), teak, false),
    );
    // the net: four spreader poles from the tip and the square net between them
    const tip = new THREE.Group();
    tip.position.set(0, 17.6, 0);
    arm.add(tip);
    tip.rotation.x = -(0.55 + (k % 2) * 0.12);
    const S2 = 5.5;
    for (const [x, z] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      const len = Math.hypot(S2, S2, 6);
      const pole = mesh(new THREE.CylinderGeometry(0.05, 0.05, len, 5).translate(0, -len / 2, 0), teak, false);
      pole.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, -1, 0),
        new THREE.Vector3(x * S2, -6, z * S2).normalize(),
      );
      tip.add(pole);
    }
    const sag = new THREE.PlaneGeometry(S2 * 2, S2 * 2, 8, 8).rotateX(-Math.PI / 2);
    const pa = sag.attributes.position;
    for (let i = 0; i < pa.count; i++) {
      const x = pa.getX(i) / S2,
        z = pa.getZ(i) / S2;
      pa.setY(i, -6 - (1 - x * x) * (1 - z * z) * 2.2);
    }
    sag.computeVertexNormals();
    tip.add(mesh(sag, net, false));
    // the counterweight: ropes from the back of the boom with big stones hanging on them
    for (let r = 0; r < 5; r++) {
      const y = 0.6 + r * 0.25;
      f.add(
        mesh(
          new THREE.SphereGeometry(0.32, 8, 6).translate(-1 + r * 0.5, y + 1.8, -3.6),
          std({ color: '#8b8378' }),
          false,
        ),
      );
    }
    f.add(mesh(new THREE.CylinderGeometry(0.02, 0.02, 9, 4).rotateX(-0.9).translate(0, 5.5, -1.2), rope, false));
    g.add(f);
  }
  return { g, r: W / 2 + 2, ring: [W / 2, 4], water: true };
}

// ---- St Francis Church, Fort Kochi: a plain white front with a stepped gable, a tiled roof behind
function chapel([W, D]) {
  const g = new THREE.Group();
  const white = std({ color: '#f6f3ea' }),
    tile = std({ color: '#8a3a22', roughness: 0.8 }),
    dark = std({ color: '#3a2a20' });
  g.add(mesh(new THREE.BoxGeometry(W, 9, D).translate(0, 4.5, -D / 2), white));
  const roof = new THREE.Shape([
    new THREE.Vector2(-W / 2 - 0.8, 0),
    new THREE.Vector2(W / 2 + 0.8, 0),
    new THREE.Vector2(0, 5.5),
  ]);
  g.add(mesh(new THREE.ExtrudeGeometry(roof, { depth: D - 1, bevelEnabled: false }).translate(0, 9, -D), tile));
  // the front: steps up each side to a little bell turret on top
  const steps = [
    [W, 9, 0],
    [W * 0.8, 11, 0],
    [W * 0.56, 13.2, 0],
    [W * 0.3, 15.4, 0],
  ];
  for (const [w, h] of steps) g.add(mesh(new THREE.BoxGeometry(w, h, 1.0).translate(0, h / 2, 0.3), white));
  g.add(
    mesh(new THREE.BoxGeometry(2.2, 2.4, 1.2).translate(0, 16.6, 0.3), white),
    mesh(new THREE.BoxGeometry(1.0, 1.4, 1.3).translate(0, 16.4, 0.3), dark, false),
  );
  g.add(mesh(new THREE.BoxGeometry(2.2, 4.4, 0.2).translate(0, 2.2, 0.85), dark, false)); // the door
  for (const x of [-W * 0.3, W * 0.3])
    g.add(mesh(new THREE.BoxGeometry(1.2, 2.6, 0.2).translate(x, 5.5, 0.85), dark, false));
  return { g, r: Math.hypot(W, D) / 2 };
}

// ---- Hawa Mahal, Jaipur: a tall, thin front of pink sandstone, five storeys of little latticed windows rising to a pyramid
function hawa([W, D]) {
  const g = new THREE.Group();
  const front = canvasTex(
    256,
    256,
    (c, w, h) => {
      c.fillStyle = '#d98a6a';
      c.fillRect(0, 0, w, h);
      for (let y = 0; y < 4; y++)
        for (let x = 0; x < 6; x++) {
          const X = x * 42 + 6,
            Y = y * 64 + 8;
          c.fillStyle = '#f0d0b8';
          c.fillRect(X - 2, Y - 2, 36, 54);
          c.fillStyle = '#4a2c24';
          c.beginPath();
          c.moveTo(X, Y + 50);
          c.lineTo(X, Y + 14);
          c.arc(X + 16, Y + 14, 16, Math.PI, 0);
          c.lineTo(X + 32, Y + 50);
          c.fill();
          c.strokeStyle = 'rgba(240,208,184,0.7)';
          c.lineWidth = 1;
          for (let k = 4; k < 32; k += 6) {
            c.beginPath();
            c.moveTo(X + k, Y + 6);
            c.lineTo(X + k, Y + 50);
            c.stroke();
          }
          c.fillStyle = '#c86f50';
          c.fillRect(X - 4, Y + 52, 40, 6);
        }
    },
    true,
  );
  const wall = std({ map: front }),
    plain = std({ color: '#d98a6a' }),
    white = std({ color: '#f2e3d2' });
  const steps = 7;
  for (let k = 0; k < steps; k++) {
    // the front steps up to a peak in the middle
    const w = W / steps,
      x = (k - (steps - 1) / 2) * w,
      tall = 14 + (3 - Math.abs(k - 3)) * 2.2;
    const t = front.clone();
    t.needsUpdate = true;
    t.repeat.set(1, tall / 12);
    const bay = mesh(new THREE.BoxGeometry(w * 0.96, tall, D * 0.35).translate(x, tall / 2, D * 0.3), std({ map: t }));
    g.add(bay);
    // each bay bulges out in rounded windows (jharokhas) with little domes on top
    for (let y = 3; y < tall - 1; y += 2.6)
      g.add(
        mesh(
          new THREE.CylinderGeometry(w * 0.32, w * 0.32, 2.2, 10, 1, false, -Math.PI / 2, Math.PI).translate(
            x,
            y,
            D * 0.48,
          ),
          wall,
          false,
        ),
      );
    g.add(
      mesh(
        new THREE.SphereGeometry(w * 0.3, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(x, tall, D * 0.3),
        white,
        false,
      ),
    );
  }
  g.add(mesh(new THREE.BoxGeometry(W, 9, D * 0.7).translate(0, 4.5, -D * 0.1), plain));
  return { g, r: Math.hypot(W, D) / 2 };
}
// ---- India Gate, New Delhi: a great arch of pale sandstone with a shallow dome bowl on top
function gate([W, D]) {
  const g = new THREE.Group(),
    stone = std({ color: '#d7c3a0', roughness: 0.9 }),
    dark = std({ color: '#b9a07c' });
  const H = 42,
    leg = W * 0.3,
    open = W - 2 * leg;
  for (const s of [-1, 1]) {
    g.add(mesh(new THREE.BoxGeometry(leg, H * 0.72, D).translate(s * (open / 2 + leg / 2), H * 0.36, 0), stone));
    for (let y = 6; y < H * 0.7; y += 7)
      g.add(
        mesh(new THREE.BoxGeometry(leg + 0.4, 0.5, D + 0.4).translate(s * (open / 2 + leg / 2), y, 0), dark, false),
      );
  }
  // the arch: a half ring over the opening, then the solid attic above it
  const sh = new THREE.Shape();
  sh.moveTo(-open / 2, 0);
  sh.lineTo(-open / 2, open / 2 + 1);
  sh.lineTo(open / 2, open / 2 + 1);
  sh.lineTo(open / 2, 0);
  sh.absarc(0, 0, open / 2, 0, Math.PI, false);
  g.add(
    mesh(
      new THREE.ExtrudeGeometry(sh, { depth: D, bevelEnabled: false }).translate(0, H * 0.72 - open / 2, -D / 2),
      stone,
    ),
  );
  g.add(mesh(new THREE.BoxGeometry(W, H * 0.16, D).translate(0, H * 0.8, 0), stone));
  g.add(mesh(new THREE.BoxGeometry(W * 0.8, H * 0.06, D * 0.9).translate(0, H * 0.91, 0), stone));
  g.add(mesh(new THREE.CylinderGeometry(D * 0.6, D * 0.42, H * 0.06, 20).translate(0, H * 0.97, 0), dark));
  return { g, r: Math.hypot(W, D) / 2 + 2, ring: [W / 2, D / 2] };
}
// ---- Vidhana Soudha, Bengaluru: a long granite front with a colonnade and a great dome in the middle
function soudha([W, D]) {
  const g = new THREE.Group(),
    granite = std({ color: '#c9c3b5', roughness: 0.9 }),
    shade = std({ color: '#8f897d' });
  g.add(mesh(new THREE.BoxGeometry(W, 4, D).translate(0, 2, 0), shade));
  g.add(mesh(new THREE.BoxGeometry(W, 22, D * 0.8).translate(0, 15, -D * 0.05), granite));
  for (let y = 7; y < 26; y += 4.5)
    g.add(mesh(new THREE.BoxGeometry(W + 0.3, 0.35, D * 0.8 + 0.3).translate(0, y, -D * 0.05), shade, false));
  // the porch: twelve columns under a pediment
  const pw = W * 0.28;
  for (let k = 0; k < 12; k++)
    g.add(mesh(new THREE.CylinderGeometry(0.9, 1, 16, 10).translate(-pw / 2 + (k / 11) * pw, 12, D * 0.42), granite));
  g.add(mesh(new THREE.BoxGeometry(pw + 4, 3, 6).translate(0, 21.5, D * 0.42), granite));
  const tri = new THREE.Shape([
    new THREE.Vector2(-pw / 2 - 2, 0),
    new THREE.Vector2(pw / 2 + 2, 0),
    new THREE.Vector2(0, 6),
  ]);
  g.add(
    mesh(new THREE.ExtrudeGeometry(tri, { depth: 5, bevelEnabled: false }).translate(0, 23, D * 0.42 - 2.5), granite),
  );
  g.add(mesh(new THREE.CylinderGeometry(11, 12, 10, 24).translate(0, 31, 0), granite));
  g.add(mesh(new THREE.SphereGeometry(11, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 36, 0), granite));
  g.add(
    mesh(
      new THREE.ConeGeometry(1.2, 6, 10).translate(0, 50, 0),
      std({ color: '#b08a3a', metalness: 0.6, roughness: 0.4 }),
    ),
  );
  for (const s of [-1, 1]) {
    g.add(mesh(new THREE.CylinderGeometry(4, 4.5, 6, 16).translate(s * W * 0.38, 29, 0), granite));
    g.add(
      mesh(new THREE.SphereGeometry(4, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(s * W * 0.38, 32, 0), granite),
    );
  }
  return { g, r: Math.hypot(W, D) / 2 };
}
// ---- on two rocks off Kanyakumari: the Vivekananda Rock Memorial, and the Thiruvalluvar statue
function rock(W, D, h) {
  const geo = new THREE.SphereGeometry(1, 18, 10).scale(W / 2, h, D / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    p.setY(i, Math.max(-1.5, y) + Math.sin(p.getX(i) * 0.7) * Math.cos(p.getZ(i) * 0.6) * 0.8);
  }
  geo.computeVertexNormals();
  return mesh(geo, std({ color: '#4d4843', roughness: 1 }));
}
function memorial([W, D]) {
  const g = new THREE.Group(),
    red = std({ color: '#b57a5a', roughness: 0.85 }),
    pale = std({ color: '#d8c2a3' });
  g.add(rock(W, D, 7));
  g.add(mesh(new THREE.BoxGeometry(W * 0.45, 2, D * 0.45).translate(0, 7, 0), pale));
  g.add(mesh(new THREE.BoxGeometry(16, 11, 14).translate(0, 13.5, 0), red));
  // the mandapam's stepped tower over the hall
  for (let k = 0; k < 4; k++)
    g.add(
      mesh(
        new THREE.BoxGeometry(13 - k * 3, 2.2, 11 - k * 2.4).translate(0, 20 + k * 2.2, 0),
        k % 2 ? pale : red,
        false,
      ),
    );
  g.add(mesh(new THREE.SphereGeometry(2.2, 12, 8).translate(0, 29, 0), red, false));
  g.add(mesh(new THREE.BoxGeometry(8, 6, 8).translate(-12, 11, -3), red));
  g.add(mesh(new THREE.ConeGeometry(4.5, 5, 4).rotateY(Math.PI / 4).translate(-12, 16.5, -3), pale));
  return { g, r: Math.hypot(W, D) / 2, island: true };
}
function statue([W, D]) {
  const g = new THREE.Group(),
    stone = std({ color: '#9a9590', roughness: 0.95 });
  g.add(rock(W * 1.6, D * 1.6, 6));
  g.add(mesh(new THREE.BoxGeometry(W * 0.7, 11, D * 0.7).translate(0, 11, 0), stone)); // the 38-foot pedestal
  // the poet, standing: robe, shoulders, head with a knot of hair, one arm raised
  const body = new THREE.Group();
  body.position.y = 16.5;
  g.add(body);
  body.add(mesh(new THREE.CylinderGeometry(2.6, 3.4, 18, 14).translate(0, 9, 0), stone));
  body.add(mesh(new THREE.SphereGeometry(3.1, 14, 10).scale(1.1, 0.6, 0.8).translate(0, 18, 0), stone));
  body.add(mesh(new THREE.SphereGeometry(1.7, 14, 12).translate(0, 21.5, 0), stone));
  body.add(mesh(new THREE.SphereGeometry(0.9, 10, 8).translate(0, 23.4, -0.4), stone));
  body.add(mesh(new THREE.CylinderGeometry(0.55, 0.65, 7, 8).rotateZ(0.5).translate(2.6, 17, 1.2), stone));
  body.add(mesh(new THREE.CylinderGeometry(0.55, 0.65, 8, 8).rotateZ(-0.12).translate(-3, 13.5, 0.4), stone));
  return { g, r: W, island: true };
}

const BUILD = { lighthouse, napier, stadium, palace, church, nets, chapel, hawa, gate, soudha, memorial, statue };

// track: for heights and the road. Returns a group, with setNight(k) and update(t) in userData.
export function buildLandmarks(track, info, colliders) {
  const group = new THREE.Group(),
    night = [];
  group.userData = { setNight() {}, update() {}, count: 0 };
  if (!REAL) return group;
  const [la0, lo0] = REAL.centre,
    KX = 111320 * Math.cos((la0 * Math.PI) / 180),
    KZ = 110574,
    n = {};
  let nightK = 0;
  for (const [la, lo, kind, size] of LANDMARKS) {
    let x = (lo - lo0) * KX,
      z = -(la - la0) * KZ;
    if (Math.hypot(x, z) > REAL.radius + 300) continue; // another route's
    const L = BUILD[kind](size, night);
    if (L.island) {
      // out on a rock in the sea: left where it is, if it is really in the water
      // just past the edge of the map: brought in along the same line until it is over open water
      const r0 = Math.hypot(x, z);
      let r = r0;
      const wet = (r) => {
        const cx = (x / r0) * r,
          cz = (z / r0) * r;
        for (let a = 0; a < 12; a++)
          for (const d of [0, L.r * 0.7, L.r * 1.3])
            if (track.groundHeight(cx + Math.cos(a / 1.91) * d, cz + Math.sin(a / 1.91) * d) > WATER_Y - 1)
              return false;
        return true;
      };
      while (r > r0 - 450 && !wet(r)) r -= 10;
      if (r <= r0 - 450) continue;
      x = (x / r0) * r;
      z = (z / r0) * r;
      L.g.position.set(x, WATER_Y - 0.5, z);
      L.g.rotation.y = Math.atan2(-x, -z);
      L.g.name = kind;
      group.add(L.g);
      group.userData.count++;
      continue;
    }
    // keep it off the road: move it straight back from the road until it clears
    track.nearestExact(x, z, n);
    const need = L.r + ROAD_HALF + 4;
    if (n.d < need) {
      const k = (need - n.d) / Math.max(1e-3, n.d);
      x += (x - n.x) * k;
      z += (z - n.z) * k;
      track.nearestExact(x, z, n);
    }
    let low = Infinity;
    for (let a = 0; a < 8; a++)
      low = Math.min(low, track.groundHeight(x + Math.cos(a) * L.r * 0.6, z + Math.sin(a) * L.r * 0.6));
    if (L.water) low = Math.max(WATER_Y + 0.4, Math.min(low, track.groundHeight(x, z))); // the nets stand at the water's edge
    L.g.position.set(x, low - 0.4, z);
    L.g.rotation.y = Math.atan2(n.x - x, n.z - z); // its front to the road
    L.g.name = kind;
    group.add(L.g);
    colliders.addZone(x, z, L.r + 2);
    // solid where the road passes close
    const ring = L.ring ?? [L.r * 0.8, L.r * 0.8];
    for (let a = 0; a < Math.PI * 2; a += 0.06) {
      const c = Math.cos(a) * ring[0],
        s = Math.sin(a) * ring[1],
        yaw = L.g.rotation.y;
      const px = x + c * Math.cos(yaw) + s * Math.sin(yaw),
        pz = z - c * Math.sin(yaw) + s * Math.cos(yaw);
      track.nearest(px, pz, -1, n);
      if (n.i >= 0 && n.d < 40) colliders.addCircle(px, pz, 2);
    }
    group.userData.count++;
  }
  group.userData.setNight = (k) => {
    nightK = k;
    for (const f of night) f(k, 0);
  };
  group.userData.update = (t) => {
    for (const f of night) f(nightK, t);
  };
  return group;
}
