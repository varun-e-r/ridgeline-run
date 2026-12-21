// Installing the game like an app, and saving it so it plays without internet.
// The offline helper (public/sw.js) does the saving; this file is the menu side of it.
const MB = (b) => `${Math.round(b / 1e6)} MB`;

export function setupOffline({ note }) {
  const row = document.getElementById('appRow'),
    installBtn = document.getElementById('appInstall');
  const saveBtn = document.getElementById('appSave'),
    msg = document.getElementById('appMsg');
  const say = (t, bad = false) => {
    msg.textContent = t;
    msg.style.display = t ? 'block' : 'none';
    msg.classList.toggle('bad', bad);
  };
  const standalone = () =>
    window.matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches ||
    navigator.standalone === true;
  const apple =
    /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let ask = null,
    saving = false,
    state = null;

  // the offline helper only runs from a real web address, never from a file on the computer
  const canHelp =
    'serviceWorker' in navigator && window.isSecureContext && location.protocol !== 'file:' && !import.meta.env.DEV;
  if (!canHelp) {
    row.style.display = 'none';
    return { state: () => null };
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    ask = e;
    sync();
  });
  window.addEventListener('appinstalled', () => {
    ask = null;
    note?.('Ridgeline Run is on your home screen now.');
    sync();
  });

  function sync() {
    installBtn.style.display = standalone() ? 'none' : '';
    installBtn.firstChild.textContent = 'Install the app';
    if (saving) saveBtn.firstChild.textContent = 'Saving…';
    else if (state && state.finished && state.done >= state.total)
      saveBtn.firstChild.textContent = 'Saved for offline play';
    else saveBtn.firstChild.textContent = 'Save for offline play';
    saveBtn.querySelector('small').textContent = state
      ? state.done >= state.total
        ? 'Plays without internet'
        : `${MB(state.done)} of ${MB(state.total)} saved`
      : 'About 36 MB';
  }

  installBtn.addEventListener('click', async () => {
    if (ask) {
      const a = ask;
      ask = null;
      a.prompt();
      const r = await a.userChoice.catch(() => null);
      if (r?.outcome === 'accepted') {
        say('');
        startSave();
      }
      sync();
      return;
    }
    // browsers that never offer it: tell how to do it by hand
    if (apple)
      say(
        'On iPhone and iPad: tap the Share button, then "Add to Home Screen". The game then opens from its own icon, full screen.',
      );
    else
      say(
        'Open your browser\'s menu (⋮ or ⋯) and choose "Install app" or "Add to Home screen". If neither is there, this browser cannot install it, but "Save for offline play" still works.',
      );
  });

  saveBtn.addEventListener('click', () => startSave());

  async function helper() {
    const reg = await navigator.serviceWorker.ready;
    return reg.active;
  }
  async function startSave() {
    if (saving) return;
    if (!navigator.onLine) {
      say('No internet right now. Connect once to save the game.', true);
      return;
    }
    saving = true;
    sync();
    say('Saving the game on this device…');
    try {
      navigator.storage?.persist?.();
    } catch {}
    (await helper())?.postMessage({ type: 'save' });
  }

  navigator.serviceWorker.addEventListener('message', (e) => {
    const d = e.data;
    if (!d || d.type !== 'offline') return;
    state = d;
    if (saving && !d.save) {
      sync();
      return;
    } // an answer to an earlier question, not to this save
    if (saving && !d.finished) say(`Saving the game on this device… ${Math.floor((d.done / d.total) * 100)}%`);
    if (saving && d.finished) {
      saving = false;
      if (d.failed)
        say(
          `Saved most of it, but ${d.failed} file${d.failed > 1 ? 's' : ''} did not arrive. Press again to finish.`,
          true,
        );
      else
        say(
          'Done. The whole game is saved: it opens and plays without internet, from this browser or the installed app. (Online races still need internet.)',
        );
    }
    sync();
  });

  navigator.serviceWorker
    .register('./sw.js')
    .then(async () => {
      (await helper())?.postMessage({ type: 'status' });
    })
    .catch(() => {
      row.style.display = 'none';
    });
  // a newer helper arrived (the game was updated): ask it how much is saved
  navigator.serviceWorker.addEventListener('controllerchange', async () =>
    (await helper())?.postMessage({ type: 'status' }),
  );
  window.addEventListener('online', sync);
  window.addEventListener('offline', sync);
  sync();
  return { state: () => state };
}
