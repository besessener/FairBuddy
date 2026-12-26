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

/** Adds what is missing. A file that has gone in between is no reason to give up the others. */
async function keep(files) {
  const cache = await caches.open(CACHE);
  const missing = await Promise.all(
    files.map(async (file) => ((await cache.match(file)) ? [] : [file])),
  );
  await Promise.allSettled(missing.flat().map((file) => cache.add(file)));
}

self.addEventListener("message", (event) => {
  // The page decides when, never while somebody is typing.
  if (event.data === "activate") event.waitUntil(self.skipWaiting());
  // What a page loaded before this worker was in charge.
  else event.waitUntil(keep(event.data.keep));
});

async function respond(request) {
  const cache = await caches.open(CACHE);
  // Groups and entries are in the query, which the prerendered page does not depend on. The router
  // looks at a page with HEAD before it goes there.
  const hit = await cache.match(request, {
    ignoreMethod: true,
    ignoreSearch: true,
    ignoreVary: true,
  });
  // As a new response it has the address of the request, with the query. The router goes there.
  if (hit) return new Response(hit.body, hit);
  const response = await fetch(request);
  // What this device has used stays there without a connection.
  if (response.ok && request.url.includes("/_next/static/")) {
    await cache.put(request, response.clone());
  }
  return response;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const ours = request.url.startsWith(self.registration.scope);
  if (/^(GET|HEAD)$/.test(request.method) && ours)
    event.respondWith(respond(request));
});
