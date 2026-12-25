// Real photographs used for plants, walls, roofs and stone. All CC0 from Poly Haven
// (see public/assets/CREDITS.md). Plants are photographed twigs, leaves and tufts, arranged into
// branches and clumps here when the game loads.
import * as THREE from 'three';

const DIR = 'assets/photo/';
const CUTOUTS = ['fir', 'frond', 'leaf', 'tuft', 'tuftdry', 'fern', 'gravel'];
const SURFACES = ['plaster', 'tiles', 'slate', 'stone', 'fieldstone', 'concrete', 'bark_pine'];

const rng = (seed) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
const canvas = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d', { willReadFrequently: true })];
};

export async function loadPhotos(maxAniso) {
  const loader = new THREE.TextureLoader();
  const img = {},
    surf = {};
  const surface = async (name, srgb) => {
    const t = await loader.loadAsync(`${DIR}${name}.webp`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = maxAniso;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  await Promise.all([
    ...CUTOUTS.map(async (n) => {
      img[n] = await new THREE.ImageLoader().loadAsync(`${DIR}${n}.webp`);
    }),
    ...SURFACES.map(async (n) => {
      const [map, normalMap] = await Promise.all([surface(n, true), surface(n + '_n', false)]);
      surf[n] = { map, normalMap };
    }),
    surface('bark_oak', true).then((map) => {
      surf.bark_oak = { map };
    }),
  ]);
  return { img, surf, maxAniso, plants: makePlants(img, maxAniso) };
}

// The places of the separate pictures inside each cut-out sheet: x, y, width, height, then where
// its stem starts, and how far it has to be turned to point straight up.
const FIR = [
  [136, 389, 336, 386, 310, 770],
  [466, 440, 323, 390, 625, 826],
  [476, 18, 304, 342, 649, 353],
  [16, 18, 236, 300, 130, 295],
];
const FROND = [
  [160, 20, 864, 480, 172, 232, 92],
  [250, 600, 774, 424, 1010, 812, -91],
  [0, 330, 430, 380, 4, 512, 88],
];
const LEAF = [
  [18, 20, 135, 400],
  [175, 20, 180, 385],
  [365, 25, 130, 350],
  [525, 20, 145, 355],
  [705, 20, 135, 400],
  [15, 630, 180, 375],
  [215, 580, 155, 440],
  [430, 600, 150, 420],
];
const TUFT = [
  [190, 20, 305, 145],
  [605, 15, 205, 130],
  [25, 130, 180, 140],
  [235, 130, 290, 135],
  [590, 140, 215, 130],
];
const FERN = [
  [25, 100, 150, 870],
  [255, 20, 160, 760],
  [500, 20, 120, 490],
  [470, 520, 130, 460],
  [690, 110, 120, 820],
];

// Turns a painted canvas into a texture whose see-through parts stay right at a distance: each smaller
// copy keeps the same amount of leaf, and no black creeps in round the edges.
function leafTexture(c, maxAniso, cut = 0.4) {
  let w = c.width,
    h = c.height;
  const src = c.getContext('2d').getImageData(0, 0, w, h).data;
  let data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) data.set(src.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4); // bottom row first
  let r = 0,
    g = 0,
    b = 0,
    s = 0,
    solid = 0;
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a > 100) {
      r += data[i];
      g += data[i + 1];
      b += data[i + 2];
      s++;
    }
    if (a > cut * 255) solid++;
  }
  r /= s;
  g /= s;
  b /= s;
  for (let i = 0; i < data.length; i += 4)
    if (data[i + 3] < 24) {
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
    }
  const want = solid / (w * h),
    mipmaps = [{ data, width: w, height: h }];
  while (w > 1 || h > 1) {
    const W = Math.max(1, w >> 1),
      H = Math.max(1, h >> 1),
      out = new Uint8Array(W * H * 4),
      hist = new Uint32Array(256);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        let R = 0,
          G = 0,
          B = 0,
          A = 0,
          k = 0;
        for (let dy = 0; dy < 2; dy++)
          for (let dx = 0; dx < 2; dx++) {
            const i = (Math.min(h - 1, y * 2 + dy) * w + Math.min(w - 1, x * 2 + dx)) * 4,
              a = data[i + 3] + 1;
            R += data[i] * a;
            G += data[i + 1] * a;
            B += data[i + 2] * a;
            A += data[i + 3];
            k += a;
          }
        const o = (y * W + x) * 4;
        out[o] = R / k;
        out[o + 1] = G / k;
        out[o + 2] = B / k;
        out[o + 3] = A / 4;
        hist[out[o + 3]]++;
      }
    data = out;
    w = W;
    h = H;
    // the see-through level that would keep the same share solid, moved to where the cut is made
    let left = want * W * H,
      level = 255;
    while (level > 8 && left > 0) left -= hist[level--];
    const scale = Math.min(4, (cut * 255) / level),
      up = new Uint8Array(out);
    for (let i = 3; i < up.length; i += 4) up[i] = Math.min(255, up[i] * scale);
    mipmaps.push({ data: up, width: W, height: H });
  }
  const t = new THREE.DataTexture(mipmaps[0].data, mipmaps[0].width, mipmaps[0].height, THREE.RGBAFormat);
  t.mipmaps = mipmaps;
  t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = Math.min(4, maxAniso);
  t.needsUpdate = true;
  return t;
}

// The same picture lighter or darker, in steps. (Safari has no brightness filter for canvases.)
function shader() {
  const made = new Map();
  return (im, light) => {
    const l = Math.round(light * 5) / 5,
      key = im.src + l;
    if (made.has(key)) return made.get(key);
    const [c, g] = canvas(im.naturalWidth, im.naturalHeight);
    g.drawImage(im, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height);
    for (let i = 0; i < d.data.length; i += 4) {
      d.data[i] *= l;
      d.data[i + 1] *= l;
      d.data[i + 2] *= l;
    }
    g.putImageData(d, 0, 0);
    made.set(key, c);
    return c;
  };
}

function makePlants(img, maxAniso) {
  const shade = shader();
  // draws one picture with its stem at (x, y), pointing along `angle` (0 = up), `len` pixels long
  const put = (
    g,
    im,
    [sx, sy, sw, sh, bx = sx + sw / 2, by = sy + sh, turn = 0],
    x,
    y,
    angle,
    len,
    light,
    flip = 1,
  ) => {
    const k = len / Math.max(sw, sh);
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    g.scale(flip, 1);
    g.rotate((-turn * Math.PI) / 180);
    g.scale(k, k);
    g.drawImage(shade(im, light), sx, sy, sw, sh, sx - bx, sy - by, sw, sh);
    g.restore();
  };

  // one whole fir bough: a stem with photographed sprays down both sides, the base at the bottom
  const fir = () => {
    const W = 512,
      H = 1024,
      [c, g] = canvas(W, H),
      rnd = rng(99);
    g.strokeStyle = '#3d3022';
    g.lineCap = 'round';
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(W / 2, H);
    g.quadraticCurveTo(W / 2 + 10, H * 0.5, W / 2, 130);
    g.stroke();
    for (const pass of [0, 1])
      for (let y = H - 40; y > 150; y -= 38) {
        const f = 1 - (y - 150) / (H - 190),
          reach = (f < 0.3 ? 0.62 + f * 1.2 : 1 - (f - 0.3) * 0.75) * 265;
        for (const side of [-1, 1]) {
          const s = FIR[Math.floor(rnd() * 4)];
          put(
            g,
            img.fir,
            s,
            W / 2 + side * 3 * pass,
            y + rnd() * 20,
            side * (pass ? 0.55 + rnd() * 0.3 : 0.95 + rnd() * 0.35) * (1 - f * 0.25),
            reach * (pass ? 0.85 : 1.05) * (0.85 + rnd() * 0.3),
            (pass ? 1.35 : 0.9) + rnd() * 0.3,
            rnd() < 0.5 ? 1 : -1,
          );
        }
      }
    put(g, img.fir, FIR[0], W / 2, 235, 0, 230, 1.5);
    return leafTexture(c, maxAniso, 0.35);
  };

  // a clump of leafy twigs seen from outside the tree: dark ones behind, sunlit ones in front
  const clump = (count, draw) => {
    const S = 1024,
      [c, g] = canvas(S, S),
      rnd = rng(314);
    for (let i = 0; i < count; i++) {
      const f = i / count,
        a = rnd() * Math.PI * 2,
        r = Math.sqrt(rnd()) * S * 0.36 * (0.8 + 0.2 * Math.sin(a * 5 + 1));
      draw(g, rnd, S / 2 + Math.cos(a) * r, S / 2 + Math.sin(a) * r, a + Math.PI / 2 + (rnd() - 0.5) * 1.7, f);
    }
    return leafTexture(c, maxAniso);
  };
  const ash = () =>
    clump(230, (g, rnd, x, y, a, f) =>
      put(
        g,
        img.frond,
        FROND[Math.floor(rnd() * 3)],
        x,
        y,
        a,
        120 + rnd() * 70,
        0.45 + f * 0.75 + rnd() * 0.15,
        rnd() < 0.5 ? 1 : -1,
      ),
    );
  const small = () =>
    clump(250, (g, rnd, x, y, a, f) => {
      // a short twig with a few leaves on it
      g.strokeStyle = '#4a3a28';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.sin(a) * 55, y - Math.cos(a) * 55);
      g.stroke();
      for (let k = 0; k < 6; k++) {
        const t = k / 5,
          side = k % 2 ? 1 : -1;
        put(
          g,
          img.leaf,
          LEAF[Math.floor(rnd() * 8)],
          x + Math.sin(a) * 55 * t,
          y - Math.cos(a) * 55 * t,
          a + (k === 5 ? 0 : side * (0.6 + rnd() * 0.5)),
          34 + rnd() * 16,
          0.55 + f * 0.75 + rnd() * 0.2,
        );
      }
    });

  // grass: photographed tufts side by side, the dry kind mixed in
  const grass = (tall) => {
    const W = 512,
      H = tall ? 512 : 256,
      [c, g] = canvas(W, H),
      rnd = rng(tall ? 56 : 55);
    for (let i = 0; i < (tall ? 46 : 26); i++) {
      const s = TUFT[Math.floor(rnd() * 5)],
        dry = rnd() < (tall ? 0.6 : 0.22),
        w = (tall ? 120 : 190) + rnd() * 90,
        l = 0.95 + rnd() * 0.5;
      const x = w * 0.45 + rnd() * (W - w * 0.9),
        mid = 1 - Math.abs(x / W - 0.5) * 1.7; // tallest in the middle of the clump
      const h = H * (0.22 + rnd() * 0.75) * (0.3 + 0.7 * mid);
      g.save();
      g.translate(x, H + 6);
      g.rotate((rnd() - 0.5) * 0.12);
      g.drawImage(shade(dry ? img.tuftdry : img.tuft, l), s[0], s[1], s[2], s[3], -w / 2, -h, w, h);
      g.restore();
    }
    return c;
  };

  const fern = () => {
    const [c, g] = canvas(512, 384),
      rnd = rng(17);
    for (let i = 0; i < 17; i++) {
      const a = (i % 2 ? 1 : -1) * (1.25 - (i / 17) * 1.2) + (rnd() - 0.5) * 0.2;
      put(
        g,
        img.fern,
        FERN[Math.floor(rnd() * 5)],
        256,
        380,
        a,
        250 + rnd() * 110,
        0.8 + (i / 17) * 0.6,
        rnd() < 0.5 ? 1 : -1,
      );
    }
    return leafTexture(c, maxAniso);
  };

  // Four separate clumps of verge grass side by side: ragged, thin at the edges, no two alike
  const verge = () => {
    const [c, g] = canvas(1024, 256),
      rnd = rng(58);
    for (let q = 0; q < 4; q++)
      for (let i = 0; i < 19; i++) {
        const s = TUFT[Math.floor(rnd() * 5)],
          w = 50 + rnd() * 62,
          x = w * 0.55 + rnd() * (256 - w * 1.1),
          edge = Math.min(1, 0.35 + 1.5 * (0.5 - Math.abs(x / 256 - 0.5)));
        const h = 250 * (0.35 + 0.62 * Math.pow(rnd(), 1.2)) * edge;
        const im = shade(rnd() < 0.3 ? img.tuftdry : img.tuft, 0.9 + rnd() * 0.55);
        g.save();
        g.translate(q * 256 + x, 260);
        g.rotate((rnd() - 0.5) * 0.2);
        g.drawImage(im, s[0], s[1], s[2], s[3], -w / 2, -h, w, h);
        g.restore();
      }
    return leafTexture(c, maxAniso);
  };

  const meadow = grass(false);
  return {
    fir: fir(),
    ash: ash(),
    small: small(),
    fern: fern(),
    verge: verge(),
    tall: leafTexture(grass(true), maxAniso),
    // wild flowers stand among the same photographed grass
    flowers(paint) {
      const [c, g] = canvas(512, 256);
      g.drawImage(meadow, 0, 0);
      paint(g, 512, 256);
      return leafTexture(c, maxAniso);
    },
  };
}

// Gives a shape texture positions measured in metres, so stones and tiles keep their real size.
export function metres(geo, size) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const p = g.attributes.position,
    uv = new Float32Array(p.count * 2);
  const a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    c = new THREE.Vector3(),
    n = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1);
    c.fromBufferAttribute(p, i + 2);
    n.copy(b).sub(a).cross(c.clone().sub(a));
    const x = Math.abs(n.x),
      y = Math.abs(n.y),
      z = Math.abs(n.z);
    [a, b, c].forEach((v, k) => {
      const [s, t] = y > x && y > z ? [v.x, v.z] : x > z ? [v.z, v.y] : [v.x, v.y];
      uv[(i + k) * 2] = s / size;
      uv[(i + k) * 2 + 1] = t / size;
    });
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}
