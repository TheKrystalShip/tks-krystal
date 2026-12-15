// silero.js — Silero VAD (v6, 16 kHz) over onnxruntime-web: the speech probability of 512-sample frames.
//
// The model takes a frame prefixed by the last 64 samples of the one before it, a `[2, 1, 128]` recurrent state
// that it hands back, and the sample rate. `reset()` starts a new stretch of audio.

/** Samples in a frame the model reads. */
export const FRAME = 512;
/** Samples of the previous frame the model reads before each frame. */
export const CONTEXT = 64;

export class SileroVad {
  /**
   * @param {any} ort the onnxruntime-web module
   * @param {any} session an InferenceSession of `silero_vad.onnx`
   */
  constructor(ort, session) {
    this.ort = ort;
    this.session = session;
    this.rate = new ort.Tensor("int64", [16000n]);
    this.input = new Float32Array(CONTEXT + FRAME);
    this.state = null;
    this.reset();
  }

  reset() {
    this.state = new this.ort.Tensor("float32", new Float32Array(256), [2, 1, 128]);
    this.input.fill(0);
  }

  /**
   * The probability that a frame is speech.
   * @param {Float32Array} samples one frame, -1..1
   * @returns {Promise<number>}
   */
  async frame(samples) {
    this.input.copyWithin(0, FRAME, FRAME + CONTEXT);
    this.input.set(samples, CONTEXT);
    const out = await this.session.run({
      input: new this.ort.Tensor("float32", this.input, [1, CONTEXT + FRAME]),
      state: this.state,
      sr: this.rate,
    });
    this.state = out.stateN;
    return out.output.data[0];
  }
}
