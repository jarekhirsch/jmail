// Service worker jmail: cache'uje WYŁĄCZNIE pliki interfejsu (nigdy api.php ani treści maili).
const VERSION = 'jmail-php-v3';
const BASE = self.registration.scope; // działa także w podkatalogu
const SHELL = ['./', 'style.css', 'app.js', 'i18n.js', 'i18n-data.js', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
  'icons/maskable-192.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png'].map(p => new URL(p, BASE).href);

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.endsWith('/api.php')) return;
  const key = url.origin + url.pathname;
  if (!SHELL.includes(key) && !SHELL.includes(key.replace(/index\.php$/, ''))) return;
  // network-first: zawsze najnowsza wersja, cache tylko gdy brak sieci
  e.respondWith(fetch(e.request).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(key, copy)); }
    return res;
  }).catch(() => caches.match(key)));
});
