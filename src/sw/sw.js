/* Service worker. A kiadás azonosítóját és fájllistáját a tools/build-sw.mjs tölti ki.
 * Szabályok:
 *  - minden kiadásnak saját, teljes cache-e van: a HTML csak a hozzá tartozó assetekkel fut;
 *  - az új verzió csak felhasználói jóváhagyásra veszi át az irányítást;
 *  - az előző kiadás cache-e megmarad, hogy a még nyitott régi lap ne veszítse el a moduljait;
 *  - IndexedDB-hez soha nem nyúl. */
const BUILD = '__BUILD__';
const PREFIX = 'gip-app-';
const CACHE = PREFIX + BUILD;
const FILES = __FILES__;
const KNOWN = new Set(FILES);

self.addEventListener('install', (e) => {
  e.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      // cache: 'reload' – a HTTP cache-ből nem kerülhet be régi fájl. Egyetlen hiba is megszakítja a telepítést.
      await cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })));
    })(),
  );
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      const keys = (await caches.keys())
        .filter((k) => k.startsWith(PREFIX) && k !== CACHE)
        .sort((a, b) => stamp(b) - stamp(a));
      await Promise.all(keys.slice(1).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});
const stamp = (k) => Number(k.split('-').pop()) || 0;
self.addEventListener('message', (e) => {
  if (e.data === 'SKIP_WAITING') void self.skipWaiting();
});
self.addEventListener('fetch', (e) => {
  const { request } = e;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') return e.respondWith(navigation(request));
  if (KNOWN.has(url.pathname)) return e.respondWith(asset(url.pathname, request));
  if (url.pathname.startsWith('/assets/'))
    return e.respondWith(caches.match(url.pathname).then((r) => r ?? fetch(request)));
});
/** Hálózat először, de csak akkor adjuk az új HTML-t, ha ugyanahhoz a kiadáshoz tartozik; különben a saját shell fut tovább. */
async function navigation(request) {
  const shell = async () => (await (await caches.open(CACHE)).match('/index.html')) ?? Response.error();
  try {
    const r = await fetch(request, { signal: AbortSignal.timeout(3000) });
    if (!r.ok || !(r.headers.get('content-type') ?? '').includes('text/html')) return shell();
    const html = await r.clone().text();
    const scripts = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);
    return scripts.every((s) => KNOWN.has(s)) ? r : shell();
  } catch {
    return shell();
  }
}
async function asset(path, request) {
  return (await (await caches.open(CACHE)).match(path)) ?? fetch(request);
}
