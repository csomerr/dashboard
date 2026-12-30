// Keeps a copy of the app on the phone so it opens offline.
// Change VERSION whenever any file changes, or phones will keep the old copy.
const VERSION = 'life-dashboard-1';
const FILES = [
  './', 'index.html', 'style.css', 'app.js', 'logic.js', 'manifest.webmanifest',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(k => k.startsWith('life-dashboard-') && k !== VERSION).map(k => caches.delete(k)))));
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.open(VERSION)
    .then(c => c.match(e.request, { ignoreSearch: true }))
    .then(hit => hit ?? fetch(e.request)));
});
