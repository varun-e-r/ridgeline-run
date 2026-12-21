// The everyday traffic of an Indian town: three-wheeled autorickshaws and big state buses, in the colours
// they wear in each city. Built from simple shapes, they drive in the ordinary traffic like any car:
// each gives a body, wheels that turn, lamps that light, and its size.
import * as THREE from 'three';
import { regionOf, busBoards } from '../track/track.js';

const region = () => regionOf();
// [body, canopy] for the autos; [lower, upper, stripe] for the buses
const AUTO = {
  ml: [
    ['#1b1b1b', '#f2c230'],
    ['#f4f1ea', '#1b1b1b'],
  ],
  ta: [
    ['#f2c230', '#f2c230'],
    ['#f2c230', '#1b1b1b'],
  ],
  mr: [
    ['#2e7d32', '#f2c230'],
    ['#1b1b1b', '#f2c230'],
  ],
  kok: [
    ['#1b1b1b', '#f2c230'],
    ['#2b4ea0', '#f2c230'],
  ],
  hi: [
    ['#2e8b3a', '#f2c230'],
    ['#2e8b3a', '#2e8b3a'],
  ],
  kn: [
    ['#2e7d32', '#f2c230'],
    ['#1b1b1b', '#f2c230'],
  ],
};
const BUS = {
  ml: [
    ['#b3261e', '#f2e6c8', '#f2c230'],
    ['#2b6cb0', '#f4f1ea', '#e86a17'],
  ],
  ta: [
    ['#2f6db5', '#e9eef2', '#d9332b'],
    ['#7b2a8c', '#f2c230', '#ffffff'],
  ],
  mr: [['#c8281e', '#c8281e', '#f4f1ea']],
  kok: [
    ['#2e7d32', '#f4f1ea', '#f2c230'],
    ['#c8281e', '#f4f1ea', '#1b1b1b'],
  ],
  hi: [
    ['#c8281e', '#c8281e', '#f4f1ea'],
    ['#2e7d32', '#2e7d32', '#f2c230'],
    ['#e86a17', '#f4f1ea', '#1b1b1b'],
  ],
  kn: [
    ['#1f4fa0', '#f4f1ea', '#f2c230'],
    ['#c8281e', '#c8281e', '#f4f1ea'],
    ['#2e7d32', '#f4f1ea', '#f2c230'],
  ],
};
const BOARD = {
  ml: ['THAMPANOOR', 'KOVALAM', 'VIZHINJAM', 'EAST FORT', 'KAZHAKOOTTAM'],
  ta: ['BROADWAY', 'T. NAGAR', 'ADYAR', 'MYLAPORE', 'TAMBARAM'],
  mr: ['COLABA', 'CHURCHGATE', 'DADAR', 'BANDRA', 'SION'],
  kok: ['MAPUSA', 'MARGAO', 'CALANGUTE', 'MIRAMAR', 'OLD GOA'],
  hi: ['SINDHI CAMP', 'CHANDPOLE', 'AMER', 'SANGANER', 'MALVIYA NAGAR'],
  kn: ['MAJESTIC', 'SHIVAJINAGAR', 'JAYANAGAR', 'WHITEFIELD', 'K.R. MARKET'],
};

const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.05, ...o });
const own = (m) => {
  m.userData.own = true;
  return m;
};
function wheel(r, w, x, y, z) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  const tyre = new THREE.Mesh(
    new THREE.CylinderGeometry(r, r, w, 14).rotateZ(Math.PI / 2),
    std({ color: '#1a1a1a', roughness: 0.9 }),
  );
  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(r * 0.5, r * 0.5, w + 0.02, 8).rotateZ(Math.PI / 2),
    std({ color: '#8a8f94', metalness: 0.5, roughness: 0.4 }),
  );
  g.add(tyre, hub);
  tyre.castShadow = true;
  return g;
}
function lamps(car, head, tail) {
  const hm = own(new THREE.MeshStandardMaterial({ color: '#fffbe8', emissive: '#fff4d0', emissiveIntensity: 0.1 }));
  const tm = own(new THREE.MeshStandardMaterial({ color: '#7a1010', emissive: '#ff2010', emissiveIntensity: 0 }));
  for (const [x, y, z, r] of head)
    car.add(new THREE.Mesh(new THREE.CircleGeometry(r, 12), hm).translateX(x).translateY(y).translateZ(z));
  for (const [x, y, z, w, h] of tail) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), tm);
    m.position.set(x, y, z);
    m.rotation.y = Math.PI;
    car.add(m);
  }
  return {
    set({ head: on, brake }) {
      hm.emissiveIntensity = on ? 3 : 0.1;
      tm.emissiveIntensity = (on ? 1.2 : 0) + (brake ? 3 : 0);
    },
  };
}

// a canvas with a destination board, for the bus
function boardTex(text) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 48;
  const g = c.getContext('2d');
  g.fillStyle = '#111';
  g.fillRect(0, 0, 256, 48);
  g.fillStyle = '#ffb020';
  g.font = '700 30px ui-monospace, monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 128, 26, 240);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function windowsTex(cols) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = cols;
  g.fillRect(0, 0, 512, 64);
  for (let x = 6; x < 512; x += 46) {
    g.fillStyle = '#22303a';
    g.fillRect(x, 8, 38, 48);
    g.fillStyle = 'rgba(180,210,230,0.25)';
    g.fillRect(x, 8, 14, 48);
    g.fillStyle = '#777';
    g.fillRect(x, 30, 38, 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// The car's front is towards +z, as with the other traffic.
export function makeAuto(k) {
  const [body, top] = AUTO[region()][k % AUTO[region()].length];
  const car = new THREE.Group(),
    bm = std({ color: body }),
    cm = std({ color: top, roughness: 0.75 }),
    dark = std({ color: '#1e1e1e', roughness: 0.8 });
  const W = 1.32;
  const add = (geo, m, shadow = true) => {
    const o = new THREE.Mesh(geo, m);
    o.castShadow = shadow;
    o.receiveShadow = true;
    car.add(o);
    return o;
  };
  add(new THREE.BoxGeometry(W, 0.55, 1.5).translate(0, 0.55, -0.45), bm); // the passengers' tub
  add(new THREE.BoxGeometry(W * 0.98, 0.32, 0.7).translate(0, 1.0, -0.85), bm); // the seat back
  add(new THREE.BoxGeometry(0.86, 0.95, 0.5).translate(0, 0.78, 0.92), bm); // the nose
  add(new THREE.BoxGeometry(0.8, 0.06, 0.6).translate(0, 0.48, 0.5), dark); // the floor
  add(
    new THREE.BoxGeometry(0.86, 0.55, 0.06).translate(0, 1.5, 1.12),
    std({ color: '#9fc3d6', metalness: 0.3, roughness: 0.1, transparent: true, opacity: 0.55 }),
    false,
  ); // the windscreen
  add(new THREE.BoxGeometry(W + 0.06, 0.08, 2.15).translate(0, 1.82, -0.12), cm); // the canopy
  add(new THREE.BoxGeometry(W + 0.04, 0.62, 0.05).translate(0, 1.5, -1.2), cm); // its back
  for (const x of [-1, 1]) add(new THREE.BoxGeometry(0.05, 0.6, 1.2).translate(x * (W / 2 + 0.01), 1.48, -0.55), cm); // the side curtains, rolled half down
  add(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 6).translate(0.38, 1.38, 1.05), dark, false);
  add(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 6).translate(-0.38, 1.38, 1.05), dark, false);
  add(new THREE.BoxGeometry(0.7, 0.04, 0.04).translate(0, 1.18, 0.7), dark, false); // the handlebar
  // the driver: a shirt, a head
  add(
    new THREE.BoxGeometry(0.42, 0.55, 0.3).translate(0, 1.15, 0.28),
    std({ color: ['#e8e2d0', '#6f8fb0', '#c9b28a'][k % 3] }),
  );
  add(new THREE.SphereGeometry(0.13, 10, 8).translate(0, 1.55, 0.3), std({ color: '#6b4a34' }));
  const wheels = [
    wheel(0.23, 0.13, 0, 0.23, 1.0),
    wheel(0.23, 0.13, -0.58, 0.23, -0.72),
    wheel(0.23, 0.13, 0.58, 0.23, -0.72),
  ];
  for (const w of wheels) car.add(w);
  const lights = lamps(
    car,
    [[0, 1.05, 1.18, 0.09]],
    [
      [-0.5, 0.65, -1.21, 0.12, 0.1],
      [0.5, 0.65, -1.21, 0.12, 0.1],
    ],
  );
  // a passenger on the back seat, there only after someone has been picked up
  const rider = new THREE.Group();
  rider.visible = false;
  car.add(rider);
  const look = dress(k + 3);
  rider.add(new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.5, 0.28).translate(0.2, 1.0, -0.62), std({ color: look.top })));
  rider.add(
    new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8).translate(0.2, 1.38, -0.6), std({ color: look.skin })),
  );
  return {
    car,
    wheels,
    lights,
    rider,
    dims: { noseZ: 1.2, tailZ: -1.2, halfW: W / 2, top: 1.86 },
    wheelR: 0.23,
    cruise: 9 + (k % 3),
    kind: 'auto',
  };
}

export function makeBus(k) {
  const R = region(),
    [lo, up, stripe] = BUS[R][k % BUS[R].length];
  const car = new THREE.Group(),
    L = 10.8,
    W = 2.5,
    H = 3.1;
  const add = (geo, m, shadow = true) => {
    const o = new THREE.Mesh(geo, m);
    o.castShadow = shadow;
    o.receiveShadow = true;
    car.add(o);
    return o;
  };
  const side = std({ map: windowsTex(up) }),
    lower = std({ color: lo }),
    plain = std({ color: up });
  add(new THREE.BoxGeometry(W, 1.15, L).translate(0, 0.95, 0), lower);
  add(new THREE.BoxGeometry(W, 1.45, L), [side, side, plain, plain, plain, plain]).position.set(0, 2.25, 0);
  side.map.repeat.set(1, 1);
  add(new THREE.BoxGeometry(W + 0.02, 0.14, L + 0.02).translate(0, 1.5, 0), std({ color: stripe }), false);
  add(new THREE.BoxGeometry(W - 0.1, 0.14, L - 0.2).translate(0, 3.02, 0), std({ color: '#d9d9d4' })); // the roof
  add(
    new THREE.PlaneGeometry(W - 0.25, 1.1).translate(0, 2.25, L / 2 + 0.01),
    std({ color: '#22303a', metalness: 0.3, roughness: 0.15 }),
    false,
  ); // the windscreen
  const b = add(
    new THREE.PlaneGeometry(1.7, 0.32).translate(0, 2.92, L / 2 + 0.02),
    new THREE.MeshBasicMaterial({ map: boardTex((busBoards() ?? BOARD[R])[k % (busBoards() ?? BOARD[R]).length]) }),
    false,
  );
  b.material.userData.own = true;
  add(
    new THREE.PlaneGeometry(W - 0.25, 0.9).rotateY(Math.PI).translate(0, 2.3, -L / 2 - 0.01),
    std({ color: '#22303a', metalness: 0.3, roughness: 0.15 }),
    false,
  );
  for (const z of [3.4, -1.0])
    add(new THREE.BoxGeometry(0.04, 2.1, 0.9).translate(W / 2 + 0.01, 1.45, z), std({ color: '#3a3f44' }), false); // the doors, on the left (kerb) side
  const wheels = [];
  for (const z of [3.5, -2.8])
    for (const x of [-1, 1]) {
      const w = wheel(0.5, 0.32, x * (W / 2 - 0.12), 0.5, z);
      wheels.push(w);
      car.add(w);
    }
  const lights = lamps(
    car,
    [
      [-0.9, 0.75, L / 2 + 0.02, 0.15],
      [0.9, 0.75, L / 2 + 0.02, 0.15],
    ],
    [
      [-1.0, 0.85, -L / 2 - 0.02, 0.2, 0.3],
      [1.0, 0.85, -L / 2 - 0.02, 0.2, 0.3],
    ],
  );
  return {
    car,
    wheels,
    lights,
    dims: { noseZ: L / 2, tailZ: -L / 2, halfW: W / 2, top: H },
    wheelR: 0.5,
    cruise: 10 + (k % 2),
    kind: 'bus',
  };
}

// ---------- people at the roadside: someone hailing an auto, or walking off after a ride ----------
const SKIN = ['#6b4a34', '#7d5a40', '#5a3c2a', '#8a6446', '#4e3324'];
const SARI = ['#c2185b', '#e65100', '#2e7d32', '#6a1b9a', '#f9a825', '#1565c0', '#ad1457', '#00838f'];
const SHIRT = ['#f4f1ea', '#e8e2d0', '#9ec5e8', '#f0e0b0', '#c9e4c5', '#ffffff'];
const MUNDU = ['#f7f4ea', '#efe8d4', '#f2ecd8'];
function dress(k) {
  const woman = k % 2 === 0;
  return woman
    ? { woman, skin: SKIN[k % 5], top: SARI[(k * 3) % 8], low: SARI[(k * 3) % 8], hair: '#141010' }
    : { woman, skin: SKIN[(k + 2) % 5], top: SHIRT[k % 6], low: MUNDU[k % 3], hair: '#1a1512' };
}
// A simple figure about 1.6 m tall, facing +z. walk(t, speed) swings the legs and arms; wave(t) raises an arm.
export function makeWalker(k) {
  const d = dress(k),
    g = new THREE.Group();
  const m = (c) => std({ color: c, roughness: 0.8 });
  const skin = m(d.skin),
    top = m(d.top),
    low = m(d.low);
  const legs = [-1, 1].map((x) => {
    const l = new THREE.Group();
    l.position.set(x * 0.09, 0.82, 0);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.8, 0.13).translate(0, -0.4, 0), d.woman ? low : skin);
    l.add(mesh);
    g.add(l);
    return l;
  });
  // a sari or a mundu falls to the ankles over the legs
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.17, d.woman ? 0.25 : 0.22, 0.72, 10).translate(0, 0.5, 0), low));
  g.add(new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.56, 0.22).translate(0, 1.14, 0), top));
  if (d.woman)
    g.add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.6, 0.24).rotateZ(0.45).translate(0.08, 1.15, 0.01), m(d.low))); // the end of the sari over one shoulder
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.1, 6).translate(0, 1.47, 0), skin));
  g.add(new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8).translate(0, 1.6, 0), skin));
  g.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(0.115, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 1.62, -0.01),
      m(d.hair),
    ),
  );
  if (d.woman) g.add(new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6).translate(0, 1.58, -0.12), m(d.hair)));
  const arms = [-1, 1].map((x) => {
    const a = new THREE.Group();
    a.position.set(x * 0.22, 1.38, 0);
    a.add(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.58, 0.09).translate(0, -0.29, 0), d.woman ? skin : top));
    g.add(a);
    return a;
  });
  g.traverse((o) => {
    if (o.isMesh) o.castShadow = true;
  });
  return {
    mesh: g,
    walk(t, v) {
      const s = Math.sin(t * 7) * Math.min(0.5, v * 0.35);
      legs[0].rotation.x = s;
      legs[1].rotation.x = -s;
      arms[0].rotation.x = -s;
      arms[1].rotation.x = s;
      arms[1].rotation.z = 0;
    },
    wave(t) {
      legs[0].rotation.x = legs[1].rotation.x = 0;
      arms[0].rotation.x = 0;
      arms[1].rotation.x = 0;
      arms[1].rotation.z = -2.4 - Math.sin(t * 9) * 0.3;
    },
    dispose() {
      g.traverse((o) => {
        if (o.isMesh) {
          o.geometry.dispose();
          o.material.dispose();
        }
      });
    },
  };
}

// ---------- the bullock cart: two bullocks under a yoke pulling a covered wooden cart ----------
export function makeCart(k) {
  const car = new THREE.Group();
  const add = (geo, m, parent = car, shadow = true) => {
    const o = new THREE.Mesh(geo, m);
    o.castShadow = shadow;
    o.receiveShadow = true;
    parent.add(o);
    return o;
  };
  const wood = std({ color: '#7a5634', roughness: 0.9 }),
    dark = std({ color: '#4a3420', roughness: 0.9 });
  const thatch = std({ color: ['#a8834e', '#8f6f3f', '#b59563'][k % 3], roughness: 1, side: THREE.DoubleSide });
  const hide = std({ color: ['#e9e4d8', '#d9cfbd', '#c8b9a0', '#efeae0'][k % 4], roughness: 0.85 });
  const horn = [std({ color: '#c62828' }), std({ color: '#1565c0' }), std({ color: '#f9a825' })][k % 3]; // painted horns, as for a festival
  // the cart, behind the bullocks: bed, sides, a barrel roof of woven palm, two big wheels on one axle
  const cz = -1.5;
  add(new THREE.BoxGeometry(1.5, 0.1, 2.3).translate(0, 0.95, cz), wood);
  for (const x of [-1, 1]) add(new THREE.BoxGeometry(0.06, 0.3, 2.3).translate(x * 0.75, 1.13, cz), dark);
  add(
    new THREE.CylinderGeometry(0.78, 0.78, 2.0, 14, 1, true, -Math.PI / 2, Math.PI)
      .rotateX(-Math.PI / 2)
      .translate(0, 1.18, cz - 0.1),
    thatch,
  );
  add(new THREE.BoxGeometry(0.1, 0.1, 3.0).translate(0, 0.98, 0.7), wood); // the pole to the yoke
  add(new THREE.BoxGeometry(1.7, 0.1, 0.1).translate(0, 1.55, 2.15), dark); // the yoke, over the necks
  const wheels = [-1, 1].map((x) => {
    const w = new THREE.Group();
    w.position.set(x * 0.86, 0.72, cz);
    add(new THREE.TorusGeometry(0.66, 0.06, 6, 20).rotateY(Math.PI / 2), dark, w);
    for (let s = 0; s < 6; s++) add(new THREE.BoxGeometry(0.04, 1.3, 0.05).rotateX((s * Math.PI) / 6), wood, w, false);
    add(new THREE.CylinderGeometry(0.1, 0.1, 0.22, 8).rotateZ(Math.PI / 2), dark, w, false);
    car.add(w);
    return w;
  });
  // the driver, on the front of the cart
  const d = dress(k * 2 + 1);
  add(new THREE.BoxGeometry(0.38, 0.5, 0.28).translate(0, 1.3, -0.25), std({ color: d.top }));
  add(new THREE.SphereGeometry(0.11, 10, 8).translate(0, 1.67, -0.24), std({ color: d.skin }));
  add(new THREE.CylinderGeometry(0.16, 0.16, 0.08, 10).translate(0, 1.78, -0.24), std({ color: '#f4f1ea' })); // a head cloth
  // two bullocks, side by side
  const legs = [];
  for (const x of [-0.45, 0.45]) {
    const b = new THREE.Group();
    b.position.set(x, 0, 1.5);
    car.add(b);
    add(new THREE.CapsuleGeometry(0.27, 0.95, 4, 10).rotateX(Math.PI / 2).translate(0, 1.05, 0), hide, b);
    add(new THREE.SphereGeometry(0.2, 10, 8).translate(0, 1.38, 0.42), hide, b); // the hump
    add(new THREE.BoxGeometry(0.22, 0.25, 0.42).rotateX(0.5).translate(0, 1.25, 0.95), hide, b); // the head
    for (const s of [-1, 1])
      add(new THREE.ConeGeometry(0.04, 0.32, 6).rotateZ(s * 0.5).translate(s * 0.1, 1.48, 0.82), horn, b, false);
    add(new THREE.BoxGeometry(0.04, 0.55, 0.04).rotateX(0.2).translate(0, 0.9, -0.62), hide, b, false); // the tail
    for (const [lx, lz] of [
      [-0.14, 0.42],
      [0.14, 0.42],
      [-0.14, -0.42],
      [0.14, -0.42],
    ]) {
      const l = new THREE.Group();
      l.position.set(lx, 0.88, lz);
      b.add(l);
      add(new THREE.CylinderGeometry(0.08, 0.06, 0.88, 6).translate(0, -0.44, 0), hide, l);
      legs.push(l);
    }
  }
  // a hurricane lantern hung under the cart, lit at night
  const lm = own(new THREE.MeshStandardMaterial({ color: '#ffd27a', emissive: '#ffb347', emissiveIntensity: 0.1 }));
  add(new THREE.SphereGeometry(0.07, 8, 6).translate(0.6, 0.7, cz - 1.0), lm, car, false);
  let step = 0;
  return {
    car,
    wheels,
    dims: { noseZ: 2.45, tailZ: -2.7, halfW: 0.95, top: 1.96 },
    wheelR: 0.66,
    cruise: 2.6 + (k % 3) * 0.3,
    kind: 'cart',
    lights: {
      set({ head }) {
        lm.emissiveIntensity = head ? 4 : 0.1;
      },
    },
    anim(dt, v) {
      step += dt * v * 2.2;
      legs.forEach((l, i) => {
        l.rotation.x = Math.sin(step + (i % 4 === 0 || i % 4 === 3 ? 0 : Math.PI)) * Math.min(0.3, v * 0.14);
      });
    },
  };
}

// ---------- a scooter or a small motorbike, with its rider (and now and then someone riding pillion) ----------
const SCOOT = ['#b3261e', '#1f4fa0', '#f4f1ea', '#2b2b2b', '#2e7d32', '#8a8f94', '#e6a817'];
export function makeScooter(k) {
  const car = new THREE.Group(),
    body = std({ color: SCOOT[k % SCOOT.length], metalness: 0.3, roughness: 0.4 });
  const dark = std({ color: '#1b1b1b', roughness: 0.8 }),
    chrome = std({ color: '#b8bcc2', metalness: 0.8, roughness: 0.3 });
  const add = (g, m, p = car) => {
    const o = new THREE.Mesh(g, m);
    o.castShadow = true;
    p.add(o);
    return o;
  };
  const bike = k % 3 === 0; // every third a motorbike, the rest scooters
  const wheels = [wheel(0.27, 0.11, 0, 0.27, 0.62), wheel(0.27, 0.11, 0, 0.27, -0.6)];
  car.add(...wheels);
  if (bike) {
    add(new THREE.BoxGeometry(0.26, 0.26, 0.55).translate(0, 0.78, 0.18), body); // the tank
    add(new THREE.BoxGeometry(0.3, 0.3, 0.45).translate(0, 0.52, -0.05), dark); // the engine
    add(new THREE.BoxGeometry(0.26, 0.09, 0.6).translate(0, 0.86, -0.32), dark); // the seat
    add(new THREE.CylinderGeometry(0.04, 0.04, 0.8, 6).rotateX(Math.PI / 2).translate(0.15, 0.36, -0.35), chrome);
  } else {
    add(new THREE.BoxGeometry(0.36, 0.42, 0.8).translate(0, 0.52, -0.25), body); // the rear body
    add(new THREE.BoxGeometry(0.3, 0.06, 0.42).translate(0, 0.33, 0.28), body); // the floor
    add(new THREE.BoxGeometry(0.34, 0.68, 0.12).rotateX(-0.25).translate(0, 0.62, 0.55), body); // the leg shield
    add(new THREE.BoxGeometry(0.3, 0.1, 0.62).translate(0, 0.79, -0.25), dark);
  }
  add(new THREE.CylinderGeometry(0.025, 0.025, 0.62, 6).rotateZ(Math.PI / 2).translate(0, 1.08, 0.48), dark); // handlebar
  add(new THREE.CylinderGeometry(0.03, 0.03, 0.62, 6).rotateX(-0.35).translate(0, 0.78, 0.58), chrome);
  const lights = lamps(car, [[0, 0.98, 0.66, 0.07]], [[0, 0.75, -0.66, 0.12, 0.05]]);
  // the rider, in a helmet, and sometimes a passenger behind
  const riders = [];
  for (const [z, who] of [[-0.18, k * 5 + 1], ...(k % 4 === 1 ? [[-0.52, k * 5 + 2]] : [])]) {
    const d = dress(who),
      m = (c) => std({ color: c, roughness: 0.8 });
    const r = new THREE.Group();
    r.position.set(0, 0.86, z);
    car.add(r);
    add(new THREE.BoxGeometry(0.36, 0.55, 0.24).rotateX(0.18).translate(0, 0.34, 0), m(d.top), r);
    for (const x of [-0.13, 0.13]) add(new THREE.BoxGeometry(0.12, 0.13, 0.5).translate(x, -0.02, 0.14), m(d.low), r);
    add(new THREE.SphereGeometry(0.115, 10, 8).translate(0, 0.74, 0.05), m(d.skin), r);
    if (z > -0.3 || k % 2)
      add(
        new THREE.SphereGeometry(0.14, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62).translate(0, 0.76, 0.04),
        std({ color: ['#111', '#c8281e', '#f4f1ea', '#1f4fa0'][k % 4], roughness: 0.3 }),
        r,
      ); // helmet
    else
      add(
        new THREE.SphereGeometry(0.118, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.76, 0.03),
        m(d.hair),
        r,
      );
    for (const x of [-0.2, 0.2])
      add(new THREE.BoxGeometry(0.08, 0.08, 0.5).rotateX(-0.6).translate(x, 0.36, 0.2), m(d.woman ? d.skin : d.top), r);
    riders.push(r);
  }
  return {
    car,
    wheels,
    lights,
    dims: { noseZ: 0.85, tailZ: -0.85, halfW: 0.4, top: 1.7 },
    wheelR: 0.27,
    cruise: 11 + (k % 4) * 1.2,
    kind: 'bike',
  };
}

// ---------- a cow: the humped white or grey cattle of the south, who stand and lie about the road ----------
const COW = ['#ece8de', '#d9d4c8', '#b9b2a4', '#8f877a', '#6e5a48'];
export function makeCow(k) {
  const car = new THREE.Group(),
    hide = std({ color: COW[k % COW.length], roughness: 0.9 });
  const horn = std({ color: k % 2 ? '#c03a2b' : '#3a3530', roughness: 0.5 }),
    dark = std({ color: '#2a2622', roughness: 0.9 });
  const add = (g, m, p = car, sh = true) => {
    const o = new THREE.Mesh(g, m);
    o.castShadow = sh;
    p.add(o);
    return o;
  };
  const bodyG = new THREE.Group();
  car.add(bodyG);
  add(new THREE.CapsuleGeometry(0.32, 1.05, 4, 10).rotateX(Math.PI / 2).translate(0, 1.0, 0), hide, bodyG);
  add(new THREE.SphereGeometry(0.22, 10, 8).translate(0, 1.33, 0.45), hide, bodyG); // hump
  add(new THREE.BoxGeometry(0.06, 0.42, 0.5).translate(0, 0.72, 0.62), hide, bodyG, false); // dewlap
  const head = new THREE.Group();
  head.position.set(0, 1.15, 0.95);
  bodyG.add(head);
  add(new THREE.BoxGeometry(0.24, 0.26, 0.48).rotateX(0.7).translate(0, -0.05, 0.12), hide, head);
  add(new THREE.BoxGeometry(0.2, 0.1, 0.12).translate(0, -0.26, 0.32), dark, head, false); // muzzle
  for (const s of [-1, 1]) {
    add(new THREE.ConeGeometry(0.035, 0.3, 6).rotateZ(-s * 0.35).translate(s * 0.12, 0.22, 0), horn, head, false);
    add(new THREE.BoxGeometry(0.16, 0.05, 0.08).translate(s * 0.18, 0.06, 0.02), hide, head, false); // ears
  }
  add(new THREE.CylinderGeometry(0.02, 0.025, 0.7, 5).rotateX(0.15).translate(0, 0.72, -0.78), hide, bodyG, false); // tail
  const legs = [];
  for (const [lx, lz] of [
    [-0.17, 0.5],
    [0.17, 0.5],
    [-0.17, -0.5],
    [0.17, -0.5],
  ]) {
    const l = new THREE.Group();
    l.position.set(lx, 0.82, lz);
    bodyG.add(l);
    add(new THREE.CylinderGeometry(0.07, 0.05, 0.82, 6).translate(0, -0.41, 0), hide, l);
    legs.push(l);
  }
  let step = 0,
    lie = 0;
  return {
    car,
    wheels: [],
    lights: { set() {} },
    dims: { noseZ: 1.15, tailZ: -0.85, halfW: 0.4, top: 1.5 },
    wheelR: 1,
    cruise: 0,
    kind: 'cow',
    // v: walking speed; lying: 0 standing .. 1 lying down
    anim(dt, v, lying = 0) {
      step += dt * (0.8 + v * 4);
      lie += Math.max(-dt * 0.6, Math.min(dt * 0.6, lying - lie));
      bodyG.position.y = -0.62 * lie;
      legs.forEach((l, i) => {
        l.rotation.x =
          lie > 0.05
            ? (i < 2 ? -1.3 : 1.3) * lie
            : Math.sin(step * 3 + (i === 0 || i === 3 ? 0 : Math.PI)) * Math.min(0.35, v * 0.6);
      });
      head.rotation.x = v < 0.05 && lie < 0.5 ? 0.25 + Math.sin(step * 0.7) * 0.25 : 0; // grazing: the head goes down now and then
      head.rotation.y = Math.sin(step * 0.31) * 0.3;
    },
  };
}
