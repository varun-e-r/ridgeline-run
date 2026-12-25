// Driving help: which bends are coming, how fast they can be taken, and the gentle braking and steering
// a beginner can have. Nothing here touches the page, so it is easy to test.

// How a co-driver would call a bend, by its tightest radius in metres.
const CALLS = [
  [20, 'hairpin', 'Hairpin'],
  [38, 'sharp', 'Sharp'],
  [75, 'bend', 'Bend'],
  [150, 'easy', 'Easy'],
];

// All the bends of a route: { from, apex, right, radius, call, word }, in the order they come.
export function bendsOf(curv, spacing) {
  const N = curv.length,
    least = 1 / 150,
    out = [];
  const same = (a, b) => Math.abs(curv[b]) > least && curv[a] > 0 === curv[b] > 0;
  // begin on a straight, so no bend is cut in two by the start of the list
  let first = 0;
  while (first < N && Math.abs(curv[first]) > least) first++;
  for (let k = 0; k < N; k++) {
    const from = (first + k) % N;
    if (Math.abs(curv[from]) <= least) continue;
    let n = 0,
      apex = from;
    while (n < N && same(from, (from + n) % N)) {
      const i = (from + n) % N;
      if (Math.abs(curv[i]) > Math.abs(curv[apex])) apex = i;
      n++;
    }
    const radius = 1 / Math.abs(curv[apex]);
    const [, call, word] = CALLS.find(([r]) => radius <= r) ?? CALLS[3];
    if (n * spacing > 8) out.push({ from, apex, right: curv[from] > 0, radius, call, word });
    k += n - 1;
  }
  return out;
}

// The fastest speed (m/s) at each of the next `count` points that still leaves room to slow for what follows.
export function safeSpeeds(curv, spacing, idx, count, grip, slow = 8, out = new Float32Array(count)) {
  const N = curv.length,
    look = Math.round(140 / spacing);
  let v = Infinity;
  for (let k = count + look; k >= 0; k--) {
    const bend = Math.sqrt(grip / Math.max(1e-4, Math.abs(curv[(idx + k) % N])));
    v = Math.min(bend, Math.sqrt(v * v + 2 * slow * spacing));
    if (k < count) out[k] = v;
  }
  return out;
}

// The next bend that needs slowing for: { bend, dist } or null.
export function nextCall(bends, N, spacing, idx, speed, grip) {
  const reach = Math.max(45, speed * 3.4);
  let best = null;
  for (const bend of bends) {
    const dist = ((bend.from - idx + N) % N) * spacing;
    if (dist > reach || (best && dist > best.dist)) continue;
    if (Math.sqrt(grip * bend.radius) < speed * 1.12) best = { bend, dist };
  }
  return best;
}

// The help itself. inp: what the driver asks for. safe: the safe speed here. aim: the steering (-1..1) that
// would follow the road. Your own hands and feet always count for more.
export function helped(inp, { speed, safe, aim }) {
  if (inp.handbrake || speed < 6) return inp;
  const over = speed - safe * 1.04;
  const brake = over > 0 ? Math.max(inp.brake, Math.min(0.75, over / 5)) : inp.brake;
  const against = inp.steer * aim < 0 ? 0.5 : 1; // you steer the other way on purpose: less help
  const share = 0.5 * against * (1 - 0.6 * Math.abs(inp.steer));
  return {
    ...inp,
    brake,
    throttle: over > 0 ? 0 : inp.throttle,
    boost: inp.boost && over <= 0,
    steer: Math.max(-1, Math.min(1, inp.steer + aim * share)),
  };
}
