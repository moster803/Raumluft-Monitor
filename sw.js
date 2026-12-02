/**
 * sw.js – Service Worker für den Offline-Betrieb
 * ===============================================
 *
 * Strategie: "Cache first" für die App-Dateien.
 *   - Beim Installieren werden alle Dateien aus APP_SHELL zwischengespeichert.
 *   - Anfragen werden zuerst aus dem Cache beantwortet, sonst aus dem Netz
 *     (und dann nachträglich gespeichert).
 *   - Seitenaufrufe ohne Netz bekommen immer index.html.
 *
 * Nach Änderungen an Dateien CACHE_VERSION erhöhen, damit Geräte die neue
 * Version laden und alte Caches gelöscht werden.
 */

const CACHE_VERSION = 'v1.2.0';
const CACHE_NAME = `raumluft-monitor-${CACHE_VERSION}`;

/** Alle Dateien, die für den Offline-Betrieb nötig sind (relativ zu sw.js). */
const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './css/styles.css',
  './js/app.js',
  './js/config.js',
  './js/simulation.js',
  './js/ui.js',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('raumluft-monitor-') && key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;

  // Seitenaufrufe: immer die App-Hülle (funktioniert auch mit #info oder ?source=…)
  if (request.mode === 'navigate') {
    event.respondWith(
      caches.match('./index.html').then((cached) => cached || fetch(request)),
    );
    return;
  }

  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then(
      (cached) =>
        cached ||
        fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        }),
    ),
  );
});
