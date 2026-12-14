'use strict';

const scope = new URL(self.registration.scope);
const cachePrefix = `warehouse-orders-3d:${encodeURIComponent(scope.pathname)}:`;
// Keep the cache version and asset URLs in step with index.html on release.
const cacheName = `${cachePrefix}v91`;
const indexURL = new URL('index.html', scope);
const assetURLs = new Set([
 'style.css?v=87',
 'order-return.js?v=59',
 'layout.js?v=90',
 'touch-controls.js?v=86',
 'shelf-models.js?v=84',
 'material-textures.js?v=72',
 'warehouse-lighting.js?v=73',
 'app.js?v=89',
 'orders-login.js?v=1',
 'inventory-sync.js?v=91',
 'design-sync.js?v=91',
].map(path => new URL(path, scope).href));

self.addEventListener('install', event => {
 event.waitUntil((async () => {
  const cache = await caches.open(cacheName);
  const shell = [indexURL.href, ...assetURLs];
  await cache.addAll(shell.map(url => new Request(url, { cache: 'reload' })));
  await self.skipWaiting();
 })());
});

self.addEventListener('activate', event => {
 event.waitUntil((async () => {
  const keys = await caches.keys();
  await Promise.all(keys.filter(key => key.startsWith(cachePrefix) && key !== cacheName)
   .map(key => caches.delete(key)));
  await self.clients.claim();
 })());
});

async function cached(url) {
 try {
  const cache = await caches.open(cacheName);
  return await cache.match(url, { ignoreVary: true });
 } catch {
  // An unavailable browser cache should still allow normal network requests.
  return undefined;
 }
}

async function navigate(request) {
 let response;
 try {
  response = await fetch(request);
  if (response.status < 500) return response;
 } catch {
  // While offline, use the matching index installed alongside its script bundle.
 }
 return await cached(indexURL.href) || response || Response.error();
}

async function staticAsset(request) {
 // Installation fills this cache atomically. Fetch normally if storage was cleared.
 return await cached(request.url) || fetch(request);
}

self.addEventListener('fetch', event => {
 const { request } = event;
 if (request.method !== 'GET') return;
 const url = new URL(request.url);
 if (url.origin !== scope.origin) return;

 if (request.mode === 'navigate' && (url.pathname === scope.pathname || url.pathname === indexURL.pathname)) {
  event.respondWith(navigate(request));
 } else if (assetURLs.has(url.href)) {
  event.respondWith(staticAsset(request));
 }
});
