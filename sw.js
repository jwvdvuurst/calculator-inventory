// Service worker: keeps the app available offline. It caches only this app's own files
// and never touches requests to other sites. VERSION is set by scripts/generate-catalogue.py;
// a new value makes installed apps download the new version and drop the old cache.
"use strict";
const VERSION = "411b31b12a1d69c5";
const CACHE = "calcinv-" + VERSION;
const PREFIX = "calcinv-";
const ASSETS = ["./", "./index.html", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png"];

self.addEventListener("install", function (event) {
    event.waitUntil(caches.open(CACHE)
        .then(function (cache) { return cache.addAll(ASSETS.map(function (url) { return new Request(url, { cache: "reload" }); })); })
        .then(function () { return self.skipWaiting(); }));
});

self.addEventListener("activate", function (event) {
    event.waitUntil(caches.keys()
        .then(function (keys) {
            return Promise.all(keys.filter(function (key) { return key.indexOf(PREFIX) === 0 && key !== CACHE; })
                .map(function (key) { return caches.delete(key); }));
        })
        .then(function () { return self.clients.claim(); }));
});

self.addEventListener("fetch", function (event) {
    const request = event.request;
    if (request.method !== "GET") { return; }
    const url = new URL(request.url);
    if (url.origin !== self.location.origin) { return; }
    if (request.mode === "navigate") {
        // Cache first: the app starts offline; updates arrive through a new service worker version.
        event.respondWith(caches.open(CACHE)
            .then(function (cache) { return cache.match("./index.html"); })
            .then(function (cached) { return cached || fetch(request); }));
        return;
    }
    event.respondWith(caches.open(CACHE)
        .then(function (cache) { return cache.match(request, { ignoreSearch: true }); })
        .then(function (cached) { return cached || fetch(request); }));
});
