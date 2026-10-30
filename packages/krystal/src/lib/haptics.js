// A short vibration where the phone has one. A phone that refuses to vibrate still has the screen to
// show what happened, so a refusal is not an error.

/**
 * @param {number} ms How long the motor runs.
 */
export function buzz(ms) {
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") navigator.vibrate(ms);
  } catch {
    // Nothing to show: see above.
  }
}
