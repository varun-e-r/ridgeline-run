// What the light is like at any time of day. t: 0 day, 1 sunset, 2 night, and everything between.
// Each line gives the value at 0, 0.5, 1, 1.5 and 2; between those it moves in a straight line.
const KEYS = {
  dark: [0, 0.12, 0.45, 0.88, 1], // how far lamps, windows and the eye have gone over to night
  sky: [1, 0.72, 0.34, 0.09, 0.034], // brightness of the photographed sky, and of the haze
  dusk: [0, 0.45, 1, 0.75, 0], // how much the sky has the colours of sunset
  glow: [1, 0.95, 0.72, 0.14, 0.03], // brightness of those colours
  env: [0.8, 0.74, 0.62, 0.36, 0.26], // the soft light from the sky as a whole
  car: [1, 0.85, 0.55, 0.2, 0.1], // reflections in the cars
  exposure: [0.85, 0.89, 0.98, 1.3, 1.45],
  height: [1, 0.55, 0.19, -0.1, -0.1], // the sun's height, as a share of its height at midday
  beam: [100, 130, 200, 340, 380], // headlights
};
const HOT = [
  [1, 0.94, 0.86],
  [1, 0.82, 0.6],
  [1, 0.5, 0.2],
]; // the colour of sunlight at 0, 0.5 and 1
const MOONLIGHT = [0.6, 0.71, 0.93];
const SETS = 1.35; // the last sunlight; after it the same lamp becomes the moon

const between = (list, x) => {
  const i = Math.min(list.length - 2, Math.max(0, Math.floor(x))),
    f = Math.min(1, Math.max(0, x - i));
  return Array.isArray(list[0])
    ? list[i].map((v, k) => v + (list[i + 1][k] - v) * f)
    : list[i] + (list[i + 1] - list[i]) * f;
};

export function lightAt(t) {
  t = Math.min(2, Math.max(0, t));
  const out = {};
  for (const k in KEYS) out[k] = between(KEYS[k], t * 2);
  out.moon = t > SETS;
  // sunlight fades to nothing before the moon takes over, so the change of direction is never seen
  out.sun = out.moon
    ? 0.42 * Math.min(1, (t - SETS) / 0.4)
    : t <= 1
      ? between([3.6, 3.3, 2.5], t * 2)
      : 2.5 * (1 - (t - 1) / (SETS - 1));
  out.colour = out.moon ? MOONLIGHT : between(HOT, t * 2);
  return out;
}
