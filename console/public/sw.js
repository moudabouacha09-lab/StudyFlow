/* Cache-first Service Worker for THE SYSTEM Control Panel app shell only.
 * Never caches user-selected snapshot ZIPs or outgoing change ZIPs.
 */

const CACHE_NAME = "the-system-console-v1";
const APP_SHELL = [
  "./",
  "./index.html",
  "./app.js",
  "./styles.css",
  "./manifest.webmanifest",
  "./icon.png",
  "./fonts/ChakraPetch-Regular.ttf",
  "./fonts/ChakraPetch-Medium.ttf",
  "./fonts/ChakraPetch-SemiBold.ttf",
  "./fonts/ChakraPetch-Bold.ttf",
  "./fonts/IBMPlexSans-Regular.ttf",
  "./fonts/IBMPlexSans-Medium.ttf",
  "./fonts/IBMPlexSans-SemiBold.ttf",
  "./fonts/IBMPlexSans-Bold.ttf",
  "./fonts/Cairo-Regular.ttf",
  "./fonts/Cairo-SemiBold.ttf",
  "./fonts/Cairo-Bold.ttf",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") {
    return;
  }
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) {
    return;
  }
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) {
        return cached;
      }
      return fetch(event.request).then((response) => {
        if (response && response.ok && response.type === "basic") {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      });
    }),
  );
});
