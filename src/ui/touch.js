// The controls on a phone or tablet. Each finger holds one button, and may slide from left to right on the
// steering pad, or from one pedal to the other, without being lifted. A finger that drifts off keeps its hold.
// game: { keys, press(code) for buttons that act once, start() on any touch, buzz() a light tap }
export function createTouch(game) {
  const root = document.getElementById('touch'),
    buttons = [...root.querySelectorAll('[data-k]')],
    fingers = new Map(); // finger -> the button it holds

  function hold(id, b) {
    const was = fingers.get(id);
    if (was === b) return;
    if (b) fingers.set(id, b);
    else fingers.delete(id);
    if (was && ![...fingers.values()].includes(was)) {
      game.keys.delete(was.dataset.k);
      was.classList.remove('down');
    }
    if (b) {
      game.keys.add(b.dataset.k);
      b.classList.add('down');
      game.buzz();
    }
  }
  // which button of the same pad is nearest to the finger
  function nearest(b, x, y) {
    const away = (o) => {
      const r = o.getBoundingClientRect();
      return Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
    };
    const pad = buttons.filter((o) => o.dataset.pad === b.dataset.pad);
    const best = pad.reduce((a, o) => (away(o) < away(a) ? o : a), b);
    return best;
  }

  root.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('[data-k]');
    if (!b) return;
    e.preventDefault();
    game.start();
    if (b.dataset.tap) {
      b.classList.add('down');
      setTimeout(() => b.classList.remove('down'), 120);
      game.buzz();
      game.press(b.dataset.k);
    } else hold(e.pointerId, b);
  });
  window.addEventListener('pointermove', (e) => {
    const b = fingers.get(e.pointerId);
    if (b?.dataset.pad) hold(e.pointerId, nearest(b, e.clientX, e.clientY));
  });
  for (const ev of ['pointerup', 'pointercancel']) window.addEventListener(ev, (e) => hold(e.pointerId, null));
  root.addEventListener('contextmenu', (e) => e.preventDefault());

  const nitro = root.querySelector('.nitro');
  let shown = -1;
  return {
    // how full the bottle is: the ring round the nitro button
    nitro(k) {
      const v = Math.round(k * 50) / 50;
      if (v === shown) return;
      shown = v;
      nitro.style.setProperty('--full', `${v * 360}deg`);
    },
    // the menu has opened, or the game has lost the screen: nothing is held any more
    clear() {
      for (const id of [...fingers.keys()]) hold(id, null);
    },
  };
}
