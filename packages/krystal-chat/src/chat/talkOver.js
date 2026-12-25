// talkOver.js — what the assistant's voice does when the person talks over it.
//
// While an answer or a line plays, the microphone stays open (where the browser cancels the echo), and the moment the voice
// detector hears speech the voice gets out of the way: it ducks, its gain falling to a fraction. What the person said
// then decides what follows, by what the assistant says the utterance became:
//
//   stop, cancel, close, answer, turn, steer, question, command, settled   the voice stops: what it was reading is not what is wanted now
//   repeat                                                               the voice stops, and the page reads again what was asked for
//   empty, unclear                                                       a cough, a hum, a breath: the voice comes back
//   mute, unmute, muted                                                  said about the microphone, or to somebody else: the voice comes back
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

const STOPS = new Set(["stop", "cancel", "close", "answer", "turn", "steer", "question", "command", "settled"]);
const RESTORES = new Set(["empty", "unclear", "mute", "unmute", "muted"]);

/**
 * @typedef {object} TalkOverOptions
 * @property {Pick<typeof chatAudio, "playing" | "duck" | "restore" | "stop">} [audio] the graph; the chat's by default
 * @property {number} [restoreMs]
 * @property {{ set: (fn: () => void, ms: number) => any, clear: (id: any) => void }} [timers]
 */

/**
 * @param {TalkOverOptions} [options]
 * @returns {{ onset: () => void, speechEnd: () => void, outcome: (became: string) => "stop" | "restore" | "hold" | null, readonly engaged: boolean, cancel: () => void }}
 */
export function createTalkOver({
  audio = chatAudio,
  restoreMs = TALK_OVER_RESTORE_MS,
  timers = { set: (fn, ms) => setTimeout(fn, ms), clear: (id) => clearTimeout(id) },
} = {}) {
  // Whether the voice is ducked; false while it plays as usual.
  let yielding = false;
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
    const was = yielding;
    yielding = false;
    if (was) audio.restore();
  };

  const end = () => {
    disarm();
    yielding = false;
    audio.stop();
  };

  return {
    /** Speech began (a few frames of it). A voice that is playing steps aside. */
    onset() {
      disarm();
      if (yielding || !audio.playing()) return;
      yielding = true;
      audio.duck();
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
    get engaged() { return yielding; },

    /** Lets go: a voice that was out of the way comes back, and nothing is waited for. */
    cancel() {
      bringBack();
    },
  };
}

/**
 * A page's handle on the rule: stable functions to give a voice session (`onOnset`, `onSpeechEnd`) and to ask of each
 * outcome.
 * @param {{ audio?: TalkOverOptions["audio"], restoreMs?: number, timers?: TalkOverOptions["timers"] }} [options]
 */
export function useTalkOver({ audio, restoreMs, timers } = {}) {
  const talk = React.useMemo(
    () => createTalkOver({ audio, restoreMs, timers }),
    [audio, restoreMs, timers]);
  React.useEffect(() => () => talk.cancel(), [talk]);
  return talk;
}
