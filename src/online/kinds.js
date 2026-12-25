// The kinds of race for playing with friends, in an online room or two on one screen.
// laps: it is over after the laps chosen. battle: crates and powers. rule: cars go out one by one.
// two: what to say about it for two players on one screen, where it differs.
// hill: it also works on a hill climb, which goes from the bottom to the top once.
export const KINDS = [
  { id: 'race', name: 'Race', tip: 'First over the line wins.', laps: true, hill: true },
  {
    id: 'battle',
    name: 'Battle race',
    tip: 'Drive through the crates for powers, and use them on each other.',
    laps: true,
    battle: true,
    hill: true,
  },
  {
    id: 'knockout',
    name: 'Knockout',
    tip: 'Every 30 seconds the car in last place goes out. Powers are allowed.',
    two: 'Every 30 seconds the car in front scores a point. First to three wins. Powers are allowed.',
    battle: true,
    rule: 'knockout',
  },
  {
    id: 'last',
    name: 'Last car running',
    tip: 'Four hits and you are out. The last car running wins.',
    battle: true,
    rule: 'last',
  },
  {
    id: 'chase',
    name: 'Police pursuit',
    tip: 'One driver is the police and hunts the others.',
    two: 'One is the police, the other has to stay free for two minutes. Then you swap.',
    laps: true,
  },
  {
    id: 'cup',
    name: 'Championship',
    tip: 'Four races in different weather. Most points at the end wins.',
    laps: true,
    hill: true,
  },
  {
    id: 'trial',
    name: 'Time trial',
    tip: 'Everyone at once, but cars pass through each other. The best lap wins.',
    laps: true,
    hill: true,
  },
  { id: 'cruise', name: 'Drive together', tip: 'No race and no clock: just drive with your friends.' },
];
const BY_ID = new Map(KINDS.map((k) => [k.id, k]));
// the kind with that name; anything unknown, or that cannot be driven on a hill climb, is a plain race
export function kindOf(id, hill = false) {
  const k = BY_ID.get(id);
  return k && (!hill || k.hill) ? k : KINDS[0];
}

export const LIVES = 4; // hits a car can take when the last one running wins
export const KNOCK_FIRST = 42, // seconds until the first car is knocked out, and between the ones after it
  KNOCK_EVERY = 30,
  LAST_TIME = 300; // the last car running: after this long, whoever has taken the fewest hits wins
// the four rounds of a championship: [time of day, weather]
export const CUP = [
  { time: 0, weather: 0 },
  { time: 1, weather: 0 },
  { time: 0, weather: 1 },
  { time: 2, weather: 0 },
];

// Who came where. done, ko, best: seconds, by player number. Returns the numbers of everyone who has a place, best first.
export function placings(kind, numbers, { done, ko, best }) {
  if (kind === 'cruise') return [];
  const home = numbers.filter((n) => done[n] !== undefined);
  if (kind === 'trial') return home.sort((a, b) => (best[a] ?? 1e9) - (best[b] ?? 1e9) || done[a] - done[b]);
  home.sort((a, b) => done[a] - done[b]);
  const beaten = numbers.filter((n) => done[n] === undefined && ko[n] !== undefined);
  return [...home, ...beaten.sort((a, b) => ko[b] - ko[a])]; // the longer you lasted, the better your place
}
// Who is worst placed among the cars still running. far: player number -> { prog, lives }
export function backmost(numbers, far, byLives = false) {
  const at = (n) => far.get(n) ?? { prog: -1e9, lives: 0 };
  return [...numbers].sort((a, b) => (byLives && at(a).lives - at(b).lives) || at(a).prog - at(b).prog);
}
