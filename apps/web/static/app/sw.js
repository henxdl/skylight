/*
 * Skylight service worker: does one job, showing push notifications.
 *
 * It has no fetch handler and caches nothing, so it can never serve stale grades or touch the
 * network path. The payload is JSON built by the server: { title, body, url, tag }.
 */

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));


