// Challenge links: a best lap (its time and its ghost) packed into a link that a friend can open.
// The friend gets the same route and races the sender's ghost. Nothing is stored on any server:
// everything travels inside the link itself.
//
// Layout before packing: "RR1", route, car, name length, name (UTF-8), time (float), sample count,
// the first sample in full, then each following sample as small differences.
const MAGIC = [82, 82, 50];                    // "RR2": every second sample is sent, the rest filled in on arrival
const OLD = [82, 82, 49];
const Q = 10, QY = 1000;                       // positions to 10 cm, heading to a thousandth of a radian

function writer() {
  const out = [];
  return {
    out,
    byte(v) { out.push(v & 255); },
    varint(v) { v = v < 0 ? -v * 2 - 1 : v * 2; while (v >= 128) { out.push((v & 127) | 128); v = Math.floor(v / 128); } out.push(v); },
    f32(v) { const b = new Uint8Array(new Float32Array([v]).buffer); out.push(...b); },
  };
}
function reader(bytes) {
  let p = 0;
  const need = (n) => { if (p + n > bytes.length) throw new Error('short'); };
  return {
    byte() { need(1); return bytes[p++]; },
    varint() { let v = 0, m = 1, b; do { need(1); b = bytes[p++]; v += (b & 127) * m; m *= 128; } while (b & 128 && m < 2 ** 42); return v % 2 ? -(v + 1) / 2 : v / 2; },
    f32() { need(4); const v = new Float32Array(bytes.slice(p, p + 4).buffer)[0]; p += 4; return v; },
    bytes(n) { need(n); const b = bytes.slice(p, p + n); p += n; return b; },
  };
}

const b64 = (bytes) => { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64 = (s) => { const t = atob(s.replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(t, (c) => c.charCodeAt(0)); };

async function squash(bytes, back) {
  if (typeof CompressionStream === 'undefined') return bytes;
  const s = new Blob([bytes]).stream().pipeThrough(back ? new DecompressionStream('deflate-raw') : new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

// ghost samples come as a flat list: x, y, z, heading, road index, x, y, z, ...
export async function packChallenge({ route, car, name, time, data }) {
  const w = writer();
  MAGIC.forEach((v) => w.byte(v));
  w.byte(route); w.byte(car);
  const nm = new TextEncoder().encode(String(name || '').slice(0, 16));
  w.byte(nm.length); nm.forEach((v) => w.byte(v));
  w.f32(time);
  const all = Math.floor(data.length / 5), n = Math.ceil(all / 2);
  w.varint(n);
  let px = 0, py = 0, pz = 0, pa = 0, pi = 0;
  for (let j = 0; j < n; j++) {
    const k = Math.min(all - 1, j * 2);
    const x = Math.round(data[k * 5] * Q), y = Math.round(data[k * 5 + 1] * Q), z = Math.round(data[k * 5 + 2] * Q);
    let a = Math.round(data[k * 5 + 3] * QY);
    const i = Math.round(data[k * 5 + 4]);
    if (j) { let da = a - pa; const T = Math.round(2 * Math.PI * QY); da = ((da % T) + T + T / 2) % T - T / 2; a = pa + da; }
    w.varint(x - px); w.varint(y - py); w.varint(z - pz); w.varint(a - pa); w.varint(i - pi);
    px = x; py = y; pz = z; pa = a; pi = i;
  }
  const packed = await squash(new Uint8Array(w.out));
  return (typeof CompressionStream === 'undefined' ? 'u' : 'z') + b64(packed);
}

export async function unpackChallenge(code) {
  try {
    if (!code || code.length > 200000) return null;
    const kind = code[0];
    let bytes = unb64(code.slice(1));
    if (kind === 'z') bytes = await squash(bytes, true);
    else if (kind !== 'u') return null;
    const r = reader(bytes);
    const head = [r.byte(), r.byte(), r.byte()];
    const two = MAGIC.every((v, k) => head[k] === v);
    if (!two && OLD.some((v, k) => head[k] !== v)) return null;
    const route = r.byte(), car = r.byte();
    const name = new TextDecoder().decode(r.bytes(r.byte())).replace(/[^\p{L}\p{N} ._-]/gu, '').slice(0, 16) || 'A friend';
    const time = r.f32();
    const n = r.varint();
    if (!(n >= 25 && n < 40000) || !(time > 5 && time < 3600)) return null;
    let data = new Array(n * 5);
    let x = 0, y = 0, z = 0, a = 0, i = 0;
    for (let k = 0; k < n; k++) {
      x += r.varint(); y += r.varint(); z += r.varint(); a += r.varint(); i += r.varint();
      data[k * 5] = x / Q; data[k * 5 + 1] = y / Q; data[k * 5 + 2] = z / Q; data[k * 5 + 3] = a / QY; data[k * 5 + 4] = i;
    }
    if (two) {                                   // fill in the samples between: halfway along each step
      const full = new Array((2 * n - 1) * 5);
      for (let k = 0; k < n; k++) {
        for (let f = 0; f < 5; f++) full[k * 10 + f] = data[k * 5 + f];
        if (k < n - 1) for (let f = 0; f < 5; f++) full[k * 10 + 5 + f] = (data[k * 5 + f] + data[k * 5 + 5 + f]) / 2;
      }
      data = full;
    }
    if (data.length < 250 || data.some((v) => !Number.isFinite(v))) return null;
    return { route, car, name, time, data };
  } catch { return null; }
}
