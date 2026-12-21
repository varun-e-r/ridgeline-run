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
