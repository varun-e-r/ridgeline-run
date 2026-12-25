// The racing line: out wide before a bend, in to the inside at its middle, out wide again after.
// Metres to the right of the centre line for every bit of road. The rivals drive it, and it is where a wet road dries first.
export function racingLine(info, N, ds) {
  const k = (i) => Math.max(-1, Math.min(1, info.curv[((i % N) + N) % N] * 70));
  const A = Math.round(34 / ds),
    raw = new Float32Array(N),
    out = new Float32Array(N);
  for (let i = 0; i < N; i++) raw[i] = Math.max(-2.8, Math.min(2.8, 2.7 * k(i) - 1.5 * k(i + A) - 1.1 * k(i - A)));
  const W = Math.round(14 / ds);
  for (let i = 0; i < N; i++) {
    let t = 0;
    for (let j = -W; j <= W; j++) t += raw[(i + j + N) % N];
    out[i] = t / (2 * W + 1);
  }
  return out;
}

export const BRAKE = 9; // m/s^2 the computer drivers brake at
// How fast each bit of road can be taken: limited by the bend, and by having to brake for the next one.
export function speedProfile(info, N, ds, aLat, top) {
  const v = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    let c = 0;
    for (let k = -3; k <= 6; k++) c = Math.max(c, Math.abs(info.curv[(i + k + N) % N]));
    v[i] = Math.min(top, Math.sqrt(aLat / Math.max(1e-4, c)));
  }
  for (let pass = 0; pass < 2; pass++) {
    for (let i = N - 1; i >= 0; i--) {
      const next = v[(i + 1) % N];
      v[i] = Math.min(v[i], Math.sqrt(next * next + 2 * BRAKE * ds));
    }
  }
  return v;
}
