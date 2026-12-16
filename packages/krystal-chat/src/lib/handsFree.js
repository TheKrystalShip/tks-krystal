// handsFree.js — listening for the assistant's trigger phrase in a browser, and capturing what follows.
//
// Hands busy at a stove, a person addresses the assistant out loud: "hey assistant, set a ten minute
// timer". Nobody stops talking first so a device can hear its name, so the microphone's audio is
// SCANNED: every half second of new speech, its last three seconds are sent to the assistant's
// `/speech/scan`, and the trigger is looked for in the words that come back. Finding it starts a
// CAPTURE, from the end of the word before the trigger, that runs until the person has been quiet for
// a moment; the capture is what is transcribed and acted on.
//
// This is the browser half of the design `TheKrystalShip.Discord.Voice` holds for a voice channel
// (`kgsm-docs/systems/assistant/speech.md`, "Scanning"), with its numbers: windows near three seconds
// (shorter ones misread the trigger), a stride of half a second, a quiet of 600 ms that ends a command,
// a ceiling of eight seconds, and a loudness gate low enough to catch a quiet speaker.
//
// THE TRIGGER IS MATCHED IN A TRANSCRIPT, NOT IN SOUND. There is no wake-word model: whatever the
// recogniser writes for the phrase is what is matched, which is why `triggers` is a list. A phrasing it
// renders the same way every time is matchable, and a variant seen in practice is added to the list.
// The trigger is never put in the recogniser's priming, which would make a breath sound like it.
//
// In an open voice session nothing is scanned. Where the assistant judges the end of a turn (the session has
// `endpointing`), a voice detector cuts the microphone into segments (`createSegmentListener`) and each goes to the
// session as it is cut; otherwise every utterance is cut by the loudness gate and quiet rule
// (`createUtteranceListener`) and handed on whole.
//
// Three layers, so the rules are tested without a microphone or a clock:
//   matchTrigger(text, triggers)        where a trigger is in a transcript, and what was asked after it
//   createTriggerListener(options)      the scanning and capturing, fed PCM and told the time
//   openMicrophone(onPcm, onMeter)      the browser's microphone as 16 kHz mono signed 16-bit PCM, and its loudness
// and `useHandsFree`, the hook that joins them to an assistant client.

import React from "react";
import { HAPTIC, buzz } from "@thekrystalship/krystal";
import { createSegmentListener } from "./segmentListener.js";

/** The audio every layer speaks: 16 kHz mono signed 16-bit, as `/speech/*` takes it. */
export const RATE = 16000;

/** The listening limits, in milliseconds, as `TheKrystalShip.Discord.Voice` measured them. */
export const LIMITS = Object.freeze({
  scanWindow: 3000,
  scanStride: 500,
  commandQuiet: 600,
  maxCommand: 8000,
});

/** The limits of an utterance in a voice session, in milliseconds: the quiet that ends it, its ceiling, and the lead kept before its first loud moment. */
export const SESSION_LIMITS = Object.freeze({
  quiet: LIMITS.commandQuiet,
  maxUtterance: 30000,
  lead: 300,
});

/** The loudness (RMS of 16-bit samples) above which a frame counts as somebody talking. */
export const VOICED_RMS = 300;

const MIN_VOICED_MS = 200;
const MIN_WINDOW_MS = 1000;
const TRIGGER_LEAD_MS = 200;

// Punctuation that can sit at either end of a request without being part of it.
const EDGES = /^[\s,.!?\-:;"“”]+|[\s,.!?\-:;"“”]+$/g;

const normalise = (word) => word.toLowerCase().normalize("NFD").replace(/[^\p{L}\p{N}]/gu, "");

/**
 * The trigger phrases as word lists, longest first, from a list or a comma-separated string.
 * @param {string | string[]} triggers
 * @returns {string[][]}
 */
export function parseTriggers(triggers) {
  const list = Array.isArray(triggers) ? triggers : String(triggers || "").split(",");
  return list
    .map((t) => t.split(/\s+/).map(normalise).filter(Boolean))
    .filter((words) => words.length > 0)
    .sort((a, b) => b.length - a.length);
}

/**
 * Where a trigger is in `transcript`, and what was asked after it; null when it was not addressed to
 * the assistant. The trigger may stand anywhere ("okay, hey assistant, next step"), the last one said
 * wins, punctuation and case never matter, and an empty request is somebody waiting to be heard.
 * @param {string} transcript
 * @param {string | string[]} triggers
 * @returns {{ index: number, wordIndex: number, words: number, request: string } | null}
 */
export function matchTrigger(transcript, triggers) {
  if (!transcript || !transcript.trim()) return null;
  const spans = [...String(transcript).matchAll(/\S+/g)].map((m) => ({ word: m[0], at: m.index || 0 }));
  const words = spans.map((s) => normalise(s.word));
  let bestStart = -1;
  let bestEnd = -1;
  for (const trigger of parseTriggers(triggers)) {
    for (let start = words.length - trigger.length; start >= 0; start--) {
      if (!trigger.every((w, i) => words[start + i] === w)) continue;
      if (start + trigger.length > bestEnd) {
        bestEnd = start + trigger.length;
        bestStart = start;
      }
      break;
    }
  }
  if (bestEnd < 0) return null;
  const request = spans.slice(bestEnd).map((s) => s.word).join(" ").replace(EDGES, "");
  return { index: spans[bestStart].at, wordIndex: bestStart, words: bestEnd - bestStart, request };
}

/**
 * Where in a scanned window the command begins: the end of the word before the trigger, or the
 * window's start when the trigger opened it. Null when the window does not hold the trigger.
 * @param {{ text: string, startMs: number, endMs: number }[]} tokens the scan's words with their times
 * @param {string | string[]} triggers
 * @returns {{ captureFromMs: number, request: string } | null}
 */
export function triggerInScan(tokens, triggers) {
  const words = (tokens || []).filter((t) => t && String(t.text || "").trim());
  // The recogniser's tokens may split a word ("as", "sistant"); a word is a token that starts with a space, or the first.
  const joined = [];
  for (const t of words) {
    const text = String(t.text);
    if (joined.length === 0 || /^\s/.test(text)) joined.push({ text: text.trim(), startMs: t.startMs, endMs: t.endMs });
    else {
      const last = joined[joined.length - 1];
      last.text += text.trim();
      last.endMs = t.endMs;
    }
  }
  const found = matchTrigger(joined.map((w) => w.text).join(" "), triggers);
  if (!found) return null;
  const before = joined[found.wordIndex - 1];
  return { captureFromMs: before ? before.endMs : 0, request: found.request };
}

/**
 * What was asked in a command whose scan held the trigger when the command's own reading does not.
 * Two readings of the same sound can disagree about the trigger ("pay assistant") and agree about the
 * ordinary words after it. So the request starts at the first word of the scan's request; failing
 * that, after the trigger's last word where it stands among the command's opening words (the capture
 * begins just before the trigger, so a misheard first word does not hide the rest of it); failing
 * that, the command is all request.
 * @param {string} transcript the command's own reading
 * @param {string} openingRequest what the scan read after the trigger
 * @param {string | string[]} [triggers]
 */
export function recoverRequest(transcript, openingRequest, triggers) {
  const words = String(transcript || "").split(/\s+/).filter(Boolean);
  const first = String(openingRequest || "").split(/\s+/).map(normalise).find(Boolean);
  let start = first ? words.findIndex((w) => normalise(w) === first) : -1;
  if (start < 0 && triggers) {
    for (const trigger of parseTriggers(triggers)) {
      const last = trigger[trigger.length - 1];
      const at = words.slice(0, trigger.length + 1).findIndex((w) => normalise(w) === last);
      if (at >= 0) { start = at + 1; break; }
    }
  }
  return (start < 0 ? words : words.slice(start)).join(" ").replace(EDGES, "");
}

const rms = (samples) => {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  return Math.sqrt(sum / samples.length);
};

const msOf = (samples) => (samples * 1000) / RATE;
const samplesOf = (ms) => Math.round((ms * RATE) / 1000);

/**
 * @typedef {object} TriggerListenerOptions
 * @property {string | string[]} triggers the phrases that address the assistant
 * @property {(pcm: Int16Array) => Promise<{ outcome: string, text?: string, tokens?: { text: string, startMs: number, endMs: number }[] }>} scan
 *   reads a window: the assistant's `/speech/scan`
 * @property {(command: { pcm: Int16Array, triggered: boolean, request: string }) => void} onCommand
 *   a command captured: the audio from just before the trigger to the quiet after it, and what the scan read after the trigger
 * @property {(state: "listening" | "capturing") => void} [onState]
 * @property {() => number} [now] the clock, in milliseconds
 * @property {Partial<typeof LIMITS>} [limits]
 */

/**
 * The scanning and capturing for one microphone. Feed it PCM with `append`, and call `tick` on a timer
 * so a command ends on quiet. A scan is never sent while one is out or a command is being captured; a
 * `busy` scan leaves the audio to be offered again with more in it.
 * @param {TriggerListenerOptions} options
 */
export function createTriggerListener({ triggers, scan, onCommand, onState, now = () => Date.now(), limits = {} }) {
  const L = { ...LIMITS, ...limits };
  const keep = samplesOf(L.maxCommand + L.scanWindow + 1000);
  const ring = new Int16Array(keep);
  let end = 0;
  let voiced = 0;
  let voicedAtScan = 0;
  let scannedTo = 0;
  let floor = 0;
  let scanOut = false;
  let capturing = false;
  let captureFrom = 0;
  let request = "";
  let lastVoicedAt = 0;
  let stopped = false;

  const oldest = () => Math.max(0, end - keep);
  const read = (from, to) => {
    const out = new Int16Array(Math.max(0, to - from));
    for (let i = 0; i < out.length; i++) out[i] = ring[(from + i) % keep];
    return out;
  };

  const finish = () => {
    const pcm = read(captureFrom, end);
    capturing = false;
    floor = end;
    scannedTo = end;
    voicedAtScan = voiced;
    if (onState) onState("listening");
    onCommand({ pcm, triggered: true, request });
  };

  const maybeScan = () => {
    if (stopped || capturing || scanOut) return;
    if (end - scannedTo < samplesOf(L.scanStride)) return;
    if (voiced - voicedAtScan < samplesOf(MIN_VOICED_MS)) return;
    const from = Math.max(floor, end - samplesOf(L.scanWindow), oldest());
    if (end - from < samplesOf(MIN_WINDOW_MS)) return;
    const to = end;
    const voicedThen = voiced;
    scanOut = true;
    scan(read(from, to)).then((result) => {
      scanOut = false;
      if (stopped || capturing || !result || result.outcome === "busy") return;
      scannedTo = to;
      voicedAtScan = voicedThen;
      if (result.outcome !== "ok") return;
      const found = triggerInScan(result.tokens || [], triggers);
      if (!found) return;
      capturing = true;
      request = found.request;
      captureFrom = Math.min(Math.max(from + samplesOf(found.captureFromMs - TRIGGER_LEAD_MS), from, floor, oldest()), to);
      lastVoicedAt = now();
      if (onState) onState("capturing");
    }, () => { scanOut = false; });
  };

  return {
    /** Adds 16 kHz mono PCM, as the microphone delivers it. */
    append(samples) {
      if (stopped || samples.length === 0) return;
      for (let i = 0; i < samples.length; i++) ring[(end + i) % keep] = samples[i];
      end += samples.length;
      if (rms(samples) >= VOICED_RMS) {
        voiced += samples.length;
        lastVoicedAt = now();
      }
      if (capturing && end - captureFrom >= samplesOf(L.maxCommand)) finish();
      else maybeScan();
    },
    /** Ends a command whose speaker has gone quiet. */
    tick() {
      if (capturing && now() - lastVoicedAt >= L.commandQuiet) finish();
    },
    /** Forgets everything heard so far: what was said while the assistant spoke is not a command. */
    reset() {
      capturing = false;
      floor = end;
      scannedTo = end;
      voicedAtScan = voiced;
    },
    stop() { stopped = true; },
    get capturing() { return capturing; },
    /** How long the audio held, in milliseconds. */
    get heardMs() { return msOf(end); },
  };
}

/**
 * @typedef {object} UtteranceListenerOptions
 * @property {(pcm: Int16Array) => void} onUtterance an utterance cut: from just before its first loud moment to the quiet after it
 * @property {(state: "listening" | "capturing") => void} [onState]
 * @property {() => number} [now] the clock, in milliseconds
 * @property {Partial<typeof SESSION_LIMITS>} [limits]
 */

/**
 * The cutting of a voice session's utterances from one microphone: an utterance begins at the first loud frame
 * (with a short lead before it), ends when the speaker has been quiet for `quiet` or at the ceiling, and is handed on
 * whole. One with less loud audio than a word needs is a click or a breath and is dropped. Feed it PCM with `append`
 * and call `tick` on a timer so an utterance ends on quiet.
 * @param {UtteranceListenerOptions} options
 */
export function createUtteranceListener({ onUtterance, onState, now = () => Date.now(), limits = {} }) {
  const L = { ...SESSION_LIMITS, ...limits };
  const leadSamples = samplesOf(L.lead);
  const ceiling = samplesOf(L.maxUtterance);
  let lead = /** @type {Int16Array[]} */ ([]);
  let leadLength = 0;
  let chunks = /** @type {Int16Array[]} */ ([]);
  let length = 0;
  let voiced = 0;
  let lastVoicedAt = 0;
  let capturing = false;
  let stopped = false;

  const forget = () => {
    capturing = false;
    chunks = [];
    length = 0;
    voiced = 0;
    lead = [];
    leadLength = 0;
  };

  const finish = () => {
    const pcm = new Int16Array(length);
    let at = 0;
    for (const c of chunks) { pcm.set(c, at); at += c.length; }
    const heard = voiced;
    forget();
    if (onState) onState("listening");
    if (heard >= samplesOf(MIN_VOICED_MS)) onUtterance(pcm);
  };

  return {
    /** Adds 16 kHz mono PCM, as the microphone delivers it. */
    append(samples) {
      if (stopped || samples.length === 0) return;
      const loud = rms(samples) >= VOICED_RMS;
      if (!capturing) {
        if (!loud) {
          lead.push(samples);
          leadLength += samples.length;
          while (lead.length > 1 && leadLength - lead[0].length >= leadSamples) leadLength -= /** @type {Int16Array} */ (lead.shift()).length;
          return;
        }
        capturing = true;
        chunks = lead;
        length = leadLength;
        lead = [];
        leadLength = 0;
        voiced = 0;
        if (onState) onState("capturing");
      }
      chunks.push(samples);
      length += samples.length;
      if (loud) {
        voiced += samples.length;
        lastVoicedAt = now();
      }
      if (length >= ceiling) finish();
    },
    /** Ends an utterance whose speaker has gone quiet. */
    tick() {
      if (capturing && now() - lastVoicedAt >= L.quiet) finish();
    },
    /** Forgets what was heard so far: what was said while the assistant spoke is not for it. */
    reset() { forget(); },
    stop() { stopped = true; },
    get capturing() { return capturing; },
  };
}

/** The quietest peak the microphone's loudness is measured against, so room noise never fills the scale. */
const MIC_FLOOR = 0.04;
/** How long a loud moment keeps setting the scale, in seconds. */
const MIC_PEAK_HOLD = 3;

/**
 * A reader of a microphone's loudness, 0..1, from an analyser on its source. Microphones and their automatic
 * gain differ widely, so the loudness is measured against the loudest moment of the last few seconds, never
 * below `MIC_FLOOR`; below the voiced gate it reads 0.
 * @param {AnalyserNode} analyser
 * @param {() => number} clock seconds, the audio context's time
 * @returns {() => number}
 */
export function micMeter(analyser, clock) {
  const samples = new Float32Array(analyser.fftSize);
  let peak = MIC_FLOOR;
  let at = -1;
  let read = 0;
  return () => {
    const now = clock();
    if (now === at) return read;
    const dt = at < 0 ? 0 : now - at;
    at = now;
    analyser.getFloatTimeDomainData(samples);
    let sum = 0;
    for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
    const rms = Math.sqrt(sum / samples.length);
    peak = Math.max(MIC_FLOOR, rms, peak * Math.exp(-dt / MIC_PEAK_HOLD));
    read = rms * 0x8000 < VOICED_RMS ? 0 : Math.min(1, rms / peak);
    return read;
  };
}

/**
 * The microphone as 16 kHz mono signed 16-bit PCM, in short frames. Resolves to `close()`; rejects
 * when the browser has no microphone or the person refused it. `onMeter`, when given, is handed once a
 * function that reads the microphone's loudness now, 0..1 (`micMeter`). `onSettings`, when given, is told once what
 * the browser applied to the microphone's track: whether `echoCancellation` is on, which is whether the assistant's own
 * voice leaves the microphone's audio (a browser or device that did not apply it leaves it in).
 * @param {(pcm: Int16Array) => void} onPcm
 * @param {(level: () => number) => void} [onMeter]
 * @param {(applied: { echoCancellation: boolean }) => void} [onSettings]
 * @returns {Promise<() => void>}
 */
export async function openMicrophone(onPcm, onMeter, onSettings) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  });
  if (onSettings) {
    const [track] = stream.getAudioTracks();
    const settings = track && typeof track.getSettings === "function" ? track.getSettings() : {};
    onSettings({ echoCancellation: settings.echoCancellation === true });
  }
  const Ctor = window.AudioContext || /** @type {any} */ (window).webkitAudioContext;
  const ctx = new Ctor();
  const source = ctx.createMediaStreamSource(stream);
  // A script processor rather than a worklet: a worklet is a module the page's policy would have to
  // allow, and this does a little arithmetic on a few thousand samples a tenth of a second.
  const node = ctx.createScriptProcessor(4096, 1, 1);
  const step = ctx.sampleRate / RATE;
  let carry = 0;
  node.onaudioprocess = (e) => {
    const input = e.inputBuffer.getChannelData(0);
    const out = new Int16Array(Math.floor((input.length - carry) / step) + 1);
    let n = 0;
    for (let pos = carry; pos < input.length; pos += step) {
      const i = Math.floor(pos);
      const frac = pos - i;
      const a = input[i];
      const b = i + 1 < input.length ? input[i + 1] : a;
      const v = Math.max(-1, Math.min(1, a + (b - a) * frac));
      out[n++] = v < 0 ? v * 0x8000 : v * 0x7fff;
      carry = pos + step - input.length;
    }
    onPcm(out.subarray(0, n));
  };
  // A muted gain keeps the processor running without playing the microphone back.
  const mute = ctx.createGain();
  mute.gain.value = 0;
  source.connect(node);
  node.connect(mute);
  mute.connect(ctx.destination);
  if (onMeter) {
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    source.connect(analyser);
    onMeter(micMeter(analyser, () => ctx.currentTime));
  }
  return () => {
    node.onaudioprocess = null;
    if (onMeter) onMeter(() => 0);
    try { source.disconnect(); node.disconnect(); mute.disconnect(); } catch { /* already gone */ }
    stream.getTracks().forEach((t) => t.stop());
    ctx.close().catch(() => {});
  };
}

/**
 * @typedef {"off" | "starting" | "listening" | "capturing" | "reading" | "unavailable" | "denied"} HandsFreeState
 */

/**
 * Whether a change of state is one the phone says with a tick: the trigger was heard and the command
 * is being captured, and the command is over and being read. The first state of a session, and every
 * return to listening, are quiet.
 * @param {HandsFreeState} before
 * @param {HandsFreeState} after
 * @returns {boolean}
 */
export function ticksOn(before, after) {
  return before !== after && (after === "capturing" || after === "reading");
}

/**
 * Hands-free listening against an assistant client: while `enabled`, the microphone is open and
 * scanned for `triggers`, and each command heard is transcribed and handed to `onCommand` as text.
 * `paused` holds listening and forgets what it heard. `playing` says the assistant's own voice is playing: listening
 * holds for it too, unless the browser applied echo cancellation to the microphone (`echoCancelled`), in which case the
 * assistant's voice is not in what is heard and the person may speak over it.
 * A transcript is the person's words as heard: the caller decides what to do with them.
 *
 * States: `off`; `starting` (asking for the microphone); `listening`; `capturing` (the trigger was
 * heard); `reading` (the command is being transcribed); `unavailable` (the assistant cannot scan, or
 * the browser has no microphone); `denied` (the person refused the microphone).
 *
 * `level()` is the microphone's loudness now, 0..1, read once per drawn frame by whatever shows it; it
 * reads 0 while listening is paused or the microphone is closed.
 *
 * With a `session`, the listener is in one of two modes that `session.open` switches between without
 * closing the microphone: closed, it scans for the trigger as above; open, it scans nothing and hands each
 * utterance, cut by the same loudness gate and quiet rule, to `session.onUtterance` as 16 kHz mono signed
 * 16-bit PCM. The state is `reading` while an utterance's answer is pending.
 *
 * A session that has `endpointing` and an `activity` (the voice detector, `voiceActivity.js`) is cut into segments
 * instead: each goes to `onUtterance` as it is cut, `onQuiet` is told when the person has stayed quiet for the
 * session's `fallbackMs` after one, and `onActivityFailed` when the detector stops working, after which the
 * session is expected to go on without endpointing.
 * @param {{ client: any, triggers: string | string[], enabled: boolean, paused?: boolean, playing?: boolean,
 *   onCommand: (text: string) => void,
 *   session?: { open: boolean, onUtterance: (pcm: ArrayBuffer) => Promise<unknown> | void,
 *     endpointing?: { stopMs: number, fallbackMs: number } | null,
 *     activity?: import("./voiceActivity.js").VoiceActivity | null,
 *     onQuiet?: () => void, onActivityFailed?: () => void,
 *     onOnset?: () => void, onSpeechEnd?: () => void } | null }} options
 *   `session.onOnset` and `session.onSpeechEnd` tell speech beginning and ending while a voice detector listens
 *   (`createSegmentListener`).
 * @returns {{ state: HandsFreeState, level: () => number, echoCancelled: boolean }} `echoCancelled` is whether the
 *   browser applied echo cancellation to the open microphone; false while none is open
 */
export function useHandsFree({ client, triggers, enabled, paused = false, playing = false, onCommand, session = null }) {
  const [state, setState] = React.useState(/** @type {HandsFreeState} */ ("off"));
  const commandRef = React.useRef(onCommand);
  React.useEffect(() => { commandRef.current = onCommand; }, [onCommand]);
  const [echoCancelled, setEchoCancelled] = React.useState(false);
  const held = paused || (playing && !echoCancelled);
  const pausedRef = React.useRef(held);
  const sessionRef = React.useRef(session);
  sessionRef.current = session;
  const sessionOpen = !!(session && session.open);
  const endpointing = session && session.open && session.activity ? session.endpointing || null : null;
  const activity = endpointing && session ? session.activity : null;
  const stopMs = endpointing ? endpointing.stopMs : 0;
  const fallbackMs = endpointing ? endpointing.fallbackMs : 0;
  const segmentsRef = React.useRef(/** @type {ReturnType<typeof createSegmentListener> | null} */ (null));
  // What the microphone's effect hands the segment listener: where a segment goes, and how the state is told.
  const bridgeRef = React.useRef(/** @type {{ deliver: (pcm: Int16Array) => void, stated: (s: "listening" | "capturing") => void } | null} */ (null));
  const listenerRef = React.useRef(/** @type {ReturnType<typeof createTriggerListener> | null} */ (null));
  const utterancesRef = React.useRef(/** @type {ReturnType<typeof createUtteranceListener> | null} */ (null));
  const meterRef = React.useRef(/** @type {() => number} */ (() => 0));
  const level = React.useCallback(() => (pausedRef.current ? 0 : meterRef.current()), []);
  React.useEffect(() => {
    pausedRef.current = held;
    if (held) {
      if (listenerRef.current) listenerRef.current.reset();
      if (utterancesRef.current) utterancesRef.current.reset();
    }
  }, [held]);
  // What was heard in one mode is not carried into the other.
  React.useEffect(() => {
    if (listenerRef.current) listenerRef.current.reset();
    if (utterancesRef.current) utterancesRef.current.reset();
  }, [sessionOpen]);

  // A session that judges its own speech: the microphone is cut into segments, each sent as it is cut.
  React.useEffect(() => {
    if (!activity) return undefined;
    const segments = createSegmentListener({
      vad: activity, stopMs, fallbackMs,
      onSegment: (pcm) => { if (bridgeRef.current) bridgeRef.current.deliver(pcm); },
      onState: (s) => { if (bridgeRef.current) bridgeRef.current.stated(s); },
      onQuiet: () => { const s = sessionRef.current; if (s && s.onQuiet) s.onQuiet(); },
      onOnset: () => { const s = sessionRef.current; if (s && s.onOnset) s.onOnset(); },
      onSpeechEnd: () => { const s = sessionRef.current; if (s && s.onSpeechEnd) s.onSpeechEnd(); },
      onFailed: () => { const s = sessionRef.current; if (s && s.onActivityFailed) s.onActivityFailed(); },
    });
    segmentsRef.current = segments;
    return () => { segments.stop(); if (segmentsRef.current === segments) segmentsRef.current = null; };
  }, [activity, stopMs, fallbackMs]);
  const key = Array.isArray(triggers) ? triggers.join(",") : String(triggers || "");

  const lastState = React.useRef(state);
  React.useEffect(() => {
    if (ticksOn(lastState.current, state)) buzz(HAPTIC.TICK);
    lastState.current = state;
  }, [state]);

  React.useEffect(() => {
    if (!enabled || !client) { setState("off"); return undefined; }
    let gone = false;
    let close = null;
    let timer = null;
    setState("starting");
    (async () => {
      let can = null;
      try { can = await client.speech(); } catch { can = null; }
      if (gone) return;
      // A session needs only to be heard; scanning for the trigger needs the scan route besides.
      if (!can || !can.hear || (!can.scan && !sessionRef.current)) { setState("unavailable"); return; }
      client.wakeSpeech().catch(() => {});
      const listener = createTriggerListener({
        triggers: key,
        scan: (pcm) => client.scan(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.byteLength)),
        onState: (s) => { if (!gone) setState(s); },
        onCommand: async ({ pcm, request }) => {
          if (gone) return;
          setState("reading");
          let text = "";
          try {
            const heard = await client.transcribe(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.byteLength));
            text = heard && typeof heard.text === "string" ? heard.text : "";
          } catch {
            text = "";
          }
          if (gone) return;
          setState("listening");
          // The command's own reading usually holds the trigger; when it does not, the scan already decided.
          const found = matchTrigger(text, key);
          const said = found ? found.request : recoverRequest(text, request, key);
          if (said || request) commandRef.current(said || request);
        },
      });
      listenerRef.current = listener;
      let pending = 0;
      const capturingNow = () => !!((segmentsRef.current && segmentsRef.current.capturing) || (utterancesRef.current && utterancesRef.current.capturing));
      const deliver = (/** @type {Int16Array} */ pcm) => {
        const current = sessionRef.current;
        if (gone || !current || !current.open) return;
        pending++;
        setState("reading");
        Promise.resolve(current.onUtterance(/** @type {ArrayBuffer} */ (pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.byteLength))))
          .catch(() => {})
          .finally(() => {
            pending--;
            if (!gone && pending === 0) setState(capturingNow() ? "capturing" : "listening");
          });
      };
      const stated = (/** @type {"listening" | "capturing"} */ s) => { if (!gone) setState(s === "listening" && pending > 0 ? "reading" : s); };
      bridgeRef.current = { deliver, stated };
      const utterances = createUtteranceListener({ onState: stated, onUtterance: deliver });
      utterancesRef.current = utterances;
      try {
        close = await openMicrophone(
          (pcm) => {
            if (pausedRef.current) return;
            const current = sessionRef.current;
            if (current && current.open) {
              // A session that judges its own speech takes segments; until its detector is listening nothing is cut.
              if (current.endpointing && current.activity) { if (segmentsRef.current) segmentsRef.current.append(pcm); } else utterances.append(pcm);
            } else if (can.scan) listener.append(pcm);
          },
          (read) => { meterRef.current = read; },
          (applied) => { if (!gone) setEchoCancelled(applied.echoCancellation); },
        );
      } catch (e) {
        if (!gone) setState(e && e.name === "NotAllowedError" ? "denied" : "unavailable");
        return;
      }
      if (gone) { close(); return; }
      timer = setInterval(() => { listener.tick(); utterances.tick(); if (segmentsRef.current) segmentsRef.current.tick(); }, 100);
      setState("listening");
    })();
    return () => {
      gone = true;
      if (listenerRef.current) listenerRef.current.stop();
      listenerRef.current = null;
      if (utterancesRef.current) utterancesRef.current.stop();
      utterancesRef.current = null;
      bridgeRef.current = null;
      if (timer) clearInterval(timer);
      if (close) close();
      setEchoCancelled(false);
    };
  }, [enabled, client, key]);

  return { state, level, echoCancelled };
}
