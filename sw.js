// Service worker: keeps the app available offline. It caches only this app's own files
// and never touches requests to other sites. VERSION is set by scripts/generate-catalogue.py and
// also stamped into index.html; a new value makes installed apps download the new version and drop
// the old cache.
"use strict";
const VERSION = "cf37848b5aa85cb8";
// The scope (for example https://user.github.io/repo/) is part of the cache name, so two copies of
// this app on one origin never delete each other's cache.
const PREFIX = "calcinv-" + self.registration.scope + "-";
const CACHE = PREFIX + VERSION;
const PAGE = "./index.html";
const ASSETS = ["./", "./index.html", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png"];

/** Fetch index.html past any CDN cache and accept it only when it carries this VERSION. */
function fetchCurrentPage() {
    return fetch(PAGE + "?v=" + encodeURIComponent(VERSION), { cache: "reload" }).then(function (response) {
        if (!response.ok) { throw new Error("index.html: HTTP " + response.status); }
        return response.clone().text().then(function (text) {
            if (text.indexOf('<meta name="app-version" content="' + VERSION + '">') === -1) {
                throw new Error("index.html does not match service worker version " + VERSION);
            }
            return response;
        });
    });
}

/** Fill the cache with the current files. Rejects, and leaves no partial cache, when anything is wrong. */
function fill() {
    return caches.open(CACHE).then(function (cache) {
        return fetchCurrentPage().then(function (page) {
            const others = ASSETS.filter(function (url) { return url !== "./" && url !== PAGE; });
            return Promise.all([
                cache.put(PAGE, page.clone()),
                cache.put("./", page),
                cache.addAll(others.map(function (url) { return new Request(url, { cache: "reload" }); }))
            ]);
        });
    }).catch(function (error) {
        return caches.delete(CACHE).then(function () { throw error; });
    });
}

self.addEventListener("install", function (event) {
    // A failed install keeps the previous version running; the browser tries again on a later visit.
    event.waitUntil(fill().then(function () { return self.skipWaiting(); }));
});

self.addEventListener("activate", function (event) {
    event.waitUntil(caches.keys()
        .then(function (keys) {
            return Promise.all(keys.filter(function (key) { return key.indexOf(PREFIX) === 0 && key !== CACHE; })
                .map(function (key) { return caches.delete(key); }));
        })
        .then(function () { return self.clients.claim(); }));
});

/** Answer from the cache; if something else cleared the cache, use the network and refill it. */
function cachedOrNetwork(event, key) {
    return caches.open(CACHE)
        .then(function (cache) { return cache.match(key, { ignoreSearch: true }); })
        .then(function (cached) {
            if (cached) { return cached; }
            event.waitUntil(fill().catch(function () { /* stays online-only until the next visit */ }));
            return fetch(event.request);
        });
}

self.addEventListener("fetch", function (event) {
    const request = event.request;
    if (request.method !== "GET") { return; }
    const url = new URL(request.url);
    if (url.origin !== self.location.origin) { return; }
    if (request.mode === "navigate") {
        // Cache first: the app starts offline; updates arrive through a new service worker version.
        event.respondWith(cachedOrNetwork(event, PAGE));
        return;
    }
    event.respondWith(cachedOrNetwork(event, request));
});
