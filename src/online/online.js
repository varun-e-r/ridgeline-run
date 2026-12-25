// The online part of the menu, and the link between a room (net.js) and the race on the road.
import { createNet, cleanName, cleanCode, MAX_PLAYERS, EMOJI } from './net.js';
import { kindOf, placings, CUP } from './kinds.js';

const NAME_KEY = 'ridgeline-run.name',
  WHERE_KEY = 'ridgeline-run.where';
// game: { limits, route, look(), settings(), names, begin(race), stop(), refresh(), results(), note, beep, changeRoute, place(n, p), sync(race), touch() }
export function createOnline(game) {
  const el = (id) => document.getElementById(id);
  let tells = 0,
    keptLives = 0,
    setFor = 0,
    even = 0; // which race this screen has reported ready for
  let live = 0,
    ran = 0,
    shown = '',
    message = '',
    bad = false,
    same = true,
    teams = false,
    bots = 0,
    emoAt = 0,
    reported = 0;
  const ready = () => {
    if (live && setFor !== live) {
      setFor = live;
      even = 0;
      net.set();
    }
  }; // not looking, or ready: the others need not wait
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) ready();
  });
  const players = new Map(); // who is here, to say who comes and goes

  const net = createNet(
    { ...game.limits, route: game.route, settings: () => ({ ...game.settings(), same, teams, bots }) },
    {
      change(room) {
        const before = new Map(players);
        players.clear();
        for (const p of room.players) if (!p.bot) players.set(p.n, p.name);
        if (before.size) {
          for (const [n, name] of players)
            if (!before.has(n) && n !== net.n) {
              game.note(`${name} has joined`);
              game.beep(660, 0.15);
            }
          for (const [n, name] of before) if (!players.has(n) && n !== net.n) game.note(`${name} has left`);
        }
        same = room.settings.same;
        teams = room.settings.teams;
        bots = room.settings.bots;
        const R = room.race;
        const inIt = R && R.cars.some((c) => c.n === net.n);
        if (R && inIt && !R.final && !R.out.includes(net.n) && R.done[net.n] === undefined && ran !== R.id) {
          ran = live = R.id;
          reported = 0;
          setFor = 0;
          even = 0;
          game.begin(R, net.n);
          if (document.hidden) setTimeout(ready, 0);
        } else if (live && (!R || R.id !== live)) {
          live = 0;
          game.stop();
        } // the race we were in is no more
        if (live && R) game.sync(R, net.n);
        draw();
      },
      status(text, isBad = false) {
        message = text;
        bad = isBad;
        if (live && text) game.note(text);
        draw();
      },
      closed(why) {
        message = why;
        bad = true;
        players.clear();
        ran = 0;
        if (live) {
          live = 0;
          game.stop();
        }
        game.note(why);
        draw();
      },
      position(n, p) {
        if (live && p[0] === live && net.room?.race?.at) game.place(n, p);
      }, // nothing counts before the shared clock is set
      route(v) {
        game.changeRoute(v);
      },
      botResult: (n) => game.botResult(n),
      act(n, a) {
        if (live && a[0] === live && net.room?.race?.at) game.act(n, a.slice(1));
      },
      emo(n, e) {
        const name = players.get(n);
        if (!name) return;
        game.say(n, name, EMOJI[e]);
      },
    },
  );

  // ---------- the menu ----------
  const nameBox = el('onName'),
    codeBox = el('onCode');
  nameBox.value = cleanName(localStorage.getItem(NAME_KEY) || '');
  const who = () => ({
    name: cleanName(nameBox.value) || `Driver ${1 + Math.floor(Math.random() * 99)}`,
    ...game.look(),
  });
  function nameReady() {
    const w = who();
    nameBox.value = w.name;
    localStorage.setItem(NAME_KEY, w.name);
    return w;
  }
  el('onCreate').addEventListener('click', () => {
    if (!net.busy) net.create(nameReady());
    draw();
  });
  function join() {
    const code = cleanCode(codeBox.value);
    codeBox.value = code;
    if (code.length !== 5) {
      message = 'The room code is five letters.';
      bad = true;
      draw();
      codeBox.focus();
      return;
    }
    if (!net.busy) net.join(code, nameReady());
    draw();
  }
  el('onJoin').addEventListener('click', join);
  codeBox.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') join();
  });
  codeBox.addEventListener('input', () => {
    const c = cleanCode(codeBox.value);
    if (c !== codeBox.value) codeBox.value = c;
  });
  nameBox.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') nameBox.blur();
  });
  nameBox.addEventListener('change', () => {
    const w = nameReady();
    if (net.room) net.setMe(w);
  });
  el('onLeave').addEventListener('click', leave);
  el('onCancel').addEventListener('click', leave);
  el('onEnd').addEventListener('click', () => net.endRace());
  el('onSame').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) {
      same = b.dataset.v === '1';
      push();
      draw();
    }
  });
  el('onTeams').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) {
      teams = b.dataset.v === '1';
      push();
      draw();
    }
  });
  el('onBots').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) {
      bots = Number(b.dataset.v);
      push();
      draw();
    }
  });
  for (const bar of document.querySelectorAll('.emoBar')) {
    EMOJI.forEach((ch, i) => {
      const b = document.createElement('button');
      b.textContent = ch;
      b.dataset.e = String(i);
      b.setAttribute('aria-label', 'Send ' + ch);
      bar.append(b);
    });
    bar.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (b) sendEmo(Number(b.dataset.e));
    });
  }
  function sendEmo(i) {
    const t = performance.now();
    if (!net.room || t - emoAt < 1300) return false;
    if (!net.sendEmo(i)) return false;
    emoAt = t;
    game.say(net.n, 'You', EMOJI[i]);
    return true;
  }
  const link = () => `${location.origin}${location.pathname}?room=${net.room.code}`;
  el('onShare').addEventListener('click', async () => {
    if (!net.room) return;
    const url = link(),
      btn = el('onShare');
    if (game.touch() && navigator.share) {
      try {
        await navigator.share({ title: 'Ridgeline Run', text: `Race me on Ridgeline Run. Room ${net.room.code}`, url });
        return;
      } catch (e) {
        if (e?.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      btn.textContent = 'Link copied — send it to your friends';
    } catch {
      el('onLink').style.display = '';
      el('onLink').value = url;
      el('onLink').select();
      btn.textContent = 'Copy the link below';
    }
    setTimeout(() => {
      btn.textContent = 'Copy invite link';
    }, 2600);
  });
  function leave() {
    if (live) {
      live = 0;
      game.stop();
    }
    net.leave();
    players.clear();
    ran = 0;
    message = '';
    draw();
  }

  function push() {
    if (!net.room) return;
    net.setMe({ ...game.look(), name: cleanName(nameBox.value) || net.mine?.name });
    if (net.host && !live) net.setSettings({ ...game.settings(), same, teams, bots });
  }

  const racing = () => {
    const R = net.room?.race;
    return !!R && !R.final;
  };
  const text = (tag, t, cls = '') => {
    const e = document.createElement(tag);
    e.textContent = t;
    if (cls) e.className = cls;
    return e;
  };
  function draw() {
    const room = net.room,
      S = room?.settings,
      N = game.names;
    el('onOut').style.display = room || net.busy ? 'none' : '';
    el('onCancel').style.display = !room && net.busy ? '' : 'none';
    el('onIn').style.display = room ? '' : 'none';
    el('onMsg').textContent = message;
    el('onMsg').className = bad ? 'bad' : '';
    el('onMsg').style.display = message ? '' : 'none';
    document.body.classList.toggle('inroom', !!room);
    document.body.classList.toggle('guest', !!room && !net.host); // in a room, only the host chooses the race, laps, route and weather
    if (room) {
      el('onRoom').textContent = room.code;
      const list = el('onList');
      list.textContent = '';
      const bots = room.players.filter((p) => p.bot);
      for (const p of room.players.filter((p) => !p.bot).sort((a, b) => b.pts - a.pts || a.n - b.n)) {
        const row = text('div', '', p.n === net.n ? 'you' : ''),
          dot = text('i', '');
        dot.style.background = N.paints[p.paint].css;
        const out = racing() && !room.race.cars.some((c) => c.n === p.n);
        row.append(
          dot,
          text('b', p.name),
          text(
            'small',
            `${p.host ? 'host · ' : ''}${N.cars[S.same ? (room.players.find((q) => q.host)?.car ?? p.car) : p.car]}`,
          ),
          text(
            'span',
            racing() ? (out ? 'waiting' : 'racing') : p.ready ? 'ready ✓' : 'not ready',
            p.ready || racing() ? 'ok' : '',
          ),
          text('em', `${p.pts} pts`),
        );
        if (net.host && !p.host) {
          const k = text('button', '✕');
          k.title = `Remove ${p.name}`;
          k.setAttribute('aria-label', k.title);
          k.addEventListener('click', () => net.kick(p.n));
          row.append(k);
        }
        list.append(row);
      }
      if (bots.length) {
        // the computer drivers share one line, so the list stays short on a phone
        const row = text('div', '', 'bots');
        row.append(
          text('b', `${bots.length} computer driver${bots.length > 1 ? 's' : ''}`),
          text('small', bots.map((b) => (b.pts ? `${b.name} ${b.pts}` : b.name)).join(', ')),
        );
        list.append(row);
      }
      const free = MAX_PLAYERS - room.players.filter((p) => !p.bot).length;
      list.append(text('div', free ? `${free} more can join` : 'The room is full', 'free'));
      el('onPlan').textContent =
        `${S.teams ? 'Red v blue · ' : ''}${kindOf(S.kind).name}${S.kind === 'cup' ? ` round ${((room.cup?.round ?? 0) % CUP.length) + 1} of ${CUP.length}` : ''} · ${N.routes[S.route]}${kindOf(S.kind).laps ? ` · ${S.laps} lap${S.laps > 1 ? 's' : ''}` : ''}${S.kind === 'cup' ? '' : ` · ${N.times[S.time]} · ${N.weathers[S.weather]}`}${net.host ? '' : ' (the host chooses)'}`;
      el('onSame').style.display = net.host ? '' : 'none';
      for (const id of ['onBots', 'onBotsLabel'])
        el(id).style.display = net.host && !['chase', 'cruise'].includes(S.kind) ? '' : 'none';
      for (const b of el('onBots').children) b.classList.toggle('on', Number(b.dataset.v) === S.bots);
      el('onTeams').style.display = net.host && ['race', 'battle', 'cup'].includes(S.kind) ? '' : 'none';
      for (const b of el('onTeams').children) b.classList.toggle('on', (b.dataset.v === '1') === S.teams);
      for (const b of el('onSame').children) b.classList.toggle('on', (b.dataset.v === '1') === S.same);
      el('onEnd').style.display = net.host && racing() ? '' : 'none';
    }
    game.refresh();
    const key = JSON.stringify([
      room?.race?.id,
      room?.race?.done,
      room?.race?.out,
      room?.race?.final,
      room?.race?.ko,
      room?.players?.map((p) => [p.n, p.pts]),
    ]);
    if (key !== shown) {
      shown = key;
      if (live) game.results();
    }
  }

  return {
    net,
    push,
    draw,
    leave,
    emo: sendEmo,
    get live() {
      return live > 0;
    },
    get room() {
      return net.room;
    },
    get myN() {
      return net.n;
    },
    // seconds since the green light, the same on every player's computer; below zero before it
    time() {
      const R = net.room?.race;
      return R?.at ? (net.now() - R.at) / 1000 : -99;
    },
    get waiting() {
      return live > 0 && !net.room?.race?.at;
    },
    // every frame: once the picture runs evenly after loading, this player is ready for the lights
    frame(dt) {
      if (!live || setFor === live) return;
      even = dt < 0.25 ? even + 1 : 0;
      if (even >= 4) ready();
    },
    // the big button of the menu
    button() {
      const r = net.room;
      if (!r) return { hidden: true };
      if (live) return { text: 'Back to the race' };
      if (racing()) return { text: 'A race is on — you are in the next one', off: true };
      if (net.host) {
        const people = r.players.filter((p) => !p.bot),
          n = people.length,
          k = people.filter((p) => p.ready).length;
        return r.players.length < 2
          ? { text: 'Waiting for someone to join', off: true }
          : { text: `Start the race (${k} of ${n} ready)` };
      }
      return { text: net.mine?.ready ? 'Ready ✓ — waiting for the host' : "I'm ready" };
    },
    press() {
      if (!net.room || live || racing()) return;
      if (net.host) net.start();
      else net.ready(!net.mine?.ready);
    },
    finished(time, best) {
      if (reported !== live) {
        reported = live;
        net.finished(time, best);
      }
    },
    back() {
      live = 0;
      draw();
    },
    act(a) {
      if (live && net.room?.race?.at) net.sendAct([live, ...a]);
    },
    // twenty times a second while racing
    // more: what else to remember if the page is loaded again: penalty, best lap, hits left
    tell(s, prog, flags, more) {
      if (!live || !net.room?.race?.at) return;
      if (tells++ % 10 === 0 || more.lives !== keptLives) {
        keptLives = more.lives; // a lost life is kept at once: loading the page again must not give it back
        try {
          sessionStorage.setItem(
            WHERE_KEY,
            JSON.stringify({ ...more, id: live, prog: Math.round(prog), lat: Math.max(-3, Math.min(3, s.lat)) }),
          );
        } catch {
          /* not kept */
        }
      }
      net.sendPos([
        live,
        Math.round(net.now()),
        +s.x.toFixed(2),
        +s.z.toFixed(2),
        +(s.yaw % (Math.PI * 2)).toFixed(3),
        +s.vx.toFixed(2),
        +s.vz.toFixed(2),
        +(s.yawRate || 0).toFixed(3),
        +s.speed.toFixed(2),
        Math.round(prog),
        +(s.steer || 0).toFixed(2),
        flags,
      ]);
    },
    // where this player had got to in this race, if the page was loaded again in the middle of it
    where(N) {
      let w = null;
      try {
        w = JSON.parse(sessionStorage.getItem(WHERE_KEY));
      } catch {
        /* none */
      }
      return w &&
        w.id === live &&
        Number.isInteger(w.prog) &&
        w.prog > -60 &&
        w.prog < N * 99 &&
        Number.isFinite(w.lat) &&
        Number.isFinite(w.pen)
        ? w
        : null;
    },
    // the finishing order so far
    table() {
      const R = net.room?.race;
      if (!R) return [];
      const order = placings(
        R.kind,
        R.cars.map((c) => c.n),
        R,
      );
      const rank = (c) => (R.done[c.n] !== undefined ? 0 : R.out.includes(c.n) ? 2 : 1);
      const pts = new Map(net.room.players.map((p) => [p.n, p.pts]));
      const at = (c) => {
        const k = order.indexOf(c.n);
        return R.final || rank(c) === 0 ? (k < 0 ? 99 : k) : rank(c) === 1 ? 40 : k < 0 ? 99 : 50 + k;
      }; // while it is still on: those home, those on the road, those who are out
      return [...R.cars]
        .sort((a, b) => at(a) - at(b))
        .map((c) => ({
          // a place is only certain once the race is over, or for a car that is home in a plain race
          place: order.includes(c.n) ? order.indexOf(c.n) + 1 + (rank(c) === 2 && !R.final ? stillOn(R) : 0) : 0,
          name: c.name,
          you: c.n === net.n,
          car: N_(c.car),
          time: R.done[c.n],
          best: R.best[c.n],
          ko: R.ko[c.n],
          state: rank(c),
          pts: pts.get(c.n),
          team: R.teams ? c.team : undefined,
          n: c.n,
        }));
    },
    // the page has just opened: an invite link, or a room we were in before the page was loaded again
    open() {
      const q = new URLSearchParams(location.search),
        code = cleanCode(q.get('room'));
      if (q.has('room')) {
        q.delete('room');
        history.replaceState(null, '', location.pathname + (q.size ? `?${q}` : '') + location.hash);
      }
      if (code.length === 5) {
        let was = null;
        try {
          was = JSON.parse(sessionStorage.getItem('ridgeline-run.room'));
        } catch {
          /* none */
        }
        if (was?.code === code && net.resume()) return true;
        codeBox.value = code;
        message = `You are invited to room ${code}. Type your name and press Join.`;
        draw();
        setTimeout(() => {
          el('onlineBox').scrollIntoView({ block: 'nearest' });
          if (!game.touch()) (nameBox.value ? el('onJoin') : nameBox).focus();
        }, 60);
        return true;
      }
      const back = net.resume();
      draw();
      return back;
    },
  };
  function stillOn(R) {
    return R.cars.filter((c) => R.done[c.n] === undefined && !R.out.includes(c.n)).length;
  }
  function N_(i) {
    return game.names.cars[i];
  }
}
