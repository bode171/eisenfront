// Offline-Zwischenspeicher: Das Spiel läuft nach dem ersten Laden auch ohne Internet.
// Auf github.io teilen sich mehrere Apps eine Adresse, deshalb nur eigene Speicher ("eisenfront-") anfassen.
const PREFIX = 'eisenfront-';
const CACHE = PREFIX + 'v2';

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(['./', './manifest.webmanifest']);
    // Spieldateien aus der Startseite gleich mitspeichern (ihre Namen ändern sich mit jeder Version)
    const html = await (await c.match('./')).text();
    await c.addAll([...html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g)].map((m) => m[1]));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  const page = req.mode === 'navigate';
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    // Seite selbst: zuerst Netz (für Updates). Dateien mit Versionsnamen: zuerst Zwischenspeicher.
    if (!page) {
      const hit = await c.match(req, { ignoreVary: true });
      if (hit) return hit;
    }
    try {
      const res = await fetch(req);
      if (res.ok) e.waitUntil(c.put(page ? './' : req, res.clone()));
      return res;
    } catch (err) {
      const hit = page && await c.match('./', { ignoreVary: true });
      if (hit) return hit;
      throw err;
    }
  })());
});
