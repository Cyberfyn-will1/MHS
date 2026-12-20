/*
 * MHS service worker (offline shell)
 * Author : Newton Paul
 * Project: Mengo Hub School (MHS)
 * Created: 2026-12-05
 * Updated: 2026-12-09 - badge icons, app styles and the study shell.
 * Purpose: Keep the app installable and usable offline.
 *
 * Only public shell files are cached. API responses and signed-in pages are
 * never cached, because they can contain private school data and this browser
 * may be shared.
 */
'use strict';

var CACHE = 'mhs-shell-v2';
var SHELL = [
  '/',
  '/login',
  '/terms',
  '/offline.html',
  '/css/app.css',
  '/css/mhs-ui.css',
  '/js/mhs-client.js',
  '/js/app-shell.js',
  '/images/brand/badge-192.png',
  '/images/brand/badge-180.png',
  '/manifest.webmanifest'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return cache.addAll(SHELL);
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (key) {
        return key !== CACHE;
      }).map(function (key) { return caches.delete(key); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (request.method !== 'GET') return;

  var url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never cache API traffic or signed-in pages.
  if (url.pathname.indexOf('/api/') === 0) return;
  if (['/dashboard', '/role-dashboard', '/study', '/subjects', '/admin', '/console'].indexOf(url.pathname) >= 0) return;

  // Navigations: try the network first, fall back to the cached shell.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(function () {
        return caches.match(request).then(function (hit) {
          return hit || caches.match('/offline.html');
        });
      })
    );
    return;
  }

  // Static assets: cache first, then network.
  event.respondWith(
    caches.match(request).then(function (hit) {
      if (hit) return hit;
      return fetch(request).then(function (response) {
        if (response && response.ok) {
          var copy = response.clone();
          caches.open(CACHE).then(function (cache) { cache.put(request, copy); });
        }
        return response;
      });
    })
  );
});
