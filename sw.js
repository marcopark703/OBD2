const CACHE_NAME = "obd-dashboard-v2.26.0";
const FILES = [
  "./",
  "./index.html",
  "./theme.css",
  "./sound-engine.js?v=2.26.0",
  "./vendor/engine-sim/engine-sim.js?v=2.24.0",
  "./vendor/engine-sim/profiles.js",
  "./vendor/engine-sim/presets.js",
  "./vendor/engine-sim/pulse.js",
  "./vendor/engine-sim/resonators.js",
  "./vendor/engine-sim/layers.js",
  "./vendor/engine-sim/character.js",
  "./vendor/engine-sim/inputs.js",
  "./vendor/engine-sim/physics.js",
  "./vendor/engine-sim/gearbox.js",
  "./vendor/engine-sim/shift.js",
  "./vendor/engine-sim/fx.js",
  "./vendor/engine-sim/combustion-worklet.js?v=2.24.0",
  "./assets/preset-glide.jpg",
  "./assets/preset-synth.jpg",
  "./assets/preset-iconic.jpg",
  "./assets/preset-v8.jpg",
  "./assets/preset-harley.jpg",
  "./assets/preset-retro.png",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/maskable-192.png",
  "./icons/maskable-512.png",
  "./icons/favicon-32.png",
  "./icons/favicon-64.png",
  "./icons/apple-touch-icon.png"
];

self.addEventListener("install", event => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(FILES))
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  const req = event.request;
  const isNav = req.mode === "navigate" || req.destination === "document" || req.url.endsWith("/") || req.url.endsWith("/index.html");
  if (isNav) {
    event.respondWith(
      fetch(req).then(response => {
        if (response && response.ok) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(req, clone));
        }
        return response;
      }).catch(() => caches.match(req))
    );
    return;
  }
  event.respondWith(
    caches.match(req).then(cached => cached || fetch(req).then(response => {
      if (response && response.ok) {
        const clone = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(req, clone));
      }
      return response;
    }))
  );
});
