import React from "react";
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LEAD_MS, speechPieces, useReadAloud } from "../src/chat/readAloud.js";
import { ChatMessage } from "../src/chat/ChatMessage.jsx";

describe("speechPieces", () => {
  it("keeps a short answer whole", () => {
    expect(speechPieces("One.\n\nTwo.", 100)).toEqual(["One.\n\nTwo."]);
  });

  it("cuts between paragraphs, never inside a fence", () => {
    const code = "```sh\nline one\n\nline two\n```";
    const pieces = speechPieces(`Alpha beta.\n\n${code}\n\nGamma delta.`, code.length + 5);
    expect(pieces.join("\n\n")).toContain(code);
    expect(pieces.some((p) => p.includes("line one") !== p.includes("line two"))).toBe(false);
    expect(pieces.length).toBeGreaterThan(1);
  });

  it("cuts a paragraph longer than the limit at a sentence end", () => {
    const pieces = speechPieces("First sentence here. Second sentence here. Third sentence here.", 30);
    expect(pieces).toEqual(["First sentence here.", "Second sentence here.", "Third sentence here."]);
    for (const p of pieces) expect(p.length).toBeLessThanOrEqual(30);
  });
});

describe("Read aloud on an answer", () => {
  const answer = { role: "assistant", content: "It is done.", turnId: 4, ts: 1 };

  it("is the last action before the ratings and is Stop while it reads", () => {
    const { rerender } = render(<ChatMessage msg={answer} onFork={() => {}} onRetry={() => {}} onReadAloud={() => {}} />);
    const labels = [...document.querySelectorAll(".k-chat-turn__meta button")].map((b) => b.getAttribute("aria-label") || b.textContent);
    expect(labels).toEqual(["Fork", "Retry", "Copy answer", "Read aloud"]);
    rerender(<ChatMessage msg={answer} onReadAloud={() => {}} reading />);
    expect(screen.getByRole("button", { name: "Stop" })).toBeTruthy();
  });

  it("is absent without a handler", () => {
    render(<ChatMessage msg={answer} />);
    expect(screen.queryByRole("button", { name: "Read aloud" })).toBeNull();
  });
});

describe("useReadAloud", () => {
  const played = [];
  beforeEach(() => {
    vi.useFakeTimers();
    played.length = 0;
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    globalThis.Audio = class {
      constructor(url) { this.url = url; played.push(this); }
      play() { this.started = true; return Promise.resolve(); }
      pause() { this.paused = true; }
      removeAttribute() {}
    };
  });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  function Probe({ client, scope = "a", onHook }) {
    onHook(useReadAloud({ client, scope }));
    return null;
  }
  const mount = (client, scope) => {
    let hook;
    const view = render(<Probe client={client} scope={scope} onHook={(h) => { hook = h; }} />);
    return { get hook() { return hook; }, view };
  };
  const tick = () => act(() => vi.advanceTimersByTimeAsync(LEAD_MS + 10));

  it("sends the answer as markdown, plays it, and stops on a second press", async () => {
    const say = vi.fn(() => Promise.resolve(new Blob(["a"])));
    const probe = mount({ say });
    act(() => probe.hook.toggle(3, "It is **done**."));
    await tick();
    expect(say).toHaveBeenCalledWith("It is **done**.", expect.objectContaining({ markdown: true }));
    expect(probe.hook.reading).toBe(3);
    expect(played[0].started).toBe(true);
    act(() => probe.hook.toggle(3, "It is **done**."));
    expect(probe.hook.reading).toBeNull();
    expect(played[0].paused).toBe(true);
  });

  it("is speaking from the first piece, and the sound follows after the lead", async () => {
    const say = vi.fn(() => Promise.resolve(new Blob(["a"])));
    const probe = mount({ say });
    expect(probe.hook.speaking).toBe(false);
    act(() => probe.hook.toggle(3, "It is done."));
    await act(() => vi.advanceTimersByTimeAsync(LEAD_MS - 20));
    expect(probe.hook.speaking).toBe(true);
    expect(played[0].started).toBeUndefined();
    await act(() => vi.advanceTimersByTimeAsync(40));
    expect(played[0].started).toBe(true);
    act(() => probe.hook.stop());
    expect(probe.hook.speaking).toBe(false);
  });

  it("is not speaking while a piece is still being made", async () => {
    const say = vi.fn(() => new Promise(() => {}));
    const probe = mount({ say });
    act(() => probe.hook.toggle(3, "It is done."));
    await tick();
    expect(probe.hook.reading).toBe(3);
    expect(probe.hook.speaking).toBe(false);
  });

  it("offers the loudness of what plays", () => {
    const probe = mount({ say: vi.fn() });
    expect(probe.hook.level()).toBe(0);
  });

  it("starting another answer stops the first", async () => {
    const say = vi.fn(() => Promise.resolve(new Blob(["a"])));
    const probe = mount({ say });
    act(() => probe.hook.toggle(1, "First."));
    await tick();
    act(() => probe.hook.toggle(2, "Second."));
    await tick();
    expect(played[0].paused).toBe(true);
    expect(played[1].started).toBe(true);
    expect(probe.hook.reading).toBe(2);
  });

  it("leaving the conversation stops it", async () => {
    const say = vi.fn(() => Promise.resolve(new Blob(["a"])));
    const probe = mount({ say }, "a");
    act(() => probe.hook.toggle(1, "First."));
    await tick();
    probe.view.rerender(<Probe client={{ say }} scope="b" onHook={() => {}} />);
    expect(played[0].paused).toBe(true);
  });

  it("a refused reading is told and leaves nothing playing", async () => {
    const say = vi.fn(() => Promise.reject(Object.assign(new Error("down"), { status: 503 })));
    const probe = mount({ say });
    act(() => probe.hook.toggle(1, "First."));
    await tick();
    expect(probe.hook.reading).toBeNull();
    expect(probe.hook.failed).toBe(1);
  });
});
