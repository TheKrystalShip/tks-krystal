// segmentListener.js — cutting a voice session's microphone into segments where the assistant judges the end of a turn.
//
// A session that has `endpointing` (`{ stopMs, fallbackMs }`) leaves the end of a spoken turn to the assistant. The
// page only hears whether someone is speaking: every 512-sample frame of the microphone gets a speech probability from a
// `VoiceActivity` (`voiceActivity.js`), and the listener
//
//   - starts a segment after `startFrames` frames of speech, keeping the `lead` before them;
//   - cuts it, and hands it on at once, when `stopMs` of non-speech has passed, or at the ceiling;
//   - keeps listening, so the person's next words are a segment of their own;
//   - says `onOnset` once speech has run for `onsetFrames` frames, well before a segment starts, and `onSpeechEnd` when that
//     speech stops without becoming a segment or the segment it became is cut: what yields to a voice (an answer being
//     played) can step aside at the first sign of one, since a false onset costs it only a dip;
//   - hands on what a segment holds so far (`onSoFar`) while it goes on, soon after it has started, then again and again (SO_FAR), and at the first quiet, when it may be whole (PAUSE_MS), for whoever shows the words as they are spoken;
//   - says `onQuiet` once when `fallbackMs` have passed since a segment was cut and nobody has begun another: the page
//     settles the turn it holds open then.
//
// While the session is muted by voice (`muted`) one word is listened for, and a video or people talking can hold a stretch of
// speech open for as long as they go on, with the word inside it. So a stretch is handed on in short pieces that overlap
// (MUTED_PIECE), which a recogniser reads the word out of where it loses it in the whole. What a piece carried is not handed on again
// once the session is open: the segment that follows begins after it.
//
// A frame is speech at a probability of `speechAbove` or more; a segment goes on while frames stay at `silenceBelow` or more.
// The cut is measured in frames; the quiet is measured on the clock (`now`), so it runs on while listening is held.

import { FRAME } from "./vad/silero.js";

/** The numbers of the voice detector, in samples or milliseconds. */
export const SEGMENT_LIMITS = Object.freeze({
  speechAbove: 0.5,
  silenceBelow: 0.35,
  startFrames: 7,
  onsetFrames: 3,
  lead: 300,
  maxSegment: 30000,
});

/** The pieces a stretch of speech is handed on in while the session is muted by voice: how long each is, and how often one is, in milliseconds. */
export const MUTED_PIECE = Object.freeze({ length: 2000, every: 1000 });

/** When what a segment holds so far is handed on: how long after it has started, so that the person sees early that they are heard, and how often from then on, in milliseconds. */
export const SO_FAR = Object.freeze({ first: 150, every: 350 });

/** How long the voice has stopped when a segment is handed on as one that may be whole, in milliseconds: well before `stopMs`, and longer than the gap within a word. */
export const PAUSE_MS = 64;

const FRAME_MS = (FRAME * 1000) / 16000;

/**
 * @typedef {object} SegmentListenerOptions
 * @property {{ run: (frames: Float32Array) => Promise<Float32Array>, reset: () => void }} vad judges frames
 * @property {number} stopMs how long the voice stops before a segment is cut
 * @property {number} fallbackMs how long the person stays quiet after a segment before `onQuiet`
 * @property {(pcm: Int16Array) => void} onSegment a segment, 16 kHz mono signed 16-bit
 * @property {(pcm: Int16Array, paused: boolean) => void} [onSoFar] the segment that goes on, from its start; never while the session is muted by voice.
 *   `paused` when the voice has just stopped: unless the person goes on, the segment that is cut is this one with nothing but quiet added
 * @property {() => void} [onOnset] speech has run for `onsetFrames` frames, once per stretch of speech
 * @property {() => void} [onSpeechEnd] a stretch of speech that raised `onOnset` is over: it stopped short of a segment, or its segment was cut
 * @property {() => void} onQuiet the person has stayed quiet for `fallbackMs` since the last segment
 * @property {(state: "listening" | "capturing") => void} [onState]
 * @property {(error: Error) => void} [onFailed] the detector failed; the listener is stopped
 * @property {() => boolean} [muted] whether the session is muted by voice now
 * @property {() => number} [now] the clock, milliseconds
 * @property {Partial<typeof SEGMENT_LIMITS>} [limits]
 */

/**
 * @param {SegmentListenerOptions} options
 */
export function createSegmentListener({ vad, stopMs, fallbackMs, onSegment, onSoFar, onQuiet, onOnset, onSpeechEnd, onState, onFailed, muted = () => false, now = () => Date.now(), limits = {} }) {
  const L = { ...SEGMENT_LIMITS, ...limits };
  const leadFrames = Math.ceil(L.lead / FRAME_MS);
  const stopFrames = Math.max(1, Math.round(stopMs / FRAME_MS));
  const ceilingFrames = Math.floor(L.maxSegment / FRAME_MS);
  const pieceFrames = Math.round(MUTED_PIECE.length / FRAME_MS);
  const everyFrames = Math.round(MUTED_PIECE.every / FRAME_MS);
  const firstLookFrames = Math.round(SO_FAR.first / FRAME_MS);
  const nextLookFrames = Math.round(SO_FAR.every / FRAME_MS);
  const pauseFrames = Math.round(PAUSE_MS / FRAME_MS);
  let carry = new Int16Array(0);
  let generation = 0;
  let stopped = false;
  let queue = Promise.resolve();

  // Before a segment: the last frames, so its start carries the lead and the frames that proved it.
  /** @type {Int16Array[]} */
  let ring = [];
  let run = 0;
  // In a segment.
  let capturing = false;
  /** @type {Int16Array[]} */
  let frames = [];
  let speech = 0;
  let silent = 0;
  // How many of the segment's frames a piece has carried already; `speech` counts from there.
  let told = 0;
  // At how many frames the segment is handed on so far the next time.
  let lookAt = 0;
  // After a segment was cut: when, so the quiet that follows can be told.
  let armedAt = -1;
  // Whether `onOnset` has been said for the speech under way.
  let onset = false;

  const endSpeech = () => {
    if (!onset) return;
    onset = false;
    if (onSpeechEnd) onSpeechEnd();
  };

  const forget = () => {
    ring = [];
    run = 0;
    capturing = false;
    frames = [];
    speech = 0;
    silent = 0;
    told = 0;
  };

  /** @param {Int16Array[]} list */
  const joined = (list) => {
    const pcm = new Int16Array(list.length * FRAME);
    list.forEach((f, i) => pcm.set(f, i * FRAME));
    return pcm;
  };

  // What of the segment is still to be handed on as it is cut.
  const rest = () => {
    if (told === 0) return speech >= L.startFrames ? frames : [];
    if (muted()) return speech > 0 ? frames.slice(-pieceFrames) : [];
    return speech >= L.startFrames ? frames.slice(told) : [];
  };

  const cut = () => {
    const kept = rest();
    const pcm = joined(kept);
    const wasSegment = kept.length > 0;
    forget();
    if (onState) onState("listening");
    endSpeech();
    if (wasSegment) {
      armedAt = now();
      onSegment(pcm);
    }
  };

  /** @param {Int16Array} frame @param {number} p */
  const step = (frame, p) => {
    if (!capturing) {
      ring.push(frame);
      if (p >= L.speechAbove) run++;
      else if (p < L.silenceBelow) { run = 0; endSpeech(); }
      if (run >= L.onsetFrames && !onset) {
        onset = true;
        if (onOnset) onOnset();
      }
      const keep = leadFrames + L.startFrames + 1;
      while (ring.length > keep) ring.shift();
      if (run < L.startFrames) return;
      capturing = true;
      armedAt = -1;
      frames = ring.slice(-Math.min(ring.length, leadFrames + run));
      lookAt = frames.length + firstLookFrames;
      speech = run;
      silent = 0;
      ring = [];
      run = 0;
      if (onState) onState("capturing");
      return;
    }
    frames.push(frame);
    if (p >= L.silenceBelow) {
      silent = 0;
      if (p >= L.speechAbove) speech++;
    } else {
      silent++;
    }
    if (silent >= stopFrames) cut();
    else if (muted() && frames.length >= pieceFrames && frames.length - told >= everyFrames) {
      if (speech > 0) onSegment(joined(frames.slice(-pieceFrames)));
      frames = frames.slice(-pieceFrames);
      told = frames.length;
      speech = 0;
    }
    else if (frames.length >= ceilingFrames) {
      // The ceiling: what was heard goes on, and what follows is a segment of its own.
      cut();
      capturing = true;
      onset = true;
      speech = L.startFrames;
      lookAt = firstLookFrames;
      armedAt = -1;
      if (onState) onState("capturing");
    }
    else if (onSoFar && told === 0 && !muted() && (silent === pauseFrames || (silent === 0 && frames.length >= lookAt))) {
      lookAt = frames.length + nextLookFrames;
      onSoFar(joined(frames), silent > 0);
    }
  };

  /** @param {Int16Array[]} batch */
  const judge = (batch) => {
    const gen = generation;
    const samples = new Float32Array(batch.length * FRAME);
    batch.forEach((f, i) => { for (let j = 0; j < FRAME; j++) samples[i * FRAME + j] = f[j] / 32768; });
    queue = queue
      .then(() => vad.run(samples))
      .then((probabilities) => {
        if (stopped || gen !== generation) return;
        batch.forEach((f, i) => { if (gen === generation && !stopped) step(f, probabilities[i]); });
      })
      .catch((e) => {
        if (stopped) return;
        stopped = true;
        if (onFailed) onFailed(e instanceof Error ? e : new Error(String(e)));
      });
  };

  return {
    /** Adds 16 kHz mono PCM, as the microphone delivers it. */
    append(samples) {
      if (stopped || samples.length === 0) return;
      const all = new Int16Array(carry.length + samples.length);
      all.set(carry);
      all.set(samples, carry.length);
      const whole = Math.floor(all.length / FRAME);
      carry = all.slice(whole * FRAME);
      if (whole === 0) return;
      const batch = [];
      for (let i = 0; i < whole; i++) batch.push(all.slice(i * FRAME, (i + 1) * FRAME));
      judge(batch);
    },
    /** Tells the quiet: once, `fallbackMs` after a segment was cut and no other has begun. */
    tick() {
      if (stopped || armedAt < 0 || capturing) return;
      if (now() - armedAt >= fallbackMs) {
        armedAt = -1;
        onQuiet();
      }
    },
    /** Forgets the segment in progress: what was said while the assistant spoke is not for it. The quiet since the last cut runs on. */
    reset() {
      generation++;
      carry = new Int16Array(0);
      forget();
      endSpeech();
      vad.reset();
    },
    stop() { stopped = true; },
    /** Resolves when every frame appended so far has been judged. */
    settled() { return queue; },
    get capturing() { return capturing; },
  };
}
