// talkOver.js — what the assistant's voice does when the person talks over it.
//
// While an answer or a line plays, the microphone stays open (where the browser cancels the echo), and the moment the voice
// detector hears speech the voice gets out of the way: it ducks (its gain falls) or pauses (its context is held, so it
// goes on mid-word), by the person's preference. What the person said then decides what follows, by what the assistant
// says the utterance became:
//
//   stop, cancel, close, answer, turn, steer, question, command, settled   the voice stops: what it was reading is not what is wanted now
//   repeat                                                               the voice stops, and the page reads again what was asked for
//   empty, unclear                                                       a cough, a hum, a breath: the voice comes back
//   pending                                                              the voice stays out of the way until the next segment decides
//
// A voice whose speech ended with no outcome in RESTORE_MS comes back as well: a cough raises an onset and never becomes
// a segment, so nothing else would ever tell it.
//
// `createTalkOver` is the rule, over the audio graph (`chatAudio.js`) and a timer; `useTalkOver` is a page's handle on it.

import React from "react";
import { chatAudio } from "./chatAudio.js";

/** How long after the person's speech ends the voice waits for an outcome before it comes back, in milliseconds: the assistant's quiet before it settles a turn, and the time to answer. */
export const TALK_OVER_RESTORE_MS = 4000;

/** What the person's choice of "When I talk over it" can be. */
export const TALK_OVER_MODES = Object.freeze(["duck", "pause"]);
/** The choice a person who made none has. */
export const TALK_OVER_DEFAULT = "duck";

const STOPS = new Set(["stop", "cancel", "close", "answer", "turn", "steer", "question", "command", "settled"]);
const RESTORES = new Set(["empty", "unclear"]);

/**
 * @typedef {object} TalkOverOptions
 * @property {Pick<typeof chatAudio, "playing" | "duck" | "restore" | "pause" | "resume" | "stop">} [audio] the graph; the chat's by default
 * @property {() => "duck" | "pause"} [mode] what a voice does when talked over
 * @property {number} [restoreMs]
 * @property {{ set: (fn: () => void, ms: number) => any, clear: (id: any) => void }} [timers]
 */

/**
 * @param {TalkOverOptions} [options]
 * @returns {{ onset: () => void, speechEnd: () => void, outcome: (became: string) => "stop" | "restore" | "hold" | null, readonly engaged: boolean, cancel: () => void }}
 */
export function createTalkOver({
  audio = chatAudio,
  mode = () => TALK_OVER_DEFAULT,
  restoreMs = TALK_OVER_RESTORE_MS,
  timers = { set: (fn, ms) => setTimeout(fn, ms), clear: (id) => clearTimeout(id) },
} = {}) {
  // How the voice is out of the way: null while it plays as usual.
  /** @type {"duck" | "pause" | null} */
  let yielding = null;
  let timer = null;

  const disarm = () => {
    if (timer !== null) { timers.clear(timer); timer = null; }
  };
  const arm = () => {
    disarm();
    timer = timers.set(() => { timer = null; bringBack(); }, restoreMs);
  };

  const bringBack = () => {
    disarm();
    const how = yielding;
    yielding = null;
    if (how === "pause") audio.resume();
    else if (how === "duck") audio.restore();
  };

  const end = () => {
    disarm();
    yielding = null;
    audio.stop();
  };

  return {
    /** Speech began (a few frames of it). A voice that is playing steps aside. */
    onset() {
      disarm();
      if (yielding || !audio.playing()) return;
      yielding = mode() === "pause" ? "pause" : "duck";
      if (yielding === "pause") audio.pause();
      else audio.duck();
    },

    /** The speech is over, as a segment or as nothing. The voice comes back if no outcome follows in time. */
    speechEnd() {
      if (yielding) arm();
    },

    /**
     * What the speech became. Returns what was done to the voice, or null when it was not out of the way.
     * @param {string} became
     */
    outcome(became) {
      if (!yielding) return null;
      if (STOPS.has(became) || became === "repeat") {
        end();
        return "stop";
      }
      if (RESTORES.has(became)) {
        bringBack();
        return "restore";
      }
      // `pending` and anything a later version adds: the next segment decides, and silence brings the voice back.
      arm();
      return "hold";
    },

    /** Whether the voice is out of the way. */
    get engaged() { return yielding !== null; },

    /** Lets go: a voice that was out of the way comes back, and nothing is waited for. */
    cancel() {
      bringBack();
    },
  };
}

const KEY = "krystal:voice:talk-over:";

/**
 * The person's choice of what a voice does when they talk over it, kept in this browser under their id; `duck` until they
 * choose. With no person nothing is kept.
 * @param {string | null | undefined} person
 * @returns {["duck" | "pause", (next: "duck" | "pause") => void]}
 */
export function useTalkOverMode(person) {
  const key = person ? KEY + encodeURIComponent(String(person)) : null;
  /** @returns {"duck" | "pause"} */
  const read = () => {
    if (!key) return TALK_OVER_DEFAULT;
    try {
      const v = localStorage.getItem(key);
      return v === "pause" || v === "duck" ? v : TALK_OVER_DEFAULT;
    } catch { return TALK_OVER_DEFAULT; }
  };
  const [held, setHeld] = React.useState(() => ({ key, value: read() }));
  if (held.key !== key) setHeld({ key, value: read() });
  const set = React.useCallback((/** @type {"duck" | "pause"} */ next) => {
    setHeld((h) => ({ ...h, value: next }));
    if (!key) return;
    try { localStorage.setItem(key, next); } catch { /* storage refused */ }
  }, [key]);
  return [held.value, set];
}

/**
 * A page's handle on the rule: stable functions to give a voice session (`onOnset`, `onSpeechEnd`) and to ask of each
 * outcome. `mode` is read when the voice steps aside, so a change of the choice applies to the next time.
 * @param {{ mode: "duck" | "pause", audio?: TalkOverOptions["audio"], restoreMs?: number, timers?: TalkOverOptions["timers"] }} options
 */
export function useTalkOver({ mode, audio, restoreMs, timers }) {
  const modeRef = React.useRef(mode);
  modeRef.current = mode;
  const talk = React.useMemo(
    () => createTalkOver({ audio, restoreMs, timers, mode: () => modeRef.current }),
    [audio, restoreMs, timers]);
  React.useEffect(() => () => talk.cancel(), [talk]);
  return talk;
}
