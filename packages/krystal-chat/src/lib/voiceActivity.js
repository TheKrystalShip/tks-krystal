// voiceActivity.js — whether someone is speaking, judged by Silero VAD in a worker.
//
// A `VoiceActivity` is what the segment listener asks: `run(frames)` answers the speech probability of each
// 512-sample frame, `reset()` starts a new stretch of audio, `close()` ends it. `loadVoiceActivity()` makes the
// worker (onnxruntime-web's wasm, one thread, and the Silero v6 model) and resolves once it has run a frame.
//
// The worker, the Silero v6 model and onnxruntime-web's wasm are files of this package, in `dist/assets/vad/`, written by
// the package's build (`vite.config.js`). Each is named below by a `new URL(..., import.meta.url)` literal, the form a
// site's bundler resolves and emits beside its own files; the worker is told where the model and the wasm are served
// from. Nothing is fetched until a session that judges its own speech opens.

/** Where the licences of the model, onnxruntime-web and what it carries are served from, beside the wasm. */
export const NOTICES_URL = new URL("../assets/vad/NOTICES.txt", import.meta.url).href;

/** How long the worker may take to load before the page does without it, in milliseconds. */
export const LOAD_TIMEOUT_MS = 20000;

/**
 * @typedef {object} VoiceActivity
 * @property {(frames: Float32Array) => Promise<Float32Array>} run the speech probability of each whole 512-sample frame, -1..1 samples
 * @property {() => void} reset forgets the audio so far
 * @property {() => void} close ends the worker; the activity is not used again
 */

/** Whether this browser can run the voice model: a worker and WebAssembly. */
export function voiceActivitySupported() {
  return typeof Worker === "function" && typeof WebAssembly === "object" && typeof WebAssembly.instantiate === "function";
}

/**
 * Starts the worker and resolves when it is ready; rejects when it cannot load, so a page asks for no endpointing.
 * @param {{ timeoutMs?: number }} [options]
 * @returns {Promise<VoiceActivity>}
 */
export function loadVoiceActivity({ timeoutMs = LOAD_TIMEOUT_MS } = {}) {
  return new Promise((resolve, reject) => {
    if (!voiceActivitySupported()) { reject(new Error("this browser cannot run the voice model")); return; }
    /** @type {Worker} */
    let worker;
    try {
      // The url is its own expression: a bundler that finds `new Worker(new URL(...))` would bundle the worker again
      // and inline the wasm; this one is already a single file, and is served as it is.
      const workerUrl = new URL("../assets/vad/vadWorker.js", import.meta.url);
      worker = new Worker(workerUrl, { type: "module" });
    } catch (e) {
      reject(e);
      return;
    }
    let ready = false;
    let closed = false;
    let next = 0;
    /** @type {Map<number, { resolve: (p: Float32Array) => void, reject: (e: Error) => void }>} */
    const waiting = new Map();
    const fail = (/** @type {Error} */ error) => {
      closed = true;
      clearTimeout(timer);
      worker.terminate();
      for (const w of waiting.values()) w.reject(error);
      waiting.clear();
      if (!ready) reject(error);
    };
    const timer = setTimeout(() => fail(new Error("the voice model did not load in time")), timeoutMs);
    worker.onmessage = (e) => {
      const m = e.data;
      if (m.type === "ready") {
        ready = true;
        clearTimeout(timer);
        resolve({
          run(frames) {
            if (closed) return Promise.reject(new Error("the voice model is closed"));
            return new Promise((res, rej) => {
              const id = ++next;
              waiting.set(id, { resolve: res, reject: rej });
              worker.postMessage({ type: "run", id, frames }, [frames.buffer]);
            });
          },
          reset() { if (!closed) worker.postMessage({ type: "reset" }); },
          close() {
            if (closed) return;
            closed = true;
            worker.terminate();
            for (const w of waiting.values()) w.reject(new Error("the voice model is closed"));
            waiting.clear();
          },
        });
      } else if (m.type === "probabilities") {
        const w = waiting.get(m.id);
        if (w) { waiting.delete(m.id); w.resolve(m.probabilities); }
      } else if (m.type === "failed") {
        fail(new Error(m.message));
      }
    };
    worker.onerror = (e) => fail(new Error(e.message || "the voice worker failed"));
    worker.postMessage({
      type: "init",
      modelUrl: new URL("../assets/vad/silero_vad.onnx", import.meta.url).href,
      wasmUrl: new URL("../assets/vad/ort-wasm-simd-threaded.wasm", import.meta.url).href,
    });
  });
}
