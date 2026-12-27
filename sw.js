/* Keeps a copy of the app on the phone so it opens without internet.
   deploy.sh replaces 2026.12.27-1453 with the deploy time, which makes phones
   download the new version. */
var VERSION = '2026.12.27-1453';
var CACHE = 'adoul-calc-' + VERSION;
var FILES = [
  './',
  'index.html',
  'styles.css',
  'app.js',
  'calc.js',
  'rates.js',
  'pdf.js',
  'manifest.webmanifest',
  'fonts/Almarai-Regular.ttf',
  'fonts/Almarai-Bold.ttf',
  'fonts/Amiri-Bold.ttf',
  'fonts/Tajawal-Regular.ttf',
  'fonts/Tajawal-Bold.ttf',
  'icons/logo-print.png',
  'icons/logo.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
  'icons/favicon-32.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return c.addAll(FILES.map(function (f) { return new Request(f, { cache: 'reload' }); }));
  }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf('adoul-calc-') === 0 && k !== CACHE; })
      .map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('message', function (e) {
  if (e.data === 'skipWaiting') self.skipWaiting();
  if (e.data === 'version' && e.ports[0]) e.ports[0].postMessage(VERSION);
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then(function (hit) {
      if (hit) return hit;
      if (req.mode === 'navigate') {
        return caches.match('index.html').then(function (page) { return page || fetch(req); });
      }
      return fetch(req);
    })
  );
});
