// assistantHealth — whether the assistant a client addresses answers. The standing is the last answer of
// the assistant's own `GET /health` (`client.health()`), asked when the first holder starts watching,
// then every 30 seconds and whenever the tab comes back into view. Nothing else is inferred, and a
// site cannot hand the chat a standing it did not measure.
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

  const set = (state) => { if (store.getState().state !== state) store.setState({ state }); };

  const probe = () => {
    if (probing) return probing;
    const mine = epoch;
    probing = client.health().then(
      (body) => { if (mine === epoch) set(body && body.status === "ok" && body.registered === true ? "connected" : "unavailable"); },
      () => { if (mine === epoch) set("unavailable"); },
    ).finally(() => { probing = null; });
    return probing;
  };

  const begin = () => {
    probe();
    timer = setInterval(probe, HEALTH_INTERVAL_MS);
    if (typeof document !== "undefined" && document.addEventListener) {
      const visible = () => { if (document.visibilityState === "visible") probe(); };
      document.addEventListener("visibilitychange", visible);
      stopVisibility = () => document.removeEventListener("visibilitychange", visible);
    }
  };
  const end = () => {
    epoch += 1;
    if (timer) { clearInterval(timer); timer = null; }
    if (stopVisibility) { stopVisibility(); stopVisibility = null; }
    probing = null;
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
