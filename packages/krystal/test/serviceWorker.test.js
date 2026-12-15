import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildVersion, listBuild, serviceWorker } from "../tools/worker.js";
import { registerServiceWorker } from "../src/lib/serviceWorker.js";

const WORKER = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "sw", "worker.js"), "utf8");
const ORIGIN = "https://site.test";

/** A response with what the worker reads of one. */
const answer = (status, { type = "basic", contentType = "text/html", body = "" } = {}) => ({
  status, ok: status >= 200 && status < 300, type, body,
  headers: { get: (name) => (name.toLowerCase() === "content-type" ? contentType : null) },
});
const html = (body = "page") => answer(200, { body });

/** The worker, run against a fake worker scope; `network` answers a url or throws. */
function boot(config, { extend = "", network = () => { throw new TypeError("offline"); } } = {}) {
  const listeners = {};
  const storage = new Map();
  const self = {
    krystalWorkerConfig: config,
    location: { origin: ORIGIN },
    addEventListener: (type, fn) => { listeners[type] = fn; },
    skipWaiting: vi.fn(() => Promise.resolve()),
    clients: { claim: vi.fn(() => Promise.resolve()) },
    krystalNotifications: { handleNotificationPush: vi.fn(), handleNotificationClick: vi.fn() },
  };
  const fetched = [];
  const fetchFn = vi.fn(async (req) => {
    fetched.push(req);
    return network(typeof req === "string" ? req : req.url);
  });
  const caches = {
    open: async (name) => {
      if (!storage.has(name)) storage.set(name, new Map());
      const cache = storage.get(name);
      return {
        addAll: async (requests) => {
          const got = [];
          for (const request of requests) {
            const res = await fetchFn(request);
            if (!res.ok) throw new TypeError("bad response for " + request.url);
            got.push([new URL(request.url).pathname, res]);
          }
          got.forEach(([path, res]) => cache.set(path, res));
        },
        add: async (request) => {
          const res = await fetchFn(request);
          if (!res.ok) throw new TypeError("bad response for " + request.url);
          cache.set(new URL(request.url).pathname, res);
        },
        put: async () => { throw new Error("the worker never writes a page load into a cache"); },
      };
    },
    match: async (path, { cacheName }) => (storage.get(cacheName) && storage.get(cacheName).get(path)) || undefined,
    keys: async () => [...storage.keys()],
    delete: async (name) => storage.delete(name),
  };
  const response = { error: () => answer(0, { type: "error" }) };
  new Function("self", "caches", "fetch", "Request", "Response", WORKER + "\n" + extend)(
    self, caches, fetchFn, class { constructor(url, init) { this.url = new URL(url, ORIGIN).href; this.init = init; } }, response,
  );
  const wait = (event) => new Promise((resolve, reject) => { event.waitUntil = (p) => p.then(resolve, reject); });
  return {
    self, storage, fetched, fetchFn,
    install: () => { const event = {}; const done = wait(event); listeners.install(event); return done; },
    activate: () => { const event = {}; const done = wait(event); listeners.activate(event); return done; },
    /** Fires a fetch; resolves what the worker answered, or "network" when it left the request alone. */
    request: (path, { method = "GET", mode = "cors", origin = ORIGIN } = {}) => new Promise((resolve) => {
      const event = { request: { method, mode, url: origin + path }, respondWith: (p) => resolve(Promise.resolve(p)) };
      listeners.fetch(event);
      setTimeout(() => resolve("network"), 0);
    }),
    listeners,
  };
}

const CONFIG = {
  prefix: "krystal-build-", base: "/", version: "v1",
  files: ["/", "/assets/app.js", "/assets/app.css", "/icons/icon-192.png"],
  offline: null, push: { title: "Site", icon: "/icons/icon-192.png", badge: "/icons/icon-192.png" },
};
const serving = (paths) => (url) => {
  const path = new URL(url).pathname;
  return path in paths ? paths[path] : answer(404);
};
const BUILD = { "/": html("index"), "/assets/app.js": answer(200, { contentType: "text/javascript", body: "js" }), "/assets/app.css": answer(200, { body: "css" }), "/icons/icon-192.png": answer(200, { body: "png" }) };

describe("the worker's install", () => {
  it("holds the whole build in a cache named by its version, past the HTTP cache, and takes over", async () => {
    const w = boot(CONFIG, { network: serving(BUILD) });
    await w.install();
    expect([...w.storage.get("krystal-build-v1").keys()]).toEqual(CONFIG.files);
    expect(w.fetched.every((r) => r.init.cache === "reload")).toBe(true);
    expect(w.self.skipWaiting).toHaveBeenCalledTimes(1);
  });

  it("installs only when every file arrived: one failing leaves the worker before it in place", async () => {
    const w = boot(CONFIG, { network: serving({ ...BUILD, "/assets/app.css": answer(500) }) });
    await expect(w.install()).rejects.toThrow();
    expect(w.self.skipWaiting).not.toHaveBeenCalled();
    expect([...(w.storage.get("krystal-build-v1") || new Map()).keys()]).toEqual([]);
  });

  it("holds an offline page in a cache of its own", async () => {
    const config = { ...CONFIG, offline: "/offline.html" };
    const w = boot(config, { network: serving({ ...BUILD, "/offline.html": html("offline") }) });
    await w.install();
    expect([...w.storage.get("krystal-build-offline").keys()]).toEqual(["/offline.html"]);
    expect(w.storage.get("krystal-build-v1").has("/offline.html")).toBe(false);
  });

  it("drops every other cache of the origin when it activates, keeping its own", async () => {
    const config = { ...CONFIG, offline: "/offline.html" };
    const w = boot(config, { network: serving({ ...BUILD, "/offline.html": html("offline") }) });
    await w.install();
    for (const old of ["krystal-build-v0", "krystal-cinema-build-x", "krystal-shell-v5"]) w.storage.set(old, new Map());
    await w.activate();
    expect([...w.storage.keys()].sort()).toEqual(["krystal-build-offline", "krystal-build-v1"]);
    expect(w.self.clients.claim).toHaveBeenCalledTimes(1);
  });
});

describe("the worker's allowlist", () => {
  let w;
  beforeEach(async () => { w = boot(CONFIG, { network: serving(BUILD) }); await w.install(); });

  it("answers a file of the build from the cache", async () => {
    const got = await w.request("/assets/app.js");
    expect(got.body).toBe("js");
    expect(w.fetched.filter((r) => r.url && r.url.endsWith("/assets/app.js"))).toHaveLength(1);
  });

  it("leaves everything else to the network untouched: an API, media, a hub, another site", async () => {
    for (const path of ["/api/v1/me", "/media/film/seg1.ts", "/hub", "/assistant/turn", "/config.json", "/phone.apk"]) {
      expect(await w.request(path)).toBe("network");
    }
    expect(await w.request("/assets/app.js", { origin: "https://other.test" })).toBe("network");
  });

  it("leaves a write alone, even to a file of the build", async () => {
    expect(await w.request("/assets/app.js", { method: "POST" })).toBe("network");
  });

  it("leaves the index to page loads: a plain request for it is the network's", async () => {
    expect(await w.request("/")).toBe("network");
  });

  it("falls back to the network for a built file the cache lacks", async () => {
    w.storage.get("krystal-build-v1").delete("/assets/app.css");
    w.fetchFn.mockClear();
    const got = await w.request("/assets/app.css");
    expect(got.body).toBe("css");
    expect(w.fetchFn).toHaveBeenCalledTimes(1);
  });
});

describe("the worker's page loads", () => {
  const load = (w, path = "/recipes/12") => w.request(path, { mode: "navigate" });
  const worker = async (network, config = CONFIG) => {
    const w = boot(config, { network: serving(BUILD) });
    await w.install();
    w.fetchFn.mockImplementation(async (req) => network(new URL(typeof req === "string" ? req : req.url).pathname));
    return w;
  };

  it("comes from the network when it answers", async () => {
    const w = await worker(() => html("fresh"));
    expect((await load(w)).body).toBe("fresh");
  });

  it("is the build's index when the network fails", async () => {
    const w = await worker(() => { throw new TypeError("offline"); });
    expect((await load(w)).body).toBe("index");
  });

  it("is the build's index when the network answers a gateway's 502 for a server that is down", async () => {
    const w = await worker(() => answer(502, { body: "bad gateway" }));
    expect((await load(w)).body).toBe("index");
  });

  it("lets a redirect through as it came: a page load reaches the worker as opaqueredirect", async () => {
    const redirect = answer(0, { type: "opaqueredirect", contentType: null });
    const w = await worker(() => redirect);
    expect(await load(w, "/auth/sign-in")).toBe(redirect);
  });

  it("lets a 404 or a 401 page a route answers deliberately through", async () => {
    for (const status of [404, 401, 403, 410]) {
      const page = answer(status, { body: "deliberate " + status });
      const w = await worker(() => page);
      expect(await load(w, "/somewhere")).toBe(page);
    }
  });

  it("is the build's index for every 5xx", async () => {
    for (const status of [500, 502, 503, 504]) {
      const w = await worker(() => answer(status, { body: "gateway" }));
      expect((await load(w)).body).toBe("index");
    }
  });

  it("is the error answer itself for a 5xx when there is no index to give", async () => {
    const w = await worker(() => answer(502, { body: "gateway" }));
    w.storage.get("krystal-build-v1").delete("/");
    expect((await load(w)).body).toBe("gateway");
  });

  it("lets a redirect, a refusal and a missing page a route gives on purpose go through as they came", async () => {
    const redirect = await worker(() => answer(0, { type: "opaqueredirect" }));
    expect((await load(redirect, "/auth/login")).type).toBe("opaqueredirect");
    for (const status of [401, 403, 404]) {
      const w = await worker(() => answer(status, { body: "refused " + status }));
      expect((await load(w, "/api/v1/export")).body).toBe("refused " + status);
    }
  });

  it("never replaces the cached index with a page it loaded", async () => {
    const w = await worker(() => html("fresh"));
    await load(w);
    await load(w, "/");
    expect(w.storage.get("krystal-build-v1").get("/").body).toBe("index");
  });

  it("lets a file opened by a link go through as it came", async () => {
    const w = await worker(() => answer(200, { contentType: "application/vnd.android.package-archive", body: "apk" }));
    expect((await load(w, "/phone.apk")).body).toBe("apk");
  });

  it("answers the offline page when the network and the index both fail, and an error when there is none", async () => {
    const config = { ...CONFIG, offline: "/offline.html" };
    const w = boot(config, { network: serving({ ...BUILD, "/offline.html": html("offline") }) });
    await w.install();
    w.storage.get("krystal-build-v1").delete("/");
    w.fetchFn.mockImplementation(async () => { throw new TypeError("offline"); });
    expect((await load(w)).body).toBe("offline");

    const bare = await worker(() => { throw new TypeError("offline"); });
    bare.storage.get("krystal-build-v1").delete("/");
    expect((await load(bare)).type).toBe("error");
  });
});

describe("the worker's pushes", () => {
  it("shows a push and answers a tap through the notifications module, with the site's marks", () => {
    const w = boot(CONFIG);
    const push = {};
    const tap = {};
    w.listeners.push(push);
    w.listeners.notificationclick(tap);
    expect(w.self.krystalNotifications.handleNotificationPush).toHaveBeenCalledWith(push, CONFIG.push);
    expect(w.self.krystalNotifications.handleNotificationClick).toHaveBeenCalledWith(tap);
  });

  it("lets a site's extension add listeners and read what the worker holds", async () => {
    const extend = 'self.addEventListener("message", () => { self.seen = self.krystalWorker.cache + ":" + self.krystalWorker.built("/assets/app.js") + ":" + self.krystalWorker.built("/"); });';
    const w = boot(CONFIG, { extend });
    w.listeners.message({});
    expect(w.self.seen).toBe("krystal-build-v1:true:false");
  });
});

describe("the plugin", () => {
  let dir;
  const put = (file, text = file) => {
    const target = join(dir, file);
    mkdirSync(join(target, ".."), { recursive: true });
    writeFileSync(target, text);
  };
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "krystal-sw-"));
    for (const f of ["index.html", "assets/app-1.js", "assets/app-1.js.map", "config.json", "offline.html", "icons/icon-192.png", "splash/iphone.png", "sw.js", "krystal-boot.js"]) put(f);
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("lists the build without the worker, source maps, launch screens and what the site skips", () => {
    expect(listBuild(dir, ["config.json", "offline.html"])).toEqual(["assets/app-1.js", "icons/icon-192.png", "index.html", "krystal-boot.js"]);
    expect(listBuild(dir, ["assets/"])).not.toContain("assets/app-1.js");
  });

  it("leaves out the models and wasm modules a feature fetches when it needs them", () => {
    put("assets/silero_vad-1.onnx");
    put("assets/ort-wasm-simd-threaded-2.wasm");
    expect(listBuild(dir)).not.toContain("assets/silero_vad-1.onnx");
    expect(listBuild(dir)).not.toContain("assets/ort-wasm-simd-threaded-2.wasm");
    expect(listBuild(dir)).toContain("assets/app-1.js");
  });

  it("versions the build by its files, so the worker changes exactly when something it serves does", () => {
    const listed = listBuild(dir);
    const before = buildVersion(dir, listed);
    expect(buildVersion(dir, listed)).toBe(before);
    put("assets/app-1.js", "changed");
    expect(buildVersion(dir, listed)).not.toBe(before);
    expect(buildVersion(dir, listed)).toMatch(/^[0-9a-f]{16}$/);
  });

  it("writes a worker that holds the build, answers the offline page and carries the site's marks", async () => {
    const plugin = serviceWorker({ skip: ["config.json"], offline: "offline.html", push: { title: "Galley" } });
    plugin.configResolved({ base: "/", root: dir, build: { outDir: "." } });
    expect(plugin.transformIndexHtml()).toEqual([
      { tag: "meta", attrs: { name: "krystal-service-worker", content: "/sw.js" }, injectTo: "head" },
    ]);
    plugin.closeBundle();
    const source = readFileSync(join(dir, "sw.js"), "utf8");
    const config = JSON.parse(/self\.krystalWorkerConfig = (.*);\n/.exec(source)[1]);
    expect(config.files).toEqual(["/assets/app-1.js", "/icons/icon-192.png", "/", "/krystal-boot.js"]);
    expect(config.offline).toBe("/offline.html");
    expect(config.push).toEqual({ title: "Galley", icon: "/icons/icon-192.png", badge: "/icons/icon-192.png" });
    expect(source).toContain("self.krystalNotifications");
    expect(source).toContain("self.addEventListener(\"fetch\"");
  });

  it("addresses everything under the site's base", () => {
    const plugin = serviceWorker({});
    plugin.configResolved({ base: "/app/", root: dir, build: { outDir: "." } });
    plugin.closeBundle();
    const config = JSON.parse(/self\.krystalWorkerConfig = (.*);\n/.exec(readFileSync(join(dir, "sw.js"), "utf8"))[1]);
    expect(config.base).toBe("/app/");
    expect(config.files).toContain("/app/");
    expect(config.files).toContain("/app/assets/app-1.js");
    expect(config.push.icon).toBe("/app/icons/icon-192.png");
    expect(plugin.transformIndexHtml()[0].attrs.content).toBe("/app/sw.js");
  });

  it("appends the site's extension", () => {
    put("worker-extra.js", "self.extra = true;");
    const plugin = serviceWorker({ extend: "worker-extra.js" });
    plugin.configResolved({ base: "/", root: dir, build: { outDir: "." } });
    plugin.closeBundle();
    expect(readFileSync(join(dir, "sw.js"), "utf8").trimEnd().endsWith("self.extra = true;")).toBe(true);
  });
});

describe("registerServiceWorker", () => {
  let register;
  beforeEach(() => {
    register = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { register } });
  });
  afterEach(() => {
    document.head.innerHTML = "";
    delete navigator.serviceWorker;
  });
  const declare = (content = "/sw.js") => document.head.insertAdjacentHTML("beforeend", `<meta name="krystal-service-worker" content="${content}">`);

  it("registers the worker the build declared", () => {
    declare("/app/sw.js");
    registerServiceWorker();
    expect(register).toHaveBeenCalledWith("/app/sw.js");
  });

  it("registers nothing where the page declares no worker, as under a dev server", () => {
    registerServiceWorker();
    expect(register).not.toHaveBeenCalled();
  });

  it("registers nothing when the page says to skip", () => {
    declare();
    registerServiceWorker({ skip: true });
    expect(register).not.toHaveBeenCalled();
  });

  it("swallows a registration that fails", async () => {
    declare();
    register.mockRejectedValue(new Error("refused"));
    expect(() => registerServiceWorker()).not.toThrow();
    await Promise.resolve();
  });
});
