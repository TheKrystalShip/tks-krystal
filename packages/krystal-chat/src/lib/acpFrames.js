// What a turn has told so far, for whoever watches it: from its first frame or from where they left off, until it ends.

export class FrameLog {
  constructor() {
    this.frames = [];
    this.watchers = new Set();
    this.leave = new AbortController();
  }

  /** Lets go of whoever watches: the turn goes on where this page cannot see it. */
  lose(error) { this.leave.abort(error); }

  /** Tells a frame, which is kept for those who come later. */
  emit(frame) {
    const numbered = { ...frame, seq: this.frames.length + 1 };
    this.frames.push(numbered);
    this.pass(numbered);
  }

  /** Tells a frame to those who watch now, and to nobody after. */
  pass(frame) { for (const watcher of [...this.watchers]) watcher(frame); }

  /**
   * Every frame after `after`, those that stand and those to come, until the turn ends.
   * @param {(frame: any) => void} onFrame
   * @param {{ after?: number, signal?: AbortSignal }} [opts]
   * @returns {Promise<this>}
   */
  watch(onFrame, { after = 0, signal } = {}) {
    return new Promise((resolve, reject) => {
      const over = (why) => { this.watchers.delete(take); reject(why); };
      const stop = () => over(new DOMException("No longer watched.", "AbortError"));
      const lost = () => over(this.leave.signal.reason);
      const take = (frame) => {
        if (!(frame.seq <= after)) onFrame(frame);
        if (frame.type !== "turn.final" && frame.type !== "turn.error") return;
        this.watchers.delete(take);
        signal?.removeEventListener("abort", stop);
        this.leave.signal.removeEventListener("abort", lost);
        resolve(this);
      };
      if (signal?.aborted) { stop(); return; }
      this.leave.signal.addEventListener("abort", lost, { once: true });
      signal?.addEventListener("abort", stop, { once: true });
      this.watchers.add(take);
      for (const frame of this.frames.slice()) take(frame);
      if (this.leave.signal.aborted) lost();
    });
  }
}
