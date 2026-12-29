const CACHE_NAME = 'onas-qc-standalone-v16';
const ASSETS = [
  '/onas-qc/',
  '/onas-qc/index.html',
  '/onas-qc/inspection-3d.html',
  '/onas-qc/manifest.json',
  '/onas-qc/icons/onas-qc-192.png',
  '/onas-qc/icons/onas-qc-512.png',
  '/onas-qc/js/three.min.js',
  '/onas-qc/js/OrbitControls.js',
  '/onas-qc/js/odc4l_bom.js',
  '/onas-qc/js/fct_bom.js',
  '/onas-qc/js/imb3d.js',
  '/onas-qc/js/jsQR.min.js',
  '/onas-qc/assets/imb_top.jpg',
  '/onas-qc/assets/imb_bottom.jpg',
  '/onas-qc/assets/fct_top.jpg',
  '/onas-qc/assets/fct_bottom.jpg',
  '/onas-qc/assets/ODC_4L_2.html',
  '/onas-qc/assets/Y270_FCT.html',
  '/onas-qc/assets/ref/qr_imb142_edge.jpg',
  '/onas-qc/assets/ref/front_ao_esp_ui.jpg',
  '/onas-qc/assets/ref/front_relays_drivers.jpg',
  '/onas-qc/assets/ref/front_overview_relays.jpg',
  '/onas-qc/assets/ref/back_overview_ui.jpg',
  '/onas-qc/assets/ref/back_ch12_closeup.jpg',
  '/onas-qc/assets/ref/back_full_12ch.jpg',
  '/onas-qc/assets/ref/fct_main.jpg',
  '/onas-qc/assets/ref/fct_touch_leds.jpg',
  '/onas-qc/assets/ref/fct_fpc_ics.jpg',
  '/onas-qc/assets/ref/fct_power_rtc.jpg'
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
      Promise.all(
        keys
          .filter((k) => k.startsWith('onas-qc-standalone-') && k !== CACHE_NAME)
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
  if (reqUrl.pathname.startsWith('/api/')) return;
  if (!reqUrl.pathname.startsWith('/onas-qc/')) return;

  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res && res.ok) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});
