const CACHE_NAME = 'pcb-3d-inspector-v3';
const ASSETS = [
  '/pcb-3d/',
  '/pcb-3d/index.html',
  '/pcb-3d/manifest.json',
  '/pcb-3d/js/three.min.js',
  '/pcb-3d/js/OrbitControls.js',
  '/pcb-3d/js/pcb3d.js',
  '/pcb-3d/assets/imb_top.jpg',
  '/pcb-3d/assets/imb_bottom.jpg',
  '/pcb-3d/icons/icon-192.png',
  '/pcb-3d/icons/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith('pcb-3d-inspector-') && k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const reqUrl = new URL(event.request.url);
  if (!reqUrl.pathname.startsWith('/pcb-3d/')) return;
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        const clone = res.clone();
        caches.open(CACHE_NAME).then((c) => c.put(event.request, clone)).catch(() => {});
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});
