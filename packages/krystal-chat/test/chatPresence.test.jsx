import React from "react";
import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatPresence } from "../src/chat/ChatPresence.jsx";

// The frame loop is driven by hand: each call to `frames(n)` runs n animation frames of 1/60 s.
let queue;
let now;
let reduced;

function frames(n) {
  for (let i = 0; i < n; i++) {
    const run = queue;
    queue = new Map();
    now += 1000 / 60;
    act(() => { for (const f of run.values()) f(now); });
  }
}

// A canvas context that records what is drawn; jsdom has none.
let drawn;
const fakeContext = new Proxy({}, {
  get: (_, name) => (name === "fillStyle" || name === "strokeStyle" ? ""
    : name === "createRadialGradient" ? () => ({ addColorStop() {} })
    : (...args) => { drawn.push([name, ...args]); }),
  set: () => true,
});

beforeEach(() => {
  drawn = [];
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(fakeContext);
  queue = new Map();
  now = 0;
  reduced = false;
  let id = 0;
  vi.stubGlobal("requestAnimationFrame", (f) => { queue.set(++id, f); return id; });
  vi.stubGlobal("cancelAnimationFrame", (i) => { queue.delete(i); });
  vi.stubGlobal("matchMedia", (q) => ({ matches: reduced && q.includes("reduce"), addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const bubble = (c) => c.querySelector(".k-chat-presence__bubble");

describe("ChatPresence", () => {
  it("draws nothing and runs no frame loop while nothing speaks", () => {
    const { container } = render(<ChatPresence active={false} level={() => 0} />);
    expect(container.querySelector(".k-chat-presence")).toBeNull();
    expect(queue.size).toBe(0);
  });

  it("drops in when the voice starts, reads the level each frame, and is hidden from assistive tech", () => {
    const level = vi.fn(() => 0.5);
    const { container } = render(<ChatPresence active level={level} />);
    expect(container.querySelector(".k-chat-presence").getAttribute("aria-hidden")).toBe("true");
    expect(queue.size).toBe(1);
    frames(1);
    const reads = level.mock.calls.length;
    frames(30);
    expect(level.mock.calls.length).toBe(reads + 30);
    expect(Number(bubble(container).style.opacity)).toBeGreaterThan(0);
    frames(40);
    expect(Number(bubble(container).style.opacity)).toBe(1);
    expect(bubble(container).style.transform).toContain(`translate3d(0, ${(104 - 82).toFixed(2)}px, 0)`);
  });

  it("draws the bubble into its canvas once per frame and nothing once it is gone", () => {
    const { rerender } = render(<ChatPresence active level={() => 0.3} />);
    frames(1);
    const first = drawn.filter(([name]) => name === "clearRect").length;
    frames(5);
    expect(drawn.filter(([name]) => name === "clearRect").length).toBe(first + 5);
    rerender(<ChatPresence active={false} level={() => 0} />);
    frames(300);
    const total = drawn.length;
    frames(10);
    expect(drawn.length).toBe(total);
  });

  it("rests, rises out and stops its frame loop once the voice ends", () => {
    const { container, rerender } = render(<ChatPresence active level={() => 0} />);
    frames(60);
    rerender(<ChatPresence active={false} level={() => 0} />);
    frames(10);
    expect(container.querySelector(".k-chat-presence")).not.toBeNull();
    frames(300);
    expect(container.querySelector(".k-chat-presence")).toBeNull();
    expect(queue.size).toBe(0);
  });

  it("holds the rest shape and moves nothing when reduced motion is asked for", () => {
    reduced = true;
    const { container } = render(<ChatPresence active level={() => 1} />);
    frames(2);
    expect(Number(bubble(container).style.opacity)).toBe(1);
    expect(bubble(container).style.transform).toContain("scale(1.0000)");
    expect(drawn.some(([name]) => name === "stroke")).toBe(false);
    frames(60);
    expect(bubble(container).style.transform).toContain("scale(1.0000)");
  });

  it("draws a calm bubble 20 times a second, and every frame again as soon as it hears something", () => {
    let heard = 0;
    render(<ChatPresence active level={() => heard} />);
    frames(240);
    const clears = () => drawn.filter(([name]) => name === "clearRect").length;
    const before = clears();
    frames(60);
    const calm = clears() - before;
    expect(calm).toBeGreaterThanOrEqual(15);
    expect(calm).toBeLessThanOrEqual(21);
    heard = 0.5;
    const loud = clears();
    frames(1);
    expect(clears()).toBe(loud + 1);
    frames(30);
    expect(clears()).toBe(loud + 31);
  });

  it("starts again for a second voice", () => {
    const { container, rerender } = render(<ChatPresence active level={() => 0} />);
    frames(60);
    rerender(<ChatPresence active={false} level={() => 0} />);
    frames(300);
    expect(container.querySelector(".k-chat-presence")).toBeNull();
    rerender(<ChatPresence active level={() => 0} />);
    expect(container.querySelector(".k-chat-presence")).not.toBeNull();
    frames(60);
    expect(Number(bubble(container).style.opacity)).toBe(1);
  });
});
