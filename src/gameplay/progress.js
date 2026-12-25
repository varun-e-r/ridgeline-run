// What you have earned: credits, the cars and routes you own, and where you stand in the championship.
import { savedJson } from '../core/storage.js';

// in the order of the cars and of the routes; 0 is free
export const CAR_PRICE = [0, 6000, 2000, 3500, 5500, 7000];
export const ROUTE_PRICE = [0, 1500, 3000, 2500, 3500, 4000, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
const PROFILE_KEY = 'ridgeline-run.profile';

// While the game is being made, everything is open and credits never run out. Set this to false to
// bring prices back: free play is saved apart, so what each player had really earned is still there.
export const FREE_PLAY = true;
export const MOST_CREDITS = 999999;
const FREE_KEY = 'ridgeline-run.profile.free';

export function loadProfile() {
  let p = (FREE_PLAY && savedJson(FREE_KEY)) || savedJson(PROFILE_KEY);
  if (!p || typeof p !== 'object' || !Array.isArray(p.cars))
    p = { credits: 500, cars: [true, false, false], routes: [true, false], v: 2 };
  // Everything was free while the game was being made: whoever played then keeps what they had.
  if (p.v !== 2) {
    p.cars = [true, true, true];
    p.routes = [true, true, true];
    p.v = 2;
  }
  if (!Number.isFinite(p.credits) || p.credits < 0) p.credits = 500;
  p.credits = Math.round(p.credits);
  if (!Array.isArray(p.routes)) p.routes = [true, false];
  p.cars = CAR_PRICE.map((_, i) => p.cars[i] === true);
  p.routes = ROUTE_PRICE.map((pr, i) => p.routes[i] === true || pr === 0); // free routes are open to everyone
  p.cars[0] = true;
  p.routes[0] = true;
  if (FREE_PLAY) {
    p.credits = MOST_CREDITS;
    p.cars.fill(true);
    p.routes.fill(true);
  }
  return p;
}

export function storeProfile(profile) {
  if (FREE_PLAY) profile.credits = MOST_CREDITS; // whatever was just spent or won
  localStorage.setItem(FREE_PLAY ? FREE_KEY : PROFILE_KEY, JSON.stringify(profile));
}

// the championship: four rounds, points for each finishing place
export const ROUNDS = [
  { route: 0, time: 0, weather: 0, laps: 1, name: 'Ridgeline, clear day' },
  { route: 1, time: 1, weather: 0, laps: 2, name: 'Lakeside, evening' },
  { route: 2, time: 0, weather: 0, laps: 1, name: 'Skerry Coast, clear day' },
  { route: 0, time: 0, weather: 1, laps: 1, name: 'Ridgeline, rain' },
];
export const POINTS = [10, 6, 3, 1];
const CHAMP_KEY = 'ridgeline-run.champ';

export function loadChampionship() {
  const c = savedJson(CHAMP_KEY);
  const sound =
    c &&
    typeof c === 'object' &&
    Number.isInteger(c.round) &&
    c.round >= 0 &&
    c.points &&
    typeof c.points === 'object' &&
    Object.values(c.points).every((v) => Number.isFinite(v));
  return sound ? c : null;
}

export function saveChampionship(champ) {
  if (champ) localStorage.setItem(CHAMP_KEY, JSON.stringify(champ));
  else localStorage.removeItem(CHAMP_KEY);
}
