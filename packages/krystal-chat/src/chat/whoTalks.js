// whoTalks.js — the one choice that decides how a person and the assistant speak: who types and who talks.
//
//   both-type   neither speaks: the default
//   you-talk    the person types and the assistant reads its answers aloud
//   i-talk      the person talks in a voice session that never speaks: the assistant answers as text
//   both-talk   the person talks in a voice session and the assistant answers aloud
//
// A talking mode (`i-talk`, `both-talk`) is a voice session, which a browser lets open only on a gesture: the choice is
// the gesture the first time, and the composer's Talk button on every later visit.
//
// The choice is kept in this browser under the person's id; `both-type` until they choose. With no person nothing is
// kept.

import React from "react";

/**
 * @typedef {"both-type" | "you-talk" | "i-talk" | "both-talk"} WhoTalks
 */

/** The four choices, in the order the options menu lists them. */
export const WHO_TALKS = Object.freeze([
  { value: "both-type", label: "We both type" },
  { value: "you-talk", label: "I type, you talk" },
  { value: "i-talk", label: "I talk, you type" },
  { value: "both-talk", label: "We both talk" },
]);

/** The choice a person who made none has. */
export const WHO_TALKS_DEFAULT = "both-type";

/** Whether the choice has the person talking, which is a voice session. @param {string} mode */
export const personTalks = (mode) => mode === "i-talk" || mode === "both-talk";

/** Whether the choice has the assistant talking. @param {string} mode */
export const assistantTalks = (mode) => mode === "you-talk" || mode === "both-talk";

const KEY = "krystal:chat:who-talks:";
// The key of the talk-over choice an earlier version kept, removed when a person's choice is read.
const RETIRED = "krystal:voice:talk-over:";

/** @param {unknown} value @returns {value is WhoTalks} */
const known = (value) => WHO_TALKS.some((w) => w.value === value);

/**
 * The person's choice of who talks.
 * @param {string | null | undefined} person
 * @returns {[WhoTalks, (next: WhoTalks) => void]}
 */
export function useWhoTalks(person) {
  const key = person ? KEY + encodeURIComponent(String(person)) : null;
  /** @returns {WhoTalks} */
  const read = () => {
    if (!key) return WHO_TALKS_DEFAULT;
    try {
      localStorage.removeItem(RETIRED + encodeURIComponent(String(person)));
      const v = localStorage.getItem(key);
      return known(v) ? v : WHO_TALKS_DEFAULT;
    } catch { return WHO_TALKS_DEFAULT; }
  };
  const [held, setHeld] = React.useState(() => ({ key, value: read() }));
  if (held.key !== key) setHeld({ key, value: read() });
  const set = React.useCallback((/** @type {WhoTalks} */ next) => {
    setHeld((h) => ({ ...h, value: next }));
    if (!key) return;
    try { localStorage.setItem(key, next); } catch { /* storage refused */ }
  }, [key]);
  return [held.value, set];
}
