// assistantHealth — whether the assistant a client addresses answers. The standing is the last answer of
// the assistant's own `GET /health` (`client.health()`), asked when the first holder starts watching,
// then every 30 seconds and whenever the tab comes back into view. While the assistant is unavailable a
// tab in view asks sooner, after 1, 2, 4, 8 and 16 seconds and then on the cadence, each wait cut short by up to a
// quarter at random, so that the open pages do not all ask in the instant it is back. Nothing else is
// inferred, and a site cannot hand the chat a standing it did not measure.
//
//   checking     before the first answer
//   connected    the assistant answers `status: "ok"` and `registered: true`: the harness holds its profile
//   unavailable  it does not answer, or answers anything else
//
// One store serves a client however many surfaces watch it (`assistantHealthOf(client)`); the probing
// runs while at least one holds `watch()` open (`@thekrystalship/krystal-chat/lib/assistantHealth`).
//
//   const health = assistantHealthOf(client);
//   const stop = health.watch();            // probes now and on the cadence
//   health.getState().state;                // "checking" | "connected" | "unavailable"

import { createStore, useStore } from "@thekrystalship/krystal/lib/store";
import React from "react";

/** How often a watched assistant is asked, in milliseconds. */
const HEALTH_INTERVAL_MS = 30_000;
// The first wait after an answer that says unavailable, which each further one doubles, up to the cadence.
const FIRST_RETRY_MS = 1_000;
// How much of a wait may be cut at random.
const RETRY_SPREAD = 0.25;

const hidden = () => typeof document !== "undefined" && document.visibilityState === "hidden";

/**
 * @typedef {"checking" | "connected" | "unavailable"} AssistantStanding
 * @typedef {object} AssistantHealthStore
 * @property {() => { state: AssistantStanding }} getState
 * @property {(listener: () => void) => () => void} subscribe
 * @property {() => Promise<void>} probe asks now; one question is in flight at a time
 * @property {() => () => void} watch starts probing and answers the way to stop; the probing runs while any holder watches
 */

const stores = new WeakMap();
const NO_ASSISTANT = createStore({ state: /** @type {AssistantStanding | "none"} */ ("none") });

/**
 * The standing of the assistant `client` addresses, shared by everything that watches it.
 * @param {import("../chat/types.js").AssistantClient} client
 * @returns {AssistantHealthStore}
 */
function assistantHealthOf(client) {
  const held = stores.get(client);
  if (held) return held;

  const store = createStore({ state: /** @type {AssistantStanding} */ ("checking") });
  let watchers = 0;
  let timer = null;
  let stopVisibility = null;
  let probing = null;
  let epoch = 0;
  // The questions in a row, since the tab came into view, that found the assistant unavailable.
  let misses = 0;

  const set = (state) => { if (store.getState().state !== state) store.setState({ state }); };

  const schedule = () => {
    clearTimeout(timer);
    const wait = misses === 0 || hidden() ? HEALTH_INTERVAL_MS
      : Math.min(HEALTH_INTERVAL_MS, FIRST_RETRY_MS * 2 ** (misses - 1)) * (1 - RETRY_SPREAD * Math.random());
    timer = setTimeout(probe, wait);
  };

  const probe = () => {
    if (probing) return probing;
    const mine = epoch;
    const settle = (/** @type {boolean} */ answers) => {
      if (mine !== epoch) return;
      probing = null;
      misses = answers ? 0 : misses + 1;
      set(answers ? "connected" : "unavailable");
      if (watchers > 0) schedule();
    };
    probing = client.health().then(
      (body) => settle(!!body && body.status === "ok" && body.registered === true),
      () => settle(false),
    );
    return probing;
  };

  const begin = () => {
    probe();
    if (typeof document !== "undefined" && document.addEventListener) {
      const turned = () => {
        if (hidden()) { if (misses > 0 && !probing) schedule(); return; }
        misses = 0;
        probe();
      };
      document.addEventListener("visibilitychange", turned);
      stopVisibility = () => document.removeEventListener("visibilitychange", turned);
    }
  };
  const end = () => {
    epoch += 1;
    clearTimeout(timer);
    timer = null;
    if (stopVisibility) { stopVisibility(); stopVisibility = null; }
    probing = null;
    misses = 0;
    set("checking");
  };

  const watch = () => {
    watchers += 1;
    if (watchers === 1) begin();
    let released = false;
    return () => {
      if (released) return;
      released = true;
      watchers -= 1;
      if (watchers === 0) end();
    };
  };

  const shared = { getState: store.getState, subscribe: store.subscribe, probe, watch };
  stores.set(client, shared);
  return shared;
}

/**
 * The standing of the assistant `client` addresses, watched for as long as the component lives; `none`
 * with no client.
 * @param {import("../chat/types.js").AssistantClient | null} client
 * @returns {AssistantStanding | "none"}
 */
function useAssistantStanding(client) {
  const store = client ? assistantHealthOf(client) : null;
  React.useEffect(() => (store ? store.watch() : undefined), [store]);
  return useStore(/** @type {any} */ (store || NO_ASSISTANT), (s) => s.state);
}

export { HEALTH_INTERVAL_MS, assistantHealthOf, useAssistantStanding };
