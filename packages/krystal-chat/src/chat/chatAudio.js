// chatAudio.js — the one audio graph the chat plays its voice through, and the loudness it measures.
//
// A browser refuses audio until the page has been interacted with, and an AudioContext created before that
// starts `suspended`, so the context is created lazily, on the gesture that asks for audio. Every voice the
// chat plays (a spoken reply's sentences, an answer read aloud) is routed through one AnalyserNode before the
// speakers, and `level()` reads that node: the RMS of the time-domain samples, mapped to 0..1. Nothing is
// simulated; silence between two pieces reads as 0.
//
// The graph is also the one place playback is controlled from. Every voice runs through one gain node before the
// meter, so a person talking over the assistant gets it out of the way at once, whichever voice is playing:
//
//   duck / restore   the gain falls to DUCK_GAIN, and comes back to 1
//   pause / resume   the context is suspended, so what plays holds its place and goes on mid-word
//   stop             everything that registered as playing stops, and the graph is whole again
//
// Whatever plays registers `{ stop, active }` (`register`), which is how `stop` and `playing` reach it. A short
// clip a page plays of its own (`playClip`) is one such voice.

// The RMS that reads as 1. Speech through the assistant's voice peaks well below full scale.
const LOUD = 0.25;
const FFT = 1024;

/** The gain a ducked voice plays at, and how long the fall takes, in milliseconds. */
const DUCK_GAIN = 0.2;
const DUCK_MS = 80;
/** How long a ducked voice takes to come back to full gain, in milliseconds. */
const RESTORE_MS = 300;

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
  /** @type {GainNode | null} */
  let gain = null;
  let paused = false;
  let ducked = false;
  /** @type {Set<{ stop: () => void, active: () => boolean }>} */
  const players = new Set();
  /** @type {{ source: AudioBufferSourceNode | null, done: () => void } | null} */
  let clip = null;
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
      gain = audio.createGain();
      gain.connect(analyser);
      samples = new Float32Array(analyser.fftSize);
    }
    return analyser;
  };

  /** Moves the gain to `to` over `ms`, from where it is now. */
  const ramp = (to, ms) => {
    meter();
    if (!ctx || !gain) return;
    const at = ctx.currentTime;
    gain.gain.cancelScheduledValues(at);
    gain.gain.setValueAtTime(gain.gain.value, at);
    gain.gain.linearRampToValueAtTime(to, at + ms / 1000);
  };

  const stopClip = () => {
    const current = clip;
    clip = null;
    if (!current) return;
    if (current.source) { try { current.source.stop(); } catch { /* already ended */ } }
    current.done();
  };
  const resume = async () => {
    const audio = context();
    if (!paused) return;
    paused = false;
    if (audio) { try { await audio.resume(); } catch { /* the voices stay unheard, as a refused context does */ } }
  };

  /** @param {AudioNode} node */
  const route = (node) => {
    if (!meter() || !gain) return false;
    node.connect(gain);
    return true;
  };

  const ready = async () => {
    const audio = context();
    if (audio && audio.state === "suspended" && !paused) {
      try { await audio.resume(); } catch { /* the piece plays unheard, as a refused context does */ }
    }
  };

  players.add({ stop: stopClip, active: () => clip !== null });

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
    route,

    /**
     * Plays a media element through the meter. An element the context cannot take plays on its own.
     * @param {HTMLMediaElement} element
     */
    routeElement(element) {
      const audio = context();
      if (!audio || typeof audio.createMediaElementSource !== "function") return;
      try { route(audio.createMediaElementSource(element)); } catch { /* plays unmetered */ }
    },

    /** Resumes a suspended context before a piece plays, unless it was paused on purpose. */
    ready,

    /**
     * Registers a voice, so `stop` ends it and `playing` counts it. Returns what unregisters it.
     * @param {{ stop: () => void, active: () => boolean }} player
     * @returns {() => void}
     */
    register(player) {
      players.add(player);
      return () => { players.delete(player); };
    },

    /** Whether any registered voice is playing or waiting to. */
    playing() {
      for (const p of players) if (p.active()) return true;
      return false;
    },

    /** How playback stands: `normal`, `ducked` or `paused`. */
    get yielded() { return paused ? "paused" : ducked ? "ducked" : "normal"; },

    /** Lowers every voice to DUCK_GAIN over DUCK_MS. */
    duck() {
      ducked = true;
      ramp(DUCK_GAIN, DUCK_MS);
    },

    /** Brings every voice back to full gain over RESTORE_MS. */
    restore() {
      ducked = false;
      ramp(1, RESTORE_MS);
    },

    /** Holds every voice where it is, by suspending the context. */
    async pause() {
      const audio = context();
      if (!audio || paused) return;
      paused = true;
      try { await audio.suspend(); } catch { /* a context that cannot be held keeps playing */ }
    },

    /** Lets every voice go on from where `pause` held it. */
    resume,

    /** Ends every voice that is playing and makes the graph whole: full gain, running. */
    stop() {
      for (const p of [...players]) p.stop();
      ducked = false;
      if (ctx && gain) {
        gain.gain.cancelScheduledValues(ctx.currentTime);
        gain.gain.value = 1;
      }
      if (paused) resume();
    },

    /**
     * Plays a short clip (a line a page says of its own) through the graph, so ducking, pausing and stopping reach
     * it. One clip plays at a time: a new one ends the one before. Resolves when it has ended or was stopped, and at
     * once when the page has no audio or the clip cannot be played.
     * @param {Blob | ArrayBuffer} data an encoded audio file
     * @returns {Promise<void>}
     */
    async playClip(data) {
      stopClip();
      const audio = context();
      if (!audio) return;
      /** @type {{ source: AudioBufferSourceNode | null, done: () => void }} */
      const mine = { source: null, done: () => {} };
      const finished = new Promise((resolve) => { mine.done = () => resolve(undefined); });
      clip = mine;
      try {
        await ready();
        const bytes = data instanceof ArrayBuffer ? data : await data.arrayBuffer();
        const buffer = await audio.decodeAudioData(bytes);
        if (clip !== mine) return;
        const source = audio.createBufferSource();
        source.buffer = buffer;
        if (!route(source)) source.connect(audio.destination);
        source.onended = () => { if (clip === mine) clip = null; mine.done(); };
        mine.source = source;
        source.start();
      } catch {
        if (clip === mine) clip = null;
        mine.done();
      }
      await finished;
    },

    /** Ends the clip that is playing. */
    stopClip,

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

export { createChatAudio, chatAudio, LOUD, DUCK_GAIN, DUCK_MS, RESTORE_MS };
