import { createStore, useStore } from "./store.js";

// haptics.js — the vibration every Krystal surface asks for, and the one preference that turns it off.
//
// `buzz(ms)` runs the phone's motor where it has one and stays still where it does not, and stays
// still wherever the person has turned haptics off. A phone that refuses to vibrate still has the
// screen to show what happened, so a refusal is not an error. The preference is kept in this
// browser's localStorage under HAPTICS_KEY, on by default.
//
// Inside the TKS shell (an Android app, `window.TksShell`) the shell's own `vibrate` runs the motor
// whenever it has one (bridge 5 or later). A browser holds `navigator.vibrate` back until the page has
// had a completed tap, and a long press on a freshly opened page has not made one until the finger
// lifts, so the first buzz of a visit would be dropped; the shell does not wait. Anywhere else, and in
// an older shell, `navigator.vibrate` is the way.
//
// HAPTIC names the strengths a surface asks for, so no component carries a number of its own: a TICK
// is the light click of a state that changed (a switch, a tab, a card passing a rail's start edge),
// HEAVY the firmer one of a thing picked up or a destructive step confirmed, SUCCESS the same click
// for an outcome that went well and ERROR the double pulse for one that did not.

const HAPTICS_KEY = "krystal:haptics";

const HAPTIC = Object.freeze({ TICK: 10, HEAVY: 20, SUCCESS: 10, ERROR: Object.freeze([15, 40, 15]) });

// Outside a page there is no preference to read, and Node's own localStorage warns when it is read.
const read = () => {
  if (typeof window === "undefined") return true;
  try { return localStorage.getItem(HAPTICS_KEY) !== "0"; } catch { return true; }
};

const store = createStore({ on: read() });

/** The preference: `getState().on`, `set(on)` and `subscribe`. */
const hapticsStore = {
  ...store,
  /** @param {boolean} on */
  set(on) {
    try { localStorage.setItem(HAPTICS_KEY, on ? "1" : "0"); } catch { /* storage refused: the choice holds until the page closes */ }
    store.setState({ on });
  },
};

/** The shell's motor, or null where the page does not run in a shell that has one. */
function shellMotor() {
  const shell = typeof window !== "undefined" ? /** @type {any} */ (window).TksShell : null;
  return shell && typeof shell.vibrate === "function" ? shell : null;
}

/** Whether this device can vibrate at all: a motor to run and a finger on the glass. */
function hapticsAvailable() {
  if (shellMotor()) return true;
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return false;
  return typeof window !== "undefined" && !!window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
}

/** @returns {[boolean, (on: boolean) => void]} Whether haptics are on, and the setter. */
function useHaptics() {
  return [useStore(store, (s) => s.on), hapticsStore.set];
}

/**
 * @param {number | readonly number[]} ms How long the motor runs, or a pattern of run and pause lengths.
 */
function buzz(ms) {
  if (!store.getState().on) return;
  try {
    const shell = shellMotor();
    if (shell) { shell.vibrate(typeof ms === "number" ? String(ms) : ms.join(",")); return; }
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") navigator.vibrate(/** @type {number | number[]} */ (ms));
  } catch {
    // Nothing to show: see above.
  }
}

export { buzz, HAPTIC, HAPTICS_KEY, hapticsAvailable, hapticsStore, useHaptics };
