// Challenge links: a best lap (its time and its ghost) packed into a link that a friend can open.
// The friend gets the same route and races the sender's ghost. Nothing is stored on any server:
// everything travels inside the link itself.
//
// Layout before packing: "RR3", route, car, name length, name (UTF-8), time (float), sample count,
// then the samples. Only every fourth sample of the ghost is sent (2.5 a second), and each one as
// how far it differs from where the car would have been had it kept going the same way, which is
// nearly always a very small number. On arrival smooth curves through them fill in the rest.
// Older links ("RR1": every sample, "RR2": every second sample) still open.
const MAGIC = [82, 82, 51];
const TWO = [82, 82, 50],
  OLD = [82, 82, 49];
const STEP = 4;
const Q = 10,
  QY = 1000; // positions to 10 cm, heading to a thousandth of a radian

function writer() {
  const out = [];
  return {
    out,
    byte(v) {
      out.push(v & 255);
    },
    varint(v) {
      v = v < 0 ? -v * 2 - 1 : v * 2;
      while (v >= 128) {
        out.push((v & 127) | 128);
        v = Math.floor(v / 128);
      }
      out.push(v);
    },
    f32(v) {
      const b = new Uint8Array(new Float32Array([v]).buffer);
      out.push(...b);
    },
  };
}
function reader(bytes) {
  let p = 0;
  const need = (n) => {
    if (p + n > bytes.length) throw new Error('short');
  };
  return {
    byte() {
      need(1);
      return bytes[p++];
    },
    varint() {
      let v = 0,
        m = 1,
        b;
      do {
        need(1);
        b = bytes[p++];
        v += (b & 127) * m;
        m *= 128;
      } while (b & 128 && m < 2 ** 42);
      return v % 2 ? -(v + 1) / 2 : v / 2;
    },
    f32() {
      need(4);
      const v = new Float32Array(bytes.slice(p, p + 4).buffer)[0];
      p += 4;
      return v;
    },
    bytes(n) {
      need(n);
      const b = bytes.slice(p, p + n);
      p += n;
      return b;
    },
  };
}

const b64 = (bytes) => {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const unb64 = (s) => {
  const t = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(t, (c) => c.charCodeAt(0));
};

const MOST_BYTES = 2e6;
async function squash(bytes, back) {
  if (typeof CompressionStream === 'undefined') return bytes;
  const s = new Blob([bytes])
    .stream()
    .pipeThrough(back ? new DecompressionStream('deflate-raw') : new CompressionStream('deflate-raw'));
  // a few letters can be made to unpack into hundreds of megabytes: no real lap is anywhere near this big
  const parts = [],
    r = s.getReader();
  let size = 0;
  for (;;) {
    const { done, value } = await r.read();
    if (done) break;
    size += value.length;
    if (size > MOST_BYTES) {
      r.cancel().catch(() => {});
      throw new Error('too big');
    }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

// ghost samples come as a flat list: x, y, z, heading, road index, x, y, z, ...
export async function packChallenge({ route, car, name, time, data }) {
  const w = writer();
  MAGIC.forEach((v) => w.byte(v));
  w.byte(route);
  w.byte(car);
  const nm = new TextEncoder().encode(String(name || '').slice(0, 16));
  w.byte(nm.length);
  nm.forEach((v) => w.byte(v));
  w.f32(time);
  const all = Math.floor(data.length / 5),
    n = Math.ceil((all - 1) / STEP) + 1; // the last sample is always kept
  w.varint(all); // how many samples to rebuild
  const T = Math.round(2 * Math.PI * QY);
  const prev = [
    [0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0],
  ];
  for (let j = 0; j < n; j++) {
    const k = Math.min(all - 1, j * STEP),
      v = [
        Math.round(data[k * 5] * Q),
        Math.round(data[k * 5 + 1] * Q),
        Math.round(data[k * 5 + 2] * Q),
        Math.round(data[k * 5 + 3] * QY),
        Math.round(data[k * 5 + 4]),
      ];
    if (j) {
      let da = v[3] - prev[1][3];
      da = (((da % T) + T + T / 2) % T) - T / 2;
      v[3] = prev[1][3] + da;
    }
    for (let f = 0; f < 5; f++) {
      const guess = j > 1 ? 2 * prev[1][f] - prev[0][f] : j ? prev[1][f] : 0;
      w.varint(v[f] - guess);
    }
    prev[0] = prev[1];
    prev[1] = v;
  }
  const packed = await squash(new Uint8Array(w.out));
  return (typeof CompressionStream === 'undefined' ? 'u' : 'z') + b64(packed);
}

// For a QR code the same bytes go as digits: QR codes store digits far more tightly than letters,
// so the code has fewer, bigger squares and is easier for a phone camera to read. 7 bytes -> 17 digits.
export function toDigits(code) {
  if (code[0] !== 'z') return null;
  const b = unb64(code.slice(1));
  let out = 'n' + String(b.length % 7);
  for (let i = 0; i < b.length; i += 7) {
    let v = 0n;
    for (let k = 0; k < 7; k++) v = v * 256n + BigInt(b[i + k] ?? 0);
    out += v.toString().padStart(17, '0');
  }
  return out;
}
function fromDigits(s) {
  const rest = Number(s[0]),
    d = s.slice(1);
  if (!/^\d+$/.test(d) || d.length % 17 || !(rest >= 0 && rest < 7)) throw new Error('bad digits');
  const out = [];
  for (let i = 0; i < d.length; i += 17) {
    let v = BigInt(d.slice(i, i + 17));
    const seven = [];
    for (let k = 0; k < 7; k++) {
      seven.unshift(Number(v % 256n));
      v /= 256n;
    }
    out.push(...seven);
  }
  return Uint8Array.from(rest ? out.slice(0, out.length - 7 + rest) : out);
}

export async function unpackChallenge(code) {
  try {
    if (!code || code.length > 200000) return null;
    let kind = code[0] === 'N' ? 'n' : code[0];
    let bytes = kind === 'n' ? fromDigits(code.slice(1)) : unb64(code.slice(1));
    if (kind === 'n') kind = 'z';
    if (kind === 'z') bytes = await squash(bytes, true);
    else if (kind !== 'u') return null;
    const r = reader(bytes);
    const head = [r.byte(), r.byte(), r.byte()],
      is = (m) => m.every((v, k) => head[k] === v);
    const three = is(MAGIC),
      two = is(TWO);
    if (!three && !two && !is(OLD)) return null;
    const route = r.byte(),
      car = r.byte();
    const name =
      new TextDecoder()
        .decode(r.bytes(r.byte()))
        .replace(/[^\p{L}\p{N} ._-]/gu, '')
        .slice(0, 16) || 'A friend';
    const time = r.f32();
    if (three) return check({ route, car, name, time, data: rebuild(r, r.varint()) });
    const n = r.varint();
    if (!(n >= 25 && n < 40000) || !(time > 5 && time < 3600)) return null;
    let data = new Array(n * 5);
    let x = 0,
      y = 0,
      z = 0,
      a = 0,
      i = 0;
    for (let k = 0; k < n; k++) {
      x += r.varint();
      y += r.varint();
      z += r.varint();
      a += r.varint();
      i += r.varint();
      data[k * 5] = x / Q;
      data[k * 5 + 1] = y / Q;
      data[k * 5 + 2] = z / Q;
      data[k * 5 + 3] = a / QY;
      data[k * 5 + 4] = i;
    }
    if (two) {
      // fill in the samples between: halfway along each step
      const full = new Array((2 * n - 1) * 5);
      for (let k = 0; k < n; k++) {
        for (let f = 0; f < 5; f++) full[k * 10 + f] = data[k * 5 + f];
        if (k < n - 1) for (let f = 0; f < 5; f++) full[k * 10 + 5 + f] = (data[k * 5 + f] + data[k * 5 + 5 + f]) / 2;
      }
      data = full;
    }
    return check({ route, car, name, time, data });
  } catch {
    return null;
  }
}

function check(c) {
  const { data, time } = c;
  if (!data || data.length < 250 || !(time > 5 && time < 3600)) return null;
  if (data.some((v) => !Number.isFinite(v) || Math.abs(v) > 1e6)) return null;
  return c;
}

// RR3: read the kept samples, then draw smooth curves through them for the ones in between
function rebuild(r, all) {
  if (!(all >= 50 && all < 80000)) return null;
  const n = Math.ceil((all - 1) / STEP) + 1,
    keys = [],
    at = (j) => Math.min(all - 1, j * STEP);
  const prev = [
    [0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0],
  ];
  for (let j = 0; j < n; j++) {
    const v = [];
    for (let f = 0; f < 5; f++) v.push((j > 1 ? 2 * prev[1][f] - prev[0][f] : j ? prev[1][f] : 0) + r.varint());
    keys.push([v[0] / Q, v[1] / Q, v[2] / Q, v[3] / QY, v[4]]);
    prev[0] = prev[1];
    prev[1] = v;
  }
  const data = new Array(all * 5);
  for (let k = 0; k < all; k++) {
    const j = Math.min(n - 2, Math.floor(k / STEP)),
      t = (k - at(j)) / (at(j + 1) - at(j));
    const p0 = keys[Math.max(0, j - 1)],
      p1 = keys[j],
      p2 = keys[j + 1] || p1,
      p3 = keys[Math.min(n - 1, j + 2)];
    for (let f = 0; f < 4; f++) {
      // Catmull-Rom curve through the kept samples
      const a = p0[f],
        b = p1[f],
        c = p2[f],
        d = p3[f];
      data[k * 5 + f] =
        0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
    }
    data[k * 5 + 4] = Math.round(p1[4] + (p2[4] - p1[4]) * t);
  }
  return data;
}
