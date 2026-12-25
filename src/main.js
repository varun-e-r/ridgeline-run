// Game entry point: sets up the renderer, reads input, runs the loop, drives the camera and HUD.
import * as THREE from 'three';
import { savedInt, savedJson } from './core/storage.js';
import { createGhost } from './gameplay/ghost.js';
import { createPitBox } from './gameplay/pitBox.js';
import {
  CAR_PRICE,
  ROUTE_PRICE,
  ROUNDS,
  POINTS,
  loadProfile,
  storeProfile,
  loadChampionship,
  saveChampionship,
} from './gameplay/progress.js';
import { createReplay } from './gameplay/replay.js';
import { createChallengeCard } from './ui/challengeCard.js';
import { el, fmt } from './ui/dom.js';
import { createMenu } from './ui/menu.js';
import { createTouch } from './ui/touch.js';
import { createTilt } from './ui/tilt.js';
import { createCoDriver } from './ui/coDriver.js';
import { createCinema } from './gameplay/cinema.js';
import { RACE_TUNES } from './audio/music.js';
import { createLesson } from './gameplay/lesson.js';
import { bendsOf, helped, nextCall, safeSpeeds } from './gameplay/assist.js';
import { createDriveLine } from './world/driveLine.js';
import { createMinimap } from './ui/minimap.js';
import { lightAt } from './world/light.js';
import { createPost } from './graphics/post.js';
import { loadPeople, buildCrowd } from './people/people.js';
import { createWreck } from './vehicles/wreck.js';
import { createCrew } from './people/crew.js';
import { createPads } from './ui/pads.js';
import { createOfficers } from './people/officers.js';
import { makeRng } from './world/scenery.js';
import { createBots } from './online/bots.js';
import { createOnline } from './online/online.js';
import { createBattle, POWERS } from './gameplay/battle.js';
import { createDuel } from './gameplay/duel.js';
import { KINDS, kindOf, CUP, LIVES } from './online/kinds.js';
import { createCareer, UPGRADES, GOALS, EVENTS, TOP } from './gameplay/career.js';
import { createStyle } from './gameplay/style.js';
import { packChallenge, unpackChallenge } from './gameplay/challenge.js';
import { setupOffline } from './ui/offline.js';
import { createLang, LANGS } from './ui/lang.js';
import { buildFestival, FESTIVALS } from './world/festival.js';
import { buildTrack } from './track/track.js';
import { buildWorld } from './world/world.js';
import { rainOn } from './vehicles/finish.js';
import { createCar, powertrain } from './vehicles/car.js';
import { STRIPES, TINTS, RIMS, FLAMES, STICKERS, cleanLooks } from './vehicles/looks.js';
import { CARS, PAINTS, glowTexture, wetShine } from './vehicles/carModel.js';
import { loadCarAssets, loadTraffic } from './vehicles/carAssets.js';
import { createRace } from './gameplay/race.js';
import { createTraffic } from './gameplay/traffic.js';
import { createPolice } from './gameplay/police.js';
import { createHeli } from './vehicles/heli.js';
import { createRain, createSnow, createStorm } from './world/weather.js';
import { ROUTES, WATER_Y } from './track/track.js';
import { createEffects } from './graphics/effects.js';
import { createAudio } from './audio/audio.js';

const canvas = document.getElementById('world');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
// A phone short of memory can take the graphics away in the middle of a game. The world cannot be put back
// piece by piece, so say what happened and offer to open the game again.
canvas.addEventListener('webglcontextlost', () => {
  document.getElementById('noStartTitle').textContent = 'The graphics stopped';
  document.getElementById('noStartWhy').textContent =
    'Your device stopped the graphics, usually because memory ran low. Closing other tabs or choosing a lower graphics quality helps.';
  document.getElementById('noStart').style.display = 'grid';
  window.__game?.audio.setPaused(true);
});
let post = null; // glow and speed blur, made when High quality is chosen
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.85;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, 1, 0.3, 3000);

// Some browsers refuse any use of their store (private windows, blocked cookies): the game
// then keeps its settings only until the page is closed, instead of failing to load.
try {
  localStorage.getItem('ridgeline-run.route');
} catch {
  const mem = new Map();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k) => mem.get(k) ?? null,
      setItem: (k, v) => {
        mem.set(k, String(v));
      },
      removeItem: (k) => {
        mem.delete(k);
      },
    },
  });
}
// Saving must never stop the game: a full or blocked browser store just means nothing is remembered.
{
  const write = Storage.prototype.setItem;
  Storage.prototype.setItem = function setItem(k, v) {
    try {
      write.call(this, k, v);
    } catch {
      /* not saved */
    }
  };
}
// A whole number saved in the browser, or the fallback if it is missing, damaged or out of range.
const ROUTE_KEY = 'ridgeline-run.route';
// A challenge link (?ch=...) carries a friend's best lap: it sets the route and time trial, and
// the friend's ghost is raced until the challenge is stopped.
const CH_KEY = 'ridgeline-run.challenge';
let challenge = null,
  chFresh = false;
{
  // the link carries it after '#', which never goes to the server (a long address is refused there)
  const q = new URLSearchParams(location.search),
    hash = /^#ch=(.+)$/.exec(location.hash),
    code = hash ? hash[1] : q.get('ch');
  if (code !== null) {
    q.delete('ch');
    history.replaceState(null, '', location.pathname + (q.size ? `?${q}` : '') + (hash ? '' : location.hash));
    const c = await unpackChallenge(code);
    if (c && ROUTES[c.route] && !q.has('room')) {
      localStorage.setItem(CH_KEY, code);
      localStorage.setItem(ROUTE_KEY, String(c.route));
      localStorage.setItem('ridgeline-run.mode2', '2');
      localStorage.setItem('ridgeline-run.daily', '');
      localStorage.setItem('ridgeline-run.two', '');
      localStorage.setItem('ridgeline-run.career', '0');
      chFresh = true;
    }
  }
  const kept = localStorage.getItem(CH_KEY);
  if (kept) challenge = await unpackChallenge(kept);
  if (kept && !challenge) localStorage.removeItem(CH_KEY);
}
let route = ROUTES[Number(localStorage.getItem(ROUTE_KEY))] ? Number(localStorage.getItem(ROUTE_KEY)) : 0; // changing route reloads the page
// a route from the real map comes with its own file of roads, heights and buildings
const realData = ROUTES[route]?.real
  ? await fetch(`assets/routes/${ROUTES[route].real}.json`)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
  : null;
if (ROUTES[route]?.real && !realData) {
  route = 0;
  localStorage.setItem(ROUTE_KEY, '0');
} // its file could not be loaded: the first route instead
const track = buildTrack(route, realData);
// a hill climb (Ponmudi): one run from the start at the bottom to the line near the top
const CLIMB = track.climb;
const HOME = CLIMB ? (CLIMB.start - Math.round(25 / track.spacing) + track.N) % track.N : track.N - 14; // where a car is put when not on a grid
const ROUTE_KM = CLIMB ? (CLIMB.samples * track.spacing) / 1000 : track.length / 1000;
const climbed = (i) => (CLIMB ? Math.max(0, Math.min(CLIMB.samples, (i - CLIMB.start + track.N) % track.N)) : i); // samples up from the start
const world = await buildWorld(scene, track, renderer); // waits for the sky and textures to load
await loadCarAssets(world.envMap, CARS); // the three car models
document.getElementById('loading').remove();
const CAR_KEY = 'ridgeline-run.car';
const car = createCar(track, world.envMap, savedInt(CAR_KEY, 0, CARS.length - 1, 0), world.colliders);
scene.add(car.mesh);
const effects = createEffects(scene);
const race = createRace(scene, track, world.info, world.envMap);
const traffic = createTraffic(scene, track, world.info, world.envMap);
traffic.setGates(world.railway.gates);
traffic.setBumps(world.bumps.list);
// a festival day, on the Indian routes
const INDIAN = ROUTES[route]?.theme === 'kerala';
let festKind = INDIAN ? savedInt('ridgeline-run.festival', 0, FESTIVALS.length - 1, 0) : 0;
let festival = buildFestival(festKind, scene, track, world.info, world.colliders);
scene.add(festival.group);
traffic.setParade(festKind === 4);
function setFestival(k) {
  if (!INDIAN || k === festKind) return;
  festival.dispose();
  scene.remove(festival.group);
  festKind = k;
  localStorage.setItem('ridgeline-run.festival', String(k));
  festival = buildFestival(k, scene, track, world.info, world.colliders);
  scene.add(festival.group);
  festival.setNight(festNight);
  traffic.setParade(k === 4);
  dirty = true;
  if (k)
    note(
      `${FESTIVALS[k]}: ${['', 'oil lamps along the road, and fireworks after dark', 'flower carpets in front of the houses', 'colour on the road and in the air', 'a temple procession of elephants on the road (in free drive and races with traffic)'][k]}`,
    );
}
let festNight = 0;
const police = createPolice(scene, track, world.info, world.envMap);
const rainFx = createRain(scene);
const snowFx = createSnow(scene);
const storm = createStorm(
  scene,
  (k) => world.setFlash(k),
  (d) =>
    audio.shot(
      Math.random() < 0.5 ? 'thunder1' : 'thunder2',
      Math.min(0.9, 620 / (d + 250)),
      0.9 + Math.random() * 0.15,
    ),
);
const wreck = createWreck(scene, track, world, (name, vol, rate) => audio.shot(name, vol, rate));
// what happens when something on your own car gives way
car.onBreak = (what, a, half, away) => {
  if (replay.quiet) return;
  const s = replay.playing ? replay.state : car.state;
  if (what === 'part') {
    wreck.dropPart(a, half, s, away);
    audio.shot('crash_small', 0.7, 0.8);
  } else if (what === 'glass') {
    wreck.glass(a, { x: s.vx, z: s.vz }, 55, s.idx);
    audio.shot('glass', 0.8);
  } else audio.shot('crash_small', 0.5, 1.2);
};
// and so that the replay can show it at the right moment
car.onDent = (lx, lz, hit) =>
  replay.mark(() => {
    car.dent(lx, lz, hit);
    if (!replay.quiet) audio.impact(hit);
  });
wreck.onKnock = (it, s, speed) => replay.mark(() => wreck.knockOver(it, s, speed));
function bendRail(...a) {
  if (world.rails.userData.bend) {
    world.rails.userData.bend(...a);
    replay.mark(() => world.rails.userData.bend(...a));
  }
}
let crowd = null,
  warmed = false;
// People: the crowd, the marshals and the drivers appear as soon as their models have loaded.
loadPeople()
  .then((people) => {
    crowd = buildCrowd(people, world.trackside.userData.clusters, world.trackside.userData.marshals);
    scene.add(crowd);
    race.setPeople(people);
    car.setPeople(people);
    folk = people;
    if (warmed) warmUp();
  })
  .catch((e) => console.warn('People could not be loaded', e));

// ---------- pit box: stop in it for three seconds to repair, clean and refill the car ----------
const pitBox = createPitBox({
  scene,
  track,
  info: world.info,
  car,
  note: (text) => note(text),
  onRepaired() {
    replay.mark(() => car.repairBody());
    audio.beep(880, 0.25);
  },
});
const PIT = pitBox.state;
const crew = createCrew(scene, track, world.info, PIT, (name, vol, rate) => audio.shot(name, vol, rate));
// ---------- flags shown at the top of the screen ----------
let flagHold = 0,
  flagKind = '';
function showFlag(kind, text, seconds) {
  flagKind = kind;
  flagHold = seconds;
  const f = el('flag');
  f.className = `hud show ${kind}`;
  f.textContent = text;
}
function updateFlag(dt) {
  // yellow while a rival is in trouble on the road just ahead
  let yellow = false;
  if (race.state === 'racing')
    for (const r of race.rivals) {
      if (r.wide > 0 || (r.trouble && r.trouble.kind !== 'whirl') || r.out) {
        const ahead = ((r.u - car.state.idx + track.N) % track.N) * track.spacing;
        if (ahead > 5 && ahead < 220) yellow = true;
      }
    }
  if (race.state === 'finished') {
    if (flagKind !== 'chequered') showFlag('chequered', 'Chequered flag', 6);
  } else if (yellow && flagKind !== 'yellow') showFlag('yellow', 'Yellow flag — incident ahead', 1);
  else if (yellow) flagHold = 1;
  flagHold -= dt;
  if (flagHold <= 0 && flagKind) {
    flagKind = '';
    el('flag').className = 'hud';
  }
}
const audio = createAudio();
// which engine another car has: its own if it is a racer, a V8 for the police, a diesel for buses and lorries, a small four for the rest
const ENGINE_OF = (r) => {
  const k = CARS.indexOf(r.spec);
  return k >= 0 ? k : police.cars.includes(r) ? 4 : ['bus', 'truck', 'lorry'].includes(r.kind) ? 5 : 2;
};

function resize() {
  const w = window.innerWidth,
    h = window.innerHeight;
  if (!w || !h) return;
  // small windows and touch screens get the compact dials and map
  document.body.classList.toggle('compact', document.body.classList.contains('touch') || h < 620 || w < 900);
  renderer.setSize(w, h, false);
  post?.setSize(w, h, renderer.getPixelRatio());
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 250)); // phones report the new size late
window.visualViewport?.addEventListener('resize', resize);
resize();

// ---------- input ----------
const keys = new Set();
const GAME_KEYS = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
  'ShiftLeft',
  'ShiftRight',
  'ControlLeft',
  'KeyZ',
  'Slash',
  'Period',
  'Comma',
]);
let cameraMode = 0; // 0 chase, 1 bonnet
window.addEventListener('keydown', (e) => {
  if (e.target?.tagName === 'INPUT') return; // typing a name or a room code
  if (GAME_KEYS.has(e.code)) e.preventDefault();
  if (e.repeat) return;
  if (cinema.on) {
    cinema.skip();
    return;
  }
  if (watch.n) {
    if (['ArrowLeft', 'KeyA'].includes(e.code)) watchMove(-1);
    else if (['ArrowRight', 'KeyD', 'Space'].includes(e.code)) watchMove(1);
    else if (['Escape', 'Enter'].includes(e.code)) watchEnd();
    return;
  }
  if (e.code === 'Enter' && ending && !ending.away && ending.t > 1.5 && later && !resultsOpen && !menuOpen) {
    later.t = 0;
    return;
  } // skips the arrest
  if (pads.busy) {
    if (e.code === 'Escape') pads.stopWizard();
    return;
  }
  if (document.getElementById('chBox').classList.contains('show')) {
    if (e.code === 'Escape') document.getElementById('chBox').classList.remove('show');
    return;
  }
  audio.start();
  if (photo.on) {
    if (e.code === 'Enter') photo.save();
    else if (e.code === 'KeyF' || e.code === 'Escape') photo.set(false);
    return;
  }
  if (replay.playing && (e.code === 'Escape' || e.code === 'Enter' || e.code === 'KeyS')) {
    if (e.code === 'KeyS') note(replay.slow() ? 'Slow motion' : 'Normal speed');
    else replay.stop();
    return;
  }
  if (e.code === 'Escape' || e.code === 'KeyP') {
    // the menu only closes onto a run that is still going: otherwise Start has to be pressed
    if (
      resultsOpen ||
      replay.playing ||
      (menuOpen && (upright() || (online?.live ? false : !started || dirty || mode === 5)))
    )
      return;
    setMenu(!menuOpen);
    return;
  }
  if (replay.playing) {
    if (e.code === 'Escape' || e.code === 'Enter') replay.stop();
    else if (e.code === 'KeyS') note(replay.slow() ? 'Slow motion' : 'Normal speed');
    return;
  }
  if (resultsOpen) {
    if (e.code === 'Enter') again();
    return;
  }
  if (menuOpen) {
    if (e.code === 'Enter' && !upright()) go();
    return;
  }
  keys.add(e.code);
  if (e.code === 'KeyE' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') shiftQueue = 1;
  if (e.code === 'KeyQ' || e.code === 'ControlLeft') shiftQueue = -1;
  if (e.code === 'KeyZ') battle.use();
  if (duel.on && e.code === 'Comma') duel.usePower();
  if (duel.on && e.code === 'Enter') duel.reset();
  if (e.code === 'KeyT') setGearbox(!car.manual);
  if (e.code === 'KeyF') {
    if (online.live) note('No photos during an online race');
    else photo.set(true);
    return;
  }
  if (e.code === 'KeyR' && race.state !== 'countdown') {
    car.reset();
    lap.running = false;
    note('Back on the road');
  }
  if (e.code === 'KeyC') {
    cameraMode = (cameraMode + 1) % 3;
    note(['Chase camera', 'Bonnet camera', "Driver's seat"][cameraMode]);
  }
  if (e.code === 'KeyL') {
    car.headlights = !car.headlights;
    note(car.headlights ? 'Headlights on' : 'Headlights off');
  }
  if (e.code === 'KeyN' && !online.live) setTime((time + 1) % 3);
  if (e.code === 'KeyH') el('help').style.display = el('help').style.display === 'none' ? '' : 'none';
  // Garage: G steps to the next car, 1 / 2 / 3 pick one directly.
  const pick = { Digit1: 0, Digit2: 1, Digit3: 2 }[e.code];
  if (e.code === 'KeyG' || pick !== undefined) {
    // not in the middle of a race or a chase: the others were picked to match the car you started in
    if (
      online.live ||
      race.state === 'countdown' ||
      race.state === 'racing' ||
      (police.active && police.state === 'chase')
    )
      note('Change car from the menu, between runs');
    else chooseCar(pick !== undefined ? pick : car.index + 1);
  }
  if (e.code === 'KeyM') note(audio.toggle() ? 'Sound on' : 'Sound off');
  if (e.code === 'KeyB') {
    note(audio.toggleMusic() ? 'Music on' : 'Music off');
    syncHelp();
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());
// Switching to another tab or app: sound stops and the game waits in the menu.
document.addEventListener('visibilitychange', () => {
  keys.clear();
  audio.hidden(document.hidden);
  if (document.hidden && started && !online?.live && !menuOpen && !resultsOpen && !replay.playing && !photo.on)
    setMenu(true);
});
// A replay on a phone has no keys to stop it: a tap does.
window.addEventListener('pointerdown', () => {
  if (replay.playing && isTouch()) replay.stop();
});

// Touch screens: on-screen pedals and steering, shown after the first touch.
window.addEventListener(
  'touchstart',
  () => {
    document.body.classList.add('touch');
    resize();
  },
  { once: true, passive: true },
);
if (window.matchMedia('(pointer: coarse)').matches && !window.matchMedia('(any-pointer: fine)').matches)
  document.body.classList.add('touch');

// Full screen. Phones also get turned sideways where the browser allows it. iPhones cannot go
// full screen from a page, so they are told how to add the game to the home screen instead.
const fsRoot = document.documentElement;
const fsOn = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
const standalone = () =>
  window.matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || navigator.standalone === true;
const isTouch = () => document.body.classList.contains('touch');
async function enterFullscreen(quiet = false) {
  if (standalone()) return true;
  const req = fsRoot.requestFullscreen || fsRoot.webkitRequestFullscreen;
  if (!req) {
    if (!quiet) document.getElementById('fsHint').classList.add('show');
    return false;
  }
  try {
    if (!fsOn()) await req.call(fsRoot, { navigationUI: 'hide' });
    if (isTouch()) await screen.orientation?.lock?.('landscape').catch(() => {});
    return true;
  } catch {
    return false;
  }
}
function leaveFullscreen() {
  (document.exitFullscreen || document.webkitExitFullscreen)?.call(document);
}
function toggleFullscreen() {
  if (fsOn()) leaveFullscreen();
  else enterFullscreen();
}
function syncFullscreen() {
  document.getElementById('fsBtn').textContent = fsOn() ? 'Leave full screen' : 'Full screen';
  document.getElementById('fsRow').style.display = standalone() ? 'none' : '';
  document.getElementById('fsTouch').style.display = standalone() ? 'none' : '';
  setTimeout(resize, 100);
}
document.addEventListener('fullscreenchange', syncFullscreen);
document.addEventListener('webkitfullscreenchange', syncFullscreen);
document.getElementById('fsBtn').addEventListener('click', toggleFullscreen);
document.getElementById('fsTouch').addEventListener('click', toggleFullscreen); // a click, not a touch-down: browsers only allow full screen from a finished tap
syncFullscreen();
setupOffline({ note: (t) => note(t) });

// A phone held upright: the menu works, but driving waits until it is turned sideways.
const portraitQuery = window.matchMedia('(orientation: portrait)');
const upright = () => isTouch() && portraitQuery.matches;
function syncPortrait() {
  document.body.classList.toggle('portrait', portraitQuery.matches);
  if (upright() && !menuOpen) setMenu(true);
  else if (!upright() && menuOpen && online?.live && isTouch()) setMenu(false); // turned sideways: back to the online race
}
portraitQuery.addEventListener('change', syncPortrait);
document.body.classList.toggle('portrait', portraitQuery.matches);
resize();
// Drive on a phone: go full screen and sideways first, then start.
async function driveFromTouch(start) {
  await enterFullscreen(true);
  for (let i = 0; i < 8 && upright(); i++) await new Promise((r) => setTimeout(r, 100)); // the turn takes a moment
  if (upright()) {
    const h = document.getElementById('turnHint');
    h.classList.remove('nudge');
    void h.offsetWidth;
    h.classList.add('nudge');
    h.scrollIntoView({ block: 'nearest' });
    return;
  }
  start();
}
const touch = createTouch({
  keys,
  start: () => audio.start(),
  buzz: () => {
    if (pads.buzzOn) navigator.vibrate?.(8);
  },
  press(code) {
    if (code === 'Escape') setMenu(!menuOpen);
    else {
      window.dispatchEvent(new KeyboardEvent('keydown', { code }));
      keys.delete(code);
    }
  },
});

// Photo mode: the game stops, you look round the car with the mouse, and Enter saves a picture.
const photo = {
  on: false,
  view: { angle: 2.5, dist: 7, height: 1.6 },
  set(on) {
    photo.on = on;
    document.body.classList.toggle('replay', on); // hides the dials and map
    window.__game.orbit = on ? photo.view : null;
    audio.setPaused(on);
    if (on) note('Photo mode — drag to look round, scroll to zoom, Enter saves, F goes back');
    else camReady = false;
  },
  save() {
    draw();
    renderer.domElement.toBlob((blob) => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `ridgeline-run-${Date.now()}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      note('Picture saved to your downloads');
    });
  },
};
canvas.addEventListener('pointermove', (e) => {
  if (!photo.on || !e.buttons) return;
  photo.view.angle -= e.movementX * 0.006;
  photo.view.height = Math.max(0.25, Math.min(6, photo.view.height + e.movementY * 0.02));
});
canvas.addEventListener(
  'wheel',
  (e) => {
    if (photo.on) {
      e.preventDefault();
      photo.view.dist = Math.max(3, Math.min(25, photo.view.dist + e.deltaY * 0.01));
    }
  },
  { passive: false },
);

const input = {
  throttle: 0,
  brake: 0,
  steer: 0,
  handbrake: false,
  shiftUp: false,
  shiftDown: false,
  hold: false,
  boost: false,
};
let shiftQueue = 0; // a gear change asked for since the last physics step: +1 up, -1 down
const pads = createPads({
  key(code) {
    window.dispatchEvent(new KeyboardEvent('keydown', { code }));
    keys.delete(code);
  },
  menuRoot: () => (resultsOpen ? el('results') : menuOpen ? el('menu') : null),
  onFound(text) {
    note(text);
    syncPads();
  },
  // pulled out or flat battery in the middle of a drive: wait in the menu
  onLost(inUse) {
    syncPads();
    if (inUse && started && !online.live && !menuOpen && !resultsOpen && !replay.playing && !photo.on) setMenu(true);
    note('Controller disconnected');
  },
  onWizard(w) {
    el('wheelSetup').classList.toggle('show', !!w);
    if (w) {
      el('wheelStep').textContent = `Step ${w.n} of ${w.of}`;
      el('wheelText').textContent = w.text;
      el('wheelExtra').textContent = w.extra;
      el('wheelSkip').style.display = w.canSkip ? '' : 'none';
    } else syncPads();
  },
});
function syncPads() {
  el('padStatus').textContent = pads.status();
  for (const b of document.querySelectorAll('#feelRow button'))
    b.classList.toggle('on', Number(b.dataset.v) === pads.feel);
  for (const b of document.querySelectorAll('#buzzRow button'))
    b.classList.toggle('on', (b.dataset.v === '1') === pads.buzzOn);
  el('wheelForget').style.display = pads.binding ? '' : 'none';
}
el('padBox').addEventListener('toggle', syncPads);
el('wheelBtn').addEventListener('click', () => pads.startWizard());
el('wheelForget').addEventListener('click', () => {
  pads.forget();
  syncPads();
});
el('wheelSkip').addEventListener('click', () => pads.skip());
el('wheelCancel').addEventListener('click', () => pads.stopWizard());
for (const b of document.querySelectorAll('#feelRow button'))
  b.addEventListener('click', () => {
    pads.feel = Number(b.dataset.v);
    syncPads();
  });
for (const b of document.querySelectorAll('#buzzRow button'))
  b.addEventListener('click', () => {
    pads.buzzOn = b.dataset.v === '1';
    if (pads.buzzOn) pads.buzz(0.4, 0.7);
    syncPads();
  });
// ---------- driving help and the way a phone steers ----------
const HELP_KEY = 'ridgeline-run.help',
  VOICE_KEY = 'ridgeline-run.voice',
  STEER_KEY = 'ridgeline-run.steering',
  TAUGHT_KEY = 'ridgeline-run.taught';
let helpLevel = savedInt(HELP_KEY, 0, 2, 1), // 0 none, 1 the line and the signs, 2 also a little braking and steering
  coVoice = savedInt(VOICE_KEY, 0, 1, 0);
const tilt = createTilt(),
  coDriver = createCoDriver();
let steering = 'slide';
function syncHelp() {
  for (const [row, v] of [
    ['assistRow', String(helpLevel)],
    ['voiceRow', String(coVoice)],
    ['steerRow', steering],
    ['musicRow', String(audio.music)],
  ])
    for (const b of el(row).children) b.classList.toggle('on', b.dataset.v === v);
}
async function setSteering(v) {
  if (v === 'tilt' && !(await tilt.start())) {
    note('This phone does not let the game feel it tilt');
    v = steering === 'tilt' ? 'slide' : steering;
  }
  if (v !== 'tilt') tilt.stop();
  steering = v;
  touch.kind = v;
  localStorage.setItem(STEER_KEY, v);
  syncHelp();
}
function setHelp(v) {
  helpLevel = v;
  localStorage.setItem(HELP_KEY, String(v));
  syncHelp();
}
el('assistRow').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b) setHelp(Number(b.dataset.v));
});
el('voiceRow').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  coVoice = Number(b.dataset.v);
  localStorage.setItem(VOICE_KEY, b.dataset.v);
  if (coVoice) coDriver.say('Sharp left');
  syncHelp();
});
el('musicRow').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  audio.start();
  audio.music = Number(b.dataset.v);
  syncHelp();
});
el('steerRow').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b) setSteering(b.dataset.v);
});
const driveLine = createDriveLine(scene, track, world.info.curv, world.line),
  bends = bendsOf(world.info.curv, track.spacing).filter((b) => !track.off(b.apex)),
  safeHere = new Float32Array(1);
const lesson = createLesson({
  car,
  isTouch: () => isTouch(),
  show(s) {
    el('lesson').classList.toggle('show', !!s);
    el('lesson').classList.toggle('good', !!s?.good);
    for (const b of document.querySelectorAll('#touch .hint')) b.classList.remove('hint');
    if (!s) return;
    el('lessonStep').textContent = `Lesson ${s.n + 1} of ${s.of}`;
    el('lessonText').textContent = s.text;
    if (s.mark) for (const b of document.querySelectorAll(`#touch ${s.mark}`)) b.classList.add('hint');
    if (s.good) audio.beep(880, 0.25);
  },
  finish() {
    note('You are ready to race!');
    later = { t: 2.2, fn: endLesson };
  },
});
// ---------- film moments: the grid, the podium, slow motion ----------
let folk = null; // the people, once they have loaded
const cinema = createCinema({ scene, track, info: world.info, camera, car, race });
window.addEventListener('pointerdown', () => {
  if (cinema.on) cinema.skip();
});
function caption(title, text) {
  el('filmTitle').textContent = title;
  el('filmText').textContent = text;
  el('filmSkip').textContent = isTouch() ? 'Tap to skip' : 'Any key to skip';
}
let seenGrid = ''; // the same race again: straight to the lights
let filmedRace = 0; // online: the last race that was given its film, or was too late for one
function showGrid(live) {
  const what = [route, mode, ruleNow(), battle.on].join();
  if (!live && what === seenGrid) return;
  seenGrid = what;
  const long = live ? Math.min(4.2, -online.time() - 3) : 4.2;
  if (long < 2) return;
  caption(ROUTES[route].name, `${race.rivals.length + 1} cars on the grid`);
  cinema.grid({
    long,
    live,
    end: () => {
      camReady = false;
      seenGrid = what;
    },
  });
}
// After a race: the first three, then the results.
function showPodium() {
  const R = race.results;
  if (!R || race.rule === 'hunt' || race.state !== 'finished') return showResults(true);
  const top = R.slice(0, 3),
    mine = R.find((r) => r.you);
  caption(
    mine.place === 1 ? 'You win!' : mine.place <= 3 ? `You are ${nth(mine.place)}!` : `${top[0].name} wins`,
    top.map((r, k) => `${k + 1}  ${r.you ? 'You' : r.name}`).join('     '),
  );
  audio.shot('cheer', 0.9);
  audio.update({ rpm: 0, throttle: 0, speed: 0, slip: 0, offRoad: false, crowd: 1 });
  cinema.podium({
    i: CLIMB ? car.state.idx : Math.round(10 / track.spacing),
    people: folk,
    mine: mine.place <= 3,
    dark: !!lookDark,
    end: () => {
      camReady = false;
      if (race.state === 'finished') showResults(true);
    },
  });
}
// Slow motion: big crashes close by, and a finish with somebody alongside. Only when you race the computer.
const slow = { t: 0, rest: 0 };
function slowDown(seconds, force = false) {
  if (online.live || duel.on || lesson.on || menuOpen || (slow.rest > 0 && !force)) return;
  slow.t = seconds;
  slow.rest = 18;
}
function pacedTime(dt) {
  slow.rest -= dt;
  if (race.state === 'racing' && !race.rule && slow.rest <= 0 && race.laps && race.lap >= race.laps) {
    const left = (track.N - car.state.idx) * track.spacing;
    if (left > 4 && left < 30 && car.state.speed > 15) {
      const close = race.rivals.some((r) => {
        const gap = (((r.u - car.state.idx + track.N * 1.5) % track.N) - track.N / 2) * track.spacing;
        return !r.done && !r.out && Math.abs(gap) < 9;
      });
      if (close) slowDown(1.6);
    }
  }
  if (slow.t <= 0) return dt;
  slow.t -= dt;
  return dt * (slow.t > 0.35 ? 0.3 : 0.3 + 0.7 * (1 - Math.max(0, slow.t) / 0.35));
}
// The music follows the race.
let raceTune = 0;
function setMood() {
  if (police.active || race.rule === 'hunt' || chase.on) audio.setMood('chase', police.state === 'busted' ? 0.2 : 0.8);
  else if (race.state === 'racing' || race.state === 'countdown') {
    const last = !!race.laps && !race.rule && race.lap >= race.laps && race.laps > 1,
      far = race.laps ? (race.lap - 1 + car.state.idx / track.N) / race.laps : 0.5;
    audio.setMood(
      RACE_TUNES[raceTune % RACE_TUNES.length],
      race.state === 'countdown' ? 0.05 : last ? 1 : Math.min(0.95, 0.35 + 0.6 * Math.max(0, far)),
    );
  } else audio.setMood('cruise', Math.min(0.6, Math.abs(car.state.speed) / 70));
}
let lessonNext = false; // the next start is the lesson
function startLesson() {
  localStorage.setItem(TAUGHT_KEY, '1');
  el('hello').classList.remove('show');
  if (localStorage.getItem(HELP_KEY) === null) setHelp(2);
  const go = () => {
    lessonNext = true;
    startSession();
  };
  if (isTouch()) driveFromTouch(go);
  else go();
}
function endLesson() {
  lesson.stop();
  dirty = true;
  setMenu(true);
}
el('helloLearn').addEventListener('click', startLesson);
el('lessonAgain').addEventListener('click', startLesson);
el('lessonSkip').addEventListener('click', endLesson);
el('helloSkip').addEventListener('click', () => {
  localStorage.setItem(TAUGHT_KEY, '1');
  el('hello').classList.remove('show');
});
// what the driver gets to see and feel of all this, once a frame
function driverHelp(inp) {
  const cs = car.state,
    drives =
      !menuOpen &&
      !resultsOpen &&
      !replay.playing &&
      !photo.on &&
      !duel.on &&
      !ending &&
      !cinema.on &&
      !watch.n &&
      !(online.live && race.mine.done) &&
      !(race.state === 'finished');
  if (!drives) {
    driveLine.hide();
    coDriver.hide();
    return inp;
  }
  const grip = car.spec.handling.grip * car.mods.grip,
    i = cs.idx,
    along = cs.vx * world.info.fx[i] + cs.vz * world.info.fz[i],
    right = Math.abs(cs.speed) < 3 || along > 0; // not while going the wrong way round
  if ((helpLevel > 0 && !lesson.on) || lesson.line) {
    if (right) driveLine.update(i, Math.max(0, cs.speed), grip * 0.85);
    else driveLine.hide();
    coDriver.show(right ? nextCall(bends, track.N, track.spacing, i, cs.speed, grip * 0.8) : null, coVoice);
  } else {
    driveLine.hide();
    coDriver.hide();
  }
  if (helpLevel < 2 || !right || cs.offRoad || cs.air > 0.05 || race.count > 0) return inp;
  safeSpeeds(world.info.curv, track.spacing, i, 1, grip * 0.85, 7, safeHere);
  // aim along the road at the side of it you are on, a little in from the edge
  const j = (i + Math.round((6 + cs.speed * 0.4) / track.spacing)) % track.N,
    dx = world.info.fx[j],
    dz = world.info.fz[j],
    here = (cs.x - track.px[i]) * -world.info.fz[i] + (cs.z - track.pz[i]) * world.info.fx[i],
    lat = Math.max(-2.6, Math.min(2.6, here)),
    tx = track.px[j] - dz * lat - cs.x,
    tz = track.pz[j] + dx * lat - cs.z;
  let a = Math.atan2(tx, tz) - cs.yaw;
  a -= Math.round(a / (2 * Math.PI)) * 2 * Math.PI;
  return helped(inp, { speed: cs.speed, safe: safeHere[0], aim: Math.max(-1, Math.min(1, -a * 4)) });
}
const GEARBOX_KEY = 'ridgeline-run.manual';
function setGearbox(manual) {
  car.manual = manual;
  localStorage.setItem(GEARBOX_KEY, manual ? '1' : '0');
  document.body.classList.toggle('manual', manual);
  note(manual ? 'Manual gears: E up, Q down' : 'Automatic gears');
}
function readInput() {
  const k = (a, b) => (keys.has(a) || keys.has(b) ? 1 : 0);
  if (duel.on) {
    // two players: the arrow keys are player 2's
    input.throttle = k('KeyW');
    input.brake = k('KeyS');
    input.steer = k('KeyD') - k('KeyA');
    input2.throttle = k('ArrowUp');
    input2.brake = k('ArrowDown');
    input2.steer = k('ArrowRight') - k('ArrowLeft');
    input2.handbrake = keys.has('Period');
    input2.boost = keys.has('Slash');
    if (!menuOpen && !resultsOpen) pads.readSecond(input2, duel.usePower);
  } else {
    input.throttle = k('KeyW', 'ArrowUp');
    input.brake = k('KeyS', 'ArrowDown');
    input.steer = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft') || touch.steer || tilt.steer;
  }
  input.handbrake = keys.has('Space');
  input.boost = keys.has('KeyX');
  // a controller or steering wheel, if there is one
  const where = menuOpen || resultsOpen ? 'menu' : replay.playing || photo.on ? 'other' : 'drive';
  const g = pads.read(input, where);
  if (g) {
    if (g > 0 && battle.on && !car.manual) battle.use();
    else shiftQueue = g;
  } // with an automatic, the gear-up paddle is free for this
  if (where === 'drive') {
    const cs = car.state,
      v = Math.min(1, Math.abs(cs.speed) / 12);
    pads.buzz(
      Math.min(1, (cs.kerb * 0.75 + cs.slip * 0.45) * v + cs.spin * 0.4 + (cs.limiter ? 0.12 : 0)),
      Math.min(1, (cs.offRoad ? 0.35 * v : 0) + cs.kerb * 0.25 * v + shake * 0.9),
    );
  }
  return input;
}

// ---------- lap timer ----------
const bestKey = () => `ridgeline-run.best.v3.r${route}.car${car.index}`; // one best lap per car and route
const lap = { running: false, time: 0, best: Number(localStorage.getItem(bestKey())) || 0, lastIdx: car.state.idx };

function updateLap(dt) {
  const i = car.state.idx,
    N = track.N;
  if (CLIMB) {
    climbLap(i, dt);
    return;
  }
  // crossing the start line forwards = index wraps from the end of the loop to the start
  if (lap.lastIdx > N * 0.9 && i < N * 0.1 && car.state.speed > 0) {
    if (lap.running && dailyOn && mode === 2 && cond) {
      if (dailyLap(lap.time)) ghost.save();
    } else if (lap.running) {
      if (!lap.best || lap.time < lap.best) {
        lap.best = lap.time;
        localStorage.setItem(bestKey(), String(lap.best));
        ghost.save(); // this lap becomes the ghost to beat
        note(`New best lap ${fmt(lap.best)}`);
      } else {
        note(`Lap ${fmt(lap.time)}`);
      }
      chLap(lap.time);
    }
    lap.running = true;
    lap.time = 0;
    ghost.begin();
  } else if (lap.lastIdx < N * 0.1 && i > N * 0.9) {
    lap.running = false; // went backwards over the line
  }
  lap.lastIdx = i;
  if (lap.running) {
    lap.time += dt;
    ghost.record();
  }
}

// A hill climb is timed from the start line at the bottom to the line near the top. Out of a race,
// the car is taken back down to the bottom a few seconds after the top.
let climbBack = 0;
function climbLap(i, dt) {
  const N = track.N,
    S = CLIMB.start,
    last = lap.lastIdx;
  if (last < S && i >= S && i - S < 300 && car.state.speed > 0) {
    lap.running = true;
    lap.time = 0;
    ghost.begin();
  } else if (last >= S && i < S && S - i < 300) lap.running = false; // back down over the start line
  if (last > N * 0.9 && i < N * 0.1 && car.state.speed > 0 && lap.running) {
    lap.running = false;
    if (dailyOn && mode === 2 && cond) {
      if (dailyLap(lap.time)) ghost.save();
    } else if (!lap.best || lap.time < lap.best) {
      lap.best = lap.time;
      localStorage.setItem(bestKey(), String(lap.best));
      ghost.save();
      note(`New best climb ${fmt(lap.best)}`);
    } else note(`Climb ${fmt(lap.time)} — best ${fmt(lap.best)}`);
    if (!(dailyOn && mode === 2 && cond)) chLap(lap.time);
    if (mode >= 2 && !duel.on && !online.live) climbBack = 4;
  }
  if (climbBack > 0 && (climbBack -= dt) <= 0) {
    car.placeOnRoad(HOME);
    i = car.state.idx;
    note('Back to the bottom');
  }
  lap.lastIdx = i;
  if (lap.running) {
    lap.time += dt;
    ghost.record();
  }
}

// ---------- challenge from a friend ----------
function chOn() {
  return challenge && challenge.route === route && mode === 2 && !dailyOn && !twoOn && !careerOn && !online?.live
    ? challenge
    : null;
}
function chLap(t) {
  const c = chOn();
  if (!c) return;
  const d = t - c.time;
  if (d < 0) {
    localStorage.setItem('ridgeline-run.chbeat', String(c.time));
    note(`You beat ${c.name} by ${(-d).toFixed(2)} s! Send your time back from the menu`);
  } else note(`${c.name} is still ${d.toFixed(2)} s ahead — ${fmt(t)} against ${fmt(c.time)}`);
}
async function chSend() {
  const data = ghost.mine();
  if (!lap.best || !data) {
    note('Drive a full timed lap first, then send it');
    return;
  }
  let name = (localStorage.getItem('ridgeline-run.name') || '').trim();
  if (!name) {
    name = (prompt('Your name, so your friend knows who sent it', '') || '')
      .replace(/[^\p{L}\p{N} ._-]/gu, '')
      .trim()
      .slice(0, 16);
    if (name) localStorage.setItem('ridgeline-run.name', name);
  }
  const code = await packChallenge({ route, car: car.index, name: name || 'A friend', time: lap.best, data });
  const url = `${location.origin}${location.pathname}#ch=${code}`;
  const text = `Beat my ${fmt(lap.best)} on ${ROUTES[route].name} in Ridgeline Run`;
  window.__chLink = url;
  showChallenge(url, text);
  if (navigator.share && matchMedia('(pointer: coarse)').matches) return; // phones: the Share… button opens the phone's own list
  try {
    await navigator.clipboard.writeText(`${text}: ${url}`);
    note('Challenge link copied — paste it to a friend, or let them scan the code');
  } catch {
    /* the box still shows Copy link */
  }
}
const showChallenge = createChallengeCard((text) => note(text));
function chDrop() {
  challenge = null;
  localStorage.removeItem(CH_KEY);
  ghost.load();
  syncMenu();
  note('Challenge stopped — racing your own ghost again');
}

// ---------- ghost: a see-through copy of the car replaying your best lap ----------
const ghost = createGhost({ scene, car, race, police, lap, route, friend: () => chOn() });

// ---------- garage ----------
function chooseCar(index) {
  index = ((index % CARS.length) + CARS.length) % CARS.length;
  if (!profile.cars[index]) {
    // locked: buy it if you can afford it
    const price = CAR_PRICE[index];
    if (profile.credits < price) {
      note(`${CARS[index].name} costs ${price} credits — you have ${profile.credits}`);
      return;
    }
    profile.credits -= price;
    profile.cars[index] = true;
    saveProfile();
    note(`${CARS[index].name} bought`);
  }
  if (online?.live) return;
  const spec = car.setCar(index);
  localStorage.setItem(CAR_KEY, String(car.index));
  lap.running = false; // a lap must be driven in one car
  lap.best = Number(localStorage.getItem(bestKey())) || 0;
  ghost.load();
  if (mode < 2) dirty = true; // rivals are chosen around your car
  syncMenu();
  note(`${spec.name} — ${spec.blurb}, top speed ${Math.round(spec.handling.vmax * 3.6)} km/h`);
}

// ---------- HUD ----------
const hud = { lap: el('lapTime'), best: el('bestTime'), note: el('note'), dist: el('dist'), delta: el('delta') };
let noteTimer = 0;
function note(text) {
  hud.note.textContent = text;
  hud.note.classList.add('show');
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => hud.note.classList.remove('show'), 2200);
}
// ---------- minimap ----------
const updateMap = createMinimap({ track, car, race, traffic, police, officers: () => officers });

// ---------- rev counter and speed dial ----------
const dial = el('dial').getContext('2d');
function drawDial() {
  const s = car.state,
    g = dial,
    S = 380,
    c = S / 2,
    r = 160;
  const A0 = Math.PI * 0.75,
    SWEEP = Math.PI * 1.5,
    RED = 0.86;
  const rev = Math.min(1, Math.max(0, (s.rpm - 900) / 6300));
  g.clearRect(0, 0, S, S);
  g.lineCap = 'butt';
  g.lineWidth = 14;
  g.strokeStyle = 'rgba(255,255,255,0.14)';
  g.beginPath();
  g.arc(c, c, r, A0, A0 + SWEEP * RED);
  g.stroke();
  g.strokeStyle = 'rgba(255,70,50,0.45)';
  g.beginPath();
  g.arc(c, c, r, A0 + SWEEP * RED, A0 + SWEEP);
  g.stroke();
  g.strokeStyle = rev > RED ? '#ff4632' : '#ffb347';
  g.beginPath();
  g.arc(c, c, r, A0, A0 + SWEEP * rev);
  g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.55)';
  g.lineWidth = 3;
  for (let k = 0; k <= 7; k++) {
    // one tick per 1000 rpm
    const a = A0 + SWEEP * (k / 7);
    g.beginPath();
    g.moveTo(c + Math.cos(a) * (r - 24), c + Math.sin(a) * (r - 24));
    g.lineTo(c + Math.cos(a) * (r - 12), c + Math.sin(a) * (r - 12));
    g.stroke();
  }
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '700 104px ui-sans-serif, system-ui, sans-serif';
  g.fillText(String(Math.round(Math.abs(s.speed) * 3.6)), c, c - 8);
  g.font = '500 22px ui-sans-serif, system-ui, sans-serif';
  g.fillStyle = 'rgba(255,255,255,0.7)';
  g.fillText('KM/H', c, c + 58);
  g.fillText(car.spec.name, c, c - 92);
  g.font = '700 40px ui-sans-serif, system-ui, sans-serif';
  g.fillStyle = '#fff';
  g.fillText(s.gear < 0 ? 'R' : s.gear === 0 ? 'N' : String(s.gear), c, c + 118);
  touch.nitro(car.nitro);
  // nitro bottle: a blue bar that empties as you use it
  g.fillStyle = 'rgba(255,255,255,0.16)';
  g.fillRect(c - 46, c + 138, 92, 7);
  g.fillStyle = s.boost ? '#bfe6ff' : '#3aa0ff';
  g.fillRect(c - 46, c + 138, 92 * car.nitro, 7);
}

let ghostDelta = null;
function updateHud() {
  const s = car.state;
  updateMap();
  hud.dist.textContent = `${(lap.running ? (climbed(s.idx) * track.spacing) / 1000 : 0).toFixed(1)} / ${ROUTE_KM.toFixed(1)} km`;
  drawDial();
  hud.delta.textContent = ghostDelta === null ? '' : `${ghostDelta < 0 ? '−' : '+'}${Math.abs(ghostDelta).toFixed(2)}`;
  hud.delta.className = ghostDelta === null ? '' : ghostDelta < 0 ? 'ahead' : 'behind';
  hud.lap.textContent = lap.running ? fmt(lap.time) : '--:--.--';
  hud.best.textContent = fmt(lap.best);
  const health = Math.round((1 - car.damage) * 100);
  el('damage').textContent = `Car ${health}%`;
  // a badly knocked car has a cracked windscreen, seen from the bonnet and driver's views
  el('crack').style.opacity =
    cameraMode !== 0 && !menuOpen && !replay.playing ? Math.min(1, Math.max(0, (car.damage - 0.3) * 2.5)) : 0;
  const T = car.tyres,
    life = Math.round((1 - T.wear) * 100),
    hot = T.temp > 108,
    cold = T.temp < 55;
  el('tyreInfo').textContent =
    T.flat > 0.1 ? 'Tyres burst' : `Tyres ${life}% · ${Math.round(T.temp)}°${hot ? ' hot' : cold ? ' cold' : ''}`;
  el('tyreInfo').style.color =
    life < 18 || T.flat > 0.1 ? '#ff7a5c' : hot ? '#ffb07a' : cold ? '#9fd0ff' : life < 40 ? '#ffd27a' : '';
  const fuel = Math.ceil(car.fuel * 100);
  el('fuelInfo').textContent = fuel > 0 ? `Fuel ${fuel}%` : 'Out of fuel';
  el('fuelInfo').style.color = fuel < 10 ? '#ff7a5c' : fuel < 25 ? '#ffd27a' : '';
  el('fuelInfo').style.display = T.rate ? '' : 'none';
  el('damage').style.color = health < 40 ? '#ff7a5c' : health < 75 ? '#ffd27a' : '';
  document.body.classList.toggle('race', race.active);
  document.body.classList.toggle('chase', police.active);
  if (police.active) {
    el('chaseTop').textContent =
      police.state === 'busted'
        ? 'Busted'
        : police.state === 'escaped'
          ? 'Clear'
          : police.escape > 0.02
            ? 'Losing them…'
            : `Pursuit ${'★'.repeat(police.level)}${'☆'.repeat(police.levels - police.level)}`;
    el('chaseInfo').textContent =
      `Level ${police.level} · ${police.cars.length} cars · Bounty ${police.bounty} · ${fmt(police.time)}`;
    el('bustBar').style.width = `${Math.round(police.bust * 100)}%`;
    el('escBar').style.width = `${Math.round(police.escape * 100)}%`;
    el('bustRow').style.opacity = police.bust > 0.02 ? 1 : 0.35;
    el('escRow').style.opacity = police.escape > 0.02 ? 1 : 0.35;
  }
  if (race.active) {
    const p = race.position;
    el('posText').textContent = `${p}${['st', 'nd', 'rd'][p - 1] || 'th'}`;
    const friends = online.live ? online.room?.race?.kind : null; // which kind of race with friends
    el('posOf').textContent = `of ${race.rule && race.state === 'racing' ? race.left : race.total}`;
    if (friends === 'cruise' || friends === 'trial') el('posText').textContent = el('posOf').textContent = '';
    el('raceLap').textContent =
      chase.on && online.live
        ? chaseLine()
        : friends === 'cruise'
          ? `Driving together · ${race.total} cars`
          : friends === 'trial'
            ? `Time trial · best ${race.mine.best ? fmt(race.mine.best) : '–'} · lap ${race.lap} / ${race.laps} · ${fmt(race.time)}`
            : race.rule === 'hunt'
              ? huntLine()
              : race.rule === 'last'
                ? `${'♥'.repeat(battle.lives)}${'♡'.repeat(Math.max(0, LIVES - battle.lives))} · ${race.left} car${race.left === 1 ? '' : 's'} left`
                : race.rule
                  ? race.state === 'finished'
                    ? 'Knockout over'
                    : `Last place out in ${Math.ceil(race.next)} s`
                  : CLIMB
                    ? `Hill climb · ${race.mine.done ? 'at the top' : `${(((CLIMB.samples - climbed(car.state.idx)) * track.spacing) / 1000).toFixed(1)} km to go`} · ${fmt(race.time)}`
                    : `Lap ${race.lap} / ${race.laps} · ${fmt(race.time)}`;
  }
  const c = race.count,
    countEl = el('count');
  el('onWait').style.display = online.waiting && !menuOpen ? '' : 'none';
  if (c > 0) {
    countEl.textContent = String(c);
    countEl.classList.add('show');
    goShown = 0;
  } else if (race.state === 'racing' && goShown < 1) {
    countEl.textContent = 'GO';
    countEl.classList.add('show');
    goShown += 1 / 60;
  } else countEl.classList.remove('show');
}
let goShown = 1;
// One word of warning each time something runs low. warned: which ones have been given.
let warned = 0;
function warnLow() {
  if (!car.tyres.rate) return;
  const say = (bit, on, text) => {
    if (on && !(warned & bit)) {
      warned |= bit;
      note(text);
      audio.beep(520, 0.25);
    } else if (!on) warned &= ~bit;
  };
  say(1, car.fuel < 0.14, 'Low fuel — stop in the yellow PIT box');
  say(2, car.fuel <= 0, 'Out of fuel — crawl to the pits');
  say(4, car.tyres.wear > 0.78, 'Tyres nearly worn out — stop in the yellow PIT box');
}

// ---------- camera ----------
const camPos = new THREE.Vector3();
const camLook = new THREE.Vector3();
const wantPos = new THREE.Vector3();
const wantLook = new THREE.Vector3();
let camReady = false;
function updateCamera(dt) {
  placeCamera(dt);
  duel.placeCamera(dt);
  police.clearView(camera.position);
}
function placeCamera(dt) {
  const s = car.view; // the smoothed position that is actually drawn
  const fx = Math.sin(s.yaw),
    fz = Math.cos(s.yaw);
  if (ending && !ending.away && !menuOpen) {
    // busted: the camera pulls out and circles the stopped car
    ending.t += dt;
    // round behind to the driver's side, where the officers come
    if (ending.t > 2.2) el('bustFx').classList.add('late');
    const a = s.yaw + 3.5 - ending.t * 0.27,
      r = 9.5 - Math.min(2.6, ending.t * 0.5);
    camera.position.set(s.x + Math.sin(a) * r, s.y + 2.9 - Math.min(0.9, ending.t * 0.15), s.z + Math.cos(a) * r);
    camera.lookAt(s.x, s.y + 0.7, s.z);
    camera.fov = 48;
    camera.updateProjectionMatrix();
    camReady = false;
    return;
  }
  if (menuOpen && !window.__game?.orbit) {
    // slow turn round the car while the menu is up
    showAngle += dt * 0.22;
    const a = s.yaw + 2.4 + showAngle;
    camera.position.set(s.x + Math.sin(a) * 8.4, s.y + 1.55, s.z + Math.cos(a) * 8.4);
    // on a wide screen, look a little to one side so the car sits to the right of the menu
    const shift = camera.aspect > 1.15 ? 2.6 : 0;
    camera.lookAt(s.x - Math.cos(a) * shift, s.y + 0.55, s.z + Math.sin(a) * shift);
    camera.fov = 38;
    camera.updateProjectionMatrix();
    camReady = false;
    return;
  }
  const orbit = window.__game?.orbit; // debug: { angle, dist, height } looks at the car from any side
  if (orbit) {
    const a = s.yaw + orbit.angle;
    camera.position.set(s.x + Math.sin(a) * orbit.dist, s.y + orbit.height, s.z + Math.cos(a) * orbit.dist);
    camera.lookAt(s.x, s.y + 0.6, s.z);
    camera.fov = 40;
    camera.updateProjectionMatrix();
    return;
  }
  const speed = Math.abs(car.state.speed);
  if (cameraMode === 0) {
    // Chase camera. Only the direction it looks from is smoothed; the distance is fixed,
    // so the car stays the same size on screen however fast it goes.
    let d = s.yaw - camYaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    camYaw += d * (camReady ? 1 - Math.exp(-5.5 * dt) : 1);
    const cx = Math.sin(camYaw),
      cz = Math.cos(camYaw);
    const back = 6.3 - Math.min(0.9, speed * 0.016); // creeps a touch closer as the view widens
    wantPos.set(s.x - cx * back, s.y + 2.35, s.z - cz * back);
    wantLook.set(s.x + fx * 4, s.y + 1.0, s.z + fz * 4);
    camPos.x = wantPos.x;
    camPos.z = wantPos.z;
    camPos.y += (wantPos.y - camPos.y) * (camReady ? 1 - Math.exp(-8 * dt) : 1); // soften bumps only
    camLook.lerp(wantLook, camReady ? 1 - Math.exp(-14 * dt) : 1);
  } else if (cameraMode === 2 && car.spec.seat) {
    camYaw = s.yaw;
    const [sx, sy, sz] = car.spec.seat; // driver's eye point inside the cabin
    camPos.set(s.x + fx * sz + fz * sx, s.y + sy + s.bodyHeave, s.z + fz * sz - fx * sx);
    camLook.set(camPos.x + fx * 20, camPos.y - 1.5 + Math.sin(s.pitch - s.bodyPitch) * 20, camPos.z + fz * 20);
  } else {
    camYaw = s.yaw;
    const cab = car.spec.cabin[0]; // sits on the bonnet just ahead of the windscreen
    camPos.set(s.x + fx * (cab[0] + 0.3), s.y + cab[3] + 0.24 + s.bodyHeave, s.z + fz * (cab[0] + 0.3));
    camLook.set(s.x + fx * 22, s.y + cab[3] - 0.1 + Math.sin(s.pitch - s.bodyPitch) * 22, s.z + fz * 22);
  }
  camReady = true;
  const near = cameraMode === 2 ? 0.14 : 0.3; // your own arms are close to your eyes
  if (camera.near !== near) {
    camera.near = near;
    camera.updateProjectionMatrix();
  }
  const floor = track.groundHeight(camPos.x, camPos.z) + 0.9;
  if (camPos.y < floor) camPos.y = floor;
  camera.position.copy(camPos);
  // a little shake at high speed and a jolt on impact
  shake = Math.max(shake * Math.exp(-7 * dt), 0);
  const jitter = shake * 0.12; // only a knock shakes the view; a steady picture at speed
  camera.position.x += (Math.random() - 0.5) * jitter;
  camera.position.y += (Math.random() - 0.5) * jitter;
  camera.lookAt(camLook);
  boostFov += ((car.state.boost ? 7 : 0) - boostFov) * (1 - Math.exp(-5 * dt));
  camera.fov = 60 + Math.min(9, speed * 0.14) + boostFov;
  camera.updateProjectionMatrix();
}
let shake = 0,
  boostFov = 0;
let camYaw = 0;
let showAngle = 0;

// ---------- settings: time of day, weather and graphics quality ----------
let time = savedInt('ridgeline-run.time', 0, 3, 0); // 0 day, 1 evening, 2 night
let weather = savedInt('ridgeline-run.weather', 0, 5, 0); // 0 clear, 1 rain, 2 fog, 3 changeable, 4 snow, 5 monsoon
let look = { time: 0, weather: 0 }; // what is on screen now (a championship round can differ from your settings)
// weather 4: snow
// t: 0 day .. 2 night (3 = starts by day and gets dark as you drive). w: 0 clear, 1 rain, 2 fog,
// 3 = changeable. rain and wetRoad (0..1) are only passed while the weather is changing.
const lerp = (a, b, f) => a + (b - a) * f;
// Car setup, chosen in the menu. Tyres: 0 road, 1 sport (best in the dry, poor in the wet), 2 wet-weather.
const TYRE_DRY = [1, 1.06, 0.94],
  TYRE_WET = [1, 1.45, 0.4],
  TYRE_SNOW = [1, 1.3, 0.5];
const SETUP_KEY = 'ridgeline-run.setup';
const setup = { tyres: 0, gearing: 1, springs: 1, balance: 1 };
{
  // only whole numbers 0-2 are taken from what was saved
  const saved = savedJson(SETUP_KEY) || {};
  for (const k of Object.keys(setup))
    if (Number.isInteger(saved[k]) && saved[k] >= 0 && saved[k] <= 2) setup[k] = saved[k];
}
function setSetup(part) {
  Object.assign(setup, part);
  localStorage.setItem(SETUP_KEY, JSON.stringify(setup));
  car.setSetup(setup);
  applyLook(
    look.t ?? time,
    look.monsoon ? 5 : look.snow ? 4 : look.weather === 2 ? 2 : 0,
    look.rain ?? 0,
    look.wetRoad ?? 0,
    look.dryLine ?? 0,
  );
  syncMenu();
}
function applyLook(t, w, rain = w === 1 || w === 5 ? 1 : 0, wetRoad = rain, dryLine = 0) {
  if (t === 3) t = 0;
  if (w === 3) w = 0;
  const monsoon = w === 5 ? 1 : 0; // a downpour: twice the rain, mist close in, the road under water
  if (monsoon) w = 1;
  const L = lightAt(t),
    night = L.dark;
  const snow = w === 4 ? 1 : 0;
  look = { time: Math.round(t), weather: rain > 0.35 ? 1 : w === 2 ? 2 : 0, t, rain, wetRoad, snow, dryLine, monsoon };
  world.setLook(t, w, rain, wetRoad, snow, dryLine, monsoon);
  festNight = Math.min(1, Math.max(0, (t - 0.3) * 2.5));
  festival?.setNight(festNight);
  renderer.toneMappingExposure = L.exposure;
  const dark = t > 0.45 || rain > 0.3 || w === 2 || snow > 0;
  if (dark !== lookDark) {
    lookDark = dark;
    car.headlights = dark;
  }
  car.beamPower = L.beam;
  car.envLevel = L.car * (rain > 0.3 || w === 2 || snow ? 0.7 : 1);
  car.tyres.kind = setup.tyres;
  car.wetRoad = wetRoad;
  car.mods.wetLoss = (0.22 + 0.08 * monsoon) * wetRoad * TYRE_WET[setup.tyres];
  car.mods.grip = TYRE_DRY[setup.tyres] * (1 - car.mods.wetLoss) * (1 - 0.3 * snow * TYRE_SNOW[setup.tyres]); // a wet or snowy road has less grip
  car.waterAt = wetRoad > 0.12 ? world.puddleAt : null;
  car.lineDry = dryLine;
  car.lineLat = world.line;
  const others = (1 - 0.2 * wetRoad * (1 - dryLine * 0.8)) * (1 - 0.28 * snow);
  race.setGrip(others);
  police.setGrip(others);
  rainOn.value = rain;
  wetShine.value = wetRoad * lerp(0.35, 1, night);
  race.setLights(dark, car.envLevel);
  traffic.setLights(dark, car.envLevel);
  police.setLights(dark, car.envLevel);
  rainFx.set(rain * (1 + monsoon), lerp(1, 0.35, night));
  snowFx.set(snow > 0, lerp(0.95, 0.3, night));
}
let lookDark = null;
// Weather and daylight that change while you drive.
let cond = null,
  skyRnd = Math.random; // an online race: its own conditions, and weather that changes alike for everyone
const sky = { clock: 0, rain: 0, wet: 0, line: 0, raining: false, next: 0, sent: 0 };
function resetSky() {
  sky.clock = 0;
  sky.rain = 0;
  sky.wet = 0;
  sky.line = 0;
  storm.reset();
  sky.raining = false;
  sky.next = 30 + skyRnd() * 45;
  sky.sent = -1;
}
function updateSky(dt) {
  const R = mode === 1 ? null : cond || { time, weather }; // championship rounds have fixed conditions
  if (!R || (R.time !== 3 && R.weather !== 3)) return;
  if (cond) dt = Math.max(0, online.time() - sky.clock); // online the weather follows the shared race clock, also after a pause
  sky.clock += dt;
  let rainNow = R.weather === 1 ? 1 : 0,
    wet = rainNow;
  if (R.weather === 3) {
    if (sky.clock > sky.next) {
      sky.raining = !sky.raining;
      sky.next = sky.clock + (sky.raining ? 50 + skyRnd() * 60 : 45 + skyRnd() * 60);
      note(sky.raining ? 'Rain is coming' : 'The rain is easing');
    }
    sky.rain = Math.max(0, Math.min(1, sky.rain + (sky.raining ? dt / 16 : -dt / 12)));
    sky.wet = Math.max(0, Math.min(1, sky.wet + (sky.rain > 0.3 ? (dt / 14) * sky.rain : -dt / 55))); // the road dries slowly
    sky.line = Math.max(0, Math.min(1, sky.line + (sky.rain < 0.2 && sky.wet > 0 ? dt / 24 : -dt / 5))); // the racing line dries first
    rainNow = sky.rain;
    wet = sky.wet;
  }
  const t = R.time === 3 ? Math.min(2, sky.clock / 110) : R.time; // dark after about three and a half minutes
  if (sky.clock - sky.sent < 0.2) return; // five updates a second is plenty
  sky.sent = sky.clock;
  applyLook(
    t,
    R.weather === 2 || R.weather === 4 || R.weather === 5 ? R.weather : 0,
    R.weather === 5 ? 1 : rainNow,
    R.weather === 5 ? 1 : wet,
    R.weather === 3 ? sky.line : 0,
  );
}
// A championship round sets its own time and weather while it is being driven.
const roundFixed = () => !!cond || (mode === 1 && started && !dirty && race.state !== 'off');
function setTime(t, quiet) {
  time = t;
  localStorage.setItem('ridgeline-run.time', String(t));
  if (roundFixed()) {
    syncMenu();
    note('This round sets its own time of day');
    return;
  }
  applyLook(time, weather);
  syncMenu();
  if (!quiet) note(['Daytime', 'Evening — headlights on', 'Night — headlights on'][t]);
}
function setWeather(w) {
  weather = w;
  localStorage.setItem('ridgeline-run.weather', String(w));
  if (!roundFixed()) applyLook(time, weather);
  if (mode < 2) dirty = true; // rivals drive to the conditions
  syncMenu();
}
const setEvening = (on, quiet) => setTime(on ? 1 : 0, quiet);
let quality = savedInt('ridgeline-run.quality', 0, 3, window.matchMedia('(pointer: coarse)').matches ? 1 : 2); // phones start on Medium
// Keeping the picture smooth. Every second of driving the frames that came late are counted; when there
// are too many, the picture is drawn a little less sharply, then with less detail, until it keeps up.
// It is sharpened again if there turns out to be time to spare, and what suited this computer is remembered.
const PACE_KEY = 'ridgeline-run.pace';
const SHARP = [1, 1.25, 1.5, 2]; // the sharpest each graphics setting goes
const STEPS = [1, 0.88, 0.77, 0.67, 0.58]; // then one step with less detail, then one without shadows
const LAST = STEPS.length + 1;
const pace = {
  level: 0,
  best: 0,
  frames: 0,
  late: 0,
  quick: 0,
  calm: 0,
  settle: 30,
  gaps: [],
  refresh: 1 / 60,
  halve: false,
  odd: false,
};
function applyPace() {
  const q = quality,
    sharp = Math.min(window.devicePixelRatio, SHARP[q]) * STEPS[Math.min(pace.level, STEPS.length - 1)];
  renderer.setPixelRatio(sharp);
  world.setDetail(pace.level >= STEPS.length ? Math.max(0, q - 1) : q);
  world.sun.castShadow = q > 0 && pace.level < LAST;
  pace.settle = 30; // changing it costs a moment, which must not be counted
  pace.frames = pace.late = pace.quick = 0;
  resize();
}
function keepUp(dt) {
  if (dt > 0.09 || document.hidden) {
    pace.settle = 20;
    return;
  } // a one-off pause, not a slow computer
  if (pace.settle > 0) {
    pace.settle--;
    return;
  }
  pace.frames++;
  if (dt > 0.0225) pace.late++;
  if (!pace.halve) {
    if (dt < pace.refresh * 1.4) pace.quick++;
    pace.gaps.push(dt);
    if (pace.gaps.length >= 90) {
      pace.gaps.sort((a, b) => a - b);
      pace.refresh = Math.max(1 / 240, Math.min(1 / 50, pace.gaps[12]));
      pace.gaps.length = 0;
    }
  }
  if (pace.frames < 60) return;
  const { late, quick, frames } = pace;
  pace.frames = pace.late = pace.quick = 0;
  // A fast screen (100 Hz and up) the game only sometimes keeps up with looks jerky: an even 60 looks better.
  if (!pace.halve && pace.refresh < 0.0105 && quick < frames * 0.9) {
    if (++pace.uneven >= 3) {
      pace.halve = true;
      pace.settle = 20;
      return;
    }
  } else pace.uneven = 0;
  if (late > frames * 0.1) {
    pace.calm = 0;
    if (pace.level < LAST) {
      pace.level++;
      pace.best = Math.max(pace.best, pace.tried ? pace.level : 0);
      pace.tried = false;
      applyPace();
      savePace();
    }
  } else if (late <= 1) {
    if (++pace.calm >= 25 && pace.level > pace.best) {
      pace.calm = 0;
      pace.level--;
      pace.tried = true;
      applyPace();
      savePace();
    }
  } else pace.calm = 0;
}
pace.uneven = 0;
pace.tried = false;
function savePace() {
  localStorage.setItem(PACE_KEY, JSON.stringify({ q: quality, level: pace.level }));
}

function setQuality(q) {
  quality = q;
  localStorage.setItem('ridgeline-run.quality', String(q));
  const size = q >= 2 ? 2048 : 1024;
  if (world.sun.shadow.mapSize.x !== size) {
    world.sun.shadow.mapSize.set(size, size);
    world.sun.shadow.map?.dispose();
    world.sun.shadow.map = null;
  }
  const kept = savedJson(PACE_KEY);
  pace.level = kept?.q === q && Number.isInteger(kept.level) ? Math.min(LAST, Math.max(0, kept.level)) : 0;
  pace.best = 0;
  pace.calm = 0;
  pace.tried = false;
  savePace();
  if (q === 3 && !post) {
    try {
      post = createPost(renderer, scene, camera);
      post.setSize(window.innerWidth, window.innerHeight, renderer.getPixelRatio());
    } catch (e) {
      console.warn('No picture effects on this device', e);
      post = null;
    }
  }
  applyPace();
  syncMenu();
}

// ---------- your progress: credits, and the cars and routes you own ----------
const profile = loadProfile();
const career = createCareer(profile, () => saveProfile());
function saveProfile() {
  storeProfile(profile);
}
if (!profile.cars[car.index]) {
  car.setCar(0);
  localStorage.setItem(CAR_KEY, '0');
  lap.best = Number(localStorage.getItem(bestKey())) || 0;
}

// ---------- championship: four rounds, points for each finishing place ----------
let champ = loadChampionship();
const saveChamp = () => saveChampionship(champ);
const champTable = () => Object.entries(champ.points).sort((a, b) => b[1] - a[1]);

// ---------- menu and pause ----------
let menuOpen = true;
let started = false;
let dirty = false; // an event setting changed, so the next press starts afresh
let mode = savedInt('ridgeline-run.mode2', 0, 5, 0); // 0 race, 1 championship, 2 time trial, 3 free drive, 4 police chase, 5 online
let battleOn = localStorage.getItem('ridgeline-run.battle') === '1'; // a race in which you may attack the others
const RULES = { 8: 'knockout', 9: 'last', 10: 'hunt' },
  RULE_V = { knockout: 8, last: 9, hunt: 10 };
let rule = RULES[localStorage.getItem('ridgeline-run.rule')] ?? null; // a race that ends car by car
let rivalCount = [3, 5, 7].includes(savedInt('ridgeline-run.rivals', 3, 7, 3))
  ? savedInt('ridgeline-run.rivals', 3, 7, 3)
  : 3;
let careerOn = localStorage.getItem('ridgeline-run.career') === '1'; // the next event of the career
let raceLaps = savedInt('ridgeline-run.laps', 1, 8, 1);
let level = savedInt('ridgeline-run.level', 0, 2, 1); // 0 easy, 1 normal, 2 hard
// the event as it will be driven: your own choices, or what the career asks for
const ruleNow = () => (CLIMB ? null : careerOn ? (career.event.rule ?? null) : mode === 0 ? rule : null),
  rivalsNow = () => (careerOn ? (career.event.rivals ?? 3) : mode === 0 ? rivalCount : 3);
const fights = () => (ruleNow() === 'hunt' ? false : ruleNow() ? true : careerOn ? !!career.event.battle : battleOn),
  rivalLevel = () => (careerOn ? (career.event.level ?? 1) : level);
// ---------- two players on one screen ----------
// See gameplay/duel.js.
let twoOn = localStorage.getItem('ridgeline-run.two') === '1';
let p2Car = savedInt('ridgeline-run.p2car', 0, CARS.length - 1, 1);
let friendKind = kindOf(localStorage.getItem('ridgeline-run.kind')).id; // the kind of race with friends: online, or two on this screen
const input2 = { throttle: 0, brake: 0, steer: 0, handbrake: false, boost: false };
const ownedCar = (i) => !!profile.cars[i];
function nextP2(step = 1) {
  for (let k = 1; k <= CARS.length; k++) {
    const i = (p2Car + k * step + CARS.length * 4) % CARS.length;
    if (ownedCar(i)) {
      p2Car = i;
      break;
    }
  }
  localStorage.setItem('ridgeline-run.p2car', String(p2Car));
  syncMenu();
}
const duel = createDuel({
  scene,
  track,
  envMap: world.envMap,
  colliders: world.colliders,
  car,
  camera,
  renderer,
  race,
  hill: CLIMB,
  home: HOME,
  battle: () => battle,
  pads,
  fmt,
  note,
  flag: showFlag,
  beep: (hz, t) => audio.beep(hz, t),
  thump: (v) => audio.impact(v),
  lightBar,
  flash: flashBars,
  after,
  resize,
  results({ title, about, rows, again: next }) {
    resultsOpen = true;
    document.body.classList.add('results');
    audio.setPaused(true);
    el('results').classList.add('show');
    keys.clear();
    el('resReplay').style.display = 'none';
    el('resTitle').textContent = title;
    el('resSub').textContent = `${ROUTES[route].name} · ${about}`;
    el('resTable').innerHTML = rows
      .map(
        (r) =>
          `<tr><td>${r.place}</td><td>${r.name} <small style="opacity:.6">${r.car}</small></td><td>${r.a}</td><td><small>${r.b}</small></td></tr>`,
      )
      .join('');
    el('resAgain').textContent = next;
  },
});
el('p2Car').addEventListener('click', () => {
  audio.start();
  nextP2();
});
// ---------- the daily challenge ----------
// Everyone gets the same route, car, time and weather on the same day, picked from the date. Any route and car
// can be driven that day, upgrades are left out so it is fair, and your best lap of the day is kept.
const DAILY_KEY = 'ridgeline-run.daily.v1';
let dailyOn = localStorage.getItem('ridgeline-run.daily') === '1';
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
function dailyFor(day) {
  let h = 2166136261;
  for (const ch of day) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const rnd = makeRng(h >>> 0),
    pick = (n) => Math.floor(rnd() * n);
  const r = pick(ROUTES.length),
    theme = ROUTES[r].theme;
  const skies =
    theme === 'desert' ? [0, 0, 2] : theme === 'snow' ? [0, 4, 4, 2] : theme === 'city' ? [0, 1, 1] : [0, 0, 1, 2, 3];
  return {
    day,
    route: r,
    car: pick(CARS.length),
    time: pick(3),
    weather: skies[pick(skies.length)],
    paint: 1 + pick(PAINTS.length - 1),
  };
}
function dailyBook() {
  try {
    const b = JSON.parse(localStorage.getItem(DAILY_KEY));
    if (b && typeof b.days === 'object') return b;
  } catch {}
  return { days: {} };
}
function dailyStreak(b) {
  let n = 0;
  const d = new Date();
  for (;;) {
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (!(b.days[k] > 0)) break;
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}
function dailyLap(t) {
  const b = dailyBook(),
    k = today(),
    old = b.days[k] || 0;
  if (old && t >= old) {
    note(`Lap ${fmt(t)} — today's best is ${fmt(old)}`);
    return false;
  }
  b.days[k] = +t.toFixed(3);
  const keep = Object.keys(b.days).sort().slice(-60);
  b.days = Object.fromEntries(keep.map((d) => [d, b.days[d]]));
  localStorage.setItem(DAILY_KEY, JSON.stringify(b));
  const pay = old ? 100 : 500 + Math.min(6, dailyStreak(b) - 1) * 100; // more for every day in a row
  profile.credits += pay;
  saveProfile();
  note(
    old
      ? `New best today ${fmt(t)} · +${pay} credits`
      : `Today's lap set: ${fmt(t)} · +${pay} credits${dailyStreak(b) > 1 ? ` · ${dailyStreak(b)} days in a row` : ''}`,
  );
  lap.best = t;
  return true;
}
function dailyText() {
  const D = dailyFor(today()),
    b = dailyBook(),
    best = b.days[D.day],
    s = dailyStreak(b);
  return `${ROUTES[D.route].name} in the ${CARS[D.car].name}, ${['day', 'evening', 'night'][D.time]}, ${['clear', 'rain', 'fog', 'changeable', 'snow', 'monsoon'][D.weather]}. Set your best lap of the day with no upgrades. ${best ? `Your best today: ${fmt(best)}.` : 'No lap yet today.'}${s > 1 ? ` ${s} days in a row.` : ''} A new one comes at midnight.`;
}
function aimCareer() {
  if (careerOn) mode = career.event.chase ? 4 : 0;
}
aimCareer();
const upRow = el('upRow');
for (const u of UPGRADES) {
  const b = document.createElement('button');
  b.dataset.id = u.id;
  upRow.append(b);
}
upRow.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  audio.start();
  note(career.buy(car.spec.name, b.dataset.id));
  tuneCar();
  syncMenu();
});
function tuneCar() {
  Object.assign(
    car.tune,
    online.live ? { engine: 1, tyres: 1, brakes: 1, nitro: 1, armour: 1 } : career.tune(car.spec.name),
  );
}
const carRow = el('carRow');
CARS.forEach((spec, i) => {
  const b = document.createElement('button');
  b.dataset.v = String(i);
  carRow.append(b);
});
const KERALA = ['kovalam', 'city', 'ponmudi', 'kochi', 'munnar', 'varkala', 'alappuzha'];
const routeGroup = (r) => (!r.real ? 'classic' : KERALA.includes(r.real) ? 'kerala' : 'india');
const routeRow = el('routeRow');
ROUTES.forEach((r, i) => {
  const b = document.createElement('button');
  b.dataset.v = String(i);
  b.dataset.part = routeGroup(r);
  routeRow.append(b);
});
const menu = createMenu();
const wire = (rowId, fn) =>
  el(rowId).addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) {
      audio.start();
      fn(Number(b.dataset.v));
    }
  });
wire('carRow', (v) => chooseCar(v));
const paintRow = el('paintRow');
PAINTS.forEach((p, i) => {
  const b = document.createElement('button');
  b.dataset.v = String(i);
  b.title = p.name;
  b.innerHTML = i
    ? `<i style="display:block;width:100%;height:16px;border-radius:4px;background:${p.css}"></i>`
    : 'Original';
  paintRow.append(b);
});
wire('paintRow', (v) => {
  if (online.live) return;
  car.setPaint(v);
  localStorage.setItem('ridgeline-run.paint', String(v));
  syncMenu();
});
// stripes, number, wheels and nitro flame
let looks = null;
try {
  looks = JSON.parse(localStorage.getItem('ridgeline-run.looks'));
} catch {
  /* none yet */
}
looks = cleanLooks(looks);
const swatch = (name, css) =>
  css ? `<i style="display:block;width:100%;height:14px;border-radius:4px;background:${css}"></i>` : name;
for (const [id, list] of [
  ['stripeRow', STRIPES.map((n) => [n])],
  ['tintRow', TINTS],
  ['rimRow', RIMS],
  ['flameRow', FLAMES],
  ['stickRow', STICKERS.map((n) => [n])],
])
  list.forEach(([name, css], i) => {
    const b = document.createElement('button');
    b.dataset.v = String(i);
    b.title = name;
    b.setAttribute('aria-label', name);
    b.innerHTML = swatch(name, css);
    el(id).append(b);
  });
function setLooks(i, v) {
  if (online.live) return;
  looks = cleanLooks(looks.map((o, k) => (k === i ? v : o)));
  localStorage.setItem('ridgeline-run.looks', JSON.stringify(looks));
  car.setLooks(looks);
  syncMenu();
}
wire('stripeRow', (v) => setLooks(0, v));
wire('tintRow', (v) => setLooks(1, v));
wire('rimRow', (v) => setLooks(3, v));
wire('flameRow', (v) => setLooks(4, v));
wire('stickRow', (v) => setLooks(5, v));
el('numBox').addEventListener('change', () => {
  const n = Math.max(0, Math.min(99, Math.round(Number(el('numBox').value)) || 0));
  setLooks(2, n);
});
// the menus in Malayalam, Tamil or Hindi
const lang = createLang(['menu', 'results', 'chBox', 'laps'].map((id) => document.getElementById(id)));
LANGS.forEach(([code, name], i) => {
  const b = document.createElement('button');
  b.dataset.v = String(i);
  b.textContent = name;
  b.lang = code;
  el('langRow').append(b);
});
const markLang = () => {
  for (const b of el('langRow').children) b.classList.toggle('on', LANGS[Number(b.dataset.v)][0] === lang.lang);
};
wire('langRow', (v) => {
  lang.set(LANGS[v][0]);
  markLang();
  syncMenu();
});
markLang();
wire('timeRow', (v) => setTime(v, true));
wire('gearboxRow', (v) => {
  setGearbox(!!v);
  syncMenu();
});
wire('tyreRow', (v) => setSetup({ tyres: v }));
wire('gearingRow', (v) => setSetup({ gearing: v }));
wire('springRow', (v) => setSetup({ springs: v }));
wire('balanceRow', (v) => setSetup({ balance: v }));
wire('weatherRow', (v) => setWeather(v));
wire('festRow', (v) => setFestival(v));
wire('qualityRow', (v) => setQuality(v));
wire('modeRow', (v) => {
  if (v !== 5 && online.room) {
    note('Leave the online room first');
    return;
  }
  if (online.live) return;
  careerOn = v === 7;
  localStorage.setItem('ridgeline-run.career', careerOn ? '1' : '0');
  dailyOn = v === 11;
  localStorage.setItem('ridgeline-run.daily', dailyOn ? '1' : '');
  twoOn = v === 12;
  localStorage.setItem('ridgeline-run.two', twoOn ? '1' : '');
  if (dailyOn || twoOn) v = 2;
  if (careerOn) {
    aimCareer();
    dirty = true;
    syncMenu();
    return;
  }
  rule = RULES[v] ?? null;
  localStorage.setItem('ridgeline-run.rule', rule ? String(v) : '');
  battleOn = v === 6;
  localStorage.setItem('ridgeline-run.battle', battleOn ? '1' : '0');
  if (battleOn || rule) v = 0;
  mode = v;
  localStorage.setItem('ridgeline-run.mode2', String(v));
  dirty = true;
  ghost.load();
  syncMenu();
});
// ----- races with friends: the same kinds online and for two on one screen -----
for (const k of KINDS) {
  const b = document.createElement('button');
  b.dataset.v = k.id;
  b.textContent = k.name;
  el('kindRow').append(b);
}
el('kindRow').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || b.disabled) return;
  audio.start();
  friendKind = b.dataset.v;
  localStorage.setItem('ridgeline-run.kind', friendKind);
  if (mode !== 5) dirty = true;
  syncMenu();
  online.draw();
});
wire('lapsRow', (v) => {
  raceLaps = v;
  localStorage.setItem('ridgeline-run.laps', String(v));
  dirty = true;
  syncMenu();
});
wire('rivalRow', (v) => {
  rivalCount = v;
  localStorage.setItem('ridgeline-run.rivals', String(v));
  dirty = true;
  syncMenu();
});
wire('levelRow', (v) => {
  level = v;
  localStorage.setItem('ridgeline-run.level', String(v));
  dirty = true;
  syncMenu();
});
wire('routeRow', (v) => {
  if (online.live) return;
  if (!profile.routes[v]) {
    if (profile.credits < ROUTE_PRICE[v]) {
      note(`${ROUTES[v].name} costs ${ROUTE_PRICE[v]} credits — you have ${profile.credits}`);
      return;
    }
    profile.credits -= ROUTE_PRICE[v];
    profile.routes[v] = true;
    saveProfile();
  }
  if (v !== route) changeRoute(v);
});
function changeRoute(v, autoStart) {
  if (online.room && online.net.host) online.net.setSettings({ ...online.room.settings, route: v }); // the others follow
  localStorage.setItem(ROUTE_KEY, String(v));
  if (autoStart) localStorage.setItem('ridgeline-run.autostart', '1');
  el('menuSub').textContent = 'Loading the route…';
  setTimeout(() => location.reload(), online.room ? 250 : 0); // the whole landscape is built around the road, so a new route starts afresh
}
// The big button: start a new event, or carry on with the one in progress.
function go() {
  if (mode === 5) {
    if (online.live) setMenu(false);
    else online.press();
    return;
  }
  if (!started || dirty) startSession();
  else setMenu(false);
}
el('go').addEventListener('click', () => {
  audio.start();
  if (isTouch()) driveFromTouch(go);
  else go();
});
el('go2').addEventListener('click', () => {
  audio.start();
  if (isTouch()) driveFromTouch(startSession);
  else startSession();
});
el('onGo').addEventListener('click', () => {
  audio.start();
  if (online.live && isTouch()) driveFromTouch(go);
  else go();
});
function again() {
  if (mode === 5) toRoom();
  else startSession();
}
el('resAgain').addEventListener('click', again);
el('resMenu').addEventListener('click', () => {
  if (mode === 5) {
    toRoom();
    return;
  }
  showResults(false);
  dirty = true;
  setMenu(true);
});
el('resReplay').addEventListener('click', () => replay.play());

// Puts everything on the start line for a fresh race, championship round, time trial or free drive.
// on: an online race, as the room describes it
function startSession(on = null) {
  const learn = lessonNext && !on;
  cinema.stop();
  lessonNext = false;
  lesson.stop();
  if (learn) {
    openRoad();
    return;
  }
  if (mode === 5 && !on) {
    go();
    return;
  }
  if (photo.on) photo.set(false);
  if (replay.playing) replay.stop();
  showResults(false);
  cond = on ? { time: on.time, weather: on.weather } : null;
  skyRnd = on ? makeRng(on.seed) : Math.random;
  keys.clear();
  if (on) {
    ownPaint ??= car.paint;
    car.paint = on.paint;
    car.setCar(on.car);
  } else if (!(dailyOn && mode === 2)) {
    const own = savedInt(CAR_KEY, 0, CARS.length - 1, 0);
    if (car.index !== own || ownPaint !== null) {
      car.paint = ownPaint ?? car.paint;
      ownPaint = null;
      car.setCar(own);
    }
  }
  replay.clear();
  lap.running = false;
  lap.time = 0;
  car.nitro = 1;
  car.damage = 0;
  car.dirt = 0;
  car.repairBody();
  wreck.reset();
  crew.reset(car);
  car.fuel = 1;
  car.freshTyres(mode === 2 ? 78 : 48);
  warned = 0;
  car.tyres.rate = mode === 2 || mode === 4 ? 0 : 1; // time trials and chases are run on the same tyres and tank throughout
  // repaired and washed before every start
  let L = { time, weather },
    laps = raceLaps;
  if (dailyOn && mode === 2 && !on && !careerOn) {
    const D = dailyFor(today());
    if (D.route !== route) {
      changeRoute(D.route, true);
      return;
    }
    ownPaint ??= car.paint;
    car.paint = D.paint;
    car.setCar(D.car);
    L = cond = { time: D.time, weather: D.weather };
    lap.best = dailyBook().days[D.day] || 0;
  }
  if (careerOn && !on) {
    const E = career.event;
    aimCareer();
    if (E.route !== route) {
      changeRoute(E.route, true);
      return;
    }
    L = cond = { time: E.time, weather: E.weather };
    laps = E.laps ?? 1;
  }
  if (mode === 1) {
    if (!champ || champ.round >= ROUNDS.length) champ = { round: 0, points: {} };
    const R = ROUNDS[champ.round];
    saveChamp();
    if (R.route !== route) {
      changeRoute(R.route, true);
      return;
    }
    L = R;
    laps = R.laps;
  }
  if (twoOn && mode === 2 && !careerOn && !on) {
    const sky = duel.sky(friendKind);
    if (sky) L = cond = sky; // a round of a championship
  }
  if (on) {
    L = on;
    laps = on.laps;
  }
  dirty = false;
  style.reset();
  tuneCar();
  if (dailyOn && mode === 2) Object.assign(car.tune, { engine: 1, tyres: 1, brakes: 1, nitro: 1, armour: 1 });
  worst = 0;
  won = [];
  careerSaid = '';
  resetSky();
  applyLook(L.time, L.weather);
  pace.halve = false;
  pace.uneven = 0;
  pace.settle = 30; // each event gets a fresh chance at the screen's full speed
  loadTraffic(world.envMap).then((t) => world.roadside.userData.park(t)); // in case they did not arrive the first time
  if (!(twoOn && mode === 2 && !careerOn && !on)) duel.stop();
  patrolBar(false);
  battle.stop();
  traffic.stop();
  police.stop();
  chaseOver = false;
  chaseRun++;
  audio.siren(0);
  later = null;
  officers.reset();
  ending = null;
  heli.stop();
  audio.chopper(0);
  el('bustFx').className = '';
  document.body.classList.remove('ending');
  flagKind = '';
  flagHold = 0;
  el('flag').className = 'hud'; // no flag left over from the last run
  if (on) {
    const slot = race.startOnline({
      laps,
      cars: on.cars,
      myN: on.myN,
      time: online.time,
      from: online.where(track.N),
      teams: !!on.teams && !on.chase,
      chase: on.chase ? on.cars[on.cars.length - 1].n : 0,
      rule: kindOf(on.kind).rule ?? null,
      next: () => online.room?.race?.next ?? 0,
      ghosts: on.kind === 'trial',
      endless: !kindOf(on.kind).laps,
    });
    car.placeOnRoad(slot.index, slot.side);
    if (on.battle) {
      battle.start(1);
      battle.lives = online.where(track.N)?.lives;
    }
    chaseStart(on);
    botsBegin(online.room.race);
  } else if (mode < 2) {
    const slot = race.start({
      laps,
      level: rivalLevel(),
      playerCar: car.index,
      count: rivalsNow(),
      rule: ruleNow(),
      boss: careerOn ? (career.event.boss ?? null) : null,
    });
    patrolBar(ruleNow() === 'hunt');
    car.placeOnRoad(slot.index, slot.side);
    if (mode === 0 && fights()) battle.start(rivalLevel());
  } else {
    race.stop();
    car.placeOnRoad(HOME);
    if (twoOn && mode === 2 && !careerOn)
      duel.start({ id: friendKind, laps: raceLaps, carIndex: ownedCar(p2Car) ? p2Car : 0 });
    if (CLIMB && mode >= 3) note('On the hill climb it is just you and the mountain road');
    else if (mode === 3) traffic.start(12, track.N - 14);
    if (mode === 4 && !CLIMB)
      police.start(track.N - 14, car.spec.handling.vmax).then((ok) => {
        if (ok === false && mode === 4 && !police.active)
          note('The patrol cars could not be loaded — free drive instead');
      });
    if (mode === 4 && !CLIMB) traffic.start(7, track.N - 14);
  }
  lap.lastIdx = car.state.idx;
  slow.t = 0;
  raceTune++;
  setMenu(!!on && upright());
  if (race.state === 'countdown' && !menuOpen && !duel.on && !on) showGrid(false);
  if (careerOn && !on)
    note(
      career.event.story
        ? `${career.event.name}: ${career.event.story}`
        : `Career: ${career.event.name}. ${career.event.chase ? 'Get away from the police' : career.event.place === 1 ? 'Win it' : `Finish ${nth(career.event.place)} or better`}`,
    );
  else if (mode === 1) note(`Round ${champ.round + 1} of ${ROUNDS.length}: ${ROUNDS[champ.round].name}`);
  if (mode === 3) note('Free drive — watch for traffic');
  if (mode === 4 && !careerOn) note('Police behind you — lose them!');
}
// The lesson's empty road: your own car, a clear day, nobody else about.
function openRoad() {
  if (photo.on) photo.set(false);
  if (replay.playing) replay.stop();
  showResults(false);
  keys.clear();
  replay.clear();
  race.stop();
  duel.stop();
  battle.stop();
  traffic.stop();
  police.stop();
  heli.stop();
  patrolBar(false);
  ending = later = null;
  lap.running = false;
  lap.time = 0;
  car.nitro = car.fuel = 1;
  car.damage = car.dirt = 0;
  car.repairBody();
  wreck.reset();
  crew.reset(car);
  car.freshTyres(48);
  tuneCar();
  cond = { time: 0, weather: 0 };
  resetSky();
  applyLook(0, 0);
  car.placeOnRoad(HOME);
  lap.lastIdx = car.state.idx;
  setMenu(false);
  lesson.start();
}
const nth = (p) => `${p}${['st', 'nd', 'rd'][p - 1] || 'th'}`;
let resultsOpen = false;
// ---------- online races ----------
const ORD = ['Day', 'Evening', 'Night', 'Dusk falls'],
  WEA = ['Clear', 'Rain', 'Fog', 'Changeable', 'Snow', 'Monsoon'];
const HILLS = ROUTES.map((q, i) => (q.real === 'ponmudi' ? i : -1)).filter((i) => i >= 0); // routes that go to the top once, without laps
const online = createOnline({
  route,
  limits: {
    routes: ROUTES.length,
    cars: CARS.length,
    paints: PAINTS.length,
    minLap: track.length / 95,
    samples: track.N,
    hills: HILLS,
  },
  names: {
    routes: ROUTES.map((q) => q.name),
    cars: CARS.map((q) => q.name),
    paints: PAINTS,
    times: ORD,
    weathers: WEA,
  },
  look: () => ({ car: savedInt(CAR_KEY, 0, CARS.length - 1, 0), paint: ownPaint ?? car.paint, looks }),
  settings: () => ({ route, time, weather, laps: raceLaps, kind: friendKind }),
  begin(R, myN) {
    mode = 5;
    careerOn = false;
    const mine = R.cars.find((c) => c.n === myN);
    onlinePaid = false;
    startSession({ ...R, myN, car: mine.car, paint: mine.paint });
    note(
      `${kindOf(R.kind).name}${R.round ? `, round ${R.round} of ${CUP.length}` : ''}: ${ROUTES[route].name}${kindOf(R.kind).laps ? `, ${R.laps} lap${R.laps > 1 ? 's' : ''}` : ''}, ${R.cars.length} drivers`,
    );
    toldOut = new Set(Object.keys(R.ko).map(Number)); // back after a reload: old news
  },
  botResult: (n) => bots.result(n),
  stop: () => offRoad(),
  sync: (R, n) => {
    race.sync(R, n);
    if (R.at && filmedRace !== R.id) {
      // everybody is here and the start time is known
      filmedRace = R.id;
      if (race.state === 'countdown' && !menuOpen) showGrid(true);
    }
    if (R.final && watch.n) watchCar(null);
    if (R.final && R.kind === 'cruise') {
      note('The drive is over');
      setTimeout(() => {
        if (online.live) toRoom();
      }, 0);
      return;
    }
    // cars that have been put out
    for (const c of R.cars) {
      if (R.ko[c.n] === undefined || toldOut.has(c.n)) continue;
      toldOut.add(c.n);
      const left = R.cars.length - R.out.length;
      if (c.n !== n) {
        note(`${c.name} is out — ${left} left`);
        audio.beep(700, 0.4);
        continue;
      }
      note(R.kind === 'last' ? 'No lives left: you are out' : 'You were last: you are out');
      audio.beep(220, 0.6);
      if (!R.final) after(2, afterMine);
    }
    if (R.final && !resultsOpen && !later)
      after(0.8, () => {
        if (online.live) showOnlineResults();
      });
  },
  place: (n, p) => race.place(n, p, online.room.race.at),
  act: (n, a) => (a[0] === BUSTED ? chaseActed(n) : battle.act(n, a)),
  say: (n, name, ch) => {
    note(`${name}: ${ch}`);
    if (online.live) race.say(n, ch);
    audio.beep(n === online.net.n ? 700 : 880, 0.06);
  },
  results: () => {
    if (resultsOpen) showOnlineResults();
  },
  refresh: () => {
    if (menuOpen) syncMenu();
  },
  touch: () => isTouch(),
  note,
  beep: (hz, t) => audio.beep(hz, t),
  changeRoute,
});
// ---------- points for driving with flair ----------
let styleT = 0;
const style = createStyle({
  onLive: (text) => {
    if (text) {
      el('style').textContent = text;
      el('style').classList.add('show');
      clearTimeout(styleT);
    } else if (!styleT) el('style').classList.remove('show');
  },
  onScore: (points, name) => {
    car.nitro = Math.min(1, car.nitro + points / 2500);
    el('style').textContent = `${name} +${points}`;
    el('style').classList.add('show');
    clearTimeout(styleT);
    styleT = setTimeout(() => {
      styleT = 0;
      el('style').classList.remove('show');
    }, 1300);
  },
});
// ---------- battle races ----------
const battle = createBattle(scene, track, world.info, {
  car,
  race: duel.arena,
  note,
  fx: (kind, loud) => audio.fx(kind, loud),
  emit: (...a) => effects.emit(...a),
  shake: (k) => {
    shake = Math.min(1.5, shake + k);
  },
  blind: (k, second) => {
    el('blind').style.opacity = String(Math.round(k * 92) / 100);
    if (duel.on || !second) el('blind2').style.opacity = String(Math.round(second * 92) / 100);
  },
  send: (a) => {
    if (online.live) online.act(a);
  },
  sendAs: (n, a) => {
    if (online.live) online.net.sendBotAct(n, [online.room.race.id, ...a]);
  },
  botHit: (n, seconds) => bots.hit(n, seconds),
  myN: () => (online.live ? online.net.n : 0),
  inside: () => cameraMode !== 0 && !menuOpen && !replay.playing,
  mark: (f) => replay.mark(f),
  changed() {
    const k = battle?.item ?? null,
      p = POWERS[k],
      on = !!battle?.on,
      guard = battle?.shield > 0,
      box = el('power');
    document.body.classList.toggle('battle', on);
    if (!on) return;
    box.className = `panel hud ${k || 'empty'}${guard ? ' guarded' : ''}`;
    el('powerName').textContent = p ? p.name : guard ? 'Shield on' : 'No power';
    el('powerTip').textContent = p ? p.tip : 'Drive through a crate';
    for (const s of document.querySelectorAll('#power svg, #useTouch svg'))
      s.innerHTML = p ? p.icon : POWERS.shield.icon.replace('/>', ' opacity=".3"/>');
    el('useTouch').classList.toggle('full', !!p);
  },
});
// ---------- computer drivers in an online room: only the host drives them ----------
const bots = createBots({ track, info: world.info, slot: race.slot });
function botsBegin(R) {
  bots.stop();
  if (!online.net.host || !R.cars.some((c) => c.bot)) return;
  bots.begin({
    cars: R.cars,
    laps: R.laps,
    level: R.bots,
    time: online.time(),
    ghosts: R.kind === 'trial',
    endless: !kindOf(R.kind).laps,
    handling: (k) => CARS[k].handling,
    pull: (k) => powertrain(CARS[k].handling),
  });
  for (const r of race.rivals) r.bot = bots.list.some((b) => b.n === r.n); // this computer decides what happens to them
}
// ten times a second, by the clock and not by the picture: the others see them drive on while the host looks away
setInterval(() => {
  const R = online.room?.race;
  if (!bots.list.length) return;
  if (!online.live || !R || R.final) {
    bots.stop();
    return;
  }
  if (!R.at) return;
  for (const n of R.out) bots.drop(n);
  const near = race.rivals.map((r) => ({ n: r.n, prog: r.prog, lat: r.lat, v: r.v }));
  if (!race.mine.done)
    near.push({ n: online.net.n, prog: race.mine.prog, lat: car.state.lat, v: Math.abs(car.state.speed) });
  const rival = (n) => race.rivals.find((r) => r.n === n);
  bots.run(online.time(), near, (n) => {
    const r = battle.on ? rival(n) : null;
    return r ? battle.guide(r) : undefined;
  });
  for (const b of [...bots.list]) {
    const r = rival(b.n);
    online.net.sendBot(b.n, bots.packet(b, R.id, online.net.now(), r ? battle.flagsOf(r) : 0));
    if (b.done && R.done[b.n] === undefined) online.net.botHome(b.n, b.done, b.best || undefined);
  }
}, 100);

// ---------- watching the others once you are home, or out ----------
const watch = { n: 0, yaw: null };
const watchable = () => {
  const on = race.rivals.filter((r) => r.mesh.visible && r.net);
  const still = on.filter((r) => !r.done);
  return still.length ? still : on;
};
const watched = () => (watch.n ? race.rivals.find((r) => r.n === watch.n) : null);
const canWatch = () => online.live && !!online.room?.race && !online.room.race.final && watchable().length > 0;
function watchCar(r) {
  watch.n = r?.n ?? 0;
  watch.yaw = null;
  document.body.classList.toggle('watching', !!r);
  if (r) el('watchName').textContent = r.name;
  else camReady = false;
}
function watchStart() {
  if (!canWatch()) return false;
  if (resultsOpen) showResults(false);
  // the leader first: that is where the race is won
  watchCar(watchable().reduce((a, b) => (b.prog > a.prog ? b : a)));
  return true;
}
function watchMove(by) {
  const all = watchable().sort((a, b) => b.prog - a.prog);
  if (!all.length) return;
  const k = all.findIndex((r) => r.n === watch.n);
  watchCar(all[(k + by + all.length) % all.length]);
}
function watchEnd() {
  watchCar(null);
  if (online.live) showOnlineResults();
}
// home or out in an online race: watch if there is anything to see, or go straight to the results
function afterMine() {
  if (online.live && !resultsOpen && !menuOpen && !watchStart()) showOnlineResults();
}
el('watchPrev').addEventListener('click', () => watchMove(-1));
el('watchNext').addEventListener('click', () => watchMove(1));
el('watchEnd').addEventListener('click', watchEnd);
el('resWatch').addEventListener('click', watchStart);
function watchCamera(dt) {
  let r = watched();
  if (!r || (r.done && watchable().some((o) => !o.done))) {
    // it has left the road, or is home while others are not: on to the next
    const next = watchable()[0];
    if (!next) {
      watchEnd();
      return;
    }
    watchCar(next);
    r = next;
  }
  const p = r.mesh.position;
  let d = r.yaw - (watch.yaw ?? r.yaw);
  d = Math.atan2(Math.sin(d), Math.cos(d));
  watch.yaw = r.yaw - d * Math.exp(-4 * dt);
  const fx = Math.sin(watch.yaw),
    fz = Math.cos(watch.yaw);
  camera.position.set(p.x - fx * 7.2, p.y + 2.7, p.z - fz * 7.2);
  camera.position.y = Math.max(camera.position.y, track.groundHeight(camera.position.x, camera.position.z) + 0.9);
  camera.lookAt(p.x + fx * 4, p.y + 1, p.z + fz * 4);
  if (camera.fov !== 60) {
    camera.fov = 60;
    camera.updateProjectionMatrix();
  }
}
const battlePay = () => (battle.on ? Math.min(500, battle.hits * 50) : 0),
  battleLine = () =>
    battle.on ? ` · ${battle.hits} hit${battle.hits === 1 ? '' : 's'} landed, ${battle.taken} taken` : '';
// ---------- online police pursuit: the last car on the grid is the police ----------
// Each runner's own screen watches the police car: stay within 9 m of it for 3 seconds (sooner when
// close or slow) and you are busted. Reach the finish, or last out the clock, and you got away.
const BUSTED = 90,
  CHASE_HOLD = 3;
const chase = { on: false, pol: 0, me: false, held: 0, T: 240, caught: false, busted: new Set(), bars: [], dist: 1e9 };
function chaseStart(on) {
  for (const b of chase.bars) b.parent?.remove(b);
  chase.bars = [];
  chase.busted = new Set();
  chase.held = 0;
  chase.caught = false;
  chase.dist = 1e9;
  chase.on = !!on?.chase && on.cars.length > 1;
  if (!chase.on) return;
  chase.pol = on.cars[on.cars.length - 1].n;
  chase.me = chase.pol === on.myN;
  chase.T = Math.round(Math.max(240, on.laps * (track.length / 95) * 1.15 + 10)); // never shorter than the fastest legal finish
  const r = race.rivals.find((o) => o.n === chase.pol);
  chase.bars.push(lightBar(chase.me ? car.mesh : r?.mesh, chase.me ? 1.38 : (r?.built.dims?.top ?? 1.3) + 0.05));
}
// red and blue lamps on the roof that flash in turn
function lightBar(mesh, top) {
  const g = new THREE.Group();
  if (!mesh) return g;
  for (const [x, col] of [
    [-0.35, '#ff2a2a'],
    [0.35, '#2a6bff'],
  ]) {
    const m = new THREE.SpriteMaterial({
      map: glowTexture(),
      color: col,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      toneMapped: false,
    });
    const s = new THREE.Sprite(m);
    s.position.set(x, top, -0.1);
    s.scale.setScalar(0.9);
    g.add(s);
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.1, 0.22),
      new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.6 }),
    );
    box.position.set(x * 0.7, top - 0.06, -0.1);
    g.add(box);
  }
  mesh.add(g);
  return g;
}
function flashBars(bars, on) {
  const k = Math.floor(performance.now() / 110) % 4;
  for (const g of bars)
    g.children.forEach((c, i) => {
      if (c.isSprite) c.visible = on && (i === 0 ? k === 0 || k === 1 : k === 2 || k === 3) && k % 2 === 0;
    });
}
function chaseFlash() {
  flashBars(chase.bars, race.state === 'racing' || race.state === 'countdown');
}
function chaseActed(n) {
  if (!chase.on || chase.busted.has(n)) return;
  chase.busted.add(n);
  const r = race.rivals.find((o) => o.n === n);
  note(chase.me ? `You busted ${r?.name ?? 'a runner'}!` : `${r?.name ?? 'A runner'} was busted`);
  if (chase.me) audio.beep(660, 0.4);
}
// one physics step of the pursuit, on this player's screen
function chaseStep(dt) {
  if (!chase.on || race.state !== 'racing') return;
  const s = car.state;
  if (chase.me) {
    const near = race.rivals
      .filter((r) => !r.stale && !chase.busted.has(r.n) && !r.done)
      .reduce((a, r) => Math.min(a, Math.hypot(r.x - s.x, r.z - s.z)), 1e9);
    chase.dist = near;
    return;
  }
  if (race.mine.done) return;
  const p = race.rivals.find((o) => o.n === chase.pol);
  const d = p && !p.stale ? Math.hypot(p.x - s.x, p.z - s.z) : 1e9;
  chase.dist = d;
  if (race.clock < 4) return; // nobody can be caught while the police car waits at the start
  if (d < 9) chase.held += dt * (d < 4.5 ? 1.5 : 1) * (Math.abs(s.speed) < 12 ? 1.6 : 1);
  else chase.held = Math.max(0, chase.held - dt * 0.6);
  if (chase.held >= CHASE_HOLD) {
    // caught: out of the race
    chase.caught = true;
    chase.busted.add(online.myN);
    race.mine.done = true;
    online.act([BUSTED]);
    audio.shot?.('crash', 0.4);
    audio.beep(300, 0.6);
    shake = 0.8;
    el('bustFx').className = 'show';
    note('Busted! The police got you');
    after(2.2, () => {
      el('bustFx').className = '';
      if (online.live) showOnlineResults();
    });
  } else if (race.clock >= chase.T) {
    // lasted out the clock: got away
    race.mine.done = true;
    race.mine.time = race.clock;
    online.finished(race.clock);
    audio.beep(990, 0.6);
    note('You got away!');
    after(1.6, () => {
      if (online.live) showOnlineResults();
    });
  }
}
function chaseLine() {
  const left = Math.max(0, chase.T - race.clock),
    t = `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`;
  if (chase.caught) return 'Busted';
  if (!chase.me && race.mine.done) return 'You got away';
  if (race.state !== 'racing')
    return chase.me ? 'Police pursuit · you are the police' : 'Police pursuit · get away from the police car';
  if (chase.me) {
    const runners = Math.max(1, (online.room?.race?.cars.length ?? 2) - 1),
      k = chase.busted.size;
    return race.clock < 4
      ? `Police · the runners get a head start… ${Math.ceil(4 - race.clock)}`
      : `Police · busted ${k} of ${runners} · ${t} left${chase.dist < 400 ? ` · nearest ${Math.round(chase.dist)} m` : ''}`;
  }
  return chase.held > 0.2
    ? `PULL AWAY! ${'▮'.repeat(Math.ceil((chase.held / CHASE_HOLD) * 6))}`
    : `Police ${chase.dist < 2000 ? `${Math.round(chase.dist)} m away` : 'out of sight'} · get away in ${t}`;
}

let toldOut = new Set(), // cars the players have been told are out
  onlinePaid = false,
  ownPaint = null; // in an online race your car can be given another colour, so no two look alike
// the race is over, or the room is: the car goes back to the start line behind the menu
function offRoad() {
  patrolBar(false);
  duel.stop();
  cond = null;
  skyRnd = Math.random;
  later = null;
  battle.stop();
  race.stop();
  bots.stop();
  watchCar(null);
  tuneCar();
  const own = savedInt(CAR_KEY, 0, CARS.length - 1, 0);
  if (car.index !== own || ownPaint !== null) {
    car.paint = ownPaint ?? car.paint;
    ownPaint = null;
    car.setCar(own);
  }
  lap.best = Number(localStorage.getItem(bestKey())) || 0;
  ghost.load();
  lap.running = false;
  car.damage = 0;
  car.repairBody();
  wreck.reset();
  car.fuel = 1;
  car.freshTyres(48);
  crew.reset(car);
  car.placeOnRoad(HOME);
  applyLook(time, weather);
  if (resultsOpen) showResults(false);
  dirty = true;
  setMenu(true);
}
function toRoom() {
  online.back();
  offRoad();
  online.draw();
}
// how it went for one car in the kinds of race that are not decided by the finishing time
function ranLine(K, e) {
  if (K.rule)
    return e.state === 0
      ? 'last one running'
      : e.state === 1
        ? 'still in'
        : e.ko === undefined
          ? 'left the race'
          : `out at ${fmt(e.ko)}`;
  if (K.id === 'trial' && e.state === 0) return `best lap ${fmt(e.best ?? e.time)}`;
  return null;
}
// the end of a championship: the points of all four rounds decide
function champion(t) {
  const best = Math.max(...t.map((e) => e.pts ?? 0)),
    top = t.filter((e) => e.pts === best);
  if (top.some((e) => e.you)) return top.length > 1 ? 'Champion, shared!' : 'Champion!';
  return `${top.map((e) => e.name).join(' and ')} ${top.length > 1 ? 'are the champions' : 'is the champion'}`;
}
function showOnlineResults() {
  const t = online.table(),
    R = online.room?.race;
  if (!R || !t.length) return;
  if (watch.n) watchCar(null);
  el('resWatch').style.display = canWatch() ? '' : 'none';
  const mine = t.find((e) => e.you),
    box = el('resTable');
  if (menuOpen) setMenu(false);
  if (!resultsOpen) {
    resultsOpen = true;
    document.body.classList.add('results');
    audio.setPaused(true);
    el('results').classList.add('show');
    keys.clear();
  }
  if (R.final && !onlinePaid) {
    onlinePaid = true;
    if (mine?.place) {
      styleBest();
      const prize =
        [1000, 700, 450, 300, 200, 150][mine.place - 1] * (kindOf(R.kind).laps ? R.laps : 1.5) +
        battlePay() +
        style.pay;
      profile.credits += prize;
      saveProfile();
      const R0 = online.room.race;
      won = career.check({
        online: true,
        kind: 'race',
        place: mine.place,
        level: 1,
        laps: kindOf(R0.kind).laps ? R0.laps : 0,
        rule: kindOf(R0.kind).rule ?? null,
        time: R0.time,
        weather: R0.weather,
        battle: battle.on,
        hits: battle.hits,
        taken: battle.taken,
        damage: worst,
        drift: style.best,
        near: style.near,
      });
      settled = ` · +${prize} credits`;
    } else settled = '';
  }
  el('resReplay').style.display = R.final && replay.seconds > 2 ? '' : 'none';
  el('resMenu').style.display = 'none';
  el('resTitle').textContent = R.chase
    ? chase.me
      ? `You busted ${chase.busted.size} of ${t.length - 1}`
      : chase.caught
        ? 'Busted!'
        : mine?.state === 0
          ? 'You got away!'
          : 'Police pursuit'
    : R.final && R.round === CUP.length && t.some((e) => e.place)
      ? champion(t)
      : !mine || !mine.place
        ? mine?.state === 1 && !R.final
          ? 'Race'
          : 'Race over'
        : mine.place === 1
          ? 'You won!'
          : `You finished ${nth(mine.place)}`;
  const K = kindOf(R.kind);
  el('resSub').textContent = R.final
    ? `${K.name}${R.round ? `, round ${R.round} of ${CUP.length}` : ''} · ${ROUTES[route].name}${K.laps ? ` · ${R.laps} lap${R.laps > 1 ? 's' : ''}` : ''}${settled}${battleLine()}`
    : K.rule
      ? 'The others are still fighting it out…'
      : 'Waiting for the others to finish…';
  box.textContent = '';
  for (const e of t) {
    // names come from other people: they are only ever put in as plain text
    const tr = document.createElement('tr');
    if (e.you) tr.className = 'you';
    const pol = R.chase && e.n === R.cars[R.cars.length - 1].n,
      how = !R.chase
        ? null
        : pol
          ? `police · ${chase.busted.size} busted`
          : e.state === 0
            ? `got away · ${fmt(e.time)}`
            : e.state === 1
              ? 'still running'
              : chase.busted.has(e.n)
                ? 'busted'
                : 'did not finish';
    for (const v of [
      R.chase ? (pol ? '🚓' : e.state === 0 ? '✓' : '–') : e.place ? String(e.place) : '–',
      e.name,
      how ?? ranLine(K, e) ?? (e.state === 0 ? fmt(e.time) : e.state === 1 ? 'still racing' : 'did not finish'),
      R.final && e.pts !== undefined ? `${e.pts} pts` : '',
    ]) {
      const td = document.createElement('td');
      td.textContent = v;
      tr.append(td);
    }
    box.append(tr);
  }
  if (R.teams) {
    // red v blue: race points for each place, added up for each side
    const P = [10, 7, 5, 3, 2, 1],
      side = [0, 0];
    for (const e of t) if (e.state === 0 && e.team !== undefined) side[e.team] += P[e.place - 1] || 0;
    const tr = document.createElement('tr'),
      td = document.createElement('td');
    td.colSpan = 4;
    td.style.paddingTop = '12px';
    td.textContent = `Red ${side[0]} – Blue ${side[1]}${R.final ? (side[0] === side[1] ? ' · a draw' : side[0] > side[1] ? ' · red team wins' : ' · blue team wins') : ''}`;
    tr.append(td);
    box.append(tr);
    for (const [i, e] of t.entries())
      if (e.team !== undefined)
        box.children[i].firstChild.style.borderLeft = `4px solid ${e.team ? '#3a6cff' : '#e03a3a'}`;
  }
  el('resAgain').textContent = 'Back to the room';
}
// Called once when you cross the line: prize money, championship points.
// the pursuit line: how long is left, who is caught, and how close the nearest racer is to giving up
function huntLine() {
  const h = race.hunted,
    near = h.reduce((a, b) => (b.d < (a?.d ?? 1e9) ? b : a), null);
  const left = Math.ceil(race.next),
    clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  return `Busted ${race.caught} · ${clock} left${near && near.held > 0.05 ? ` · ${near.name} ${'▮'.repeat(Math.round(near.held * 5))}${'▯'.repeat(5 - Math.round(near.held * 5))}` : near ? ` · nearest ${Math.round(near.d)} m` : ''}`;
}
// a light bar on your own car's roof while you are the police
let patrol = null;
function patrolBar(on) {
  if (patrol) {
    car.mesh.remove(patrol.bar);
    patrol = null;
  }
  if (!on) return;
  const box = new THREE.Box3().setFromObject(car.mesh),
    top = box.max.y - car.mesh.position.y;
  const bar = new THREE.Group(),
    lamps = [];
  bar.position.set(0, top + 0.02, (car.noseZ + car.tailZ) / 2 - 0.25);
  bar.add(new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.05, 0.26), new THREE.MeshStandardMaterial({ color: '#10141c' })));
  for (const [colour, x] of [
    ['#ff2a2a', 0.27],
    ['#2a6bff', -0.27],
  ]) {
    const mat = new THREE.MeshStandardMaterial({ color: colour, emissive: colour, emissiveIntensity: 0.3 }),
      box2 = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.11, 0.22), mat);
    box2.position.set(x, 0.08, 0);
    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTexture(),
        color: colour,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    glow.position.set(x, 0.2, 0);
    glow.scale.setScalar(2.4);
    bar.add(box2, glow);
    lamps.push({ mat, glow });
  }
  car.mesh.add(bar);
  patrol = { bar, lamps };
}
function flashPatrol() {
  if (!patrol) return;
  const t = performance.now() / 1000,
    a = Math.floor(t * 6) % 2 === 0;
  patrol.lamps.forEach((l, i) => {
    const lit = (i === 0) === a;
    l.mat.emissiveIntensity = lit ? 4 : 0.3;
    l.glow.material.opacity = lit ? 0.9 : 0;
  });
}
function settleRace() {
  shownLevel = rivalLevel(); // the career may have moved on by the time the results are shown
  const res = race.results,
    mine = res.find((r) => r.you);
  const prize =
    race.rule === 'hunt'
      ? Math.round(((mine.caught * 500 + (mine.place === 1 ? 1000 : 0)) * [0.7, 1, 1.4][rivalLevel()]) / 10) * 10
      : Math.round(
          (([1000, 600, 350, 150][mine.place - 1] || 100) *
            (race.rule ? 1.5 : race.laps) *
            (1 + (race.total - 4) * 0.08) *
            [0.7, 1, 1.4][rivalLevel()]) /
            10,
        ) * 10;
  profile.credits += prize + battlePay() + style.pay;
  let extra = (battlePay() ? ` · +${battlePay()} for hits` : '') + (style.pay ? ` · +${style.pay} for style` : '');
  if (mode === 1 && champ) {
    for (const r of res) champ.points[r.name] = (champ.points[r.name] || 0) + (r.dnf ? 0 : POINTS[r.place - 1] || 0);
    champ.round++;
    if (champ.round >= ROUNDS.length && champTable()[0][0] === 'You') {
      profile.credits += 3000;
      extra = ' · champion bonus +3000';
    }
    saveChamp();
  }
  saveProfile();
  settled = `+${prize} credits${extra}`;
  rewards({
    kind: 'race',
    place: mine.place,
    dnf: !!mine.dnf,
    level: rivalLevel(),
    laps: race.rule ? 0 : race.laps,
    rule: race.rule,
    rivals: race.total - 1,
    boss: careerOn && career.event.boss ? career.event.boss.name : null,
    ...skyNow(),
    battle: battle.on,
    hits: battle.hits,
    taken: battle.taken,
    damage: worst,
  });
}
// time and weather of the event being driven
const skyNow = () => ({ time: (cond ?? { time }).time, weather: (cond ?? { weather }).weather });
// goals reached and the career event, shown under the results
let won = [],
  careerSaid = '',
  worst = 0,
  shownLevel = 1;
function rewards(e) {
  styleBest();
  won = career.check({ drift: style.best, near: style.near, ...e });
  careerSaid = '';
  if (careerOn && !e.online) {
    const E = career.event,
      was = career.done,
      r = career.settle(e);
    careerSaid = r.passed
      ? `${E.name} passed: +${r.pay} credits${!was && career.done ? '. You have completed the career!' : ''}`
      : `Career: ${E.chase ? 'get away' : E.place === 1 ? 'win' : `finish ${nth(E.place)} or better`} to move on`;
  }
}
// the best style points ever scored on each route, kept on this device
let styleSaid = '';
function styleBest() {
  styleSaid = '';
  const pts = Math.round(style.total);
  if (pts < 100) return;
  const key = `ridgeline-run.stylebest.r${route}`,
    was = Number(localStorage.getItem(key)) || 0;
  if (pts > was) {
    localStorage.setItem(key, String(pts));
    styleSaid = was
      ? `New best style score on ${ROUTES[route].name}: ${pts} (was ${was})`
      : `Style score ${pts}: your first on ${ROUTES[route].name}`;
  } else styleSaid = `Style score ${pts} — your best on ${ROUTES[route].name} is ${was}`;
}
const rewardRows = () =>
  [careerSaid, styleSaid, ...won.map((g) => `Goal reached: ${g.text}, +${g.pay} credits`)]
    .filter(Boolean)
    .map((t) => `<tr><td colspan="3" style="text-align:left;color:#ffd27a">${t}</td></tr>`)
    .join('');
let settled = '';
// Something to do a little later in game time: it waits while the game is paused, and is
// dropped if a new run starts first.
let later = null;
function after(seconds, fn) {
  later = { t: seconds, fn };
}
function runLater(dt) {
  if (!later) return;
  later.t -= dt;
  if (later.t <= 0) {
    const fn = later.fn;
    later = null;
    fn();
  }
}
// ---------- police chase: how it ends ----------
let sunk = 0; // seconds the car has been in the water
let chaseOver = false,
  chaseRun = 0,
  spikeNote = null;
let ending = null; // the closing scene of a chase: { t, away }
const heli = createHeli(scene);
const officers = createOfficers(scene, track, world.info);
officers.loaded.then(() => {
  if (warmed && menuOpen) warmUp();
});
const LEVEL_NOTES = {
  2: 'another car, and a helicopter ahead of you',
  3: 'road block ahead!',
  4: 'faster cars, road block and spike strip ahead!',
  5: 'they corner harder, road block ahead!',
  6: 'everything they have, road blocks all the way',
};
const heliLead = { x: 0, y: 0, z: 0 };
// The helicopter flies over the road some way ahead of you, so it stays in view through the bends.
function updateHeli(dt) {
  if (!heli.active) return;
  const cs = car.state,
    T = world.info,
    N = track.N,
    i = cs.idx,
    n = (k) => ((k % N) + N) % N;
  const off = Math.hypot(cs.x - track.px[i], cs.z - track.pz[i]);
  const k = n(i + (cs.vx * T.fx[i] + cs.vz * T.fz[i] < -3 ? -1 : 1) * Math.round(48 / track.spacing));
  heliLead.x = track.px[k] + T.fz[k] * 5;
  heliLead.y = track.py[k];
  heliLead.z = track.pz[k] - T.fx[k] * 5; // a little to one side
  heli.update(
    dt,
    car.mesh.position,
    cs.vx,
    cs.vz,
    police.state === 'chase' ? 'chase' : police.state === 'busted' ? 'hold' : 'leave',
    lookDark,
    off < 20 ? heliLead : null,
  );
}
function endChase(away) {
  if (chaseOver) return;
  chaseOver = true;
  const run = chaseRun;
  const secs = police.time,
    bounty = police.bounty,
    cars = police.cars.length,
    level = police.level;
  const prize = away ? bounty : 0;
  profile.credits += prize + (away ? style.pay : 0);
  saveProfile();
  rewards({ kind: 'chase', away, secs, pursuit: level, ...skyNow() });
  const key = `ridgeline-run.chase.best.r${route}`,
    best = Number(localStorage.getItem(key)) || 0;
  if (away && bounty > best) localStorage.setItem(key, String(bounty));
  audio.beep(away ? 990 : 220, 0.7);
  // the closing scene: the word stamped across the screen, and for a bust the car held still
  // while the camera circles it under the flashing lights
  ending = { t: 0, away };
  el('bustWord').textContent = away ? 'ESCAPED' : 'BUSTED';
  el('bustSub').textContent = away
    ? `You lost them — +${prize} credits`
    : `Caught after ${fmt(secs)} — bounty of ${bounty} lost`;
  el('bustFx').className = away ? 'show away' : 'show busted';
  document.body.classList.toggle('ending', !away);
  keys.clear();
  if (!away) officers.bust(police.cars, car);
  after(away ? 2.8 : 9, () => {
    if (!police.active || run !== chaseRun) return; // a new run has started since
    resultsOpen = true;
    document.body.classList.add('results');
    audio.setPaused(true);
    el('bustFx').className = '';
    document.body.classList.remove('ending');
    el('results').classList.add('show');
    el('resTitle').textContent = away ? 'You got away!' : 'Busted!';
    el('resSub').textContent = away
      ? `The patrol cars lost you. +${prize} credits`
      : 'They boxed you in and stopped you. The bounty is lost.';
    el('resTable').innerHTML =
      [
        ['Time on the run', fmt(secs)],
        ['Pursuit level reached', `${level} of ${police.levels}`],
        ['Patrol cars chasing', String(cars)],
        ['Knocks with patrol cars', String(police.hits)],
        ['Bounty', `${bounty}`],
        ['Best getaway on this route', `${Math.max(best, away ? bounty : 0)}`],
      ]
        .map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`)
        .join('') + rewardRows();
    el('resAgain').textContent = careerSaid ? (away ? 'Next event' : 'Try again') : 'Run again';
    el('resReplay').style.display = 'none';
    keys.clear();
  });
}
function showResults(open) {
  resultsOpen = open;
  document.body.classList.toggle('results', open);
  audio.setPaused(open || menuOpen);
  el('results').classList.toggle('show', open);
  el('resReplay').style.display = '';
  el('resWatch').style.display = 'none';
  el('resMenu').style.display = '';
  if (!open || !race.results) return;
  const res = race.results,
    mine = res.find((r) => r.you);
  el('resTitle').textContent =
    race.rule === 'hunt'
      ? mine.place === 1
        ? 'Every racer busted!'
        : `You busted ${mine.caught} of ${res.length - 1}`
      : mine.place === 1
        ? 'You won!'
        : `You finished ${nth(mine.place)}`;
  el('resSub').textContent =
    `${race.rule === 'hunt' ? 'Police pursuit' : race.rule === 'last' ? 'Last car running' : race.rule ? 'Knockout' : `${race.laps} lap${race.laps > 1 ? 's' : ''}`} · ${['Easy', 'Normal', 'Hard'][shownLevel]} rivals · ${car.spec.name} · ${settled}${battleLine()}`;
  let html = res
    .map(
      (r) =>
        `<tr class="${r.you ? 'you' : ''}"><td>${r.place}</td><td>${r.name}${r.car ? ` <small style="opacity:.6">${r.car}</small>` : ''}</td><td>${race.rule === 'hunt' ? (r.you ? fmt(r.time) : r.busted ? `Busted at ${fmt(r.ko)}` : r.escaped ? `Got away at ${fmt(r.ko)}` : 'Still on the run') : race.rule ? (r.ko === null ? 'Still running' : `Out at ${fmt(r.ko)}`) : r.dnf ? 'Did not finish' : fmt(r.time)}${r.penalty ? ` <small style="opacity:.6">incl. +${r.penalty} s</small>` : ''}</td></tr>`,
    )
    .join('');
  let again = 'Race again';
  if (mode === 1 && champ) {
    const over = champ.round >= ROUNDS.length;
    html += `<tr><td colspan="3" style="padding-top:14px;opacity:.7">${over ? 'Final championship table' : `Championship after round ${champ.round} of ${ROUNDS.length}`}</td></tr>`;
    html += champTable()
      .map(
        ([name, pts], i) =>
          `<tr class="${name === 'You' ? 'you' : ''}"><td>${i + 1}</td><td>${name}</td><td>${pts} pts</td></tr>`,
      )
      .join('');
    again = over ? 'New championship' : 'Next round';
    if (over)
      el('resTitle').textContent =
        champTable()[0][0] === 'You'
          ? 'Champion!'
          : `Championship: ${nth(champTable().findIndex((e) => e[0] === 'You') + 1)}`;
  }
  el('resTable').innerHTML = html + rewardRows();
  if (careerSaid) again = careerSaid.includes('passed') ? 'Next event' : 'Try again';
  el('resAgain').textContent = again;
  keys.clear();
}
// the start menu: which group each event and route is in, and the short names shown under the tabs
const EVENT_GROUP = {};
for (const b of el('modeRow').children) EVENT_GROUP[b.dataset.v] = b.dataset.part;
const EVENT_NAME = Object.fromEntries([...el('modeRow').children].map((b) => [b.dataset.v, b.dataset.name]));
const eventNow = () =>
  careerOn
    ? 7
    : dailyOn && mode === 2
      ? 11
      : twoOn && mode === 2
        ? 12
        : mode === 0 && rule
          ? RULE_V[rule]
          : mode === 0 && battleOn
            ? 6
            : mode;
function syncMenu() {
  const mark = (rowId, v) => {
    for (const b of el(rowId).children) b.classList.toggle('on', Number(b.dataset.v) === v);
  };
  [...carRow.children].forEach((b, i) => {
    const spec = CARS[i];
    b.innerHTML = `${spec.name}<small>${profile.cars[i] ? `${spec.blurb} · ${Math.round(spec.handling.vmax * 3.6)} km/h` : `Locked · ${CAR_PRICE[i]} credits`}</small>`;
    b.style.opacity = profile.cars[i] ? '' : '0.6';
  });
  [...routeRow.children].forEach((b, i) => {
    b.innerHTML = `${ROUTES[i].name}<small>${profile.routes[i] ? ROUTES[i].blurb : `Locked · ${ROUTE_PRICE[i]} credits`}</small>`;
    b.style.opacity = profile.routes[i] ? '' : '0.6';
  });
  mark('stripeRow', looks[0]);
  mark('tintRow', looks[1]);
  mark('rimRow', looks[3]);
  mark('flameRow', looks[4]);
  mark('stickRow', looks[5]);
  if (document.activeElement !== el('numBox')) el('numBox').value = looks[2] || '';
  el('tintRow').style.display = looks[0] ? '' : 'none';
  mark('paintRow', car.paint);
  mark('carRow', car.index);
  mark('timeRow', time);
  mark('weatherRow', weather);
  mark('qualityRow', quality);
  mark('festRow', festKind);
  el('festRow').style.display = el('festName').style.display = INDIAN ? '' : 'none';
  mark('gearboxRow', car.manual ? 1 : 0);
  mark('tyreRow', setup.tyres);
  mark('gearingRow', setup.gearing);
  mark('springRow', setup.springs);
  mark('balanceRow', setup.balance);
  const event = eventNow();
  mark('modeRow', event);
  mark('rivalRow', rivalCount);
  mark('lapsRow', raceLaps);
  mark('levelRow', level);
  mark('routeRow', route);
  menu.sync(EVENT_GROUP[event], {
    event: [EVENT_NAME[event]],
    car: [car.spec.name],
    route: [ROUTES[route].name],
    weather: [ORD[time], WEA[weather]],
    settings: [LANGS.find(([code]) => code === lang.lang)[1]],
  });
  const two = twoOn && mode === 2 && !careerOn,
    kind = kindOf(friendKind, !!CLIMB);
  document.body.classList.toggle('two', two);
  el('kindBox').style.display = two || mode === 5 ? '' : 'none';
  el('kindTip').textContent = (two && kind.two) || kind.tip;
  for (const b of el('kindRow').children) {
    b.disabled = !!CLIMB && !kindOf(b.dataset.v).hill;
    b.title = b.disabled ? 'Not on a hill climb' : '';
    b.classList.toggle('on', b.dataset.v === kind.id);
  }
  el('p2Car').textContent = `Player 2 drives: ${CARS[ownedCar(p2Car) ? p2Car : 0].name} (change)`;
  document.body.classList.toggle('online', mode === 5);
  document.body.classList.toggle('onrace', online.live);
  const E = career.event;
  {
    const D = dailyFor(today()),
      best = dailyBook().days[D.day];
    const s = dailyStreak(dailyBook());
    el('dailyLine').textContent =
      `Today: ${ROUTES[D.route].name}, ${CARS[D.car].name}${best ? ` · best ${fmt(best)}` : ''}${s > 1 ? ` · ${s} days in a row` : ''}`;
  }
  el('careerLine').textContent = career.done
    ? 'Completed. Drive the last event again'
    : `Event ${career.step + 1} of ${EVENTS.length}: ${E.name}`;
  for (const b of upRow.children) {
    const u = UPGRADES.find((q) => q.id === b.dataset.id),
      n = career.of(car.spec.name)[u.id],
      cost = career.cost(car.spec.name, u.id);
    b.innerHTML = `${u.name}<small>${u.tip} · ${cost === null ? 'at its best' : `${cost} credits`}</small>${Array.from({ length: TOP }, (_, i) => `<i class="${i < n ? 'in' : ''}"></i>`).join('')}`;
    b.style.opacity = cost !== null && cost > profile.credits ? '0.6' : '';
  }
  el('goalLine').textContent = `${GOALS.filter((g) => career.has(g.id)).length} of ${GOALS.length} reached`;
  el('goalList').innerHTML = GOALS.map(
    (g) =>
      `<div class="${career.has(g.id) ? 'got' : ''}"><span>${g.text}</span><b>${career.has(g.id) ? 'Done' : `${g.pay} credits`}</b></div>`,
  ).join('');
  document.body.classList.toggle('career', careerOn);
  el('raceOpts').style.display = !careerOn && (mode < 2 || mode === 5 || two) ? '' : 'none';
  el('levelRow').style.display = mode === 5 || two ? 'none' : '';
  el('raceOptsName').textContent = mode === 5 || two ? 'Laps' : 'Rivals';
  const byLaps = !CLIMB && kind.laps && !(two && kind.id === 'chase'); // races with friends that go by laps
  if (mode === 5 || two) el('raceOpts').style.display = byLaps ? '' : 'none';
  el('lapsRow').style.display = (mode === 0 && !rule) || ((mode === 5 || two) && byLaps) ? '' : 'none';
  el('rivalRow').style.display = mode === 0 ? '' : 'none';
  online.push();
  el('credits').textContent = `${profile.credits} credits`;
  const fresh = !started || dirty;
  const round = champ && champ.round < ROUNDS.length ? champ.round : 0;
  el('go').textContent = fresh
    ? careerOn
      ? `Start: ${E.name}`
      : [
          rule
            ? { last: 'Start the fight', knockout: 'Start the knockout', hunt: 'Start the pursuit' }[rule]
            : battleOn
              ? 'Start the battle'
              : 'Start race',
          round ? `Start round ${round + 1}` : 'Start championship',
          dailyOn ? 'Start the daily challenge' : twoOn ? 'Start the two-player race' : 'Start time trial',
          'Start free drive',
          'Start the chase',
          '',
        ][mode]
    : 'Resume';
  const ob = mode === 5 ? online.button() : null;
  if (ob) el('go').textContent = ob.text || '';
  el('go').style.display = ob?.hidden ? 'none' : '';
  el('go').disabled = !!ob?.off;
  if (ob) {
    el('onGo').textContent = ob.text || '';
    el('onGo').disabled = !!ob.off;
  }
  el('go2').style.display = fresh || mode === 5 ? 'none' : 'block';
  const tt = mode === 2 && !dailyOn && !twoOn && !careerOn;
  el('chRow').style.display = tt ? '' : 'none';
  el('chDrop').style.display = chOn() ? '' : 'none';
  el('chSend').disabled = !lap.best;
  const km = ROUTE_KM.toFixed(1);
  el('menuSub').textContent =
    mode === 5
      ? 'Race real people, live. Create a room and send the link, or join with a code.'
      : fresh
        ? careerOn
          ? `${E.story ? `${E.story} ` : ''}${E.name}: ${ROUTES[E.route].name}, ${['day', 'evening', 'night', 'dusk'][E.time]}, ${['clear', 'rain', 'fog', 'changeable', 'snow', 'monsoon'][E.weather]}. ${E.chase ? 'Get away from the police.' : `${E.rule === 'knockout' ? 'Knockout: last place goes out every 30 seconds' : E.rule === 'last' ? 'Four hits and you are out' : `${E.boss ? `Race ${E.boss.name}, who has never been beaten, ` : E.battle ? 'A battle race, ' : ''}${E.laps} lap${E.laps > 1 ? 's' : ''}`}. ${E.place === 1 ? 'Win' : `Finish ${nth(E.place)} or better`} to move on.`} Pays ${E.pay} credits.`
          : [
              rule === 'hunt'
                ? `${ROUTES[route].name}. You are the police. Street racers have a head start: stay right on each one until it pulls over, before it gets away. Four minutes.`
                : rule === 'knockout'
                  ? `${ROUTES[route].name}. Every 30 seconds the car in last place goes out. Powers are allowed. Be the one who is left.`
                  : rule === 'last'
                    ? `${ROUTES[route].name}. Every car can take four hits. Collect powers, ram, and be the last car running.`
                    : battleOn
                      ? `${ROUTES[route].name}, ${km} km. Drive through the glowing crates for a power, then use it on your rivals. Ram with the nitro on to spin them.`
                      : `${ROUTES[route].name}, ${km} km. Beat three rivals to the flag and earn credits.`,
              `Four rounds on the first three routes: ${ROUNDS.map((r) => r.name).join('; ')}.`,
              twoOn
                ? `${ROUTES[route].name}, ${km} km. Two players, one screen.`
                : dailyOn
                  ? `Today: ${dailyText()}`
                  : chOn()
                    ? `Challenge from ${challenge.name}: beat ${fmt(challenge.time)} on ${ROUTES[route].name}${CARS[challenge.car] ? ` (they drove the ${CARS[challenge.car].name})` : ''}. Their ghost is the orange car.`
                    : `${ROUTES[route].name}, ${km} km. Set your best lap against your own ghost.`,
              `${ROUTES[route].name}, ${km} km. No clock, just the road and some traffic.`,
              `${ROUTES[route].name}, ${km} km. Patrol cars are after you, and the longer it lasts the harder they come. Lose them all and keep the bounty. Get boxed in and you are busted.`,
            ][mode]
        : 'Paused.';
  if (CLIMB && mode !== 5)
    el('menuSub').textContent += ' A hill climb: one run from the bottom to the top, round the hairpins.';
  el('mapCredit').style.display = ROUTES[route].real ? '' : 'none';
}
function setMenu(open) {
  if (!open && mode === 5 && !online.live) open = true;
  menuOpen = open;
  document.body.classList.toggle('menu', open);
  touch.clear();
  if (open) cinema.stop();
  audio.setPaused(open);
  keys.clear();
  // drop keyboard focus from the menu, or Space / Enter while driving would press its buttons again
  if (!open) {
    started = true;
    camReady = false;
    document.activeElement?.blur();
  }
  syncMenu();
  if (open) menu.reveal(EVENT_GROUP[eventNow()], routeGroup(ROUTES[route]));
}

// ---------- replay: the race again, from outside cameras ----------
const replay = createReplay({
  track,
  camera,
  car,
  race,
  wreck,
  audio,
  battle,
  online,
  raining: () => look.weather === 1,
  onPlay() {
    showResults(false);
    note(isTouch() ? 'Replay — tap to go back' : 'Replay — S for slow motion, Esc to go back');
  },
  onStop() {
    camReady = false;
    if (online.live) showOnlineResults();
    else showResults(true);
  },
});

// ---------- main loop: fixed 60 Hz physics, render as fast as the screen allows ----------
const STEP = 1 / 60;
let last = performance.now();
let acc = 0;
let wrongWay = 0,
  tellSkip = 0;
// Trains: they run whatever you do. The bell rings at a crossing, the horn sounds before it, and a
// train hits very hard.
let railHitT = 0,
  bellT = 0,
  gateNoteT = 0;
function railStep(dt) {
  const r = world.railway.update(dt, car.state);
  railHitT -= dt;
  bellT -= dt;
  gateNoteT -= dt;
  audio.rumble(menuOpen ? 0 : r.rumble);
  if (r.horn) audio.trainHorn(r.horn);
  if (r.bell > 0 && bellT <= 0 && !menuOpen) {
    audio.bell(r.bell);
    bellT = 0.5;
  }
  if (r.hit && railHitT <= 0) {
    railHitT = 1.2;
    const s = car.state;
    car.touchN = r.hitN;
    s.vx = r.hitN[0] * 9 + s.vx * 0.2;
    s.vz = r.hitN[1] * 9 + s.vz * 0.2;
    knock(r.hit);
    car.hurtBy?.(0.25);
    note('Hit by a train!');
  }
  if (r.through && gateNoteT <= 0) {
    gateNoteT = 6;
    note('Through a closed level crossing!');
  }
}
function knock(impact) {
  if (impact <= 1) return;
  shake = Math.min(1.5, shake + impact * 0.1);
  audio.impact(impact);
  if (impact > 2) style.knock();
  if (impact > 3) {
    car.hurtBy((impact - 3) * 0.01);
    if (car.touchN) car.dentFrom(car.touchN[0], car.touchN[1], impact);
  }
  if (impact > 2.5 && car.touchN) sparkAt(car.touchN, Math.min(40, 6 + impact * 2.5));
}
// Sparks where the side or end of the car touches something. n: from that thing towards the car.
function sparkAt(n, count) {
  const s = car.state,
    fx = Math.sin(s.yaw),
    fz = Math.cos(s.yaw);
  const a = -(n[0] * fx + n[1] * fz),
    b = -(n[0] * fz - n[1] * fx); // forward and left shares
  const k = Math.min(
    0.95 / Math.max(1e-3, Math.abs(b)),
    (a > 0 ? car.noseZ : -car.tailZ) / Math.max(1e-3, Math.abs(a)),
  );
  const along = Math.abs(a) < 0.5 ? (Math.random() - 0.3) * 2.4 : 0;
  wreck.spark(
    s.x + fx * (a * k + along) + fz * b * k,
    s.y + 0.35 + Math.random() * 0.3,
    s.z + fz * (a * k + along) - fx * b * k,
    s.vx * 0.6 + n[0] * 2,
    1.2,
    s.vz * 0.6 + n[1] * 2,
    count,
    4.5,
  );
}
function tick(dt, inp) {
  inp.shiftUp = shiftQueue > 0;
  inp.shiftDown = shiftQueue < 0;
  shiftQueue = 0;
  inp.hold = race.count > 0 || pitBox.hold(inp) || duel.held(0);
  if (online.live && (race.mine.done || menuOpen || resultsOpen))
    inp = race.mine.done
      ? { ...inp, ...autopilot(0.4, 22), handbrake: false, boost: false, hold: false }
      : { ...inp, throttle: 0, brake: 0, steer: 0, handbrake: false, boost: false };
  // held on the grid until the lights go out; the engine still revs
  if (chase.on && race.state === 'racing' && ((chase.me && race.clock < 4) || chase.caught))
    inp = { ...inp, throttle: 0, brake: 0.9, handbrake: Math.abs(car.state.speed) < 5, boost: false };
  if (CLIMB && ((race.mine.done && race.state === 'finished') || climbBack > 0))
    inp = { ...inp, throttle: 0, brake: 0.8, handbrake: Math.abs(car.state.speed) < 5, boost: false }; // at the top of the hill climb: pull up
  inp = battle.input(inp);
  car.step(dt, inp);
  if (duel.on) duel.step(dt, input2);
  lesson.update(dt, inp);
  const r = race.update(dt, car);
  battle.update(dt);
  if (r.bust) {
    note(`${r.bust.name} pulled over — busted!`);
    audio.beep(880, 0.4);
  }
  if (r.escape) note(`${r.escape.name} got away`);
  if (r.ko) {
    note(r.ko.you ? 'You were last: you are out' : `${r.ko.name} is out`);
    audio.beep(r.ko.you ? 220 : 700, 0.5);
  }
  if (r.sore && !r.ko) note(`${r.sore.name} will not forget that`);
  if (r.beep) audio.beep(r.beep, r.beep > 500 ? 0.5 : 0.18);
  knock(r.impact);
  if (r.impact > 9) slowDown(1);
  if (r.penalty) note(`Corner cut: +${r.penalty} s penalty`);
  if (r.finalLap) showFlag('white', 'Final lap', 4);
  if (r.hurry) note(`The others have finished — ${r.hurry} seconds to reach the line`);
  if (r.go) showFlag('green', 'Green flag', 2.5);
  pitBox.update(dt);
  warnLow();
  // a rival running wide kicks up dust
  for (const o of race.rivals)
    if (o.wide > 0 && o.wide < 1.6 && Math.abs(o.lat) > 2.9 && Math.random() < 0.5)
      effects.emit(o.x, o.y + 0.2, o.z, (Math.random() - 0.5) * 2, 1, (Math.random() - 0.5) * 2, 0.7, 1.3, 1, 0.3);
  if (r.crash) {
    // a rival has hit the side of the road
    const o = r.crash.r,
      rx = -o.fz * r.crash.side,
      rz = o.fx * r.crash.side,
      x = o.x + rx,
      z = o.z + rz,
      near = Math.max(0, 1 - Math.hypot(o.x - car.state.x, o.z - car.state.z) / 160);
    bendRail(x, z, rx, rz, r.crash.v * 0.5);
    wreck.spark(x, o.y + 0.5, z, o.fx * o.v, 1.5, o.fz * o.v, 26, 5);
    if (near > 0.03) audio.shot('crash_big', 0.8 * near);
    if (near > 0.72) slowDown(1.2);
    note(`${o.name} has crashed!`);
  }
  for (const o of race.rivals) {
    if (o.trouble && o.v > 3) {
      if (Math.random() < 0.7)
        effects.emit(
          o.x,
          o.y + 0.2,
          o.z,
          (Math.random() - 0.5) * 2,
          0.9,
          (Math.random() - 0.5) * 2,
          0.8,
          1.5,
          o.trouble.kind === 'crash' ? 1 : 0,
          0.4,
        );
    } else if (o.out && Math.random() < dt * 9)
      effects.emit(o.x + o.fx * 1.4, o.y + 0.8, o.z + o.fz * 1.4, 0.3, 1.3, 0.2, 0.6, 2.2, 0, 0.35);
  }
  if (traffic.active) {
    const q = traffic.update(dt, car, police.active && police.state === 'chase' ? police.cars : null);
    knock(q.impact);
    if (q.horn) audio.horn(q.horn);
  }
  railStep(dt);
  festival.update(dt, car.state);
  if (festival.boom) {
    if (!menuOpen) audio.boom(festival.boom);
    festival.boom = 0;
  }
  {
    const v = world.bumps.update(car.state);
    if (v > 13) {
      shake = Math.min(1.5, shake + v * 0.03);
      note(`Speed breaker! ${Math.round(v * 3.6)} km/h is too fast for it`);
    }
  }
  if (police.active) {
    const p = police.update(dt, car, heli.spotting, traffic.cars);
    if (police.state === 'chase' && !heli.active && police.level >= 2) {
      const cs = car.state;
      heli.start(cs.x, car.mesh.position.y, cs.z, world.info.fx[cs.idx], world.info.fz[cs.idx]);
      audio.beep(700, 0.3);
    }
    knock(p.impact * 0.4); // patrol cars lean on you rather than wreck you
    if (p.event === 'level') {
      note(`Level ${p.level}: ${LEVEL_NOTES[p.level]}`);
      audio.beep(520, 0.25);
    } else if (p.block) {
      note('Road block ahead!');
      audio.beep(520, 0.25);
    }
    // from level 4 a spike strip waits some way behind each road block
    if (
      police.state === 'chase' &&
      police.level >= 4 &&
      (p.block || (p.event === 'level' && p.level >= 4)) &&
      !officers.strip
    ) {
      const cs = car.state,
        T = world.info,
        sense = cs.vx * T.fx[cs.idx] + cs.vz * T.fz[cs.idx] < -3 ? -1 : 1;
      const keep = officers.lay(cs.idx, 420 + Math.abs(cs.speed) * 4, sense);
      if (keep) spikeNote = { keep };
    }
    const S = officers.strip;
    if (S && spikeNote && Math.hypot(S.x - car.state.x, S.z - car.state.z) < 190) {
      note(`Spike strip ahead — keep ${spikeNote.keep}!`);
      audio.beep(880, 0.35);
      spikeNote = null;
    }
    const spiked = officers.check(car.state);
    if (spiked) {
      car.puncture(spiked);
      audio.burst();
      shake = 1.2;
      note(spiked > 1 ? 'Tyres burst! The pit box has new ones' : 'Tyres burst on one side! The pit box has new ones');
    }
    if (p.event === 'busted' || p.event === 'escaped') endChase(p.event === 'escaped');
  }
  if (online.live) {
    chaseStep(dt);
    if (tellSkip++ % 3 === 0)
      online.tell(car.state, race.mine.prog, (inp.brake > 0.1 ? 1 : 0) | (car.state.boost ? 2 : 0) | battle.flags, {
        pen: race.mine.pen,
        best: race.mine.best,
        lapAt: race.mine.lapAt,
        lapPen: race.mine.lapPen,
        lives: battle.lives,
      });
    if (r.finished && !chase.caught) {
      online.finished(race.mine.time + race.mine.pen, race.mine.best || undefined);
      audio.beep(990, 0.6);
      audio.shot('cheer', 0.8);
      after(1.6, afterMine);
    }
  }
  if (race.state === 'racing') replay.record();
  if (r.finished && !online.live) {
    replay.record();
    settleRace();
    audio.beep(990, 0.6);
    audio.shot('cheer', 0.8);
    after(1.2, () => {
      if (race.state !== 'finished' || menuOpen) return;
      if (duel.on) showResults(true);
      else showPodium();
    });
  }
  if (!duel.on) updateLap(dt);
  const s = car.state;
  worst = Math.max(worst, car.damage);
  if (s.impact > 1.5) style.knock();
  if (s.landed > 2) {
    shake = Math.min(1.5, shake + s.landed * 0.08);
    audio.impact(s.landed * 0.7);
  }
  s.landed = 0;
  if ((!race.active || race.state === 'racing') && !ending)
    style.update(dt, s, [...race.rivals, ...traffic.cars, ...police.cars]);
  if (s.impact > 1.5) {
    shake = Math.min(1.5, shake + s.impact * 0.12);
    audio.impact(s.impact);
  }
  if (s.rub) {
    const v = Math.hypot(s.vx, s.vz);
    if (s.impact > 4) bendRail(s.x - s.rub[0] * 0.95, s.z - s.rub[1] * 0.95, -s.rub[0], -s.rub[1], s.impact);
    if (s.impact > 7) wreck.jolt(s.x - s.rub[0] * 0.95, s.z - s.rub[1] * 0.95, -s.rub[0], -s.rub[1], s, s.impact);
    if (v > 6 && Math.random() < 0.65) sparkAt(s.rub, 2 + Math.round(v * 0.12 + s.impact * 3));
  }
  const bump = wreck.touch(car);
  if (bump) shake = Math.min(1.5, shake + bump * 0.05);
  // facing against the road direction for a while = wrong way
  const along = Math.sin(s.yaw) * world.info.fx[s.idx] + Math.cos(s.yaw) * world.info.fz[s.idx];
  wrongWay = along < -0.4 && s.speed > 3 ? wrongWay + dt : 0;
  if (wrongWay > 1.5) {
    if (mode < 3 || mode === 5) note('Wrong way');
    wrongWay = 0.5;
  } // turning round is fair in free drive and a chase
}
// smoke, dust and skid marks from the rear wheels
let wasShifting = false,
  lastThr = 0;
const wasPool = [false, false];
function updateEffects(dt, inp) {
  wreck.update(dt);
  crew.update(Math.min(dt, 0.05), car);
  officers.update(Math.min(dt, 0.05));
  // into the lake or the sea: a splash, and after a moment you are put back on the road
  if (dt > 0 && !ending && !replay.playing) {
    const c = car.state,
      deep = WATER_Y - c.y;
    if (deep > 0.7) {
      if (!sunk) {
        audio.splash(1.6);
        shake = 1.2;
        for (let k = 0; k < 34; k++) {
          const a = Math.random() * 6.28,
            v = 1 + Math.random() * 4;
          effects.emit(
            c.x + Math.cos(a) * 1.3,
            WATER_Y + 0.2,
            c.z + Math.sin(a) * 1.3,
            Math.cos(a) * v + c.vx * 0.2,
            3 + Math.random() * 5,
            Math.sin(a) * v + c.vz * 0.2,
            0.9,
            1.5,
            0,
            0.45,
          );
        }
      }
      sunk += dt;
      if (sunk > 1.8) {
        sunk = 0;
        car.reset();
        lap.running = false;
        note('You went into the water. Back on the road');
      }
    } else if (deep < 0.2) sunk = 0;
  }
  if (dt > 0 && car.tyres.flat > 0.85 && Math.abs(car.state.speed) > 9 && Math.random() < dt * 26) {
    // running on the rims
    const c = car.state,
      f0 = Math.sin(c.yaw),
      f1 = Math.cos(c.yaw),
      l = Math.random() < 0.5 ? 0.8 : -0.8,
      b = Math.random() < 0.5 ? 1.3 : -1.3;
    wreck.spark(c.x + f0 * b + f1 * l, c.y + 0.08, c.z + f1 * b - f0 * l, c.vx * 0.5, 0.7, c.vz * 0.5, 3, 2);
  }
  const drag = dt > 0 ? car.shakeParts() : null;
  if (drag && Math.random() < dt * 45) {
    // a hanging bumper scrapes along the road
    const c = car.state,
      f0 = Math.sin(c.yaw),
      f1 = Math.cos(c.yaw),
      l = drag.side * 0.8;
    wreck.spark(c.x + f0 * drag.z + f1 * l, c.y + 0.1, c.z + f1 * drag.z - f0 * l, c.vx * 0.5, 0.6, c.vz * 0.5, 2, 2);
  }
  const s = car.state,
    sp = car.spec;
  const fx = Math.sin(s.yaw),
    fz = Math.cos(s.yaw),
    rx = -fz,
    rz = fx;
  const speed = Math.abs(s.speed);
  const live = !menuOpen && !replay.playing && !resultsOpen && !photo.on;
  const sliding = Math.max(
    s.slip,
    inp.handbrake && speed > 6 ? 0.8 : 0,
    inp.throttle > 0 && speed < 6 && speed > 0.5 && !s.offRoad ? 0.5 : 0,
  );
  for (let w = 0; w < 2; w++) {
    const side = w ? 1 : -1;
    const x = s.x - fx * sp.axleZ + rx * side * sp.wheelX,
      z = s.z - fz * sp.axleZ + rz * side * sp.wheelX;
    const y = s.y + 0.062; // just above the tarmac
    if (live && !s.offRoad && sliding > 0.3) {
      effects.skid(w, x, y, z, rx, rz, Math.min(1, sliding));
      if (Math.random() < sliding * dt * 40)
        effects.emit(
          x,
          y + 0.15,
          z,
          s.vx * 0.2 + (Math.random() - 0.5),
          0.6 + Math.random() * 0.6,
          s.vz * 0.2 + (Math.random() - 0.5),
          0.5,
          1.1,
          0,
          0.3,
        );
    } else {
      effects.skid(w, x, y, z, rx, rz, 0);
    }
    if (live && s.offRoad && speed > 3 && Math.random() < dt * Math.min(45, speed * 3)) {
      effects.emit(
        x,
        y + 0.1,
        z,
        s.vx * 0.25 + (Math.random() - 0.5) * 1.5,
        0.8 + Math.random(),
        s.vz * 0.25 + (Math.random() - 0.5) * 1.5,
        0.6,
        1.4,
        1,
        0.38,
      );
    }
    // water thrown out sideways by a puddle
    const pool = w ? s.waterR : s.waterL;
    if (live && pool > 0.25 && speed > 5) {
      const k = Math.min(1, speed / 28) * pool;
      for (let q = 0; q < 3; q++)
        if (Math.random() < dt * 60 * k)
          effects.emit(
            x + fx * 2.3 + rx * side * 0.3,
            y + 0.15,
            z + fz * 2.3 + rz * side * 0.3,
            s.vx * 0.55 + rx * side * (2 + Math.random() * 4) * (0.5 + k),
            1.4 + Math.random() * 2.6 * (0.5 + k),
            s.vz * 0.55 + rz * side * (2 + Math.random() * 4) * (0.5 + k),
            0.45 + Math.random() * 0.5,
            0.75,
            0,
            0.42,
          );
      if (!wasPool[w] && k > 0.12) {
        audio.splash(k);
        shake = Math.min(1.5, shake + k * 0.12);
      }
    }
    wasPool[w] = pool > 0.25;
    // loose snow off the tyres
    if (live && look.snow && speed > 5 && Math.random() < dt * Math.min(50, speed * 2.2))
      effects.emit(
        x,
        y + 0.1,
        z,
        s.vx * 0.4 + (Math.random() - 0.5) * 1.5,
        0.7 + Math.random(),
        s.vz * 0.4 + (Math.random() - 0.5) * 1.5,
        0.6,
        1,
        0,
        0.35,
      );
    // spray from a wet road
    if (live && look.weather === 1 && !s.offRoad && speed > 12 && Math.random() < dt * 30) {
      effects.emit(
        x,
        y + 0.1,
        z,
        s.vx * 0.5 + (Math.random() - 0.5),
        0.9 + Math.random(),
        s.vz * 0.5 + (Math.random() - 0.5),
        0.7,
        0.9,
        0,
        0.16,
      );
    }
  }
  // a hurt engine smokes from under the bonnet
  if (live && car.damage > 0.4 && Math.random() < dt * 30 * car.damage) {
    effects.emit(
      s.x + fx * sp.axleZ,
      s.y + 0.8,
      s.z + fz * sp.axleZ,
      s.vx * 0.6,
      1.2 + Math.random(),
      s.vz * 0.6,
      0.6,
      1.6,
      0,
      0.28 + car.damage * 0.3,
    );
  }
  // a spit of flame from the exhausts on a fast gear change or when you lift off at high revs
  const lift = lastThr > 0.8 && s.thr < 0.6 && s.rpm > 5200;
  if (live && ((s.shifting && !wasShifting && s.rpm > 4800 && s.thr > 0.5) || lift)) {
    for (const side of [-0.32, 0.32])
      for (let k = 0; k < 3; k++) {
        const bz = car.tailZ - 0.08 - k * 0.1;
        effects.emit(
          s.x + fx * bz + rx * side,
          s.y + 0.3,
          s.z + fz * bz + rz * side,
          s.vx - fx * 3,
          0.2,
          s.vz - fz * 3,
          0.16 + k * 0.05,
          0.1 + Math.random() * 0.06,
          2,
          0.9,
        );
      }
    audio.pop?.();
  }
  if (live && s.shifting && !wasShifting) audio.shot('shift', 0.22, 1.1);
  wasShifting = s.shifting;
  lastThr = s.thr;
  // nitro burns blue from the exhausts
  if (live && s.boost)
    for (const side of [-0.32, 0.32]) {
      const bz = car.tailZ - 0.1;
      effects.emit(
        s.x + fx * bz + rx * side,
        s.y + 0.3,
        s.z + fz * bz + rz * side,
        s.vx - fx * 6,
        0.1,
        s.vz - fz * 6,
        0.2,
        0.09 + Math.random() * 0.05,
        3 + looks[4],
        0.9,
      );
    }
  // and from the others'
  if (live)
    for (const r of race.rivals)
      if (
        !r.out &&
        Math.hypot(r.x - s.x, r.z - s.z) < 90 &&
        (r.remote ? r.net?.flags & 2 : r.b?.surge > 0 || r.b?.mad > 0)
      )
        for (const side of [-0.32, 0.32]) {
          const bz = -2.2,
            v = Math.max(0, r.v - 6);
          effects.emit(
            r.x + r.fx * bz - r.fz * side,
            r.y + 0.3,
            r.z + r.fz * bz + r.fx * side,
            r.fx * v,
            0.1,
            r.fz * v,
            0.2,
            0.09 + Math.random() * 0.05,
            3 + (r.looks?.[4] ?? 0),
            0.9,
          );
        }
  if (live && s.kerb > 0.3) shake = Math.min(1.5, shake + s.kerb * dt * 1.2);
  car.wet = look.weather === 1;
  effects.update(dt, renderer.domElement.height, camera.fov, look.time ? 0.25 : 1);
}
// On Ultra quality the car's paint reflects the trees, road and other cars around it. A small
// all-round picture is taken from the car's position, one of its six sides per frame.
let mirror = null;
function updateMirror() {
  if (quality !== 3) {
    car.liveEnv = null;
    return;
  }
  // the small picture leaves out the car itself, the grass and anything far away, to stay quick
  let grassOn = true;
  const hide = () => {
    car.mesh.visible = false;
    renderer.shadowMap.autoUpdate = false;
    grassOn = world.grass.visible;
    world.grass.visible = false;
  };
  const show = () => {
    car.mesh.visible = true;
    renderer.shadowMap.autoUpdate = true;
    world.grass.visible = grassOn;
  };
  if (!mirror) {
    const rt = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType });
    const cam = new THREE.CubeCamera(0.6, 140, rt);
    cam.position.copy(car.mesh.position);
    cam.position.y += 0.9;
    hide();
    cam.update(renderer, scene);
    show();
    mirror = { rt, cam, face: 0 };
    car.liveEnv = rt.texture;
    return;
  }
  const m = mirror;
  if ((m.tick = (m.tick || 0) + 1) % 2) return; // one side every other frame
  if (m.face === 0) {
    m.cam.position.copy(car.mesh.position);
    m.cam.position.y += 0.9;
    m.cam.updateMatrixWorld(true);
  }
  hide();
  renderer.setRenderTarget(m.rt, m.face);
  renderer.render(scene, m.cam.children[m.face]);
  renderer.setRenderTarget(null);
  show();
  if (++m.face === 6) {
    m.face = 0;
    m.rt.texture.needsPMREMUpdate = true;
    car.liveEnv = m.rt.texture;
  }
}
// Draws the picture. On Ultra quality it goes through the glow and speed-blur step.
function draw() {
  if (duel.on) {
    duel.hud((k, html) => {
      el(`duel${k + 1}`).innerHTML = html;
    });
    duel.draw();
    return;
  }
  updateMirror();
  if (post && quality === 3) {
    const v = Math.abs(car.state.speed);
    const blur =
      menuOpen || replay.playing
        ? 0
        : Math.min(1, Math.max(0, (v - 28) / 45) + (car.state.boost ? 0.35 : 0)) * (cameraMode === 0 ? 1 : 0.6);
    post.render(blur, look.time === 0 ? 0.16 : 0.26);
  } else renderer.render(scene, camera);
}
// Draws everything once behind the menu, however far away it is. The graphics card prepares each
// material and picture the first time it is used, and that must not happen in the middle of a drive.
function warmUp() {
  const off = [],
    uncull = [];
  scene.traverse((o) => {
    if (o.isLight) return;
    if (!o.visible) {
      off.push(o);
      o.visible = true;
    }
    if (o.frustumCulled) {
      uncull.push(o);
      o.frustumCulled = false;
    }
  });
  try {
    draw();
  } catch (e) {
    console.warn('Warm-up skipped', e);
  }
  for (const o of off) o.visible = false;
  for (const o of uncull) o.frustumCulled = true;
}
// How much of the crowd can be heard: loud by the grandstand at the start, quiet elsewhere.
function crowdNoise(cs) {
  const i = Math.min(cs.idx, track.N - cs.idx) * track.spacing;
  return Math.max(0, 1 - i / 190) ** 1.4 * (lookDark ? 0.6 : 1);
}
// A siren sounds higher as it closes on you and lower as it drops away.
let sirenGap = 0,
  sirenPitch = 1;
function sirenShift() {
  if (!police.active) return 1;
  const closing = Math.max(-40, Math.min(40, (sirenGap - police.nearest) * 60));
  sirenGap = police.nearest;
  sirenPitch += (1 + closing / 340 - sirenPitch) * 0.05;
  return sirenPitch;
}
// Follows the road and slows for bends: it takes the car round after the flag online, and drives in tests.
// grade: share of the grip it uses.
function autopilot(grade = 0.7, top = 1e9, c = car) {
  const s = c.state,
    H = c.spec.handling,
    G = H.grip * c.mods.grip,
    N = track.N;
  const j = (s.idx + Math.round(5 + s.speed * 0.35)) % N;
  let a = Math.atan2(track.px[j] - s.x, track.pz[j] - s.z) - s.yaw;
  a -= Math.round(a / (2 * Math.PI)) * 2 * Math.PI;
  const Ld = Math.hypot(track.px[j] - s.x, track.pz[j] - s.z),
    v = Math.max(1, Math.abs(s.speed));
  const delta = Math.atan((H.wheelbase * 2 * Math.sin(a)) / Math.max(3, Ld));
  const maxS = Math.min(H.lock / (1 + v / 14), Math.atan((H.wheelbase * G) / (v * v)));
  let allow = top;
  for (let d = 0; d < 110; d++) {
    const vc = Math.sqrt((grade * G) / Math.max(1e-4, Math.abs(world.info.curv[(s.idx + d) % N])));
    allow = Math.min(allow, Math.sqrt(vc * vc + 16 * d * track.spacing));
  }
  return {
    throttle: s.speed < allow - 1 ? 1 : s.speed < allow ? 0.3 : 0,
    brake: s.speed > allow + 1 ? Math.min(1, (s.speed - allow) / 4) : 0,
    steer: Math.max(-1, Math.min(1, -delta / maxS)),
  };
}
function frame(now) {
  requestAnimationFrame(frame); // asked for first, so one bad frame cannot stop the game for good
  flashPatrol();
  if (pace.halve && (pace.odd = !pace.odd)) return; // an even 60 a second on a faster screen
  const took = (now - last) / 1000,
    dt = Math.min(0.1, took);
  last = now;
  online.frame(took);
  let inp = readInput();
  if (ending && !ending.away) inp = { ...inp, throttle: 0, brake: 0, steer: 0, handbrake: true, boost: false }; // busted: the car is held
  inp = driverHelp(inp);
  if (cinema.on) cinema.update(dt);
  setMood();
  if (cinema.holds) {
    // the race waits
    acc = 0;
    crowd?.userData.update(Math.min(dt, 0.05), car.mesh.position);
  } else if (replay.playing) {
    replay.update(dt);
  } else if (online.live || (!menuOpen && !resultsOpen && !photo.on)) {
    // an online race waits for nobody
    if (!menuOpen && !resultsOpen) keepUp(dt);
    updateSky(dt);
    updateFlag(dt);
    runLater(dt);
    acc += pacedTime(dt);
    while (acc >= STEP) {
      tick(STEP, inp);
      acc -= STEP;
    }
    battle.draw(dt);
    car.present(acc / STEP);
    if (duel.on) duel.car2.present(acc / STEP);
    race.present(acc / STEP);
    traffic.present(acc / STEP);
    police.present(acc / STEP);
    if (chase.on) chaseFlash();
    const cs = car.state;
    // the nearest other car, for its engine note
    let near = null;
    for (const r of [...race.rivals, ...traffic.cars, ...police.cars]) {
      if (r.kind === 'cow' || r.kind === 'cart') continue; // animals have no engine
      const dx = r.x - cs.x,
        dz = r.z - cs.z,
        dist = Math.hypot(dx, dz);
      if (dist < 90 && (!near || dist < near.dist))
        near = {
          dist,
          v: r.v,
          ease: traffic.cars.includes(r),
          car: ENGINE_OF(r),
          closing: dist > 1 ? ((cs.vx - r.fx * r.v) * dx + (cs.vz - r.fz * r.v) * dz) / dist : 0,
        };
    }
    audio.update({
      rpm: cs.rpm,
      throttle: cs.thr,
      speed: cs.speed,
      slip: cs.slip,
      offRoad: cs.offRoad,
      rain: look.weather === 1,
      boost: cs.boost,
      kerb: cs.kerb,
      limiter: cs.limiter,
      spin: cs.spin,
      lateral: Math.abs(cs.aLat),
      voice: [1, 1.22, 1.1, 1.3, 0.78, 0.62][car.index] ?? 1,
      car: car.index,
      shifting: cs.shifting,
      near,
      inside: cameraMode === 2,
      crowd: crowdNoise(cs),
      sea: world.seaAt(cs.idx),
      calm: Math.max(0, 1 - Math.abs(cs.speed) / 14),
    });
    const c2 = duel.on ? duel.car2.state : null; // split screen: player 2's engine too
    audio.engine2(
      c2 && !menuOpen && !resultsOpen
        ? { rpm: c2.rpm, throttle: c2.thr, car: duel.car2.index, limiter: c2.limiter, shifting: c2.shifting }
        : null,
    );
    audio.siren(
      chase.on && online.live && race.state === 'racing'
        ? chase.me
          ? 0.5
          : chase.caught
            ? 0.5
            : Math.max(0, 1 - chase.dist / 170)
        : race.rule === 'hunt' && race.state === 'racing'
          ? 0.5
          : police.active && police.state === 'chase'
            ? Math.max(0.12, 1 - police.nearest / 170)
            : police.state === 'busted'
              ? 0.5
              : 0,
      sirenShift(cs),
    );
    updateHeli(dt);
    audio.chopper(heli.active ? Math.max(0.08, 1 - heli.dist / 240) : 0);
  }
  car.showCockpit(cameraMode === 2 && !menuOpen && !replay.playing && !photo.on && !(ending && !ending.away));
  ghostDelta = ghost.update();
  updateEffects((menuOpen && !online.live) || replay.playing ? 0 : dt, inp);
  if (watch.n && !menuOpen) watchCamera(dt);
  else if (!replay.playing && !cinema.on) updateCamera(dt);
  rainFx.update(dt, camera, car.state.vx, car.state.vz);
  snowFx.update(dt, camera, renderer.domElement.height);
  if (!menuOpen && !resultsOpen && !photo.on && !replay.playing) storm.update(dt, look.rain, camera);
  crowd?.userData.update(Math.min(dt, 0.05), car.mesh.position);
  world.follow((watched() ?? car).mesh.position);
  updateHud();
  draw();
}
car.looks = looks;
car.setPaint(savedInt('ridgeline-run.paint', 0, PAINTS.length - 1, 0));
car.manual = localStorage.getItem(GEARBOX_KEY) === '1';
document.body.classList.toggle('manual', car.manual);
car.setSetup(setup);
ghost.load();
el('chSend').addEventListener('click', () => {
  chSend();
});
el('chDrop').addEventListener('click', chDrop);
window.addEventListener('hashchange', () => {
  if (/^#ch=/.test(location.hash)) location.reload();
}); // a challenge link pasted into an open game
if (chFresh && chOn())
  setTimeout(() => note(`${challenge.name} challenges you: ${fmt(challenge.time)} on ${ROUTES[route].name}`), 600);
setQuality([0, 1, 2, 3].includes(quality) ? quality : 2);
applyLook(time, weather);
setMenu(true);
// a championship round on the other route: the page reloaded to build it, so carry straight on
// the next championship round starts by itself; on a phone the Start button is needed again, to get full screen back
warmUp();
warmed = true;
heli.loaded.then(() => {
  if (menuOpen) warmUp();
});
// The everyday cars (traffic, patrol cars, parked cars) are fetched behind the menu, ready before they are needed.
loadTraffic(world.envMap).then((t) => {
  world.roadside.userData.park(t);
  if (menuOpen) warmUp();
});
if (localStorage.getItem('ridgeline-run.autostart')) {
  localStorage.removeItem('ridgeline-run.autostart');
  if (!isTouch()) startSession();
}
{
  const v = localStorage.getItem(STEER_KEY);
  touch.kind = steering = v === 'buttons' ? v : 'slide';
  if (v === 'tilt') {
    // iPhones ask again on every visit, and only after a tap
    if (window.DeviceOrientationEvent?.requestPermission)
      window.addEventListener('click', () => setSteering('tilt'), { once: true });
    else setSteering('tilt');
  }
  syncHelp();
}
if (localStorage.getItem(TAUGHT_KEY) === null && !chFresh && !/room|join/i.test(location.hash + location.search))
  el('hello').classList.add('show');
if (online.open()) {
  mode = 5;
  menu.open('event');
  setMenu(true);
}
requestAnimationFrame(frame);

// Debug handle for testing from the browser console:
//   __game.step(120, { throttle: 1 })  runs 2 seconds of driving.
document.getElementById('noStart').style.display = 'none';
window.__game = {
  get festival() {
    return festival;
  },
  car,
  track,
  lap,
  scene,
  camera,
  renderer,
  world,
  effects,
  ghost,
  race,
  traffic,
  replay,
  profile,
  startSession,
  showResults,
  setMenu,
  setEvening,
  setTime,
  setWeather,
  setQuality,
  updateEffects,
  updateSky,
  sky,
  get look() {
    return look;
  },
  get post() {
    return post;
  },
  get menuOpen() {
    return menuOpen;
  },
  battle,
  cinema,
  bots,
  watch,
  watchMove,
  audio,
  slow,
  showPodium,
  lesson,
  driveLine,
  bends,
  touch,
  get help() {
    return helpLevel;
  },
  set help(v) {
    setHelp(v);
  },
  driverHelp,
  career,
  style,
  set rule(v) {
    rule = v;
    careerOn = false;
    dirty = true;
  },
  set rivalCount(v) {
    rivalCount = v;
    dirty = true;
  },
  set careerOn(v) {
    careerOn = v;
    aimCareer();
    dirty = true;
  },
  set battleOn(v) {
    battleOn = v;
    careerOn = false;
    dirty = true;
  },
  police,
  heli,
  wreck,
  crew,
  PIT,
  pads,
  storm,
  applyLook,
  officers,
  online,
  updateHeli,
  pace,
  warmUp,
  set mode(v) {
    mode = v;
    dirty = true;
  },
  get champ() {
    return champ;
  },
  step(n = 1, inp = {}) {
    const i = { throttle: 0, brake: 0, steer: 0, handbrake: false, ...inp };
    for (let k = 0; k < n; k++) tick(STEP, i);
    return { ...car.state };
  },
  pilot: autopilot,
  duel: duel.state,
  split: duel,
  input2,
  get car2() {
    return duel.car2;
  },
  set two(v) {
    twoOn = v;
    if (v) {
      mode = 2;
      dailyOn = false;
      careerOn = false;
    }
    dirty = true;
  },
  drive(n, grade) {
    for (let k = 0; k < n; k++) tick(STEP, { handbrake: false, ...this.pilot(grade) });
    return { ...car.state };
  },
  render() {
    car.present(1);
    race.present(1);
    traffic.present(1);
    police.present(1);
    updateCamera(1);
    world.follow(car.mesh.position);
    updateHud();
    draw();
  },
};
