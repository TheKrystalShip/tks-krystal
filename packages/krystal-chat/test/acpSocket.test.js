// A page's connection that is lost and comes back: nothing is lost, nothing comes twice, and the protocol above is told of
// nothing. The front is played by the test.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createAcpSocket } from "../src/lib/acpSocket.js";

/** The front's side of the link: it counts as the real one does, and its sockets are the test's to break. */
function front() {
  const at = { link: "l1", told: [], heard: [], asks: [], sockets: [], refuse: null };
  class Socket {
    constructor(address) {
      this.address = address;
      this.readyState = 0;
      at.sockets.push(this);
    }

    /** Opens it, and gives it what the page said it had missed. */
    open() {
      this.readyState = 1;
      this.onopen?.();
      const { received } = at.asks.at(-1);
      at.told.slice(received).forEach((m) => this.give(m));
    }
    give(message) { this.onmessage?.({ data: JSON.stringify(message) }); }
    send(text) { at.heard.push(JSON.parse(text)); }
    lose() { this.readyState = 3; this.onclose?.(); }
    close() { this.readyState = 3; }
  }
  const ask = async (body) => {
    at.asks.push(body);
    if (at.refuse) throw at.refuse;
    const resumed = body.link === at.link;
    return { link: at.link, ticket: `t${at.asks.length}`, resumed, received: resumed ? at.heard.length : 0 };
  };
  const tell = (...messages) => { for (const m of messages) { at.told.push(m); const last = at.sockets.at(-1); if (last?.readyState === 1) last.give(m); } };
  const stream = createAcpSocket({ ask, address: (ticket) => `ws://front/${ticket}`, Socket: /** @type {any} */ (Socket) });
  const got = [];
  const over = (async () => {
    const reader = stream.readable.getReader();
    for (;;) { const { done, value } = await reader.read(); if (done) return "closed"; got.push(value.id); }
  })().catch((error) => error);
  const writer = stream.writable.getWriter();
  return { at, tell, got, over, say: (id) => writer.write({ id }), socket: () => at.sockets.at(-1) };
}

const settle = () => vi.advanceTimersByTimeAsync(0);
const hide = (hidden) => {
  Object.defineProperty(document, "hidden", { configurable: true, value: hidden });
  document.dispatchEvent(new Event("visibilitychange"));
};

describe("the connection to the assistant", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); Object.defineProperty(document, "hidden", { configurable: true, value: false }); });

  it("goes on after the last message each side was given", async () => {
    const f = front();
    f.say(1);
    await settle();
    f.socket().open();
    f.tell({ id: "a" }, { id: "b" });
    await settle();
    expect(f.got).toEqual(["a", "b"]);

    f.socket().lose();
    f.tell({ id: "c" });
    f.say(2);
    await vi.advanceTimersByTimeAsync(300);
    expect(f.at.asks.at(-1)).toEqual({ link: "l1", received: 2 });
    f.socket().open();
    await settle();
    expect(f.got).toEqual(["a", "b", "c"]);
    expect(f.at.heard.map((m) => m.id)).toEqual([1, 2]);
  });

  it("comes back at once when the page that slept is looked at again, and takes nothing more of the old socket", async () => {
    const f = front();
    await settle();
    const old = f.socket();
    old.open();
    hide(true);
    await vi.advanceTimersByTimeAsync(60_000);
    hide(false);
    await vi.advanceTimersByTimeAsync(300);
    expect(f.at.sockets).toHaveLength(2);
    old.give({ id: "late" });
    f.socket().open();
    f.tell({ id: "a" });
    await settle();
    expect(f.got).toEqual(["a"]);
  });

  it("leaves a page that was away for a moment as it is", async () => {
    const f = front();
    await settle();
    f.socket().open();
    hide(true);
    await vi.advanceTimersByTimeAsync(1000);
    hide(false);
    await vi.advanceTimersByTimeAsync(1000);
    expect(f.at.asks).toHaveLength(1);
  });

  it("ends when the front no longer holds what was missed", async () => {
    const f = front();
    await settle();
    f.socket().open();
    f.at.link = "l2";
    f.socket().lose();
    await vi.advanceTimersByTimeAsync(300);
    expect(await f.over).toBe("closed");
  });

  it("ends at once when the front refuses the person, and after a while when it cannot be reached", async () => {
    const refused = front();
    refused.at.refuse = Object.assign(new Error("no"), { status: 403 });
    await settle();
    refused.socket()?.lose();
    await vi.advanceTimersByTimeAsync(300);
    expect(/** @type {any} */ (await refused.over).status).toBe(403);

    const away = front();
    await settle();
    away.socket().open();
    away.at.refuse = new Error("network");
    away.socket().lose();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(/** @type {any} */ (await away.over).message).toBe("The assistant cannot be reached.");
  });
});
