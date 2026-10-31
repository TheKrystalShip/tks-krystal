// worker.js — the service worker every Krystal site runs. A classic worker script; the
// `serviceWorker()` Vite plugin (`@thekrystalship/krystal/vite`) writes the site's `sw.js` from this file,
// the build's file list, the push marks and the site's optional extension. It reads its configuration
// from `self.krystalWorkerConfig`, which the plugin writes ahead of it, and `self.krystalNotifications`
// (`sw/notifications.js`), which it writes ahead of that.
//
// It satisfies the browser's installability criteria with a functional `fetch` handler and holds the
// whole build, so the installed app opens and gets around with no connection:
//
//  - The build lists its version (a hash of every listed file) and every file it wrote, the index as the
//    base path. A worker installing fetches all of them, past the HTTP cache, into a cache named by that
//    version, and installs only when every one arrived, so the cache it serves is always one whole
//    build; a failing file leaves the worker before it, and its whole build, in place. Activating drops
//    every other cache of the origin: the worker owns Cache Storage.
//  - It allowlists. Only page loads and the files the build wrote are ever answered from a cache; every
//    other request, another origin's among them, reaches the network untouched. No API answer, media
//    segment or any other file the origin serves is kept: a cached authenticated 200 hides an ended
//    session from the page and can hand one person's data to whoever opens the app next.
//  - A page load goes to the network first. When that fails, or answers with an error (a gateway's for
//    a server that is down), the build's index answers: the server answers every page with the same
//    index, so the one copy stands for all of them. The cached index is never replaced from a page
//    load; it is the index whose chunks this build's cache holds. When even the index is missing, the
//    offline page answers, if the site has one. A file opened by a link, such as an app's package, is a
//    page load answered with no page and goes through as it came.
//  - A push is shown as the product worded it and a tap opens the page it names
//    (`self.krystalNotifications`), with the site's title, icon and badge.
//
// A site that needs more adds a script as `extend`, appended after this one: it may add listeners of its
// own and reads `self.krystalWorker` ({ cache, built(pathname), shell() }).

(function () {
  const config = self.krystalWorkerConfig;
  const CACHE = config.prefix + config.version;
  const OFFLINE_CACHE = config.prefix + "offline";
  const INDEX = config.base;

  // The build's files, by path: the only requests ever answered from the build's cache.
  const BUILT = new Set(config.files);

  const built = (pathname) => BUILT.has(pathname) && pathname !== INDEX;
  const shell = () => caches.match(INDEX, { cacheName: CACHE });
  const offline = () => (config.offline
    ? caches.match(config.offline, { cacheName: OFFLINE_CACHE }).then((page) => page || Response.error())
    : Promise.resolve(Response.error()));

  // A successful same-origin HTML document: the site's index, which the server answers for every page.
  const isShell = (res) => !!res && res.status === 200 && res.type === "basic"
    && (res.headers.get("content-type") || "").startsWith("text/html");

  const fetched = (url) => new Request(url, { cache: "reload" });

  self.addEventListener("install", (event) => {
    const held = [caches.open(CACHE).then((cache) => cache.addAll(config.files.map(fetched)))];
    if (config.offline) held.push(caches.open(OFFLINE_CACHE).then((cache) => cache.add(fetched(config.offline))));
    event.waitUntil(Promise.all(held).then(() => self.skipWaiting()));
  });

  self.addEventListener("activate", (event) => {
    event.waitUntil(
      caches.keys()
        .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== OFFLINE_CACHE).map((k) => caches.delete(k))))
        .then(() => self.clients.claim()),
    );
  });

  self.addEventListener("fetch", (event) => {
    const req = event.request;
    const url = new URL(req.url);

    if (req.method !== "GET" || url.origin !== self.location.origin) return;

    if (req.mode === "navigate") {
      event.respondWith(
        fetch(req)
          .then((res) => (isShell(res) || (res.ok && res.type === "basic") ? res : shell().then((held) => held || res)))
          .catch(() => shell().then((held) => held || offline())),
      );
      return;
    }

    if (!built(url.pathname)) return;

    // A file of the build: from the cache, and from the network for one the cache somehow lacks.
    event.respondWith(caches.match(url.pathname, { cacheName: CACHE }).then((cached) => cached || fetch(req)));
  });

  self.addEventListener("push", (event) => self.krystalNotifications.handleNotificationPush(event, config.push));
  self.addEventListener("notificationclick", (event) => self.krystalNotifications.handleNotificationClick(event));

  self.krystalWorker = { cache: CACHE, built, shell };
})();
