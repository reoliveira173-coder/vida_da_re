// Service worker: guarda o app no aparelho para abrir rápido e funcionar offline.
// Os dados vêm da planilha (outro domínio) e nunca passam pelo cache.
const VERSION = 'vdr-v5';
const SHELL = ['./', 'index.html', 'app.css', 'app.js', 'api.js', 'config.js', 'finance.js', 'store.js', 'ui.js', 'editor.js', 'goals.js', 'util.js', 'views.js', 'Code.gs', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  // abre do cache na hora e atualiza em segundo plano; a próxima abertura já vem nova
  e.respondWith(caches.open(VERSION).then(async (cache) => {
    const hit = await cache.match(req, { ignoreSearch: true });
    const net = fetch(req).then((res) => { if (res && res.ok) cache.put(req, res.clone()); return res; }).catch(() => null);
    if (hit) { e.waitUntil(net); return hit; }
    const res = await net;
    return res || (req.mode === 'navigate' ? cache.match('index.html') : new Response('', { status: 504 }));
  }));
});
