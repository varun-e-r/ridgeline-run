// The walls of Indian buildings: a sheet of drawn windows, doors and balcony openings, and a wall
// material that lays them out storey by storey, with paint, damp streaks, road dust and lit rooms.
import * as THREE from 'three';
import { makeRng } from './scenery.js';

export const CELL_W = 3; // one bay of wall, metres
export const STOREY = 3.15;
const PX = 256;

// what a bay of wall can hold: its place in the sheet
export const BAY = {
  grille: 0,
  shutters: 1,
  cooled: 2, // a window with an air conditioner under it
  balcony: 3,
  vent: 4,
  blank: 5,
  sliding: 6,
  arch: 7,
  door: 8,
  pipe: 9,
  lattice: 10,
  curtain: 11,
};
const B = BAY;
// Each style is the order of bays along a wall, repeated.
const STYLES = [
  [B.balcony, B.grille, B.vent, B.grille],
  [B.grille, B.grille, B.pipe],
  [B.balcony, B.sliding],
  [B.cooled, B.curtain, B.balcony, B.vent],
  [B.shutters, B.shutters, B.blank],
  [B.sliding, B.sliding, B.sliding, B.lattice],
  [B.curtain, B.balcony, B.curtain, B.pipe],
  [B.arch],
  [B.arch, B.shutters, B.arch],
  [B.pipe, B.vent, B.blank, B.grille], // side and back walls
  [B.blank, B.vent, B.blank, B.pipe, B.blank],
];
export const SIDE_STYLES = [9, 10];
export const HOUSE_STYLES = [0, 1, 3, 4, 6];
export const BLOCK_STYLES = [0, 1, 2, 3, 5, 6];
export const PALACE_STYLES = [7, 8];
const COLS = 64,
  ROWS = 8;
export const BLANK_COL = 63; // always plain wall

// which bay stands where; the shader reads the same table, so the solid parts line up with the drawing
const table = (() => {
  const t = new Uint8Array(COLS * ROWS * STYLES.length),
    rnd = makeRng(515);
  STYLES.forEach((bays, s) => {
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++) {
        let k = bays[c % bays.length];
        const x = rnd();
        if (k === B.grille && x < 0.22) k = B.cooled;
        else if (k === B.grille && x < 0.4) k = B.curtain;
        else if (k === B.sliding && x < 0.15) k = B.cooled;
        if (r === 0 && k === B.balcony) k = B.door;
        if (c === BLANK_COL) k = B.blank;
        t[(s * ROWS + r) * COLS + c] = k;
      }
  });
  return t;
})();
export const bayAt = (style, col, row) => table[(style * ROWS + (row % ROWS)) * COLS + (col % COLS)];

// ---------- the drawing ----------
// Two sheets: the picture, and a mask (red = takes the wall's paint, green = glass, blue = lit at night).
function sheets() {
  const make = () => {
    const c = document.createElement('canvas');
    c.width = PX * 4;
    c.height = PX * 3;
    return c;
  };
  const art = make(),
    mask = make();
  const a = art.getContext('2d'),
    m = mask.getContext('2d'),
    rnd = makeRng(808);
  a.fillStyle = '#ffffff';
  a.fillRect(0, 0, art.width, art.height);
  m.fillStyle = '#ff0000';
  m.fillRect(0, 0, mask.width, mask.height);
  const box = (x, y, w, h, colour, kind = '#000000') => {
    a.fillStyle = colour;
    a.fillRect(x, y, w, h);
    m.fillStyle = kind;
    m.fillRect(x, y, w, h);
  };
  const shadeOn = (x, y, w, h, colour) => {
    a.fillStyle = colour;
    a.fillRect(x, y, w, h);
  };
  const GLASS = '#00ffff';
  // an opening set back in the wall: a dark reveal, the frame, panes, and what is behind them
  const opening = (x, y, w, h, frame, panes, { curtain = null, open = false } = {}) => {
    shadeOn(x - 5, y - 5, w + 10, h + 10, 'rgba(0,0,0,0.10)');
    box(x, y, w, h, frame);
    const pw = (w - 6 - (panes - 1) * 5) / panes;
    for (let k = 0; k < panes; k++) {
      const px = x + 3 + k * (pw + 5);
      const gr = a.createLinearGradient(0, y, 0, y + h);
      gr.addColorStop(0, '#0c1216');
      gr.addColorStop(1, open ? '#1a1613' : '#2b3a42');
      a.fillStyle = gr;
      a.fillRect(px, y + 4, pw, h - 8);
      m.fillStyle = open ? '#0000ff' : GLASS;
      m.fillRect(px, y + 4, pw, h - 8);
      if (curtain) {
        const cw = pw * (0.35 + rnd() * 0.4);
        for (let s = 0; s < cw; s += 5) {
          a.fillStyle = curtain;
          a.globalAlpha = 0.55 + (s % 10 ? 0.2 : 0);
          a.fillRect(px + (k ? pw - cw + s : s), y + 4, 5, h - 8);
        }
        a.globalAlpha = 1;
      }
    }
    // the lintel's shadow on the glass, and light on the sill
    const sh = a.createLinearGradient(0, y, 0, y + 26);
    sh.addColorStop(0, 'rgba(0,0,0,0.75)');
    sh.addColorStop(1, 'rgba(0,0,0,0)');
    a.fillStyle = sh;
    a.fillRect(x, y, w, 26);
    box(x - 6, y + h, w + 12, 6, '#d6d2c8');
    shadeOn(x - 6, y + h + 6, w + 12, 5, 'rgba(0,0,0,0.28)');
    // rain has run off the ends of the sill for years
    for (const sx of [x - 6, x + w]) {
      const run = a.createLinearGradient(0, y + h + 6, 0, y + h + 60);
      run.addColorStop(0, 'rgba(50,46,38,0.35)');
      run.addColorStop(1, 'rgba(50,46,38,0)');
      a.fillStyle = run;
      a.fillRect(sx, y + h + 6, 6, 54);
    }
  };
  const bars = (x, y, w, h, colour, gap = 11) => {
    a.strokeStyle = colour;
    a.lineWidth = 2;
    a.beginPath();
    for (let q = x + gap / 2; q < x + w; q += gap) {
      a.moveTo(q, y);
      a.lineTo(q, y + h);
    }
    for (const f of [0.18, 0.5, 0.82]) {
      a.moveTo(x, y + h * f);
      a.lineTo(x + w, y + h * f);
    }
    a.stroke();
  };
  const cell = (k, draw) => {
    for (const g of [a, m]) {
      g.save();
      g.beginPath();
      g.rect((k % 4) * PX, Math.floor(k / 4) * PX, PX, PX);
      g.clip();
      g.translate((k % 4) * PX, Math.floor(k / 4) * PX);
    }
    draw();
    a.restore();
    m.restore();
  };
  cell(B.grille, () => {
    opening(68, 62, 120, 104, '#5d4128', 3, { curtain: '#a59a86' });
    bars(71, 66, 114, 96, '#26282a');
  });
  cell(B.shutters, () => {
    opening(80, 58, 96, 112, '#3e4a3c', 2, { open: true });
    for (const x of [38, 176]) {
      box(x, 56, 42, 116, '#3f6a5a');
      for (let y = 62; y < 166; y += 7) shadeOn(x + 5, y, 32, 3, 'rgba(0,0,0,0.38)');
      shadeOn(x, 172, 42, 5, 'rgba(0,0,0,0.25)');
    }
    bars(83, 62, 90, 104, '#2a2c2a', 14);
  });
  cell(B.cooled, () => {
    opening(62, 62, 132, 96, '#c9ccca', 2, { curtain: '#7d8b93' });
  });
  cell(B.balcony, () => {
    opening(40, 44, 116, 212, '#6a4a30', 2, { curtain: '#b98d62' });
    opening(176, 74, 50, 78, '#6a4a30', 1);
    shadeOn(40, 206, 116, 50, 'rgba(0,0,0,0.25)');
  });
  cell(B.vent, () => {
    box(104, 66, 50, 42, '#b9b6ac');
    for (let y = 70; y < 104; y += 8) {
      box(107, y, 44, 5, '#6f8288', '#009900');
      shadeOn(107, y + 5, 44, 3, 'rgba(0,0,0,0.6)');
    }
    // the waste pipe beside a bathroom window
    box(190, 0, 9, 256, '#8d8a82');
    shadeOn(199, 0, 5, 256, 'rgba(0,0,0,0.22)');
    box(150, 150, 44, 8, '#8d8a82');
  });
  cell(B.blank, () => {});
  cell(B.pipe, () => {
    box(120, 0, 10, 256, '#a19d93');
    shadeOn(130, 0, 6, 256, 'rgba(0,0,0,0.22)');
    for (const y of [40, 168]) box(116, y, 18, 6, '#77746c');
    box(146, 0, 5, 256, '#3a3a3a');
  });
  cell(B.sliding, () => {
    opening(30, 56, 196, 112, '#b8bcbd', 3, { curtain: '#d2cbb9' });
  });
  cell(B.arch, () => {
    // a scalloped arch in a painted white border, as on Jaipur's old streets
    a.strokeStyle = 'rgba(255,248,235,0.95)';
    a.lineWidth = 5;
    a.strokeRect(46, 26, 164, 196);
    m.strokeStyle = '#330000';
    m.lineWidth = 5;
    m.strokeRect(46, 26, 164, 196);
    const path = (g) => {
      g.beginPath();
      g.moveTo(78, 206);
      g.lineTo(78, 106);
      for (let k = 0; k < 5; k++) {
        const t0 = Math.PI - (k / 5) * Math.PI,
          t1 = Math.PI - ((k + 1) / 5) * Math.PI;
        g.quadraticCurveTo(
          128 + Math.cos((t0 + t1) / 2) * 64,
          106 - Math.sin((t0 + t1) / 2) * 68,
          128 + Math.cos(t1) * 50,
          106 - Math.sin(t1) * 52,
        );
      }
      g.lineTo(178, 206);
      g.closePath();
    };
    path(a);
    a.fillStyle = '#17120f';
    a.fill();
    a.lineWidth = 6;
    a.strokeStyle = '#fff3df';
    a.stroke();
    path(m);
    m.fillStyle = '#0000ff';
    m.fill();
    box(84, 128, 88, 78, '#7a4a2a');
    for (let x = 90; x < 170; x += 10) for (let y = 134; y < 202; y += 10) shadeOn(x, y, 6, 6, 'rgba(10,6,4,0.85)');
    box(66, 206, 124, 8, '#e8d8c4');
    shadeOn(66, 214, 124, 6, 'rgba(0,0,0,0.3)');
    for (let k = 0; k < 9; k++) {
      a.fillStyle = 'rgba(255,248,235,0.8)';
      a.beginPath();
      a.arc(56 + k * 18, 238, 5, 0, 7);
      a.fill();
    }
  });
  cell(B.door, () => {
    box(84, 72, 92, 184, '#4a2f1c');
    box(91, 79, 78, 177, '#6e4426');
    for (const [x, y, h] of [
      [98, 88, 60],
      [133, 88, 60],
      [98, 162, 74],
      [133, 162, 74],
    ]) {
      shadeOn(x, y, 29, h, 'rgba(0,0,0,0.28)');
      shadeOn(x + 3, y + 3, 23, h - 6, 'rgba(255,220,180,0.10)');
    }
    box(158, 164, 5, 16, '#c9b07a');
    opening(196, 78, 44, 74, '#5d4128', 1);
    bars(199, 82, 38, 66, '#26282a', 10);
    const sh = a.createLinearGradient(0, 72, 0, 110);
    sh.addColorStop(0, 'rgba(0,0,0,0.65)');
    sh.addColorStop(1, 'rgba(0,0,0,0)');
    a.fillStyle = sh;
    a.fillRect(84, 72, 92, 38);
  });
  cell(B.lattice, () => {
    // a stairwell behind pierced concrete blocks
    box(86, 20, 84, 216, '#c4beb0');
    for (let y = 26; y < 230; y += 18)
      for (let x = 91; x < 166; x += 19) {
        box(x, y, 14, 13, '#1a1a18', '#0000aa');
        shadeOn(x + 6, y, 2, 13, '#b7b1a3');
      }
  });
  cell(B.curtain, () => {
    opening(72, 58, 112, 110, '#e2e0d8', 2, { curtain: ['#b5533c', '#c79a4b', '#5e7f92'][1] });
  });
  const tex = (c, srgb) => {
    const t = new THREE.CanvasTexture(c);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  return { art: tex(art, true), mask: tex(mask, false) };
}

// The wall material. Its shapes carry `cell` (bay along the wall, storey up it) and `block`
// (style, storeys, a number that differs from building to building).
export function wallMaterial(photo) {
  const { art, mask } = sheets();
  const pick = new THREE.DataTexture(table, COLS, ROWS * STYLES.length, THREE.RedFormat);
  pick.needsUpdate = true;
  const night = { value: 0 };
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, {
      uArt: { value: art },
      uMask: { value: mask },
      uPick: { value: pick },
      uPlaster: { value: photo.surf.plaster.map },
      uNight: night,
    });
    s.vertexShader =
      'attribute vec2 cell;\nattribute vec3 block;\nvarying vec2 vBay;\nflat varying vec3 vBlock;\n' +
      s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvBay = cell;\nvBlock = block;');
    s.fragmentShader =
      `uniform sampler2D uArt, uMask, uPick, uPlaster;
      uniform float uNight;
      varying vec2 vBay;
      flat varying vec3 vBlock;
      vec4 bayMask;
      float h21(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
      float soft(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
      }
      ` +
      s.fragmentShader
        .replace('#include <color_fragment>', '')
        .replace(
          '#include <map_fragment>',
          `vec2 at = floor(vBay), in1 = fract(vBay);
          float kind = 5.0;
          if (vBay.y > 0.0 && at.y < vBlock.y - 0.5)
            kind = floor(texelFetch(uPick, ivec2(int(mod(at.x, 64.0)), int(vBlock.x + 0.5) * 8 + int(mod(at.y, 8.0))), 0).r * 255.0 + 0.5);
          vec2 part = vec2(4.0, 3.0);
          vec2 q = (vec2(mod(kind, 4.0), 2.0 - floor(kind / 4.0)) + in1) / part;
          vec2 gx = dFdx(vBay) / part, gy = dFdy(vBay) / part;
          vec3 drawn = textureGrad(uArt, q, gx, gy).rgb;
          bayMask = textureGrad(uMask, q, gx, gy);
          float seed = vBlock.z;
          vec3 paint = vColor.rgb * clamp(texture2D(uPlaster, vBay * 0.55 + seed).g / 0.39, 0.6, 1.3);
          // the floor slab shows as a line round the building
          float px = fwidth(vBay.y);
          float slab = 1.0 - smoothstep(0.03, 0.03 + px, abs(in1.y - 0.02));
          paint *= 1.0 - 0.18 * slab * step(0.5, vBay.y);
          // years of monsoon: dark streaks from the roof and the slabs, red dust at the foot
          float age = 0.35 + 0.65 * fract(seed * 7.31);
          float run = soft(vec2(vBay.x * 8.0 + seed * 90.0, vBay.y * 0.5));
          float below = exp(-max(0.0, vBlock.y + 0.38 - vBay.y) * 1.5) + 0.35 * exp(-(1.0 - in1.y) * 3.5);
          float damp = smoothstep(0.35, 0.95, run * 0.75 + below * 0.45) * age;
          damp = max(damp, age * 0.55 * smoothstep(0.62, 0.9, soft(vBay * vec2(1.3, 1.1) + seed * 40.0)));
          paint = mix(paint, paint * vec3(0.42, 0.41, 0.36), damp * 0.75);
          float dust = exp(-max(0.0, vBay.y) * 5.0) * (0.5 + 0.5 * soft(vBay * vec2(5.0, 9.0)));
          paint = mix(paint, vec3(0.24, 0.15, 0.09), dust * 0.6);
          diffuseColor.rgb = mix(drawn, drawn * paint, bayMask.r);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.6 + vec3(0.16, 0.19, 0.21), bayMask.g * 0.8);`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.14, bayMask.g);',
        )
        .replace(
          '#include <metalnessmap_fragment>',
          '#include <metalnessmap_fragment>\nmetalnessFactor = bayMask.g * 0.55;',
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          if (uNight > 0.001) {
            float who = h21(at + seed * 71.0);
            vec3 lamp = fract(who * 17.0) < 0.75 ? vec3(1.0, 0.62, 0.28) : vec3(0.72, 0.85, 1.0);
            totalEmissiveRadiance += lamp * step(0.52, who) * (0.35 + 0.65 * fract(who * 31.0)) * bayMask.b * uNight * (0.55 + drawn);
          }`,
        );
  };
  return { mat, night };
}
