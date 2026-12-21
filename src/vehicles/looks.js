// How a car is dressed up: stripes, a race number, the colour of its wheels and of its nitro flame.
// Looks travel as six small whole numbers (the sixth, a sticker on the bonnet, came later: older ones read it as none), so they can be saved and sent to the others in an online race.
import * as THREE from 'three';

export const STRIPES = ['None', 'Twin', 'Single', 'Sides', 'Two-tone', 'Sash'];
export const TINTS = [
  ['White', '#f2f3f5'],
  ['Black', '#0c0d0f'],
  ['Red', '#c8201c'],
  ['Yellow', '#e6bd14'],
  ['Blue', '#1c4fc8'],
  ['Green', '#1f9a4c'],
];
export const RIMS = [
  ['Original', null],
  ['Silver', '#d9dde2'],
  ['Black', '#101215'],
  ['Gold', '#c8912e'],
  ['White', '#f4f5f6'],
  ['Red', '#c01f1b'],
];
export const FLAMES = [
  ['Blue', '#2f8cff'],
  ['Green', '#38e070'],
  ['Violet', '#b04cff'],
  ['Red', '#ff3b2a'],
  ['Gold', '#ffc02e'],
];
export const STICKERS = ['None', 'Star', 'Bolt', 'Flames', 'Chequers', 'Wings', 'Tiger'];
export const PLAIN = [0, 0, 0, 0, 0, 0];

const MOST = [STRIPES.length - 1, TINTS.length - 1, 99, RIMS.length - 1, FLAMES.length - 1, STICKERS.length - 1];
// anything at all in, five good numbers out
export function cleanLooks(a) {
  return MOST.map((top, i) => {
    const v = Array.isArray(a) ? a[i] : 0;
    return Number.isInteger(v) && v >= 0 && v <= top ? v : 0;
  });
}

const numbers = new Map();
function numberPicture(n) {
  if (numbers.has(n)) return numbers.get(n);
  const c = document.createElement('canvas'),
    g = c.getContext('2d');
  c.width = c.height = 256;
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(128, 128, 122, 0, Math.PI * 2);
  g.fill();
  g.lineWidth = 8;
  g.strokeStyle = '#111';
  g.beginPath();
  g.arc(128, 128, 114, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = '#111';
  g.font = `italic 900 ${n > 9 ? 138 : 168}px Arial, Helvetica, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(n), n > 9 ? 122 : 124, 136);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  numbers.set(n, t);
  return t;
}
// a sticker for the bonnet, drawn once
const stickers = new Map();
export function stickerPicture(k) {
  if (stickers.has(k)) return stickers.get(k);
  const c = document.createElement('canvas'),
    g = c.getContext('2d');
  c.width = c.height = 256;
  g.translate(128, 128);
  g.lineJoin = 'round';
  const star = (r1, r2, n) => {
    g.beginPath();
    for (let i = 0; i < n * 2; i++) {
      const r = i % 2 ? r2 : r1,
        a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2;
      g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.closePath();
  };
  if (k === 1) {
    star(118, 48, 5);
    g.fillStyle = '#f6f4ee';
    g.fill();
    g.lineWidth = 10;
    g.strokeStyle = '#111';
    g.stroke();
  } else if (k === 2) {
    g.beginPath();
    for (const [x, y] of [
      [30, -120],
      [-60, 10],
      [-5, 10],
      [-35, 120],
      [70, -20],
      [12, -20],
      [45, -120],
    ])
      g.lineTo(x, y);
    g.closePath();
    g.fillStyle = '#ffd21f';
    g.fill();
    g.lineWidth = 9;
    g.strokeStyle = '#111';
    g.stroke();
  } else if (k === 3) {
    for (const [col, sc] of [
      ['#d81e10', 1],
      ['#ff8a12', 0.72],
      ['#ffd84a', 0.42],
    ]) {
      g.beginPath();
      g.moveTo(-110 * sc, 120);
      for (let i = 0; i <= 6; i++) {
        const x = -110 * sc + (i / 6) * 220 * sc;
        g.quadraticCurveTo(x - 25 * sc, -40 - (i % 2 ? 40 : 80) * sc, x + 18 * sc, 120 - (i % 2 ? 160 : 230) * sc);
      }
      g.lineTo(110 * sc, 120);
      g.closePath();
      g.fillStyle = col;
      g.fill();
    }
  } else if (k === 4) {
    for (let y = 0; y < 6; y++)
      for (let x = 0; x < 6; x++) {
        g.fillStyle = (x + y) % 2 ? '#111' : '#f6f4ee';
        g.fillRect(-120 + x * 40, -120 + y * 40, 40, 40);
      }
  } else if (k === 5) {
    g.fillStyle = '#f6f4ee';
    g.strokeStyle = '#111';
    g.lineWidth = 7;
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(0, -10);
      for (let i = 0; i < 5; i++) g.lineTo(s * (40 + i * 18), -60 + i * 22);
      g.lineTo(s * 125, 30);
      g.lineTo(s * 20, 30);
      g.closePath();
      g.fill();
      g.stroke();
    }
    g.beginPath();
    g.arc(0, 0, 30, 0, Math.PI * 2);
    g.fillStyle = '#d81e10';
    g.fill();
    g.stroke();
  } else if (k === 6) {
    g.fillStyle = '#ff8c1a';
    g.fillRect(-120, -120, 240, 240);
    g.fillStyle = '#111';
    for (let i = -4; i <= 4; i++) {
      g.beginPath();
      g.moveTo(i * 30 - 10, -125);
      g.quadraticCurveTo(i * 30 + 25, 0, i * 30 - 5, 125);
      g.lineTo(i * 30 + 6, 125);
      g.quadraticCurveTo(i * 30 + 32, 0, i * 30 + 6, -125);
      g.fill();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  stickers.set(k, t);
  return t;
}
let none = null;
const noPicture = () => (none ??= new THREE.DataTexture(new Uint8Array(4), 1, 1));

// Every point of the paint needs to know where on the car it is, whichever part it belongs to.
const VARY = 'varying vec3 vOnCar; varying vec3 vFaces;';
function knowPlace(shader, toCar) {
  shader.uniforms.uToCar = { value: toCar };
  shader.vertexShader = shader.vertexShader
    .replace('void main() {', `uniform mat4 uToCar; ${VARY}\nvoid main() {`)
    .replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvOnCar = (uToCar * vec4(position, 1.0)).xyz; vFaces = mat3(uToCar) * normal;',
    );
}

// GLSL that draws stripes and numbers on the paint. `on` (0 to 1) is how much of this spot is painted metal.
export const LIVERY_HEAD = `${VARY} uniform vec4 uSize; uniform vec3 uTint; uniform float uStripe; uniform vec4 uSpots; uniform float uNumber; uniform sampler2D uDigits; uniform float uSticker; uniform sampler2D uStick;
float rrBand(float v, float a, float b){ float e = fwidth(v) + 0.002; return smoothstep(a - e, a + e, v) * (1. - smoothstep(b - e, b + e, v)); }`;
export const LIVERY_BODY = `{ vec3 f = normalize(vFaces); float ax = abs(vOnCar.x), s = 0.;
  float h = vOnCar.y / uSize.y, z = (vOnCar.z - uSize.z) / (uSize.w - uSize.z);
  if (uStripe < 1.5) s = rrBand(ax, 0.07, 0.25);
  else if (uStripe < 2.5) s = rrBand(vOnCar.x, -0.2, 0.2) + rrBand(vOnCar.x, 0.25, 0.29) + rrBand(vOnCar.x, -0.29, -0.25);
  else if (uStripe < 3.5) s = step(0.45, abs(f.x)) * (rrBand(h, 0.27, 0.36) + rrBand(h, 0.385, 0.4));
  else if (uStripe < 4.5) s = rrBand(h, -1., 0.43);
  else { float d = z + h * 0.35; s = step(0.4, abs(f.x)) * (rrBand(d, 0.5, 0.62) + rrBand(d, 0.65, 0.675)); }
  if (uStripe > 0.5) diffuseColor.rgb = mix(diffuseColor.rgb, uTint, clamp(s, 0., 1.) * on);
  if (uNumber > 0.5) {
    vec2 q = vec2(-1.);
    if (abs(f.x) > 0.55) q = vec2(-sign(vOnCar.x) * (vOnCar.z - uSpots.x), vOnCar.y - uSpots.y) / (uSpots.w * 2.) + 0.5;
    else if (f.y > 0.75 && vOnCar.y > uSize.y * 0.86) q = vec2(-vOnCar.x, vOnCar.z - uSpots.z) / 0.62 + 0.5;
    if (q.x > 0. && q.y > 0. && q.x < 1. && q.y < 1.) { vec4 n = texture2D(uDigits, q); diffuseColor.rgb = mix(diffuseColor.rgb, n.rgb, n.a * on); }
  }
  if (uSticker > 0.5 && f.y > 0.55 && vOnCar.y > uSize.y * 0.45) {           // the sticker, on the bonnet
    vec2 q = vec2(-vOnCar.x, vOnCar.z - (uSize.w - 1.05)) / 0.86 + 0.5;
    if (q.x > 0. && q.y > 0. && q.x < 1. && q.y < 1.) { vec4 n = texture2D(uStick, q); diffuseColor.rgb = mix(diffuseColor.rgb, n.rgb, n.a * on); }
  } }`;
export function dress(shader, looks, dims, toCar, spots) {
  knowPlace(shader, toCar);
  Object.assign(shader.uniforms, {
    uSize: { value: new THREE.Vector4(dims.halfW, dims.top, dims.tailZ, dims.noseZ) },
    uTint: { value: new THREE.Color(TINTS[looks[1]][1]) },
    uStripe: { value: looks[0] },
    uSpots: { value: new THREE.Vector4(...spots) },
    uNumber: { value: looks[2] },
    uDigits: { value: looks[2] ? numberPicture(looks[2]) : noPicture() },
    uSticker: { value: looks[5] || 0 },
    uStick: { value: looks[5] ? stickerPicture(looks[5]) : noPicture() },
  });
}

// A copy of a wheel's material with the metal inside the tyre in another colour.
export function rimPaint(src, looks, radius, toWheel) {
  const m = src.clone(),
    tint = new THREE.Color(RIMS[looks[3]][1]);
  m.envMap = src.envMap;
  m.userData = { own: true };
  m.onBeforeCompile = (shader) => {
    knowPlace(shader, toWheel);
    shader.uniforms.uRim = { value: tint };
    shader.uniforms.uEdge = { value: radius };
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${VARY} uniform vec3 uRim; uniform float uEdge;\nvoid main() {`)
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
{ float r = length(vOnCar.yz) / uEdge, l = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
  float w = 1. - smoothstep(0.7, 0.73, r); diffuseColor.rgb = mix(diffuseColor.rgb, uRim * (0.25 + 0.75 * smoothstep(0.0, 0.22, l)), w); }`,
      );
  };
  m.customProgramCacheKey = () => 'rr-rim';
  return m;
}
