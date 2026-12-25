// Game controllers and steering wheels.
// A controller works as soon as a button is pressed. Every make of wheel numbers its pedals and paddles
// differently, so a wheel is set up once by turning it and pressing each pedal; that is remembered.
const KEY = 'ridgeline-run.wheel',
  FEEL_KEY = 'ridgeline-run.padfeel',
  BUZZ_KEY = 'ridgeline-run.buzz';
const WHEELISH =
  /wheel|racing|driving force|g2[579]|g9[0-9]{2}|thrustmaster|t150|t248|t300|tmx|fanatec|moza|simagic|hori.*(rwa|racing)|pedal/i;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const STEPS = [
  ['rest', 'Hold the wheel straight and take your feet off the pedals.'],
  ['left', 'Turn the wheel left, as far as you want to turn it in the tightest bend, and hold it there.'],
  ['right', 'Now the same to the right, and hold it there.'],
  ['throttle', 'Press the accelerator to the floor and hold it there.'],
  ['brake', 'Press the brake to the floor and hold it there.'],
  ['up', 'Press the button or paddle for the next gear up.'],
  ['down', 'Press the one for a gear down.'],
  ['handbrake', 'Press a button for the handbrake.'],
  ['boost', 'Press a button for nitro.'],
];

function readSaved() {
  try {
    const b = JSON.parse(localStorage.getItem(KEY));
    return b && b.steer && typeof b.steer.id === 'string' && Number.isInteger(b.steer.axis) ? b : null;
  } catch {
    return null;
  }
}

export function createPads({ key, onFound, onLost, onWizard, menuRoot }) {
  let bind = readSaved(),
    feel = clamp(Number(localStorage.getItem(FEEL_KEY) ?? 1) || 0, 0, 2),
    buzzOn = localStorage.getItem(BUZZ_KEY) !== '0';
  const list = () => {
    try {
      return navigator.getGamepads ? [...navigator.getGamepads()].filter((p) => p && p.connected !== false) : [];
    } catch {
      return [];
    }
  };
  const first = new Map(); // the value each axis had when it was first seen
  const held = new Map(); // which buttons were down last time, so a press counts once
  let split = false; // two players: the first controller is player 1's, the second player 2's
  const players = (pads) => pads.filter((p) => !isWheel(p));
  let used = -1e9,
    lastBuzz = 0,
    wiz = null,
    navAt = 0,
    navDir = '';

  // An axis says 0 until it is touched for the first time, which would look like a half-pressed pedal.
  function axis(p, a) {
    const k = `${p.index}/${a}`,
      v = p.axes[a] ?? 0;
    if (!first.has(k)) first.set(k, { v, moved: false });
    const f = first.get(k);
    if (!f.moved && Math.abs(v - f.v) > 0.02) f.moved = true;
    return { v, moved: f.moved };
  }
  const find = (pads, b) => b && pads.find((p) => p.id === b.id);
  const isWheel = (p) =>
    bind
      ? [bind.steer, bind.throttle, bind.brake].some((b) => b?.id === p.id) ||
        (p.mapping !== 'standard' && WHEELISH.test(p.id))
      : p.mapping !== 'standard' && (WHEELISH.test(p.id) || p.axes.length !== 4);
  function amount(pads, b) {
    // how far a pedal is down, 0..1
    const p = find(pads, b);
    if (!p) return 0;
    if (b.button !== undefined) return p.buttons[b.button]?.value || 0;
    const { v, moved } = axis(p, b.axis);
    if (!moved) return 0;
    const k = (v - b.rest) / (b.full - b.rest);
    return k < 0.04 ? 0 : clamp((k - 0.04) / 0.92, 0, 1);
  }
  const down = (pads, b) => {
    const p = find(pads, b);
    return !!p && !!p.buttons[b.button]?.pressed;
  };
  function pressed(id, on) {
    const was = held.get(id);
    held.set(id, on);
    return on && !was;
  }

  // Adds the controller or wheel to what the keyboard is doing. where: 'drive', 'menu' or 'other'.
  function read(input, where) {
    const pads = list();
    if (wiz) {
      wizard(pads);
      return 0;
    }
    let shift = 0;
    const wheel = bind && find(pads, bind.steer);
    if (wheel) {
      const { v } = axis(wheel, bind.steer.axis),
        b = bind.steer,
        d = v - b.mid;
      let s = Math.sign(d) === Math.sign(b.right - b.mid) ? d / (b.right - b.mid) : -d / (b.left - b.mid);
      s = clamp(s, -1, 1);
      if (Math.abs(s) > 0.006 && !input.steer) input.steer = s;
      const t = amount(pads, bind.throttle),
        br = amount(pads, bind.brake);
      input.throttle = Math.max(input.throttle, t);
      input.brake = Math.max(input.brake, br);
      if (bind.handbrake && down(pads, bind.handbrake)) input.handbrake = true;
      if (bind.boost && down(pads, bind.boost)) input.boost = true;
      if (bind.up && pressed('w-up', down(pads, bind.up))) shift = 1;
      if (bind.down && pressed('w-down', down(pads, bind.down))) shift = -1;
      if (Math.abs(s) > 0.05 || t > 0.05 || br > 0.05) used = performance.now();
    }
    for (const p of pads) {
      if (isWheel(p)) continue;
      if (split && where === 'drive' && p !== players(pads)[0]) continue;
      const B = (i) => !!p.buttons[i]?.pressed,
        V = (i) => p.buttons[i]?.value || 0,
        once = (i) => pressed(`${p.index}/${i}`, B(i));
      const x = p.axes[0] || 0,
        y = p.axes[1] || 0;
      if (Math.abs(x) > 0.3 || Math.abs(y) > 0.3 || p.buttons.some((b) => b.pressed)) used = performance.now();
      const hit = p.buttons.map((_, i) => once(i));
      if (where === 'drive') {
        // a gentle middle and full lock at the end of the stick
        const m = clamp((Math.abs(x) - 0.1) / 0.86, 0, 1),
          s = Math.sign(x) * m ** [2, 1.5, 1][feel] + (B(15) ? 1 : 0) - (B(14) ? 1 : 0);
        if (s && !input.steer) input.steer = clamp(s, -1, 1);
        input.throttle = Math.max(input.throttle, V(7));
        input.brake = Math.max(input.brake, V(6));
        input.handbrake = input.handbrake || B(0);
        input.boost = input.boost || B(2);
        if (hit[5]) shift = 1;
        if (hit[4]) shift = -1;
        if (hit[3]) key('KeyC'); // top face button: camera
        if (hit[1]) key('KeyR'); // right face button: back on the road
        if (hit[8] || hit[12]) key('KeyL'); // headlights
        if (hit[9]) key('Escape'); // pause
        if (hit[13] || hit[10] || hit[11]) key('KeyZ'); // battle races: use the power you hold
      } else if (where === 'menu') {
        const now = performance.now(),
          dir =
            B(12) || y < -0.6
              ? 'up'
              : B(13) || y > 0.6
                ? 'down'
                : B(14) || x < -0.6
                  ? 'left'
                  : B(15) || x > 0.6
                    ? 'right'
                    : '';
        if (dir && (dir !== navDir || now > navAt)) {
          move(dir);
          navAt = now + (dir !== navDir ? 380 : 130);
        }
        navDir = dir;
        if (hit[0]) {
          const a = current();
          if (a) a.click();
          else key('Enter');
        }
        if (hit[9]) key(menuRoot()?.id === 'menu' ? 'Escape' : 'Enter');
        if (hit[1]) key('Escape');
      } else if (hit[0] || hit[1] || hit[9]) key('Escape'); // replay and photo mode
    }
    return shift;
  }

  // ----- moving round the menu with the stick or the cross -----
  const choices = () =>
    [...(menuRoot()?.querySelectorAll('button') || [])].filter((e) => e.offsetParent && !e.disabled);
  const current = () => {
    const a = document.activeElement;
    return a && menuRoot()?.contains(a) && a.tagName === 'BUTTON' && a.offsetParent ? a : null;
  };
  function move(dir) {
    const all = choices();
    if (!all.length) return;
    const from = current();
    let best = from ? null : all.find((e) => e.id === 'go' || e.id === 'resAgain') || all[0];
    if (from) {
      const r = from.getBoundingClientRect(),
        cx = r.left + r.width / 2,
        cy = r.top + r.height / 2;
      let score = 1e9;
      for (const e of all) {
        if (e === from) continue;
        const q = e.getBoundingClientRect(),
          dx = q.left + q.width / 2 - cx,
          dy = q.top + q.height / 2 - cy;
        const along = dir === 'up' ? -dy : dir === 'down' ? dy : dir === 'left' ? -dx : dx;
        const across = dir === 'up' || dir === 'down' ? Math.max(0, q.left - cx, cx - q.right) : Math.abs(dy);
        if (along < 4 || ((dir === 'left' || dir === 'right') && across > r.height * 0.7)) continue;
        const sc = along + across * 2;
        if (sc < score) {
          score = sc;
          best = e;
        }
      }
    }
    if (!best) return;
    document.body.classList.add('padnav');
    best.focus({ preventScroll: true });
    best.scrollIntoView({ block: 'nearest' });
  }
  window.addEventListener('pointermove', () => document.body.classList.remove('padnav'), { passive: true });

  // ----- setting up a wheel -----
  function startWizard() {
    wiz = { step: 0, out: {}, track: new Map(), still: 0, last: performance.now(), wait: true };
    say();
  }
  function stopWizard() {
    wiz = null;
    held.clear();
    onWizard(null);
  }
  function say(extra = '') {
    onWizard({ n: wiz.step + 1, of: STEPS.length, text: STEPS[wiz.step][1], extra, canSkip: wiz.step >= 5 });
  }
  function next() {
    wiz.step++;
    wiz.still = 0;
    wiz.track.clear();
    if (wiz.step >= STEPS.length) {
      bind = wiz.out;
      localStorage.setItem(KEY, JSON.stringify(bind));
      stopWizard();
      onFound('Steering wheel ready', true);
      return;
    }
    say();
  }
  function wizard(pads) {
    const W = wiz,
      name = STEPS[W.step][0],
      now = performance.now(),
      dt = Math.min(100, now - W.last);
    W.last = now;
    if (!pads.length) {
      if (!W.none) {
        W.none = true;
        say('Nothing found yet. Plug the wheel in and press any button on it.');
      }
      return;
    }
    if (W.none) {
      W.none = false;
      say();
    }
    let moving = false;
    for (const p of pads)
      p.axes.forEach((raw, a) => {
        axis(p, a);
        const k = `${p.index}/${a}`;
        let t = W.track.get(k);
        if (!t) W.track.set(k, (t = { p, a, v: raw, start: raw }));
        if (name === 'brake' && W.out.throttle.id === p.id && W.out.throttle.axis === a) t.start = W.out.throttle.rest; // known from the last step
        const d = Math.abs(raw - t.v);
        t.p = p;
        if (d > 0.008) {
          t.v = raw;
          if (d > 0.02) moving = true;
        }
      });
    W.still = moving ? 0 : W.still + dt;
    const axes = [...W.track.values()],
      S = W.out.steer;
    const btn = () => {
      for (const p of pads)
        for (let i = 0; i < p.buttons.length; i++)
          if (pressed(`z${p.index}/${i}`, !!p.buttons[i].pressed)) return { id: p.id, button: i };
      return null;
    };
    if (name === 'rest') {
      btn();
      if (W.still > 1500) {
        W.mid = new Map(axes.map((t) => [`${t.p.id}/${t.a}`, t.v]));
        next();
      }
      return;
    }
    if (name === 'left' || name === 'right') {
      btn();
      const off = (t) => t.v - (W.mid.get(`${t.p.id}/${t.a}`) ?? 0);
      const t =
        name === 'left'
          ? axes.reduce((b, q) => (!b || Math.abs(off(q)) > Math.abs(off(b)) ? q : b), null)
          : axes.find((q) => q.p.id === S.id && q.a === S.axis);
      if (!t || Math.abs(off(t)) < 0.1 || W.still < 900) return;
      if (name === 'left') W.out.steer = { id: t.p.id, axis: t.a, mid: W.mid.get(`${t.p.id}/${t.a}`) ?? 0, left: t.v };
      else {
        if (Math.sign(off(t)) === Math.sign(S.left - S.mid)) return;
        S.right = t.v;
      }
      next();
      return;
    }
    if (name === 'throttle' || name === 'brake') {
      const b = btn();
      if (b) {
        W.out[name] = b;
        next();
        return;
      }
      if (W.still < 450) return;
      if (!W.pedal) {
        // held down: whichever axis has moved furthest is the pedal
        const t = axes
          .filter((q) => !(q.p.id === S.id && q.a === S.axis))
          .reduce((m, q) => (!m || Math.abs(q.v - q.start) > Math.abs(m.v - m.start) ? q : m), null);
        if (!t || Math.abs(t.v - t.start) < 0.4) return;
        W.pedal = { t, full: t.v };
        say('Good. Now let go of it.');
        return;
      }
      const { t, full } = W.pedal;
      if (Math.abs(t.v - full) < 0.4) return;
      const T = W.out.throttle;
      W.pedal = null;
      if (
        name === 'brake' &&
        T.id === t.p.id &&
        T.axis === t.a &&
        Math.sign(T.full - T.rest) === Math.sign(full - t.v)
      ) {
        W.track.clear();
        say('That was the accelerator again. Press the brake.');
        return;
      }
      W.out[name] = { id: t.p.id, axis: t.a, rest: t.v, full };
      next();
      return;
    }
    const b = btn();
    if (b) {
      W.out[name] = b;
      next();
    }
  }

  // ----- vibration -----
  // light: the fine buzz of a kerb or a slide; heavy: the thump of a knock or rough ground (0..1 each)
  function buzz(light, heavy) {
    const now = performance.now();
    if (!buzzOn || now - lastBuzz < 45 || (light < 0.06 && heavy < 0.06)) return;
    lastBuzz = now;
    if (now - used < 20000)
      for (const p of list()) {
        const m = p.vibrationActuator;
        if (m?.playEffect)
          m.playEffect('dual-rumble', {
            duration: 90,
            weakMagnitude: clamp(light, 0, 1),
            strongMagnitude: clamp(heavy, 0, 1),
          }).catch(() => {});
        else p.hapticActuators?.[0]?.pulse?.(clamp(Math.max(light, heavy), 0, 1), 90);
      }
    // phones that can, shake on knocks and rough ground only
    if (heavy > 0.3 && navigator.vibrate && document.body.classList.contains('touch'))
      navigator.vibrate(Math.round(20 + heavy * 50));
  }

  window.addEventListener('gamepadconnected', (e) => {
    const p = e.gamepad,
      w = isWheel(p);
    onFound(
      w
        ? bind
          ? 'Steering wheel connected'
          : 'Steering wheel found — set it up under Controls in the menu'
        : 'Controller connected',
      w,
    );
  });
  window.addEventListener('gamepaddisconnected', (e) => {
    for (const k of [...first.keys()]) if (k.startsWith(`${e.gamepad.index}/`)) first.delete(k);
    onLost(performance.now() - used < 8000);
  });

  return {
    read,
    buzz,
    startWizard,
    stopWizard,
    set split(v) {
      split = !!v;
    },
    // player 2: the second controller (or the only one, if a wheel is player 1's), driving only
    // use: what to do when the gear-up button is pressed, which fires a power
    readSecond(input, use) {
      const all = list(),
        ps = players(all),
        p = bind && find(all, bind.steer) ? ps[0] : ps[1];
      if (!p) return;
      const B = (i) => !!p.buttons[i]?.pressed,
        V = (i) => p.buttons[i]?.value || 0,
        x = p.axes[0] || 0;
      const m = clamp((Math.abs(x) - 0.1) / 0.86, 0, 1),
        s = Math.sign(x) * m ** [2, 1.5, 1][feel] + (B(15) ? 1 : 0) - (B(14) ? 1 : 0);
      if (s && !input.steer) input.steer = clamp(s, -1, 1);
      input.throttle = Math.max(input.throttle, V(7));
      input.brake = Math.max(input.brake, V(6));
      input.handbrake = input.handbrake || B(0);
      input.boost = input.boost || B(2);
      if (pressed('p2-use', B(5))) use?.();
    },
    skip() {
      if (wiz && wiz.step >= 5) next();
    },
    get busy() {
      return !!wiz;
    },
    get feel() {
      return feel;
    },
    set feel(v) {
      feel = v;
      localStorage.setItem(FEEL_KEY, String(v));
    },
    get buzzOn() {
      return buzzOn;
    },
    set buzzOn(v) {
      buzzOn = !!v;
      localStorage.setItem(BUZZ_KEY, v ? '1' : '0');
    },
    get binding() {
      return bind;
    },
    forget() {
      bind = null;
      localStorage.removeItem(KEY);
    },
    status() {
      const pads = list(),
        w = pads.filter(isWheel),
        c = pads.filter((p) => !isWheel(p));
      if (w.length)
        return bind && find(pads, bind.steer)
          ? 'Steering wheel connected and ready.'
          : 'Steering wheel found. Set it up below.';
      return c.length
        ? 'Controller connected.'
        : 'No controller found. Plug one in or pair it, then press any button on it.';
    },
  };
}
