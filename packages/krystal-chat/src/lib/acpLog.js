// What the protocol said in a turn so far, for whoever watches it: from its first message, until the one that ends it.

import { endOf } from "./acpRead.js";

/** @typedef {import("../chat/types.js").AcpMessage} AcpMessage */

export class TurnLog {
  constructor() {
    /** @type {AcpMessage[]} */
    this.messages = [];
    this.watchers = new Set();
    this.leave = new AbortController();
  }

  /** Lets go of whoever watches: the turn goes on where this page cannot see it. */
  lose(error) { this.leave.abort(error); }

  /** Tells a message, which is kept for those who come later. @param {AcpMessage} message */
  tell(message) { this.messages.push(message); this.pass(message); }

  /** Tells a message to those who watch now, and to nobody after. @param {AcpMessage} message */
  pass(message) { for (const watcher of [...this.watchers]) watcher(message); }

  /** Keeps what was said of the turn after its end, before that end. @param {AcpMessage} message */
  amend(message) { this.messages.splice(-1, 0, message); }

  /**
   * Every message of the turn, those that stand and those to come, until it ends.
   * @param {(message: AcpMessage) => void} onMessage
   * @param {{ signal?: AbortSignal }} [opts]
   * @returns {Promise<any>} the state it ended in
   */
  watch(onMessage, { signal } = {}) {
    return new Promise((resolve, reject) => {
      const done = () => {
        this.watchers.delete(take);
        signal?.removeEventListener("abort", stop);
        this.leave.signal.removeEventListener("abort", lost);
      };
      const stop = () => { done(); reject(new DOMException("No longer watched.", "AbortError")); };
      const lost = () => { done(); reject(this.leave.signal.reason); };
      const take = (message) => {
        const end = endOf(message);
        // The end of a turn that was stopped is told by the promise alone.
        if (end?.stopReason !== "cancelled") onMessage(message);
        if (end) { done(); resolve(end); }
      };
      if (signal?.aborted) { stop(); return; }
      this.leave.signal.addEventListener("abort", lost, { once: true });
      signal?.addEventListener("abort", stop, { once: true });
      this.watchers.add(take);
      for (const message of this.messages.slice()) take(message);
      if (this.leave.signal.aborted) lost();
    });
  }
}
