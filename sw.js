// The offline helper. It keeps a copy of every game file the browser has used, so the game opens
// and plays without internet. The page can also ask it to save every file at once.
// The build fills in LIST: [path, size, short fingerprint] for every file, so after an update only
// the files that really changed are fetched again.
const LIST = {"v":"0a8598c05817","files":[["assets/bundler-aoNbgfYb.js",115072,"9aa1e1b22d"],["assets/cars/armour.glb",1841048,"b7dbdf0189"],["assets/cars/compact.glb",587220,"f58ff0f532"],["assets/cars/coupe.glb",3940428,"66a119dce2"],["assets/cars/goblin.glb",3025624,"85ff60698b"],["assets/cars/hatch.glb",581764,"648a4a1920"],["assets/cars/heli.glb",1271924,"a0b62ddb57"],["assets/cars/minivan.glb",566060,"4de8764200"],["assets/cars/muscle.glb",1810872,"f1107cbd0d"],["assets/cars/rally.glb",1699172,"476938746f"],["assets/cars/sport.glb",571448,"e1fbc843e3"],["assets/index-C-g7HcVi.js",1330603,"049400f4aa"],["assets/index-CxpHPjO2.css",34147,"e17f2fbf59"],["assets/people/Construction_Male_05.glb",220668,"00d7e07125"],["assets/people/Construction_Male_05.webp",137518,"e0f5b23961"],["assets/people/Construction_Male_07.bin",180912,"49eb71e229"],["assets/people/Construction_Male_07.webp",44870,"50f4c838cb"],["assets/people/Female_Adult_01.bin",329372,"95c76fb68b"],["assets/people/Female_Adult_01.webp",124430,"62804809db"],["assets/people/Female_Adult_05.bin",306964,"fef94047d6"],["assets/people/Female_Adult_05.webp",124904,"84ef7147cd"],["assets/people/Female_Adult_07.bin",331448,"1d638d0e8b"],["assets/people/Female_Adult_07.webp",135268,"4890f01de1"],["assets/people/Female_Adult_13.bin",343872,"66a5a1151c"],["assets/people/Female_Adult_13.glb",60292,"afde4a598c"],["assets/people/Female_Adult_13.webp",141684,"79c20b5b69"],["assets/people/Female_Adult_17.bin",285560,"398b3b8fc8"],["assets/people/Female_Adult_17.webp",145794,"7edee3d7ad"],["assets/people/Male_Adult_04.bin",377740,"28721d751c"],["assets/people/Male_Adult_04.glb",60856,"324f4efb57"],["assets/people/Male_Adult_04.webp",138328,"d2b69f919e"],["assets/people/Male_Adult_06.bin",309468,"33c73cc12f"],["assets/people/Male_Adult_06.webp",168552,"9565b5841d"],["assets/people/Male_Adult_10.bin",254272,"73fb88d899"],["assets/people/Male_Adult_10.glb",74960,"9b220fa4e6"],["assets/people/Male_Adult_10.webp",131654,"15a6a864c8"],["assets/people/Male_Adult_11.bin",236612,"115f87a14d"],["assets/people/Male_Adult_11.webp",47334,"40e208c2a2"],["assets/people/Male_Adult_14.bin",232376,"be1d92c551"],["assets/people/Male_Adult_14.webp",45878,"f08a2ee8a1"],["assets/people/Male_Adult_16.bin",270764,"2aa426545f"],["assets/people/Male_Adult_16.webp",53530,"160723a926"],["assets/people/Male_Adult_17.glb",59836,"1e5c59541a"],["assets/people/Male_Adult_17.webp",184338,"6f1e00e257"],["assets/people/Police_Male_01.glb",194028,"2ae63c097a"],["assets/people/Police_Male_01.webp",142952,"c10927f40c"],["assets/people/Police_Male_07.glb",191984,"39335bb887"],["assets/people/Police_Male_07.webp",148856,"bcc67607ef"],["assets/photo/bark_oak.webp",121518,"953e68f6b7"],["assets/photo/bark_pine.webp",38038,"d636fbaa4a"],["assets/photo/bark_pine_n.webp",94040,"5a02d71aaa"],["assets/photo/concrete.webp",66284,"8097d85c48"],["assets/photo/concrete_n.webp",3028,"dbb34c9f27"],["assets/photo/fern.webp",93846,"67ca6508be"],["assets/photo/fieldstone.webp",133870,"1769e6834a"],["assets/photo/fieldstone_n.webp",114284,"c60ad0c22d"],["assets/photo/fir.webp",129678,"82793d89ec"],["assets/photo/frond.webp",277568,"93034a71e3"],["assets/photo/gravel.webp",343842,"caf0d89213"],["assets/photo/leaf.webp",49182,"b7be8c3be7"],["assets/photo/plaster.webp",119842,"69aaf06cfe"],["assets/photo/plaster_n.webp",20198,"ae15c7646b"],["assets/photo/slate.webp",81668,"26472dda65"],["assets/photo/slate_n.webp",44456,"0542299288"],["assets/photo/stone.webp",176434,"fee880fd4a"],["assets/photo/stone_n.webp",115526,"e333f4fb73"],["assets/photo/tiles.webp",198598,"4e2f8e1b08"],["assets/photo/tiles_n.webp",68032,"178ca4a963"],["assets/photo/tuft.webp",81290,"0c6ce42d14"],["assets/photo/tuftdry.webp",86318,"25b95be385"],["assets/routes/alappuzha.json",517669,"0712c72fef"],["assets/routes/bengaluru.json",352930,"3ba7a7ed1c"],["assets/routes/chennai.json",362763,"0a2d67df25"],["assets/routes/city.json",331131,"c216c5c07f"],["assets/routes/delhi.json",391631,"e27d6bbac3"],["assets/routes/goa.json",279874,"0d45261c9c"],["assets/routes/jaipur.json",324652,"36b1d76a60"],["assets/routes/kanyakumari.json",366972,"958dcb6a71"],["assets/routes/kochi.json",380197,"eb0128614d"],["assets/routes/kovalam.json",404847,"6c5f14f969"],["assets/routes/mumbai.json",559159,"04d8156969"],["assets/routes/munnar.json",315405,"84dc940390"],["assets/routes/ooty.json",562367,"44e2be6413"],["assets/routes/ponmudi.json",267453,"dba2e48d47"],["assets/routes/varkala.json",401193,"daddb06156"],["assets/sounds/birds.mp3",131948,"4bf63b4f81"],["assets/sounds/boxer_933.mp3",32958,"1510fa3b99"],["assets/sounds/cheer.mp3",70575,"563a4f4437"],["assets/sounds/chev_1250.mp3",16030,"10fab7c918"],["assets/sounds/chev_1500.mp3",24808,"a3da99d6b5"],["assets/sounds/chev_885.mp3",24494,"e7c0fe5298"],["assets/sounds/crash_big.mp3",44452,"20dad66a29"],["assets/sounds/crash_glass.mp3",26166,"9bef2c9e16"],["assets/sounds/crash_small.mp3",6052,"4dbf2da56e"],["assets/sounds/crowd.mp3",76652,"d7b8d33aa5"],["assets/sounds/dyno_4750.mp3",16971,"70a4e05336"],["assets/sounds/dyno_5250.mp3",20106,"aeb5694e88"],["assets/sounds/dyno_5850.mp3",25748,"a552938e35"],["assets/sounds/dyno_6500.mp3",23867,"ee631417ec"],["assets/sounds/dyno_7250.mp3",21673,"7d8796df4f"],["assets/sounds/frs_2200.mp3",27002,"7ae83f034d"],["assets/sounds/frs_2500.mp3",25121,"b1c1ca4a7c"],["assets/sounds/frs_2850.mp3",25435,"534f44a929"],["assets/sounds/frs_3250.mp3",25748,"0be575493e"],["assets/sounds/frs_3700.mp3",27629,"d8b64960de"],["assets/sounds/frs_4200.mp3",28569,"bbd3bb5dfc"],["assets/sounds/frs_4800.mp3",27315,"ea61ef8ed7"],["assets/sounds/frs_5450.mp3",26688,"a3eac3da94"],["assets/sounds/frs_6150.mp3",26688,"8c27a06c1b"],["assets/sounds/frs_6950.mp3",26375,"ab99ce5fc0"],["assets/sounds/glass.mp3",16501,"712d1ecce1"],["assets/sounds/gravel.mp3",55124,"936a60229a"],["assets/sounds/heli.mp3",28256,"bf416582c4"],["assets/sounds/rain.mp3",76076,"711f51140e"],["assets/sounds/shift.mp3",17024,"1f87a74afa"],["assets/sounds/siren.mp3",55946,"be6c22a008"],["assets/sounds/skid.mp3",15456,"b6d615f066"],["assets/sounds/squeal.mp3",15456,"4e5716f3eb"],["assets/sounds/stang_2650.mp3",22927,"5bd68540cc"],["assets/sounds/stang_3000.mp3",26062,"6a6eb0f700"],["assets/sounds/stang_3350.mp3",24494,"1adae144dc"],["assets/sounds/thunder1.mp3",55162,"532bc87a98"],["assets/sounds/thunder2.mp3",89644,"bbd46546e6"],["assets/sounds/truck_1180.mp3",25121,"6f455dd3f8"],["assets/sounds/truck_1450.mp3",26688,"0cf8cafa5c"],["assets/sounds/truck_1700.mp3",30450,"ffdf62c933"],["assets/sounds/truck_1920.mp3",25435,"3aaefb9e4c"],["assets/sounds/truck_930.mp3",23867,"2ee0934afa"],["assets/sounds/wheelgun.mp3",8664,"1e95045560"],["assets/textures/aerial_grass_rock_arm_1k.webp",201200,"883caa4984"],["assets/textures/aerial_grass_rock_diff_1k.webp",203776,"5f8388bcd6"],["assets/textures/aerial_grass_rock_nor_gl_1k.webp",356350,"922cee3267"],["assets/textures/asphalt_track_arm_1k.webp",38086,"bcb8a67d47"],["assets/textures/asphalt_track_diff_1k.webp",207074,"f0824066c9"],["assets/textures/asphalt_track_nor_gl_1k.webp",217660,"e3d3b79649"],["assets/textures/kloofendal_sky.webp",107280,"01ea585c1e"],["assets/textures/kloofendal_sky_sun.bin",182528,"91c23d0a01"],["assets/textures/rock_face_03_arm_1k.webp",177684,"1f6b5d90b1"],["assets/textures/rock_face_03_diff_1k.webp",212774,"38e1f58896"],["assets/textures/rock_face_03_nor_gl_1k.webp",405208,"788084ba33"],["icon-192.png",850,"c27cf0b68b"],["icon-512.png",3008,"28a1550f88"],["index.html",32249,"70553c26ce"],["manifest.webmanifest",358,"5d9996d847"]]} || { v: 'dev', files: [] };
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
