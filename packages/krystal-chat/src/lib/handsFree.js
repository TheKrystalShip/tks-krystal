// handsFree.js — the microphone of a voice session in a browser.
//
// In an open voice session every utterance goes to the assistant, which says what it became. Where the assistant
// judges the end of a turn (the session has `endpointing`), a voice detector cuts the microphone into segments
// (`createSegmentListener`) and each goes to the session as it is cut; otherwise every utterance is cut by the
// loudness gate and quiet rule (`createUtteranceListener`) and handed on whole.
//
// Three layers, so the rules are tested without a microphone or a clock:
//   createUtteranceListener(options)    the cutting of utterances, fed PCM and told the time
//   openMicrophone(onPcm, onMeter)      the browser's microphone as 16 kHz mono signed 16-bit PCM, and its loudness
//   micMeter(analyser, clock)           the loudness as 0..1
// and `useHandsFree`, the hook that joins them to an assistant client.

import React from "react";
import { HAPTIC, buzz } from "@thekrystalship/krystal";
import { createSegmentListener } from "./segmentListener.js";

/** The audio every layer speaks: 16 kHz mono signed 16-bit, as `/speech/*` takes it. */
export const RATE = 16000;

/** The limits of an utterance in a voice session, in milliseconds: the quiet that ends it, its ceiling, and the lead kept before its first loud moment. */
export const SESSION_LIMITS = Object.freeze({
  quiet: 600,
  maxUtterance: 30000,
  lead: 300,
});

/** The loudness (RMS of 16-bit samples) above which a frame counts as somebody talking. */
export const VOICED_RMS = 300;

const MIN_VOICED_MS = 200;

const rms = (samples) => {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  return Math.sqrt(sum / samples.length);
};

const samplesOf = (ms) => Math.round((ms * RATE) / 1000);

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
 * @param {string} [deviceId] the microphone to open, as the browser names it; the system's own when it is not there any more, or without one
 * @returns {Promise<() => void>}
 */
export async function openMicrophone(onPcm, onMeter, onSettings, deviceId) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true, ...(deviceId ? { deviceId: { ideal: deviceId } } : {}) },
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
 * Whether a change of state is one the phone says with a tick: the person began to speak, and the utterance is being
 * read. The first state of a session, and every return to listening, are quiet.
 * @param {HandsFreeState} before
 * @param {HandsFreeState} after
 * @returns {boolean}
 */
export function ticksOn(before, after) {
  return before !== after && (after === "capturing" || after === "reading");
}

/**
 * The microphone of an open voice session against an assistant client: while `enabled`, the microphone is open and
 * each utterance the person says is handed to `session.onUtterance` as 16 kHz mono signed 16-bit PCM. `paused` holds
 * listening and forgets what it heard. `playing` says the assistant's own voice is playing: listening holds for it too,
 * unless the browser applied echo cancellation to the microphone (`echoCancelled`), in which case the assistant's voice
 * is not in what is heard and the person may speak over it. Closing the microphone (`enabled` false) ends the listening
 * and forgets what was heard; the session is not touched.
 *
 * States: `off`; `starting` (asking for the microphone); `listening`; `capturing` (the person is speaking); `reading`
 * (an utterance's answer is pending); `unavailable` (the assistant cannot hear, or the browser has no microphone);
 * `denied` (the person refused the microphone).
 *
 * `level()` is the microphone's loudness now, 0..1, read once per drawn frame by whatever shows it; it reads 0 while
 * listening is paused or the microphone is closed.
 *
 * A session that has `endpointing` and an `activity` (the voice detector, `voiceActivity.js`) is cut into segments:
 * each goes to `onUtterance` as it is cut, `onQuiet` is told when the person has stayed quiet for the session's
 * `fallbackMs` after one, and `onActivityFailed` when the detector stops working, after which the session is expected to
 * go on without endpointing. Otherwise every utterance is cut by the loudness gate and quiet rule.
 *
 * A session `muted` by voice is listened to for the word that opens it: a voice detector's segments come in short pieces
 * (`createSegmentListener`), and the phone ticks for none of it.
 * `microphone` is the one to listen with, as the browser names it; a change opens the other. Without it, or when it is not there any
 * more, it is the system's own.
 * `onWords`, when given, is told what the person has said so far while a segment goes on, for a surface that shows the words as they are
 * spoken. They may still change, and what counts is the outcome of the segment. It needs an `activity`, and the recogniser reads them only
 * while it has nothing else to read. The assistant is asked for each, so a page without the option costs nothing more.
 * @param {{ client: any, enabled: boolean, paused?: boolean, playing?: boolean, microphone?: string, onWords?: (words: string) => void,
 *   session: { open: boolean, onUtterance: (pcm: ArrayBuffer) => Promise<unknown> | void,
 *     endpointing?: { stopMs: number, fallbackMs: number } | null,
 *     activity?: import("./voiceActivity.js").VoiceActivity | null, muted?: boolean,
 *     onQuiet?: () => void, onActivityFailed?: () => void,
 *     onOnset?: () => void, onSpeechEnd?: () => void } }} options
 *   `session.onOnset` and `session.onSpeechEnd` tell speech beginning and ending while a voice detector listens
 *   (`createSegmentListener`).
 * @returns {{ state: HandsFreeState, level: () => number, echoCancelled: boolean }} `echoCancelled` is whether the
 *   browser applied echo cancellation to the open microphone; false while none is open
 */
export function useHandsFree({ client, enabled, paused = false, playing = false, session, microphone, onWords }) {
  const [state, setState] = React.useState(/** @type {HandsFreeState} */ ("off"));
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
  const utterancesRef = React.useRef(/** @type {ReturnType<typeof createUtteranceListener> | null} */ (null));
  const meterRef = React.useRef(/** @type {() => number} */ (() => 0));
  const level = React.useCallback(() => (pausedRef.current ? 0 : meterRef.current()), []);
  // What was said so far, read one look at a time. A segment that was cut ends the look, as its own reading tells the rest. The look at a pause is
  // another matter: it reads what the segment will be if the person stays quiet, so it is asked for as a reading that counts, takes the place of a
  // look under way, and is let finish. The assistant's speech daemon has its answer at hand when the segment itself arrives.
  const wordsRef = React.useRef(onWords);
  wordsRef.current = onWords;
  const showsWords = !!onWords;
  const lookRef = React.useRef(/** @type {{ abort: () => void, signal: AbortSignal } | null} */ (null));
  const endLook = React.useCallback(() => { if (lookRef.current) lookRef.current.abort(); lookRef.current = null; }, []);
  const look = React.useCallback((/** @type {Int16Array} */ pcm, /** @type {boolean} */ paused) => {
    if (!client || (lookRef.current && !paused)) return;
    endLook();
    const cut = new AbortController();
    const mine = { signal: cut.signal, abort: () => { if (!paused) cut.abort(); } };
    lookRef.current = mine;
    Promise.resolve(client.transcribe(/** @type {ArrayBuffer} */ (pcm.buffer), paused ? {} : { ifIdle: true, signal: mine.signal })).then((read) => {
      if (lookRef.current === mine && read && read.text && wordsRef.current) wordsRef.current(read.text);
    }, () => {}).finally(() => { if (lookRef.current === mine) lookRef.current = null; });
  }, [client, endLook]);

  React.useEffect(() => {
    pausedRef.current = held;
    if (held) {
      endLook();
      if (utterancesRef.current) utterancesRef.current.reset();
      if (segmentsRef.current) segmentsRef.current.reset();
    }
  }, [held, endLook]);
  // What was heard while the session was closed is not carried into it.
  React.useEffect(() => {
    if (utterancesRef.current) utterancesRef.current.reset();
    if (segmentsRef.current) segmentsRef.current.reset();
  }, [sessionOpen]);

  // A session that judges its own speech: the microphone is cut into segments, each sent as it is cut.
  React.useEffect(() => {
    if (!activity) return undefined;
    const segments = createSegmentListener({
      vad: activity, stopMs, fallbackMs,
      onSegment: (pcm) => { endLook(); if (bridgeRef.current) bridgeRef.current.deliver(pcm); },
      onSoFar: showsWords ? look : undefined,
      onState: (s) => { if (bridgeRef.current) bridgeRef.current.stated(s); },
      muted: () => !!(sessionRef.current && sessionRef.current.muted),
      onQuiet: () => { const s = sessionRef.current; if (s && s.onQuiet) s.onQuiet(); },
      onOnset: () => { const s = sessionRef.current; if (s && s.onOnset) s.onOnset(); },
      onSpeechEnd: () => { const s = sessionRef.current; if (s && s.onSpeechEnd) s.onSpeechEnd(); },
      onFailed: () => { const s = sessionRef.current; if (s && s.onActivityFailed) s.onActivityFailed(); },
    });
    segmentsRef.current = segments;
    return () => { segments.stop(); endLook(); if (segmentsRef.current === segments) segmentsRef.current = null; };
  }, [activity, stopMs, fallbackMs, showsWords, look, endLook]);

  const lastState = React.useRef(state);
  React.useEffect(() => {
    if (ticksOn(lastState.current, state) && !(sessionRef.current && sessionRef.current.muted)) buzz(HAPTIC.TICK);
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
      if (!can || !can.hear) { setState("unavailable"); return; }
      client.wakeSpeech().catch(() => {});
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
            if (!current || !current.open) return;
            // A session that judges its own speech takes segments; until its detector is listening nothing is cut.
            if (current.endpointing && current.activity) { if (segmentsRef.current) segmentsRef.current.append(pcm); } else utterances.append(pcm);
          },
          (read) => { meterRef.current = read; },
          (applied) => { if (!gone) setEchoCancelled(applied.echoCancellation); },
          microphone,
        );
      } catch (e) {
        if (!gone) setState(e && e.name === "NotAllowedError" ? "denied" : "unavailable");
        return;
      }
      if (gone) { close(); return; }
      timer = setInterval(() => { utterances.tick(); if (segmentsRef.current) segmentsRef.current.tick(); }, 100);
      setState("listening");
    })();
    return () => {
      gone = true;
      if (utterancesRef.current) utterancesRef.current.stop();
      utterancesRef.current = null;
      if (segmentsRef.current) segmentsRef.current.reset();
      bridgeRef.current = null;
      if (timer) clearInterval(timer);
      if (close) close();
      setEchoCancelled(false);
    };
  }, [enabled, client, microphone]);

  return { state, level, echoCancelled };
}
