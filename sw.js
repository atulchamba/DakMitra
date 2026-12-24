'use strict';

const CACHE_NAME = 'dakmitra-shell-v21';
const STATIC_ASSETS = [
  './icons/favicon-32.png',
  './icons/logo-192.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-512.png',
  './icons/apple-touch-icon.png',
  './manifest.webmanifest'
];
const APP_SHELL = [
  './',
  './index.html',
  './styles.css?v=21',
  './site-config.js?v=21',
  './strings.js?v=21',
  './documents.js?v=21',
  './letters.js?v=21',
  './demo-data.js?v=21',
  './app.js?v=21'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(STATIC_ASSETS.concat(APP_SHELL)))
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Never intercept Apps Script / Drive / Fonts

  // Static icons & manifest: stale-while-revalidate for instant repeat loads
  const isStatic = /\/(icons\/|manifest\.webmanifest$)/.test(url.pathname);
  if (isStatic) {
    event.respondWith(
      caches.match(req).then((hit) => {
        const network = fetch(req).then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy));
          }
          return res;
        }).catch(() => hit);
        return hit || network;
      })
    );
    return;
  }

  // HTML/JS/CSS: revalidate with server ('no-cache') so config updates never get stuck behind HTTP cache
  event.respondWith(
    fetch(req.mode === 'navigate' ? req : new Request(req, { cache: 'no-cache' })).then((res) => {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE_NAME).then((c) => c.put(req, copy));
      }
      return res;
    }).catch(() => caches.match(req).then((hit) => hit || (req.mode === 'navigate' ? caches.match('./index.html') : Response.error())))
  );
});
