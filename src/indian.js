// The everyday traffic of an Indian town: three-wheeled autorickshaws and big state buses, in the colours
// they wear in each city. Built from simple shapes, they drive in the ordinary traffic like any car:
// each gives a body, wheels that turn, lamps that light, and its size.
import * as THREE from 'three';
import { REAL } from './track.js';

function region() {
  if (!REAL) return 'ml';
  const [la, lo] = REAL.centre;
  return lo > 79 ? 'ta' : la > 17 ? 'mr' : la > 14 ? 'kok' : 'ml';
}
// [body, canopy] for the autos; [lower, upper, stripe] for the buses
const AUTO = { ml: [['#1b1b1b', '#f2c230'], ['#f4f1ea', '#1b1b1b']], ta: [['#f2c230', '#f2c230'], ['#f2c230', '#1b1b1b']], mr: [['#2e7d32', '#f2c230'], ['#1b1b1b', '#f2c230']], kok: [['#1b1b1b', '#f2c230'], ['#2b4ea0', '#f2c230']] };
const BUS = { ml: [['#b3261e', '#f2e6c8', '#f2c230'], ['#2b6cb0', '#f4f1ea', '#e86a17']], ta: [['#2f6db5', '#e9eef2', '#d9332b'], ['#7b2a8c', '#f2c230', '#ffffff']], mr: [['#c8281e', '#c8281e', '#f4f1ea']], kok: [['#2e7d32', '#f4f1ea', '#f2c230'], ['#c8281e', '#f4f1ea', '#1b1b1b']] };
const BOARD = { ml: ['THAMPANOOR', 'KOVALAM', 'VIZHINJAM', 'EAST FORT', 'KAZHAKOOTTAM'], ta: ['BROADWAY', 'T. NAGAR', 'ADYAR', 'MYLAPORE', 'TAMBARAM'], mr: ['COLABA', 'CHURCHGATE', 'DADAR', 'BANDRA', 'SION'], kok: ['MAPUSA', 'MARGAO', 'CALANGUTE', 'MIRAMAR', 'OLD GOA'] };

const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.05, ...o });
const own = (m) => { m.userData.own = true; return m; };
function wheel(r, w, x, y, z) {
  const g = new THREE.Group(); g.position.set(x, y, z);
  const tyre = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 14).rotateZ(Math.PI / 2), std({ color: '#1a1a1a', roughness: 0.9 }));
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.5, r * 0.5, w + 0.02, 8).rotateZ(Math.PI / 2), std({ color: '#8a8f94', metalness: 0.5, roughness: 0.4 }));
  g.add(tyre, hub); tyre.castShadow = true;
  return g;
}
function lamps(car, head, tail) {
  const hm = own(new THREE.MeshStandardMaterial({ color: '#fffbe8', emissive: '#fff4d0', emissiveIntensity: 0.1 }));
  const tm = own(new THREE.MeshStandardMaterial({ color: '#7a1010', emissive: '#ff2010', emissiveIntensity: 0 }));
  for (const [x, y, z, r] of head) car.add(new THREE.Mesh(new THREE.CircleGeometry(r, 12), hm).translateX(x).translateY(y).translateZ(z));
  for (const [x, y, z, w, h] of tail) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), tm); m.position.set(x, y, z); m.rotation.y = Math.PI; car.add(m); }
  return { set({ head: on, brake, env = 1 }) { hm.emissiveIntensity = on ? 3 : 0.1; tm.emissiveIntensity = (on ? 1.2 : 0) + (brake ? 3 : 0); } };
}

// a canvas with a destination board, for the bus
function boardTex(text) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 48;
  const g = c.getContext('2d'); g.fillStyle = '#111'; g.fillRect(0, 0, 256, 48);
  g.fillStyle = '#ffb020'; g.font = '700 30px ui-monospace, monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 128, 26, 240);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function windowsTex(cols) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 64;
  const g = c.getContext('2d'); g.fillStyle = cols; g.fillRect(0, 0, 512, 64);
  for (let x = 6; x < 512; x += 46) { g.fillStyle = '#22303a'; g.fillRect(x, 8, 38, 48); g.fillStyle = 'rgba(180,210,230,0.25)'; g.fillRect(x, 8, 14, 48); g.fillStyle = '#777'; g.fillRect(x, 30, 38, 2); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// The car's front is towards +z, as with the other traffic.
export function makeAuto(k) {
  const [body, top] = AUTO[region()][k % AUTO[region()].length];
  const car = new THREE.Group(), bm = std({ color: body }), cm = std({ color: top, roughness: 0.75 }), dark = std({ color: '#1e1e1e', roughness: 0.8 });
  const L = 2.65, W = 1.32;
  const add = (geo, m, shadow = true) => { const o = new THREE.Mesh(geo, m); o.castShadow = shadow; o.receiveShadow = true; car.add(o); return o; };
  add(new THREE.BoxGeometry(W, 0.55, 1.5).translate(0, 0.55, -0.45), bm);                         // the passengers' tub
  add(new THREE.BoxGeometry(W * 0.98, 0.32, 0.7).translate(0, 1.0, -0.85), bm);                    // the seat back
  add(new THREE.BoxGeometry(0.86, 0.95, 0.5).translate(0, 0.78, 0.92), bm);                        // the nose
  add(new THREE.BoxGeometry(0.8, 0.06, 0.6).translate(0, 0.48, 0.5), dark);                         // the floor
  add(new THREE.BoxGeometry(0.86, 0.55, 0.06).translate(0, 1.5, 1.12), std({ color: '#9fc3d6', metalness: 0.3, roughness: 0.1, transparent: true, opacity: 0.55 }), false);   // the windscreen
  add(new THREE.BoxGeometry(W + 0.06, 0.08, 2.15).translate(0, 1.82, -0.12), cm);                // the canopy
  add(new THREE.BoxGeometry(W + 0.04, 0.62, 0.05).translate(0, 1.5, -1.2), cm);                   // its back
  for (const x of [-1, 1]) add(new THREE.BoxGeometry(0.05, 0.6, 1.2).translate(x * (W / 2 + 0.01), 1.48, -0.55), cm);   // the side curtains, rolled half down
  add(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 6).translate(0.38, 1.38, 1.05), dark, false);
  add(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 6).translate(-0.38, 1.38, 1.05), dark, false);
  add(new THREE.BoxGeometry(0.7, 0.04, 0.04).translate(0, 1.18, 0.7), dark, false);                 // the handlebar
  // the driver: a shirt, a head
  add(new THREE.BoxGeometry(0.42, 0.55, 0.3).translate(0, 1.15, 0.28), std({ color: ['#e8e2d0', '#6f8fb0', '#c9b28a'][k % 3] }));
  add(new THREE.SphereGeometry(0.13, 10, 8).translate(0, 1.55, 0.3), std({ color: '#6b4a34' }));
  const wheels = [wheel(0.23, 0.13, 0, 0.23, 1.0), wheel(0.23, 0.13, -0.58, 0.23, -0.72), wheel(0.23, 0.13, 0.58, 0.23, -0.72)];
  for (const w of wheels) car.add(w);
  const lights = lamps(car, [[0, 1.05, 1.18, 0.09]], [[-0.5, 0.65, -1.21, 0.12, 0.1], [0.5, 0.65, -1.21, 0.12, 0.1]]);
  return { car, wheels, lights, dims: { noseZ: 1.2, tailZ: -1.2, halfW: W / 2, top: 1.86 }, wheelR: 0.23, cruise: 9 + (k % 3), kind: 'auto' };
}

export function makeBus(k) {
  const R = region(), [lo, up, stripe] = BUS[R][k % BUS[R].length];
  const car = new THREE.Group(), L = 10.8, W = 2.5, H = 3.1;
  const add = (geo, m, shadow = true) => { const o = new THREE.Mesh(geo, m); o.castShadow = shadow; o.receiveShadow = true; car.add(o); return o; };
  const side = std({ map: windowsTex(up) }), lower = std({ color: lo }), plain = std({ color: up });
  add(new THREE.BoxGeometry(W, 1.15, L).translate(0, 0.95, 0), lower);
  add(new THREE.BoxGeometry(W, 1.45, L), [side, side, plain, plain, plain, plain]).position.set(0, 2.25, 0);
  side.map.repeat.set(1, 1);
  add(new THREE.BoxGeometry(W + 0.02, 0.14, L + 0.02).translate(0, 1.5, 0), std({ color: stripe }), false);
  add(new THREE.BoxGeometry(W - 0.1, 0.14, L - 0.2).translate(0, 3.02, 0), std({ color: '#d9d9d4' }));        // the roof
  add(new THREE.PlaneGeometry(W - 0.25, 1.1).translate(0, 2.25, L / 2 + 0.01), std({ color: '#22303a', metalness: 0.3, roughness: 0.15 }), false);   // the windscreen
  const b = add(new THREE.PlaneGeometry(1.7, 0.32).translate(0, 2.92, L / 2 + 0.02), new THREE.MeshBasicMaterial({ map: boardTex(BOARD[R][k % BOARD[R].length]) }), false);
  b.material.userData.own = true;
  add(new THREE.PlaneGeometry(W - 0.25, 0.9).rotateY(Math.PI).translate(0, 2.3, -L / 2 - 0.01), std({ color: '#22303a', metalness: 0.3, roughness: 0.15 }), false);
  for (const z of [3.4, -1.0]) add(new THREE.BoxGeometry(0.04, 2.1, 0.9).translate(W / 2 + 0.01, 1.45, z), std({ color: '#3a3f44' }), false);       // the doors, on the left (kerb) side
  const wheels = [];
  for (const z of [3.5, -2.8]) for (const x of [-1, 1]) { const w = wheel(0.5, 0.32, x * (W / 2 - 0.12), 0.5, z); wheels.push(w); car.add(w); }
  const lights = lamps(car, [[-0.9, 0.75, L / 2 + 0.02, 0.15], [0.9, 0.75, L / 2 + 0.02, 0.15]], [[-1.0, 0.85, -L / 2 - 0.02, 0.2, 0.3], [1.0, 0.85, -L / 2 - 0.02, 0.2, 0.3]]);
  return { car, wheels, lights, dims: { noseZ: L / 2, tailZ: -L / 2, halfW: W / 2, top: H }, wheelR: 0.5, cruise: 10 + (k % 2), kind: 'bus' };
}
