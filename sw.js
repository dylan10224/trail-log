// Trail Log service worker: keeps the app and viewed map tiles available offline.
const APP = 'trail-log-v1';
const SHELL = ['./', './index.html', './leaflet.js', './leaflet.css', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];
const TILE_HOSTS = /(^|\.)basemap\.nationalmap\.gov$|(^|\.)arcgisonline\.com$/;
const MAX_TILES = 6000;
let puts = 0;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(APP).then(c => c.addAll(SHELL)));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== APP && k !== 'tiles').map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
async function trim(c) {
  const keys = await c.keys();
  if (keys.length > MAX_TILES) for (const k of keys.slice(0, keys.length - MAX_TILES)) await c.delete(k);
}
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.origin === self.location.origin) {
    // App files: answer from cache at once, refresh in the background.
    e.respondWith(caches.open(APP).then(async c => {
      const hit = await c.match(req, { ignoreSearch: true });
      const net = fetch(req).then(res => { if (res.ok) c.put(req, res.clone()); return res; }).catch(() => hit || Response.error());
      return hit || net;
    }));
    return;
  }
  if (TILE_HOSTS.test(u.hostname)) {
    // Map tiles: cache first, so the property map works with no signal.
    e.respondWith(caches.open('tiles').then(async c => {
      const hit = await c.match(req.url);
      if (hit) return hit;
      try {
        const res = await fetch(req);
        if (res.ok || res.type === 'opaque') { await c.put(req.url, res.clone()); if (++puts % 200 === 0) trim(c); }
        return res;
      } catch (err) { return new Response('', { status: 504 }); }
    }));
  }
});
