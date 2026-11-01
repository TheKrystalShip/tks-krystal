import { createStore, useStore } from "./store.js";

// router.js — the History-API router every path-addressed site shares.
//
// A page is a path, so a page can be linked to and reloaded; the server answers any path that is not a
// file with the site's index. A site owns its table of pages and how an address parses to a route
// (`createPathParser` does it for a table of patterns); this module owns what is the same everywhere:
// the visit store, `navigate`, `goBack`, `useRoute` and `linkProps`.

const decode = (s) => {
  try { return decodeURIComponent(s); } catch { return s; }
};

/**
 * @typedef {object} PathRoute
 * @property {string} view The page the pattern names.
 * @property {string} pattern The path; a `:name` segment is a parameter.
 * @property {boolean} [public] Whether a person who is not signed in may open the page.
 */

/**
 * @typedef {object} ParsedRoute
 * @property {string} view The page, or `notfound`.
 * @property {Record<string, string>} params The parameters the path carries, decoded.
 * @property {boolean} public Whether the page is open to a person who is not signed in.
 * @property {string} path The path, with no trailing or doubled slash.
 * @property {string} href The path and the query string; the key of the page.
 * @property {URLSearchParams} query
 */

/**
 * The parser of a table of patterns. A route matches by segment count and literal segments, in table
 * order; the first match wins. A path no pattern owns is `notfound`, public, and keeps the address as
 * typed.
 * @param {PathRoute[]} routes
 * @returns {(href: string) => ParsedRoute}
 */
function createPathParser(routes) {
  const table = routes.map((route) => ({ ...route, segments: route.pattern.split("/").filter(Boolean) }));
  return function parse(href) {
    const url = new URL(href, window.location.origin);
    const parts = url.pathname.split("/").filter(Boolean);
    const query = url.searchParams;
    for (const route of table) {
      if (route.segments.length !== parts.length) continue;
      /** @type {Record<string, string>} */
      const params = {};
      const matches = route.segments.every((seg, i) => {
        if (seg.startsWith(":")) {
          params[seg.slice(1)] = decode(parts[i]);
          return true;
        }
        return seg === parts[i];
      });
      if (matches) {
        const path = "/" + parts.join("/");
        return { view: route.view, params, public: !!route.public, path, href: path + url.search, query };
      }
    }
    return { view: "notfound", params: {}, public: true, path: url.pathname, href: url.pathname + url.search, query };
  };
}

/**
 * Where the browser is and how it got there. `entry` is the history entry's id, `move` is one of `load`
 * (the page opened or was reloaded on it), `push` (a new entry), `replace` (the same entry at a new
 * address) or `pop` (Back or Forward).
 * @typedef {object} Visit
 * @property {string} href
 * @property {string} entry
 * @property {"load" | "push" | "replace" | "pop"} move
 */

/**
 * @template {{ href: string }} R
 * @typedef {object} RouterOptions
 * @property {(href: string) => R} parse What an address is. Its `href` is the address the page is
 *   known by; `useRoute` returns this object with the visit's `entry` and `move` added.
 * @property {(href: string) => string} [canonical] The canonical spelling of an address. An address
 *   that has a different canonical spelling is rewritten to it, on load, on Back and on `navigate`,
 *   without adding a history entry. Defaults to the address as given.
 * @property {string} home The address `goBack` falls to when no argument names one.
 */

/**
 * The router of one site. Call it once, at module level: it reads the browser's address and listens
 * for Back and Forward.
 * @template {{ href: string }} R
 * @param {RouterOptions<R>} options
 */
function createRouter({ parse, canonical = (href) => href, home }) {
  const here = () => window.location.pathname + window.location.search;
  const freshEntry = () => Math.random().toString(36).slice(2, 10);

  /** The history entry the browser is at, by an id it carries in its state, given one the first time it is seen. */
  function entryHere() {
    const state = window.history.state;
    if (state && typeof state.entry === "string") return state.entry;
    const entry = freshEntry();
    window.history.replaceState({ ...(state && typeof state === "object" ? state : {}), entry }, "", here());
    return entry;
  }

  /** The browser's address, brought to its canonical spelling without adding a history entry. */
  function settle() {
    const href = canonical(here());
    if (href !== here()) window.history.replaceState(window.history.state, "", href);
    return href;
  }

  /** @type {import("./store.js").Store<Visit>} */
  const visits = createStore({ href: settle(), entry: entryHere(), move: "load" });

  /** How many entries this page pushed, so going back never leaves the site. */
  let depth = 0;

  window.addEventListener("popstate", () => {
    depth = Math.max(0, depth - 1);
    const href = settle();
    visits.setState(() => ({ href, entry: entryHere(), move: "pop" }));
  });

  /**
   * Go to an address: a new history entry, or the current one with `replace`.
   * @param {string} to
   * @param {{ replace?: boolean }} [options]
   */
  function navigate(to, { replace = false } = {}) {
    const next = canonical(to);
    if (next === here()) return;
    if (replace) {
      const entry = entryHere();
      window.history.replaceState({ ...window.history.state, entry }, "", next);
      visits.setState(() => ({ href: next, entry, move: "replace" }));
    } else {
      const entry = freshEntry();
      window.history.pushState({ entry }, "", next);
      depth += 1;
      visits.setState(() => ({ href: next, entry, move: "push" }));
    }
  }

  /**
   * Back to the page this one was opened from, or to `fallback` when it was opened directly.
   * @param {string} [fallback]
   */
  function goBack(fallback = home) {
    if (depth > 0) window.history.back();
    else navigate(fallback, { replace: true });
  }

  /** @type {(R & { entry: string, move: Visit["move"] }) | null} */
  let last = null;
  /** @type {Visit | null} */
  let lastVisit = null;

  /** The route the address names (`parse`), with the visit it is: `entry` and `move`. */
  function useRoute() {
    const visit = useStore(visits);
    if (lastVisit !== visit) {
      last = { ...parse(visit.href), entry: visit.entry, move: visit.move };
      lastVisit = visit;
    }
    return /** @type {NonNullable<typeof last>} */ (last);
  }

  /**
   * The props of an anchor that navigates in place; a modified click or a click something else handled
   * is left to the browser.
   * @param {string} to
   */
  function linkProps(to) {
    return {
      href: to,
      /** @param {import("react").MouseEvent} e */
      onClick: (e) => {
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        navigate(to);
      },
    };
  }

  return { navigate, goBack, useRoute, linkProps, canonical: (href = here()) => canonical(href) };
}

export { createPathParser, createRouter };
