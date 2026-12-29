const CACHE_NAME = 'onas-tech-qc-v1';
const CORE_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/icons/onas-qc-192.png',
  '/icons/onas-qc-512.png',
  '/js/three.min.js',
  '/js/OrbitControls.js',
  '/js/imb3d.js',
  '/assets/imb_top.jpg',
  '/assets/imb_bottom.jpg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k.startsWith('onas-tech-qc-') && k !== CACHE_NAME)
          .map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const reqUrl = new URL(event.request.url);
  if (reqUrl.origin !== self.location.origin) return;
  if (reqUrl.pathname.startsWith('/pcb-3d')) return;

  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res && res.ok && !reqUrl.pathname.endsWith('.apk')) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});
