// vadWorker.js — Silero VAD in a worker, so frames are judged off the page's thread.
//
// onnxruntime-web runs single-threaded (the sites are not cross-origin isolated, which threads need). The
// page names where the model and the wasm are served from (`init`), sends frames (`run`: a Float32Array of whole
// 512-sample frames) and is answered each batch's probabilities.
//
//   in   { type: "init", modelUrl, wasmUrl } | { type: "run", id, frames } | { type: "reset" }
//   out  { type: "ready" } | { type: "failed", message } | { type: "probabilities", id, probabilities }

import * as ort from "onnxruntime-web/wasm";
import { FRAME, SileroVad } from "./silero.js";

/** @type {SileroVad | null} */
let vad = null;

/** @param {any} message */
const post = (message, transfer = []) => /** @type {any} */ (self).postMessage(message, transfer);

/** @param {{ modelUrl: string, wasmUrl: string }} init */
async function start({ modelUrl, wasmUrl }) {
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;
  ort.env.wasm.wasmPaths = { wasm: wasmUrl };
  ort.env.logLevel = "error";
  const res = await fetch(modelUrl);
  if (!res.ok) throw new Error("the voice model could not be fetched (" + res.status + ")");
  const bytes = new Uint8Array(await res.arrayBuffer());
  const session = await ort.InferenceSession.create(bytes, { executionProviders: ["wasm"] });
  vad = new SileroVad(ort, session);
  // The first run compiles the graph; it is paid here, not on the first word.
  await vad.frame(new Float32Array(FRAME));
  vad.reset();
}

// Messages are handled one at a time, in order: a batch's frames carry the recurrent state into the next batch.
let queue = Promise.resolve();
self.onmessage = (e) => { queue = queue.then(() => handle(e.data)); };

/** @param {any} m */
async function handle(m) {
  try {
    if (m.type === "init") {
      await start(m);
      post({ type: "ready" });
    } else if (m.type === "reset") {
      if (vad) vad.reset();
    } else if (m.type === "run" && vad) {
      const count = Math.floor(m.frames.length / FRAME);
      const probabilities = new Float32Array(count);
      for (let i = 0; i < count; i++) probabilities[i] = await vad.frame(m.frames.subarray(i * FRAME, (i + 1) * FRAME));
      post({ type: "probabilities", id: m.id, probabilities }, [probabilities.buffer]);
    }
  } catch (err) {
    post({ type: "failed", message: String(err && err.message ? err.message : err) });
  }
}
