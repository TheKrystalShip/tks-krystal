// worker.js (tools) — the `serviceWorker()` Vite plugin (re-exported by `vite.js`) and what it does with a
// finished build, as functions of the build's directory so a test can run them without Vite. Node only.

import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));

/** Files the worker never holds: itself, source maps and the launch screens (read by Safari when the app is put on the Home Screen, never fetched by a page). */
// A model and a wasm module are large, fetched when a feature needs them, and never part of loading a page.
const ALWAYS_SKIPPED = (file) => file === "sw.js" || file.endsWith(".map") || file.startsWith("splash/")
  || file.endsWith(".wasm") || file.endsWith(".onnx");

/**
 * The files of a build the worker holds, relative to `outDir` with forward slashes, sorted.
 * @param {string} outDir
 * @param {string[]} [skip] Files left out, relative to the build; an entry ending in `/` leaves out the directory.
 * @returns {string[]}
 */
function listBuild(outDir, skip = []) {
  const walk = (dir) => readdirSync(dir, { withFileTypes: true })
    .flatMap((entry) => (entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)]));
  const left = (file) => skip.some((s) => (s.endsWith("/") ? file.startsWith(s) : file === s));
  return walk(outDir)
    .map((file) => relative(outDir, file).split(sep).join("/"))
    .filter((file) => !ALWAYS_SKIPPED(file) && !left(file))
    .sort();
}

/**
 * The build's version: a hash of every listed file's name and content, so a worker changes exactly when
 * something it would serve does.
 * @param {string} outDir
 * @param {string[]} listed
 * @returns {string}
 */
function buildVersion(outDir, listed) {
  const hash = createHash("sha256");
  for (const file of listed) hash.update(file).update("\0").update(readFileSync(join(outDir, file)));
  return hash.digest("hex").slice(0, 16);
}

/**
 * The URL a build file is served at: the index is the base path itself.
 * @param {string} base The site's base, `/` or `/app/`.
 * @param {string} file
 */
const urlOf = (base, file) => (file === "index.html" ? base : base + file);

/**
 * The worker script: its configuration, the notifications module, the worker, and the site's extension.
 * @param {object} parts
 * @param {object} parts.config What `self.krystalWorkerConfig` holds.
 * @param {string} parts.notifications `sw/notifications.js`.
 * @param {string} parts.worker `sw/worker.js`.
 * @param {string} [parts.extend] The site's own script, appended.
 * @returns {string}
 */
function workerSource({ config, notifications, worker, extend = "" }) {
  return [
    "self.krystalWorkerConfig = " + JSON.stringify(config) + ";",
    notifications,
    worker,
    extend,
  ].filter(Boolean).join("\n");
}

const WORKER_FILE = "sw.js";
const WORKER_META = "krystal-service-worker";

/**
 * The site's service worker, written from the finished build.
 * @param {object} [options]
 * @param {string[]} [options.skip] Files of the build the worker does not hold (`config.json`, a page the server answers per person), relative to the build; an entry ending in `/` leaves out the directory. The worker itself, source maps, `splash/`, and every `.wasm` and `.onnx` file are always left out.
 * @param {string} [options.offline] A file of the build kept in a cache of its own and answering a page load when the network and the index both fail (`offline.html`); it is left out of the build's list.
 * @param {{ title?: string, icon?: string, badge?: string }} [options.push] The marks a push is shown with: `title` stands in when the payload has none; `icon` and `badge` are paths under the site's base and default to `icons/icon-192.png`.
 * @param {string} [options.extend] A classic worker script of the site's own, relative to the Vite root, appended after the worker; it adds listeners and reads `self.krystalWorker`.
 * @param {string} [options.cachePrefix] The name every cache of the worker starts with.
 * @returns {import("vite").Plugin}
 */
function serviceWorker({ skip = [], offline, push = {}, extend, cachePrefix = "krystal-build-" } = {}) {
  let base = "/";
  let root = "";
  let outDir = "";
  return {
    name: "krystal-service-worker",
    apply: "build",
    configResolved(config) {
      base = config.base;
      root = config.root;
      outDir = resolve(config.root, config.build.outDir);
    },
    transformIndexHtml() {
      return [{ tag: "meta", attrs: { name: WORKER_META, content: base + WORKER_FILE }, injectTo: "head" }];
    },
    closeBundle() {
      const listed = listBuild(outDir, offline ? [...skip, offline] : skip);
      const icon = base + (push.icon || "icons/icon-192.png").replace(/^\//, "");
      const config = {
        prefix: cachePrefix,
        base,
        version: buildVersion(outDir, listed),
        files: listed.map((file) => urlOf(base, file)),
        offline: offline ? base + offline : null,
        push: { title: push.title, icon, badge: push.badge ? base + push.badge.replace(/^\//, "") : icon },
      };
      const read = (file) => readFileSync(join(HERE, "..", "sw", file), "utf8");
      writeFileSync(join(outDir, WORKER_FILE), workerSource({
        config,
        notifications: read("notifications.js"),
        worker: read("worker.js"),
        extend: extend ? readFileSync(resolve(root, extend), "utf8") : "",
      }));
    },
  };
}

export { buildVersion, listBuild, serviceWorker, urlOf, workerSource };
