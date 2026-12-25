/* global VERSION, FILES */
// `scripts/build-sw.mjs` puts VERSION and FILES in front of this.

const PREFIX = "fairbuddy-";
const CACHE = PREFIX + VERSION;

// All or nothing: a version with a missing file would break offline.
self.addEventListener("install", (event) => {
  const requests = FILES.map(
    (file) =>
      // Pages lets browsers keep files for ten minutes, which could mix two versions.
      new Request(new URL(file, self.registration.scope), {
        cache: "no-cache",
      }),
  );
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(requests)));
});

async function activate() {
  const names = await caches.keys();
  await Promise.all(
    names
      .filter((name) => name.startsWith(PREFIX) && name !== CACHE)
      .map((name) => caches.delete(name)),
  );
  await self.clients.claim();
}
self.addEventListener("activate", (event) => event.waitUntil(activate()));

// The page decides when, never while somebody is typing.
self.addEventListener("message", (event) => {
  if (event.data === "activate") event.waitUntil(self.skipWaiting());
});

async function respond(request) {
  const cache = await caches.open(CACHE);
  // Groups and entries are in the query, which the prerendered page does not depend on.
  const hit = await cache.match(request, {
    ignoreSearch: true,
    ignoreVary: true,
  });
  return hit ?? fetch(request);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const ours = request.url.startsWith(self.registration.scope);
  if (request.method === "GET" && ours) event.respondWith(respond(request));
});
