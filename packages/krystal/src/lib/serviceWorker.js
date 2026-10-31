// serviceWorker.js — registers the site's worker, the one the `serviceWorker()` Vite plugin writes
// (`@thekrystalship/krystal/vite`, `sw/worker.js`).
//
// A build that wrote a worker says so in its index (`<meta name="krystal-service-worker">`, holding the
// worker's address), so a page registers only where there is a worker to register: under the dev server
// a worker would sit in front of Vite's module server and hand back stale modules, and the plugin writes
// none. It registers once `load` has fired, so the install never competes with the first paint, and a
// failed registration is swallowed: the site works the same uninstalled.
//
//   registerServiceWorker();                         // main.jsx
//   registerServiceWorker({ skip: inActivity });     // a surface inside another app's frame installs nothing

const META = "krystal-service-worker";

/**
 * @param {object} [options]
 * @param {boolean} [options.skip] Registers nothing: the page runs where there is nothing to install and a worker would only stand between it and its media.
 * @returns {void}
 */
function registerServiceWorker({ skip = false } = {}) {
  if (skip) return;
  if (typeof document === "undefined" || typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  const meta = document.querySelector('meta[name="' + META + '"]');
  const url = meta && meta.getAttribute("content");
  if (!url) return;

  const register = () => { navigator.serviceWorker.register(url).catch(() => {}); };
  if (document.readyState === "complete") register();
  else window.addEventListener("load", register, { once: true });
}

export { registerServiceWorker };
