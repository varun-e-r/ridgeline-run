// Online rooms. The player who creates a room is its host: everyone else connects straight to the
// host's browser, which keeps the list of players, starts the races and passes positions on.
// The free PeerJS service is only used to introduce the browsers to each other. There is no relay (the
// ones PeerJS comes with have been switched off), so two networks that both refuse direct connections cannot meet.
// Nothing that arrives from another player is trusted: it is all checked and trimmed before use.

import { cleanLooks } from '../vehicles/looks.js';
import { FIRST_BOT, BOT_NAMES } from './bots.js';
import { kindOf, placings, backmost, CUP, KNOCK_FIRST, KNOCK_EVERY, LAST_TIME } from './kinds.js';
const VERSION = 7,
  PREFIX = 'ridgeline-run-v1-',
  STORE = 'ridgeline-run.room';
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ';
export const MAX_PLAYERS = 6;
export const EMOJI = ['👍', '😂', '😮', '😡', '🏁', '👋']; // quick messages: only these, never free text
const POINTS = [10, 7, 5, 3, 2, 1];
const CONNECT = {
  config: { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }] },
}; // where a browser asks for its own address
const BUSTED = 90; // the action a runner sends when the police have caught it
const COUNTDOWN = 3400,
  GRID_FILM = 4400; // the first race of a kind on a route opens with the camera going down the grid
const FINISH_WAIT = 60000; // how long the others get after the first car is home
const SILENT = 12000; // nothing heard for this long: that player has gone

const int = (v, lo, hi, or = lo) => (Number.isInteger(v) && v >= lo && v <= hi ? v : or);
export const cleanName = (s) =>
  String(s ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 14)
    .trim();
export const cleanCode = (s) =>
  String(s ?? '')
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, 5);
const token = () =>
  [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join('');
const newCode = () => [...crypto.getRandomValues(new Uint8Array(5))].map((b) => LETTERS[b % LETTERS.length]).join('');
const keep = {
  get() {
    try {
      return JSON.parse(sessionStorage.getItem(STORE));
    } catch {
      return null;
    }
  },
  set(v) {
    try {
      if (v) sessionStorage.setItem(STORE, JSON.stringify(v));
      else sessionStorage.removeItem(STORE);
    } catch {
      /* not kept */
    }
  },
};

// limits: { routes, cars, paints, minLap, samples, hills } · on: { change(room), status(text, bad), closed(why), position(p), route(v), act(n, a) }
export function createNet(limits, on) {
  let Peer = null,
    peer = null,
    room = null,
    host = false,
    myN = 0,
    key = '',
    me = { name: 'Driver', car: 0, paint: 0 };
  let guests = new Map(); // host: peer id -> { ctl, fast, n, heard }
  let people = new Map(); // host: secret key -> { n, pts }, so someone who drops out keeps their place
  let banned = new Set(),
    away = new Map(),
    nextN = 1,
    firstHome = 0,
    set = new Set(),
    calledAt = 0,
    filmed = '';
  let ctl = null,
    fast = null,
    heard = 0,
    offset = 0,
    samples = [],
    timer = 0,
    pingAt = 0; // guest
  let far = new Map(); // host: how far each car has come, and the hits it can still take
  let deadline = 0,
    retry = 0,
    life = 0,
    busy = false; // life: goes up each time we leave or connect afresh

  const now = () => performance.now() + (host ? 0 : offset);
  const cleanSettings = (s = {}) => {
    const route = int(s.route, 0, limits.routes - 1),
      kind = kindOf(s.kind, limits.hills?.includes(route));
    return {
      route,
      time: int(s.time, 0, 3),
      weather: int(s.weather, 0, 5),
      laps: int(s.laps, 1, 8),
      same: s.same !== false,
      kind: kind.id,
      teams: s.teams === true && ['race', 'battle', 'cup'].includes(kind.id),
      battle: !!kind.battle,
      chase: kind.id === 'chase',
      bots: ['chase', 'cruise'].includes(kind.id) ? 0 : int(s.bots, 0, 3), // computer drivers: none, easy, normal, hard
    };
  };
  const look = (p = {}) => ({
    name: cleanName(p.name) || 'Driver',
    car: int(p.car, 0, limits.cars - 1),
    paint: int(p.paint, 0, limits.paints - 1),
    looks: cleanLooks(p.looks),
  });

  async function load() {
    if (!Peer) ({ Peer } = await import('peerjs'));
  }
  function shut() {
    clearTimeout(retry);
    clearInterval(timer);
    timer = 0;
    life++;
    const old = peer;
    peer = ctl = fast = null;
    guests = new Map();
    try {
      old?.destroy();
    } catch {
      /* already gone */
    }
  }
  function forget() {
    shut();
    room = null;
    host = false;
    busy = false;
    keep.set(null);
    people = new Map();
    banned = new Set();
    nextN = 1;
  }
  function close(why) {
    if (!room && !busy) return;
    forget();
    on.closed(why);
  }
  const post = (c, m) => {
    try {
      if (c?.open) c.send(m);
    } catch {
      /* closing */
    }
  };

  // ---------- host ----------
  const publicRoom = () => room;
  function save() {
    if (host && room)
      keep.set({
        host: true,
        code: room.code,
        key,
        me,
        settings: room.settings,
        cup: room.cup,
        people: [...people],
        bots: room.players.filter((p) => p.bot),
        nextN,
        banned: [...banned],
      });
  }
  const humans = () => room.players.filter((p) => !p.bot);
  // computer drivers take the places nobody else has
  function seatBots() {
    const people = humans(),
      want = room.settings.bots ? MAX_PLAYERS - people.length : 0,
      bots = room.players.filter((p) => p.bot).slice(0, Math.max(0, want));
    for (let k = 0; bots.length < want; k++) {
      if (bots.some((b) => b.n === FIRST_BOT + k)) continue;
      const looks = cleanLooks([(k * 2 + 1) % 5, k % 3, 11 + k * 13, k % 4, k % 5]);
      const own = { car: (k + 1) % limits.cars, paint: (k + 2) % limits.paints, looks };
      bots.push({ n: FIRST_BOT + k, name: BOT_NAMES[k], ...own, ready: true, bot: true, pts: 0 });
    }
    room.players = [...people, ...bots];
  }
  function tell() {
    seatBots();
    save();
    for (const g of guests.values()) if (g.n) post(g.ctl, { t: 'room', room: publicRoom(), you: g.n });
    on.change(room);
  }
  function mine(k) {
    let p = people.get(k);
    if (!p) {
      p = { n: nextN++, pts: 0 };
      people.set(k, p);
    }
    return p;
  }

  // quit: they meant to go, or were sent away. Otherwise they have a little while to come back to their race
  function drop(id, g, say = null, quit = false) {
    if (guests.get(id) !== g) return;
    guests.delete(id);
    if (say) post(g.ctl, { t: 'bye', why: say });
    setTimeout(
      () => {
        try {
          g.ctl?.close();
          g.fast?.close();
        } catch {
          /* gone */
        }
      },
      say ? 400 : 0,
    );
    if (!g.n || !room) return;
    room.players = room.players.filter((p) => p.n !== g.n);
    const R = room.race;
    if (R && !R.final && R.cars.some((c) => c.n === g.n) && R.done[g.n] === undefined && !R.out.includes(g.n)) {
      if (quit) R.out.push(g.n);
      else away.set(g.n, performance.now());
    }
    settle();
    tell();
  }
  // is the race over? everyone home or gone, or the waiting time is up
  // a pursuit: the last car on the grid is the police; a runner it catches is out
  const policeOf = (R) => (R?.chase && R.cars.length ? R.cars[R.cars.length - 1].n : 0);
  function bust(n) {
    const R = room?.race;
    if (
      !R ||
      R.final ||
      !R.at ||
      !R.chase ||
      n === policeOf(R) ||
      R.done[n] !== undefined ||
      R.out.includes(n) ||
      !R.cars.some((c) => c.n === n)
    )
      return;
    R.out.push(n);
    settle();
    tell();
  }
  const running = (R) => R.cars.map((c) => c.n).filter((n) => R.done[n] === undefined && !R.out.includes(n));
  function putOut(R, n) {
    R.out.push(n);
    R.ko[n] = Math.max(0, Math.round(performance.now() - R.at) / 1000);
  }
  // only one can win: the best placed of the cars still running does, and the rest go out in order
  function crown(R) {
    const order = backmost(running(R), far, R.kind === 'last');
    const winner = order.pop();
    for (const n of order) putOut(R, n);
    if (winner !== undefined) R.done[winner] = Math.max(0, Math.round(performance.now() - R.at) / 1000);
  }
  // a car has taken its last hit
  function beaten(n) {
    const R = room?.race;
    if (!R || R.final || !R.at || R.kind !== 'last' || !running(R).includes(n)) return;
    putOut(R, n);
    settle();
    tell();
  }
  // the races in which cars go out one by one. Returns true if something changed
  function referee(R) {
    if (!kindOf(R.kind).rule || !R.at) return false;
    const secs = (performance.now() - R.at) / 1000;
    let changed = false;
    if (firstHome < 0 || (R.kind === 'last' && secs >= R.next)) {
      crown(R); // the host has ended it, or time is up
      changed = true;
    } else if (R.kind === 'knockout' && secs >= R.next && running(R).length > 1) {
      putOut(R, backmost(running(R), far)[0]);
      R.next = Math.round(secs) + KNOCK_EVERY;
      changed = true;
    }
    if (running(R).length === 1) {
      crown(R);
      changed = true;
    }
    return changed;
  }
  function settle() {
    const R = room?.race;
    if (!R || R.final) return false;
    let changed = green();
    for (const [n, t] of away)
      if (performance.now() - t > 15000) {
        away.delete(n);
        if (R.done[n] === undefined && !R.out.includes(n) && R.cars.some((c) => c.n === n)) {
          R.out.push(n);
          changed = true;
        }
      }
    if (referee(R)) changed = true;
    let left = R.cars.filter((c) => R.done[c.n] === undefined && !R.out.includes(c.n));
    const late = firstHome < 0 || (firstHome && performance.now() - firstHome > FINISH_WAIT);
    if (left.some((c) => c.bot) && R.at && (late || left.every((c) => c.bot))) {
      // only computer drivers are left, or time is up: they are given the time they were on their way to
      if (kindOf(R.kind).rule) crown(R);
      else
        for (const c of left)
          if (c.bot) {
            const r = on.botResult(c.n);
            if (!r) continue;
            R.done[c.n] = Math.round(r.time * 1000) / 1000;
            if (R.kind === 'trial') R.best[c.n] = Math.round(r.best * 1000) / 1000;
          }
      left = R.cars.filter((c) => R.done[c.n] === undefined && !R.out.includes(c.n));
    }
    const chaseOver = R.chase && left.every((c) => c.n === policeOf(R)); // only the police car is still out there
    if (
      left.length &&
      !chaseOver &&
      firstHome >= 0 &&
      (R.chase || !(firstHome && performance.now() - firstHome > FINISH_WAIT))
    )
      return changed;
    for (const c of left) R.out.push(c.n);
    R.final = true;
    const order = placings(
      R.kind,
      R.cars.map((c) => c.n),
      R,
    );
    order.forEach((n, i) => {
      for (const p of people.values()) if (p.n === n) p.pts += POINTS[i] || 0;
    });
    if (R.round && room.cup && order.length) room.cup.round = R.round; // a round nobody finished is driven again
    for (const p of room.players)
      if (p.bot) p.pts += POINTS[order.indexOf(p.n)] || 0;
      else p.pts = [...people.values()].find((q) => q.n === p.n)?.pts ?? 0;
    return true;
  }
  // the lights only start once everyone's computer has the road on its screen (or has had long enough)
  function green() {
    const R = room?.race;
    if (!R || R.at || R.final) return false;
    if (
      performance.now() - calledAt < 15000 &&
      R.cars.some((c) => !c.bot && !set.has(c.n) && !R.out.includes(c.n) && !away.has(c.n))
    )
      return false;
    const film = `${room.settings.route} ${R.kind}`;
    R.at = Math.round(performance.now() + COUNTDOWN + (film === filmed ? 0 : GRID_FILM));
    filmed = film;
    return true;
  }
  function home(n, time, best) {
    const R = room?.race;
    if (!R || !R.at || R.final || R.done[n] !== undefined || R.out.includes(n) || !R.cars.some((c) => c.n === n))
      return;
    if (!kindOf(R.kind).laps) return; // there is no finish line in these
    const ran = (performance.now() - R.at) / 1000;
    if (!Number.isFinite(time) || time < R.laps * limits.minLap || ran < R.laps * limits.minLap) return; // nobody is that quick
    R.done[n] = Math.round(time * 1000) / 1000;
    if (R.kind === 'trial')
      R.best[n] = Number.isFinite(best) && best >= limits.minLap ? Math.round(best * 1000) / 1000 : R.done[n];
    if (!firstHome && n < FIRST_BOT) {
      firstHome = performance.now();
      R.wait = R.at + ran * 1000 + FINISH_WAIT;
    }
    settle();
    tell();
  }
  function fromGuest(id, g, m) {
    if (!room || !m || typeof m !== 'object') return;
    g.heard = performance.now();
    if (m.t === 'ping') {
      post(g.ctl, { t: 'pong', a: m.a, h: performance.now() });
      return;
    }
    if (m.t === 'hello') {
      if (g.n) return;
      if (m.v !== VERSION) {
        drop(id, g, 'This room uses a different version of the game. Refresh the page on both sides.');
        return;
      }
      const k = String(m.key).slice(0, 40);
      if (k.length < 8 || k === key) {
        drop(id, g, 'That did not work. Please try again.');
        return;
      }
      if (banned.has(k)) {
        drop(id, g, 'The host has removed you from this room.');
        return;
      }
      if (m.route !== room.settings.route) {
        post(g.ctl, { t: 'route', route: room.settings.route });
        setTimeout(() => drop(id, g), 1500);
        return;
      }
      const was = people.get(k);
      if (was) for (const [oid, o] of guests) if (o.n === was.n) drop(oid, o, 'You joined again from another tab.');
      if (humans().length >= MAX_PLAYERS) {
        drop(id, g, `This room is full (${MAX_PLAYERS} players).`);
        return;
      }
      const p = mine(k),
        who = look(m.me);
      g.n = p.n;
      away.delete(p.n);
      room.players.push({ n: p.n, ...who, name: unique(who.name, p.n), ready: false, pts: p.pts });
      tell();
      return;
    }
    const p = room.players.find((q) => q.n === g.n);
    if (!p) return;
    if ((m.t === 'me' || m.t === 'ready') && !mayTell(g)) return;
    if (m.t === 'me') {
      const who = look(m.me);
      Object.assign(p, who, { name: unique(who.name, p.n) });
      tell();
    } else if (m.t === 'ready') {
      p.ready = !!m.on;
      tell();
    } else if (m.t === 'set') {
      set.add(g.n);
      if (green()) tell();
    } else if (m.t === 'done') home(g.n, m.time, m.best);
    else if (m.t === 'p') relay(g, m.p);
    else if (m.t === 'act') {
      if (goodAct(m.a) && mayAct(g)) pass(g, m.a);
    } else if (m.t === 'emo') {
      const t = performance.now(),
        e = int(m.e, 0, EMOJI.length - 1, -1);
      if (e < 0 || t - (g.emoAt ?? 0) < 1200) return;
      g.emoAt = t;
      on.emo?.(g.n, e);
      for (const o of guests.values()) if (o !== g && o.n) post(o.ctl, { t: 'emo', n: g.n, e });
    } else if (m.t === 'leave') drop(id, g, null, true);
  }
  function unique(name, n) {
    const used = new Set(room.players.filter((p) => p.n !== n).map((p) => p.name));
    if (!used.has(name)) return name;
    for (let k = 2; ; k++) {
      const s = `${name.slice(0, 11)} ${k}`;
      if (!used.has(s)) return s;
    }
  }
  // no two cars in the same colour: whoever was in the room first keeps theirs
  function colours(order) {
    const used = new Set(),
      own = new Map();
    for (const p of [...order].sort((a, b) => a.n - b.n)) {
      let c = p.paint;
      for (const q of [1, 5, 3, 4, 2, 6, 7, 8, 0]) {
        if (!used.has(c)) break;
        c = q;
      }
      used.add(c);
      own.set(p.n, c);
    }
    return order.map((p) => ({ ...p, paint: own.get(p.n) }));
  }
  // host: what the referee goes by. Nobody is further on than a car can go
  function seen(n, p) {
    const R = room?.race;
    if (!R?.at || !kindOf(R.kind).rule) return;
    const most = ((performance.now() - R.at) / 1000 / limits.minLap) * limits.samples;
    const lives = (p[11] >> 3) & 7;
    far.set(n, { prog: Math.min(p[9], most), lives });
    if (R.kind === 'last' && !lives) beaten(n);
  }
  // positions: [race, time, x, z, yaw, vx, vz, turning, speed, progress, steering, flags]
  function goodPos(p) {
    return Array.isArray(p) && p.length === 12 && p.every((v) => Number.isFinite(v) && Math.abs(v) < 1e10);
  }
  function relay(g, p) {
    g.heard = performance.now();
    if (!g.n || !goodPos(p)) return;
    const R = room?.race;
    if (!R || R.id !== p[0] || !R.cars.some((c) => c.n === g.n)) return;
    p[1] = Math.min(p[1], performance.now()); // never from the future
    seen(g.n, p);
    on.position(g.n, p);
    for (const o of guests.values()) if (o !== g && o.n) post(o.fast?.open ? o.fast : o.ctl, { t: 'p', n: g.n, p });
  }

  // battle races: [race, kind, ...whole numbers], a few a second at most, from someone in this race
  const goodAct = (a) =>
    Array.isArray(a) && a.length >= 2 && a.length <= 5 && a.every((v) => Number.isInteger(v) && Math.abs(v) < 1e10);
  // each of these is passed on to everyone, so nobody may send them without end
  function mayTell(g) {
    const t = performance.now();
    g.tells = Math.min(20, (g.tells ?? 20) + (t - (g.tellAt ?? t)) / 200);
    g.tellAt = t;
    if (g.tells < 1) return false;
    g.tells--;
    return true;
  }
  function mayAct(g) {
    const t = performance.now();
    g.acts = Math.min(8, (g.acts ?? 8) + (t - (g.actAt ?? t)) / 250);
    g.actAt = t;
    if (g.acts < 1) return false;
    g.acts--;
    return true;
  }
  function pass(g, a) {
    const R = room?.race;
    if (!R || R.final || R.id !== a[0] || !(R.battle || R.chase) || !R.cars.some((c) => c.n === g.n)) return;
    if (a[1] === BUSTED) {
      if (!R.chase) return;
      bust(g.n);
    }
    on.act(g.n, a);
    for (const o of guests.values()) if (o !== g && o.n) post(o.ctl, { t: 'act', n: g.n, a });
  }

  async function openHost(saved) {
    const my = life;
    busy = true;
    on.status(saved ? 'Opening your room again…' : 'Creating a room…');
    try {
      await load();
    } catch {
      if (my === life) close('The online part of the game could not be loaded. Check your internet connection.');
      return;
    }
    if (my !== life) return;
    host = true;
    myN = 1;
    const code = saved?.code || newCode();
    const p = (peer = new Peer(PREFIX + code, CONNECT));
    let opened = false;
    const again = (ms) => {
      clearTimeout(retry);
      if (performance.now() > deadline) {
        close(
          saved
            ? 'Your room could not be opened again.'
            : 'Could not reach the online service. Check your internet connection and try again.',
        );
        return;
      }
      const L = life;
      retry = setTimeout(() => {
        if (L === life && peer === p) {
          shut();
          openHost(saved);
        }
      }, ms);
    };
    p.on('open', () => {
      if (peer !== p) return;
      busy = false;
      if (opened) {
        on.status('');
        return;
      } // back after the service was lost: the room never closed
      opened = true;
      if (!room) {
        people = new Map(saved?.people || [[key, { n: 1, pts: 0 }]]);
        nextN = saved?.nextN || 2;
        banned = new Set(saved?.banned || []);
        room = {
          code,
          settings: cleanSettings(saved?.settings || limits.settings()),
          players: [
            { n: 1, ...look(me), ready: true, host: true, pts: people.get(key)?.pts || 0 },
            ...(Array.isArray(saved?.bots) ? saved.bots : []).slice(0, MAX_PLAYERS - 1).map((b) => ({
              n: int(b.n, FIRST_BOT, FIRST_BOT + 99),
              ...look(b),
              ready: true,
              bot: true,
              pts: int(b.pts, 0, 1e6),
            })),
          ],
          race: null,
          cup: saved?.cup ? { round: int(saved.cup.round, 0, CUP.length) } : null,
        };
        if (saved) room.settings.route = limits.route;
      }
      startTimer();
      tell();
      on.status('');
    });
    p.on('connection', (c) => {
      if (peer !== p) return;
      if (guests.size > 24 && !guests.has(c.peer)) {
        c.close();
        return;
      }
      let g = guests.get(c.peer);
      if (!g) {
        g = { heard: performance.now() };
        guests.set(c.peer, g);
      }
      if (c.label === 'fast') {
        g.fast = c;
        c.on('data', (m) => {
          if (guests.get(c.peer) === g && m?.t === 'p') relay(g, m.p);
        });
        return;
      }
      g.ctl = c;
      c.on('data', (m) => {
        if (guests.get(c.peer) === g) fromGuest(c.peer, g, m);
      });
      c.on('close', () => drop(c.peer, g));
      c.on('error', () => drop(c.peer, g));
    });
    p.on('disconnected', () => {
      if (peer === p && !p.destroyed && opened) {
        clearTimeout(retry);
        retry = setTimeout(() => {
          if (peer === p && p.disconnected && !p.destroyed) p.reconnect();
        }, 1500);
      }
    });
    p.on('error', (e) => {
      if (peer !== p) return;
      if (e.type === 'unavailable-id') {
        if (saved || opened) again(1500);
        else {
          shut();
          openHost(null);
        }
        return;
      }
      if (opened) {
        if (p.destroyed && !document.hidden) {
          const was = room;
          shut();
          room = was;
          reopen();
        }
        return;
      } // a guest's trouble, or the service: the room stays open
      again(2500);
    });
  }
  // the service dropped us altogether: the same room is opened again, and the others find their way back
  function reopen() {
    const s = keep.get();
    if (!s?.host) return;
    room = null;
    deadline = performance.now() + 25000;
    openHost(s);
  }

  // ---------- guest ----------
  const numbers = (o, cars) =>
    Object.fromEntries(cars.filter((c) => Number.isFinite(o?.[c.n])).map((c) => [c.n, o[c.n]]));
  function cleanRoom(r) {
    const settings = cleanSettings(r?.settings);
    const real = (p) => p && typeof p === 'object';
    const players = (Array.isArray(r?.players) ? r.players : [])
      .filter(real)
      .slice(0, MAX_PLAYERS)
      .map((p) => ({
        n: int(p.n, 1, 1e6),
        ...look(p),
        ready: !!p.ready,
        host: !!p.host,
        bot: !!p.bot,
        pts: int(p.pts, 0, 1e6),
      }));
    let race = null;
    if (r?.race && Array.isArray(r.race.cars)) {
      const q = r.race,
        done = {};
      const cars = q.cars
        .filter(real)
        .slice(0, MAX_PLAYERS)
        .map((c) => ({ n: int(c.n, 1, 1e6), ...look(c), team: int(c.team, 0, 1), bot: !!c.bot }));
      for (const c of cars) if (Number.isFinite(q.done?.[c.n])) done[c.n] = q.done[c.n];
      race = {
        id: int(q.id, 1, 1e9),
        at: Number(q.at) || 0,
        seed: int(q.seed, 0, 2 ** 31),
        ...cleanSettings(q),
        cars,
        done,
        out: cars.map((c) => c.n).filter((n) => q.out?.includes?.(n)),
        ko: numbers(q.ko, cars),
        best: numbers(q.best, cars),
        next: Number(q.next) || 0,
        round: int(q.round, 0, CUP.length),
        final: !!q.final,
        wait: Number(q.wait) || 0,
      };
    }
    const cup = r?.cup ? { round: int(r.cup.round, 0, CUP.length) } : null;
    return { code: cleanCode(r?.code), settings, players, race, cup };
  }
  function ping() {
    if (ctl?.open) {
      pingAt = performance.now();
      post(ctl, { t: 'ping', a: pingAt });
    }
  }
  function fromHost(m) {
    if (!m || typeof m !== 'object') return;
    heard = performance.now();
    if (m.t === 'pong' && Number.isFinite(m.a) && Number.isFinite(m.h)) {
      const t = performance.now(),
        rtt = t - m.a;
      samples.push([rtt, m.h + rtt / 2 - t]);
      if (samples.length > 12) samples.shift();
      offset = samples.reduce((a, b) => (b[0] < a[0] ? b : a))[1]; // the quickest answer tells the time best
      if (samples.length < 5) setTimeout(ping, 120);
    } else if (m.t === 'room') {
      const r = cleanRoom(m.room);
      if (
        r.settings.route !== limits.route &&
        !(r.race && !r.race.final && r.race.cars.some((c) => c.n === m.you) && room)
      ) {
        goRoute(r.settings.route);
        return;
      }
      myN = int(m.you, 1, 1e6);
      room = r;
      busy = false;
      keep.set({ code: room.code, key, me });
      on.change(room);
      on.status('');
    } else if (m.t === 'p') {
      if (goodPos(m.p) && m.n !== myN) on.position(m.n, m.p);
    } else if (m.t === 'act') {
      if (goodAct(m.a) && m.n !== myN) on.act(m.n, m.a);
    } else if (m.t === 'emo') {
      const e = int(m.e, 0, EMOJI.length - 1, -1),
        n = int(m.n, 1, 1e6, 0);
      if (e >= 0 && n && n !== myN) on.emo?.(n, e);
    } else if (m.t === 'route') goRoute(int(m.route, 0, limits.routes - 1));
    else if (m.t === 'bye') close(String(m.why || 'The room was closed.').slice(0, 160));
  }
  function goRoute(v) {
    // the room is on another route: that needs the page loaded again
    if (v === limits.route) return;
    keep.set({ code: room?.code || keep.get()?.code, key, me });
    shut();
    on.route(v);
  }
  function lost() {
    const s = keep.get();
    if (!s || host) return;
    shut();
    busy = true;
    deadline = performance.now() + 30000;
    on.status('Connection lost. Joining again…');
    openGuest(s.code, true);
  }
  async function openGuest(code, back = false) {
    const my = life;
    busy = true;
    host = false;
    if (!back) on.status('Looking for the room…');
    try {
      await load();
    } catch {
      if (my === life) close('The online part of the game could not be loaded. Check your internet connection.');
      return;
    }
    if (my !== life) return;
    const p = (peer = new Peer(CONNECT));
    samples = [];
    let joined = false,
      why = 'No open room has that code. Check the code, and that your friend still has the game open.';
    const again = (ms) => {
      if (peer !== p) return;
      clearTimeout(retry);
      if (performance.now() > deadline) {
        close(why);
        return;
      }
      retry = setTimeout(() => {
        if (peer === p) {
          shut();
          openGuest(code, back);
        }
      }, ms);
    };
    p.on('open', () => {
      if (peer !== p) return;
      ctl = p.connect(PREFIX + code, { reliable: true, serialization: 'json', label: 'ctl' });
      const c = ctl;
      retry = setTimeout(() => {
        if (!joined) {
          why =
            'The room was found, but the two networks would not connect. Try another network, such as a phone hotspot.';
          again(0);
        }
      }, 12000);
      c.on('open', () => {
        if (peer !== p) return;
        joined = true;
        clearTimeout(retry);
        heard = performance.now();
        fast = p.connect(PREFIX + code, { reliable: false, serialization: 'json', label: 'fast' });
        fast.on('data', (m) => {
          if (peer === p && m?.t === 'p') fromHost(m);
        });
        post(c, { t: 'hello', v: VERSION, key, me, route: limits.route });
        ping();
        startTimer();
      });
      c.on('data', (m) => {
        if (peer === p) fromHost(m);
      });
      c.on('close', () => {
        if (peer === p) lost();
      });
    });
    p.on('error', (e) => {
      if (peer !== p) return;
      if (joined) {
        if (p.destroyed) lost();
        return;
      }
      if (e.type !== 'peer-unavailable')
        why = 'Could not reach the online service. Check your internet connection and try again.';
      again(1500);
    });
  }

  // ---------- both ----------
  let beat = 0;
  function startTimer() {
    clearInterval(timer);
    beat = performance.now();
    timer = setInterval(() => {
      const t = performance.now(),
        slept = t - beat > 5000;
      beat = t;
      if (host) {
        if (slept) {
          for (const g of guests.values()) g.heard = t;
          return;
        } // this device was asleep: let the others catch up
        for (const [id, g] of [...guests]) if (t - g.heard > SILENT) drop(id, g); // no goodbye: a phone that was only asleep finds its own way back
        if (settle()) tell();
      } else if (ctl) {
        if (slept) heard = Math.max(heard, t - SILENT + 4000);
        if (t - heard > SILENT) lost();
        else if (t - pingAt > 2000) ping();
      }
    }, 500);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || !peer) return;
    if (host && peer.destroyed) {
      const s = keep.get();
      if (s) {
        shut();
        reopen();
      }
    } else if (host && peer.disconnected) peer.reconnect();
  });
  window.addEventListener('pagehide', () => {
    try {
      peer?.destroy();
    } catch {
      /* leaving */
    }
  });

  window.addEventListener('pageshow', (e) => {
    if (e.persisted && keep.get()) location.reload();
  });

  const saveMe = () => {
    const s = keep.get();
    if (s) {
      s.me = me;
      keep.set(s);
    }
  };
  return {
    get room() {
      return room;
    },
    get host() {
      return host;
    },
    get n() {
      return myN;
    },
    get busy() {
      return busy;
    },
    get mine() {
      return room?.players.find((p) => p.n === myN) || null;
    },
    now,
    get lag() {
      return samples.length ? Math.min(...samples.map((s) => s[0])) : 0;
    },
    create(who) {
      forget();
      me = look(who);
      key = token();
      deadline = performance.now() + 20000;
      openHost(null);
    },
    join(code, who) {
      forget();
      me = look(who);
      key = token();
      keep.set({ code, key, me });
      deadline = performance.now() + 16000;
      openGuest(code);
    },
    // after the page has been loaded again, go back to the room we were in
    resume() {
      const s = keep.get();
      if (!s || typeof s.key !== 'string' || cleanCode(s.code).length !== 5) return false;
      key = s.key;
      me = look(s.me);
      deadline = performance.now() + 35000;
      if (s.host) openHost(s);
      else openGuest(s.code, !!on.status('Going back to the room…') || true);
      return true;
    },
    leave() {
      if (host) for (const g of guests.values()) post(g.ctl, { t: 'bye', why: 'The host has closed the room.' });
      else post(ctl, { t: 'leave' });
      const old = peer;
      peer = null;
      shut();
      setTimeout(() => {
        try {
          old?.destroy();
        } catch {
          /* gone */
        }
      }, 400);
      forget();
    },
    setMe(who) {
      const w = look(who);
      if (w.name === me.name && w.car === me.car && w.paint === me.paint && String(w.looks) === String(me.looks))
        return;
      me = w;
      if (!room) {
        saveMe();
        return;
      }
      if (host) {
        const p = room.players[0];
        Object.assign(p, me, { name: unique(me.name, p.n) });
        tell();
      } else {
        saveMe();
        post(ctl, { t: 'me', me });
      }
    },
    setSettings(s) {
      if (!host || !room) return;
      const c = cleanSettings(s);
      if (JSON.stringify(c) === JSON.stringify(room.settings)) return;
      if (c.kind !== 'cup') room.cup = null;
      room.settings = c;
      tell();
    },
    ready(v) {
      if (room && !host) post(ctl, { t: 'ready', on: v });
    },
    kick(n) {
      if (!host) return;
      for (const [k, p] of people) if (p.n === n) banned.add(k);
      for (const [id, g] of guests) if (g.n === n) drop(id, g, 'The host has removed you from this room.', true);
    },
    start() {
      if (!host || !room || room.players.length < 2 || (room.race && !room.race.final)) return false;
      firstHome = 0;
      far = new Map();
      const S = room.settings,
        kind = kindOf(S.kind);
      if (kind.id !== 'cup') room.cup = null;
      else if (!room.cup || room.cup.round >= CUP.length) {
        // a new championship: everyone starts from nothing
        room.cup = { round: 0 };
        for (const p of [...people.values(), ...room.players]) p.pts = 0;
      }
      away.clear();
      set = new Set();
      calledAt = performance.now();
      const order = [...room.players].sort(() => Math.random() - 0.5); // the grid is drawn by lot
      const car = room.players[0].car;
      room.race = {
        id: 1 + Math.floor(Math.random() * 999999998),
        at: 0,
        seed: Math.floor(Math.random() * 2 ** 30),
        ...S,
        ...(room.cup ? CUP[room.cup.round] : {}),
        round: room.cup ? room.cup.round + 1 : 0,
        next: kind.rule === 'knockout' ? KNOCK_FIRST : kind.rule === 'last' ? LAST_TIME : 0,
        ko: {},
        best: {},
        cars: colours(order).map((p, k) => ({
          n: p.n,
          name: p.name,
          car: room.settings.same ? car : p.car,
          paint: p.paint,
          looks: p.looks,
          bot: !!p.bot,
          team: k % 2,
        })),
        done: {},
        out: [],
        final: false,
        wait: 0,
      };
      for (const p of room.players) p.ready = !!p.host || !!p.bot;
      tell();
      return true;
    },
    endRace() {
      if (host && room?.race && !room.race.final) {
        firstHome = -1e9;
        if (settle()) tell();
      }
    },
    // this player's screen is ready for the race
    set() {
      if (host) {
        set.add(1);
        if (green()) tell();
      } else post(ctl, { t: 'set' });
    },
    finished(time, best) {
      if (host) home(1, time, best);
      else post(ctl, { t: 'done', time, best });
    },
    retire() {
      const R = room?.race;
      if (host && R && !R.final && R.done[1] === undefined && !R.out.includes(1)) {
        R.out.push(1);
        settle();
        tell();
      }
    },
    sendPos(p) {
      if (host) {
        if (room?.race?.id === p[0]) seen(1, p);
        for (const g of guests.values()) if (g.n) post(g.fast?.open ? g.fast : g.ctl, { t: 'p', n: 1, p });
      } else post(fast?.open ? fast : ctl, { t: 'p', p });
    },
    // host: what the computer drivers do, passed on like anyone else's
    sendBot(n, p) {
      if (!host || room?.race?.id !== p[0]) return;
      seen(n, p);
      on.position(n, p);
      for (const g of guests.values()) if (g.n) post(g.fast?.open ? g.fast : g.ctl, { t: 'p', n, p });
    },
    sendBotAct(n, a) {
      if (host) for (const g of guests.values()) if (g.n) post(g.ctl, { t: 'act', n, a });
    },
    botHome(n, time, best) {
      if (host) home(n, time, best);
    },
    sendEmo(e) {
      e = int(e, 0, EMOJI.length - 1, -1);
      if (e < 0 || !room) return false;
      if (host) {
        for (const g of guests.values()) if (g.n) post(g.ctl, { t: 'emo', n: 1, e });
      } else post(ctl, { t: 'emo', e });
      return true;
    },
    sendAct(a) {
      if (host) {
        if (a[1] === BUSTED) bust(1);
        for (const g of guests.values()) if (g.n) post(g.ctl, { t: 'act', n: 1, a });
      } else post(ctl, { t: 'act', a });
    },
    // for tests only
    _debug: {
      get peer() {
        return peer;
      },
      get ctl() {
        return ctl;
      },
      get fast() {
        return fast;
      },
      get guests() {
        return guests;
      },
    },
  };
}
