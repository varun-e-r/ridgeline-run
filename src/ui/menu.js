// The start menu's tabs. Each tab is split into a few short groups, so its choices fit on the screen
// without scrolling. Anything marked data-part="name" is shown only while that group is open.
const KEPT = 'ridgeline-run.menutab'; // choosing a route loads the page again: come back to the same tab

export function createMenu() {
  const tabs = [...document.querySelectorAll('#menuTabs button')],
    panes = [...document.querySelectorAll('#menuBody > [data-pane]')],
    modeOpts = document.getElementById('modeOpts');
  const part = {}; // the open group of each tab
  let modePart = ''; // the group the chosen event is in: its options only show there

  function show(pane, name) {
    part[pane.dataset.pane] = name;
    for (const e of pane.querySelectorAll('[data-part]')) e.hidden = e.dataset.part !== name;
    for (const b of pane.querySelectorAll('.segs button')) {
      b.classList.toggle('on', b.dataset.open === name);
      b.setAttribute('aria-pressed', String(b.dataset.open === name));
    }
    modeOpts.hidden = part.event !== modePart;
  }
  const paneOf = (name) => panes.find((p) => p.dataset.pane === name);
  function open(name) {
    if (!paneOf(name)) name = 'event';
    for (const p of panes) p.hidden = p.dataset.pane !== name;
    for (const t of tabs) {
      t.classList.toggle('on', t.dataset.tab === name);
      t.setAttribute('aria-selected', String(t.dataset.tab === name));
    }
    document.getElementById('menuBody').scrollTop = 0;
    try {
      sessionStorage.setItem(KEPT, name);
    } catch {
      /* not kept */
    }
  }

  document.getElementById('menuTabs').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) open(b.dataset.tab);
  });
  for (const pane of panes) {
    const segs = pane.querySelector('.segs');
    if (!segs) continue;
    segs.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (b) show(pane, b.dataset.open);
    });
    show(pane, segs.querySelector('button').dataset.open);
  }
  let first = 'event';
  try {
    first = sessionStorage.getItem(KEPT) || first;
  } catch {
    /* start with the events */
  }
  open(first);

  return {
    open,
    // opens the groups that hold the chosen event and route
    reveal(event, route) {
      show(paneOf('event'), event);
      show(paneOf('route'), route);
    },
    // event: the group of the chosen event. now: what is chosen, shown under each tab's name
    sync(event, now) {
      modePart = event;
      modeOpts.hidden = part.event !== modePart;
      for (const t of tabs) {
        // separate pieces of text, so that each word can be translated
        const words = (now[t.dataset.tab] || []).flatMap((w, i) => (i ? [' · ', w] : [w]));
        t.querySelector('small').replaceChildren(...words.map((w) => document.createTextNode(w)));
      }
      // online, only the host has the route and weather tabs: leave them if they have gone
      requestAnimationFrame(() => {
        const t = tabs.find((b) => b.classList.contains('on'));
        if (document.body.classList.contains('menu') && !t.offsetParent) open('event');
      });
    },
  };
}
