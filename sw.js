// Keeps the app on the device, so that it opens with no signal.
// The page: with a connection the newest version is used and stored; without one, or when
// the network takes over 3 seconds, the stored copy answers.
// The AI library (vendor/, over 20 MB) never changes under the same address: the stored copy always
// answers first. Transformers.js keeps the model
// weights in a cache of its own ("transformers-cache"), which must not be deleted here.
const APP = 'severityai-app-v1', LIB = 'severityai-lib-3.8.1';
const FILES = ['./', 'manifest.webmanifest', 'fonts/inter.woff2', 'fonts/space-grotesk.woff2', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png',
  // the animated tutorial: screens in each language, and the markings over the photo
  ...['color', 'ai', 'leaf', 'step2', 'lesion', 't31', 't29', 't27', 't25', 't24'].flatMap((n) => [`guide/pt-${n}.webp`, `guide/en-${n}.webp`]),
  ...['leaf', 'step2', 'lesion', 't31', 't29', 't27', 't25', 't24'].map((n) => `guide/mark-${n}.webp`)];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(APP).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  const old = (k) => k.startsWith('severityai-') && k !== APP && k !== LIB;
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter(old).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const r = e.request, url = new URL(r.url);
  if (r.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.includes('/vendor/')) {
    e.respondWith((async () => {
      const lib = await caches.open(LIB), stored = await lib.match(r, { ignoreSearch: true });
      if (stored) return stored;
      const a = await fetch(r);
      if (a.ok && a.type === 'basic') await lib.put(url.origin + url.pathname, a.clone()).catch(() => { });   // no room left: just use it
      return a;
    })());
    return;
  }
  if (url.search === '?check') {                      // the open page asks which version is online: only the network can tell
    e.respondWith((async () => {
      const a = await fetch('./', { cache: 'no-cache' });
      if (a.ok && a.type === 'basic' && !a.redirected) await (await caches.open(APP)).put('./', a.clone());
      return a;
    })());
    return;
  }
  const key = r.mode === 'navigate' ? './' : r;       // every way of opening the page is the same page
  const fresh = fetch(r, { cache: 'no-cache' }).then(async (a) => {
    if (a.ok && a.type === 'basic' && !a.redirected) await (await caches.open(APP)).put(key, a.clone());
    return a;
  });
  e.waitUntil(fresh.catch(() => { }));
  e.respondWith((async () => {
    const stored = await caches.match(key, { cacheName: APP });
    if (!stored) return fresh;
    const slow = new Promise((ok) => setTimeout(ok, 3000, stored));
    return Promise.race([fresh.then((a) => a.ok ? a : stored, () => stored), slow]);
  })());
});
