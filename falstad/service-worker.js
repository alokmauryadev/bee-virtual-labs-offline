// Pass-through service worker for offline Falstad CircuitJS (no stale caching)
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
