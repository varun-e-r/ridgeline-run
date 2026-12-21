// The offline helper. It keeps a copy of every game file the browser has used, so the game opens
// and plays without internet. The page can also ask it to save every file at once.
// The build fills in LIST: [path, size, short fingerprint] for every file, so after an update only
// the files that really changed are fetched again.
const LIST = self.__LIST__ || { v: 'dev', files: [] };
const CACHE = 'ridgeline-run-files';
const KEEP = 'ridgeline-run-list'; // the list the saved copies belong to
const base = new URL('./', self.location).href;
const at = (p) => new URL(p, base).href;

self.addEventListener('install', (e) => {
  e.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE),
        keep = await caches.open(KEEP);
      // drop saved copies of files that changed since they were saved
      const old = await keep
        .match('list')
        .then((r) => (r ? r.json() : null))
        .catch(() => null);
      if (old && old.v !== LIST.v) {
        const now = new Map(LIST.files.map((f) => [f[0], f[2]]));
        await Promise.all(old.files.filter((f) => now.get(f[0]) !== f[2]).map((f) => cache.delete(at(f[0]))));
      }
      // the page itself and its code, so the game always opens
      const core = [
        './',
        ...LIST.files
          .map((f) => f[0])
          .filter(
            (p) =>
              p === 'index.html' ||
              p === 'manifest.webmanifest' ||
              /^icon-/.test(p) ||
              /^assets\/[^/]+-[\w-]{8}\.(js|css)$/.test(p),
          ),
      ];
      await Promise.all(
        core.map((p) =>
          fetch(at(p), { cache: 'no-cache' })
            .then((r) => r.ok && cache.put(at(p), r))
            .catch(() => {}),
        ),
      );
      await keep.put('list', new Response(JSON.stringify(LIST)));
      self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys())
        if (k.startsWith('ridgeline-run') && k !== CACHE && k !== KEEP) await caches.delete(k);
      await self.clients.claim();
    })(),
  );
});

const fresh = (req, ms) =>
  new Promise((ok, no) => {
    const t = setTimeout(() => no(new Error('slow')), ms);
    fetch(req).then(
      (r) => {
        clearTimeout(t);
        ok(r);
      },
      (err) => {
        clearTimeout(t);
        no(err);
      },
    );
  });

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || !req.url.startsWith(base) || req.headers.has('range')) return;
  const url = new URL(req.url);
  if (url.pathname.endsWith('/sw.js')) return;
  if (req.mode === 'navigate') {
    // the page: the newest one when the internet is there, the saved one when it is not
    e.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        try {
          const r = await fresh(req, 4000);
          if (r.ok) cache.put(at('./'), r.clone());
          return r;
        } catch {
          return (
            (await cache.match(at('./'))) ||
            (await cache.match(at('index.html'))) ||
            new Response('Ridgeline Run needs the internet the first time it opens.', {
              status: 503,
              headers: { 'content-type': 'text/plain' },
            })
          );
        }
      })(),
    );
    return;
  }
  const key = url.origin + url.pathname; // ?v=… style extras do not make a second copy
  e.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const have = await cache.match(key);
      if (have) return have;
      const r = await fetch(req);
      if (r.ok && r.status === 200) cache.put(key, r.clone()).catch(() => {});
      return r;
    })(),
  );
});

// "Save the whole game": fetch every file not saved yet, telling the page how far it has got.
self.addEventListener('message', (e) => {
  const d = e.data || {};
  if (d.type === 'status' || d.type === 'save') e.waitUntil(saveAll(e.source, d.type === 'save'));
});

async function saveAll(page, fetchMissing) {
  const cache = await caches.open(CACHE);
  const all = LIST.files,
    total = all.reduce((s, f) => s + f[1], 0);
  let done = 0,
    failed = 0;
  const missing = [];
  for (const f of all) {
    if (await cache.match(at(f[0]))) done += f[1];
    else missing.push(f);
  }
  const tell = (finished) =>
    page && page.postMessage({ type: 'offline', save: fetchMissing, done, total, finished, failed, v: LIST.v });
  tell(!fetchMissing || missing.length === 0);
  if (!fetchMissing) return;
  let i = 0;
  const worker = async () => {
    while (i < missing.length) {
      const f = missing[i++];
      try {
        const r = await fetch(at(f[0]), { cache: 'no-cache' });
        if (!r.ok) throw new Error(r.status);
        await cache.put(at(f[0]), r);
        done += f[1];
      } catch {
        failed++;
      }
      tell(false);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  tell(true);
}
