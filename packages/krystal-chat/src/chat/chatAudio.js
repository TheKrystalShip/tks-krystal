// chatAudio.js — the one audio graph the chat plays its voice through, and the loudness it measures.
//
// A browser refuses audio until the page has been interacted with, and an AudioContext created before that
// starts `suspended`, so the context is created lazily, on the gesture that asks for audio. Every voice the
// chat plays (a spoken reply's sentences, an answer read aloud) is routed through one AnalyserNode before the
// speakers, and `level()` reads that node: the RMS of the time-domain samples, mapped to 0..1. Nothing is
// simulated; silence between two pieces reads as 0.

// The RMS that reads as 1. Speech through the assistant's voice peaks well below full scale.
const LOUD = 0.25;
const FFT = 1024;

/**
 * Creates one audio graph. The chat uses the shared instance below; a test builds its own over a fake context.
 * @param {{ create?: () => (AudioContext | null) }} [options] `create` builds the context, or null when the page has none
 */
function createChatAudio({ create } = {}) {
  const make = create || (() => {
    const Ctor = typeof window === "undefined" ? null : window.AudioContext || /** @type {any} */ (window).webkitAudioContext;
    return Ctor ? new Ctor() : null;
  });
  /** @type {AudioContext | null} */
  let ctx = null;
  /** @type {AnalyserNode | null} */
  let analyser = null;
  /** @type {Float32Array | null} */
  let samples = null;
  let readAt = -1;
  let read = 0;

  const context = () => {
    if (!ctx) ctx = make();
    return ctx;
  };

  const meter = () => {
    const audio = context();
    if (!audio) return null;
    if (!analyser) {
      analyser = audio.createAnalyser();
      analyser.fftSize = FFT;
      analyser.connect(audio.destination);
      samples = new Float32Array(analyser.fftSize);
    }
    return analyser;
  };

  return {
    /** The chat's context, created on first use; null when the page has none. */
    context,

    /**
     * Creates and resumes the context. Called on the gesture that asks for audio.
     * @returns {Promise<boolean>} whether audio is usable at all
     */
    async arm() {
      const audio = context();
      if (!audio) return false;
      if (audio.state === "suspended") {
        try { await audio.resume(); } catch { return false; }
      }
      return audio.state === "running";
    },

    /**
     * Connects a source node to the speakers through the meter.
     * @param {AudioNode} node
     * @returns {boolean} false when the page has no audio context, so the node is not connected
     */
    route(node) {
      const through = meter();
      if (!through) return false;
      node.connect(through);
      return true;
    },

    /**
     * Plays a media element through the meter. An element the context cannot take plays on its own.
     * @param {HTMLMediaElement} element
     */
    routeElement(element) {
      const audio = context();
      if (!audio || typeof audio.createMediaElementSource !== "function") return;
      try { this.route(audio.createMediaElementSource(element)); } catch { /* plays unmetered */ }
    },

    /** Resumes a suspended context before a piece plays. */
    async ready() {
      const audio = context();
      if (audio && audio.state === "suspended") {
        try { await audio.resume(); } catch { /* the piece plays unheard, as a refused context does */ }
      }
    },

    /**
     * The loudness of what is playing now, 0..1. Read once per drawn frame; two reads in one frame share the
     * measurement.
     * @returns {number}
     */
    level() {
      if (!ctx || !analyser || !samples || ctx.state !== "running") return 0;
      if (ctx.currentTime === readAt) return read;
      readAt = ctx.currentTime;
      analyser.getFloatTimeDomainData(/** @type {any} */ (samples));
      let sum = 0;
      for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
      read = Math.min(1, Math.sqrt(sum / samples.length) / LOUD);
      return read;
    },
  };
}

const chatAudio = createChatAudio();

export { createChatAudio, chatAudio, LOUD };
