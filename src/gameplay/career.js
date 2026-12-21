// What you work towards: upgrades bought for each car, goals that pay once, and a career of events in order.
export const UPGRADES = [
  { id: 'engine', name: 'Engine', tip: 'More pull', k: 0.05 },
  { id: 'tyres', name: 'Grip', tip: 'Faster corners', k: 0.035 },
  { id: 'brakes', name: 'Brakes', tip: 'Stops sooner', k: 0.07 },
  { id: 'nitro', name: 'Nitro', tip: 'Lasts longer', k: 0.22 },
  { id: 'armour', name: 'Armour', tip: 'Less damage', k: 0.18 },
];
export const PRICE = [700, 1600, 3200],
  TOP = PRICE.length;

// route: 0 Ridgeline, 1 Lakeside, 2 Skerry Coast ... 6 Kovalam, 7 Thiruvananthapuram, 9 Marine Drive, 10 Chennai Marina, 11 Panaji, 12 Fort Kochi, 13 Munnar. story: what the event is about, shown in the menu. time: 0 day, 1 evening, 2 night, 3 dusk falls. weather: 0 clear, 1 rain, 2 fog, 4 snow
// place: the worst finishing place that still counts as passing
export const EVENTS = [
  { name: 'First start', route: 0, time: 0, weather: 0, laps: 1, level: 0, place: 3, pay: 600 },
  { name: 'Evening at the lake', route: 1, time: 1, weather: 0, laps: 1, level: 0, place: 2, pay: 800 },
  { name: 'Gloves off', route: 0, time: 0, weather: 0, laps: 1, level: 0, place: 2, battle: true, pay: 1000 },
  { name: 'Sea spray', route: 2, time: 0, weather: 1, laps: 1, level: 1, place: 2, pay: 1200 },
  { name: 'On the run', route: 0, time: 1, weather: 0, chase: true, pay: 1500 },
  { name: 'Night battle', route: 1, time: 2, weather: 0, laps: 2, level: 1, place: 2, battle: true, pay: 1800 },
  { name: 'Last one out', route: 0, time: 1, weather: 0, level: 1, place: 1, rule: 'knockout', rivals: 5, pay: 2000 },
  { name: 'White ridge', route: 0, time: 0, weather: 4, laps: 1, level: 1, place: 1, pay: 2200 },
  { name: 'Lighthouse run', route: 2, time: 3, weather: 0, laps: 1, level: 2, place: 2, rivals: 5, pay: 2600 },
  { name: 'Still running', route: 1, time: 2, weather: 0, level: 2, place: 1, rule: 'last', rivals: 5, pay: 3000 },
  { name: 'On patrol', route: 2, time: 1, weather: 0, level: 1, place: 1, rule: 'hunt', rivals: 3, pay: 2200 },
  { name: 'Red rock', route: 3, time: 0, weather: 0, laps: 1, level: 1, place: 2, rivals: 5, pay: 2400 },
  { name: 'Over the pass', route: 4, time: 1, weather: 0, laps: 1, level: 2, place: 2, rivals: 5, pay: 2800 },
  {
    name: 'City lights',
    route: 5,
    time: 2,
    weather: 0,
    laps: 2,
    level: 2,
    place: 1,
    rivals: 7,
    battle: true,
    pay: 3400,
  },
  // Vesper has never been beaten, and brings two friends
  {
    name: 'Vesper',
    route: 5,
    time: 2,
    weather: 0,
    laps: 2,
    level: 2,
    place: 1,
    rivals: 3,
    boss: { name: 'Vesper', skill: 1.08, car: 1, paint: 8, looks: [2, 2, 1, 5, 3] },
    pay: 6000,
  },
  // the India chapter: real roads, and the people you drive for
  {
    name: 'The last ferry',
    route: 12,
    time: 3,
    weather: 0,
    laps: 1,
    level: 1,
    place: 1,
    rivals: 3,
    pay: 2400,
    story:
      'Meera has to be on the last ferry from Fort Kochi, and three other drivers are racing for the same jetty. Win, past the fishing nets, before the light goes.',
  },
  {
    name: 'Tea before the rain',
    route: 13,
    time: 0,
    weather: 5,
    laps: 1,
    level: 1,
    place: 2,
    rivals: 3,
    pay: 2600,
    story:
      "Raju's fresh tea leaves must reach the factory in Munnar before they spoil. The monsoon has just broken. Finish second or better.",
  },
  {
    name: 'Lighthouse road',
    route: 6,
    time: 1,
    weather: 0,
    chase: true,
    pay: 2800,
    story:
      'A misunderstanding at Kovalam: the police think you are someone else. Get away along the beach road and sort it out tomorrow.',
  },
  {
    name: "Queen's Necklace",
    route: 9,
    time: 2,
    weather: 0,
    laps: 2,
    level: 2,
    place: 1,
    rivals: 5,
    pay: 3200,
    story:
      'Midnight on Marine Drive, the lights curving round the bay like a necklace. Anil has never lost here. Win it.',
  },
  {
    name: 'Marina in a downpour',
    route: 10,
    time: 0,
    weather: 5,
    laps: 1,
    level: 2,
    place: 2,
    rivals: 5,
    pay: 3200,
    story:
      'Chepauk needs its match ball, and the Marina is under water. Finish second or better without drowning the engine.',
  },
  {
    name: 'Carnival night',
    route: 11,
    time: 2,
    weather: 0,
    laps: 2,
    level: 2,
    place: 1,
    rivals: 5,
    battle: true,
    pay: 3600,
    story: 'It is carnival night in Panaji and nobody is driving gently. A battle race: win it.',
  },
  {
    name: 'Napier Museum dash',
    route: 7,
    time: 1,
    weather: 1,
    laps: 2,
    level: 2,
    place: 1,
    rivals: 5,
    pay: 3800,
    story: "Thiruvananthapuram in the evening rain. Lakshmi's photographs must reach the gallery before it shuts. Win.",
  },
  // the champion of Kerala, waiting at the end
  {
    name: 'Kaveri',
    route: 7,
    time: 2,
    weather: 0,
    laps: 3,
    level: 2,
    place: 1,
    rivals: 3,
    boss: { name: 'Kaveri', skill: 1.1, car: 2, paint: 3, looks: [1, 3, 7, 3, 4, 2] },
    pay: 8000,
    story:
      'Kaveri is the fastest driver in Kerala and has heard about you. Three laps of the capital at night. Beat her.',
  },
];

// e: { kind: 'race' | 'chase', place, dnf, level, laps, weather, time, battle, hits, taken, damage, drift, near, away, secs, pursuit, online }
const won = (e) => e.place === 1 && e.rule !== 'hunt'; // a pursuit is not a race win
export const GOALS = [
  { id: 'win', text: 'Win a race', pay: 300, ok: (e) => won(e) },
  { id: 'winhard', text: 'Win against hard rivals', pay: 800, ok: (e) => won(e) && e.level === 2 && !e.online },
  { id: 'rain', text: 'Win in the rain', pay: 500, ok: (e) => won(e) && e.weather === 1 },
  { id: 'snow', text: 'Win in the snow', pay: 600, ok: (e) => won(e) && e.weather === 4 },
  { id: 'night', text: 'Win at night', pay: 500, ok: (e) => won(e) && e.time === 2 },
  { id: 'clean', text: 'Win without a scratch', pay: 700, ok: (e) => won(e) && e.damage < 0.005 && !e.battle },
  { id: 'hits5', text: 'Land 5 hits in one battle', pay: 500, ok: (e) => e.battle && e.hits >= 5 },
  {
    id: 'untouched',
    text: 'Win a battle without being hit',
    pay: 900,
    ok: (e) => e.battle && e.place === 1 && e.taken === 0,
  },
  { id: 'drift', text: 'Score 1,500 in a single drift', pay: 400, ok: (e) => e.drift >= 1500 },
  { id: 'near', text: 'Pass 10 cars closely in one run', pay: 400, ok: (e) => e.near >= 10 },
  { id: 'long', text: 'Win a race of 5 laps or more', pay: 1200, ok: (e) => won(e) && e.laps >= 5 },
  { id: 'away', text: 'Get away from the police', pay: 600, ok: (e) => e.away },
  { id: 'away4', text: 'Get away from pursuit level 4', pay: 1500, ok: (e) => e.away && e.pursuit >= 4 },
  { id: 'knock', text: 'Win a knockout race', pay: 700, ok: (e) => e.rule === 'knockout' && e.place === 1 },
  { id: 'last', text: 'Be the last car running', pay: 800, ok: (e) => e.rule === 'last' && e.place === 1 },
  { id: 'crowd', text: 'Win against seven rivals', pay: 1000, ok: (e) => won(e) && e.rivals >= 7 },
  { id: 'cop', text: 'As the police, bust every racer', pay: 900, ok: (e) => e.rule === 'hunt' && e.place === 1 },
  { id: 'boss', text: 'Beat Vesper', pay: 3000, ok: (e) => e.boss === 'Vesper' && e.place === 1 },
  {
    id: 'kaveri',
    text: 'Beat Kaveri, the champion of Kerala',
    pay: 4000,
    ok: (e) => e.boss === 'Kaveri' && e.place === 1,
  },
  { id: 'friend', text: 'Finish an online race', pay: 400, ok: (e) => e.online && e.place > 0 && !e.dnf },
];

const whole = (v, max) => (Number.isInteger(v) && v >= 0 ? Math.min(v, max) : 0);
// profile: the saved progress, shared with the garage
export function createCareer(profile, save) {
  // anything missing or damaged in what was saved is put right here
  if (!profile.up || typeof profile.up !== 'object' || Array.isArray(profile.up)) profile.up = {};
  if (!profile.goals || typeof profile.goals !== 'object' || Array.isArray(profile.goals)) profile.goals = {};
  profile.step = whole(profile.step, EVENTS.length);
  const of = (car) => {
    let u = Object.prototype.hasOwnProperty.call(profile.up, car) ? profile.up[car] : null;
    if (!u || typeof u !== 'object') u = profile.up[car] = {};
    for (const { id } of UPGRADES) u[id] = whole(u[id], TOP);
    return u;
  };
  return {
    of,
    // how much better than standard the car is
    tune(car) {
      const u = of(car),
        t = {};
      for (const { id, k } of UPGRADES) t[id] = id === 'armour' ? 1 - u[id] * k : 1 + u[id] * k;
      return t;
    },
    cost: (car, id) => (of(car)[id] >= TOP ? null : PRICE[of(car)[id]]),
    // returns what to tell the player
    buy(car, id) {
      const what = UPGRADES.find((q) => q.id === id);
      if (!what) return '';
      const u = of(car),
        price = PRICE[u[id]];
      if (u[id] >= TOP) return `${what.name} is already at its best`;
      if (profile.credits < price) return `${what.name} costs ${price} credits. You have ${profile.credits}`;
      profile.credits -= price;
      u[id]++;
      save();
      return `${what.name} is now level ${u[id]} of ${TOP}`;
    },
    get step() {
      return profile.step;
    },
    get done() {
      return profile.step >= EVENTS.length;
    },
    // once it has been completed, the career can be driven again from any point for fun: it stays on the last event
    get event() {
      return EVENTS[Math.min(profile.step, EVENTS.length - 1)];
    },
    // the career event has been driven. Returns { passed, pay }
    settle(e) {
      const E = this.event,
        passed = E.chase ? !!e.away : !e.dnf && e.place <= E.place;
      if (!passed) return { passed, pay: 0 };
      const pay = this.done ? Math.round(E.pay / 4) : E.pay;
      profile.credits += pay;
      if (!this.done) profile.step++;
      save();
      return { passed, pay };
    },
    // pays every goal reached for the first time. Returns them
    check(e) {
      const won = GOALS.filter((g) => profile.goals[g.id] !== true && g.ok(e));
      for (const g of won) {
        profile.goals[g.id] = true;
        profile.credits += g.pay;
      }
      if (won.length) save();
      return won;
    },
    has: (id) => profile.goals[id] === true,
  };
}
