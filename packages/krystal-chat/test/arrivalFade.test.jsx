import React from "react";
import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ChatThread } from "../src/chat/ChatThread.jsx";

const answer = (content, live) => [{ role: "user", content: "q" }, { role: "assistant", content, live }];
const spans = (c) => c.querySelectorAll(".k-chat-fade");
const text = (c) => c.querySelector(".k-chat-turn__answer").textContent;

describe("the streaming answer's fade-in", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("fades what arrived in a live answer and draws it as plain text once it has settled", () => {
    const { container, rerender } = render(<ChatThread messages={answer("Hello wor", true)} />);
    expect(spans(container).length).toBeGreaterThan(0);
    rerender(<ChatThread messages={answer("Hello world, and more", true)} />);
    expect(text(container)).toBe("Hello world, and more");
    act(() => { vi.advanceTimersByTime(1000); });
    expect(spans(container).length).toBe(0);
    expect(text(container)).toBe("Hello world, and more");
  });

  it("keeps the spans bounded: only the unsettled tail is wrapped", () => {
    const { container, rerender } = render(<ChatThread messages={answer("one", true)} />);
    let said = "one";
    for (let i = 0; i < 60; i++) {
      said += " word" + i;
      rerender(<ChatThread messages={answer(said, true)} />);
      act(() => { vi.advanceTimersByTime(100); });
    }
    expect(spans(container).length).toBeLessThanOrEqual(24);
    expect(text(container)).toBe(said);
  });

  it("fades only the last block", () => {
    const { container } = render(<ChatThread messages={answer("First paragraph.\n\nSecond one", true)} />);
    const answerEl = container.querySelector(".k-chat-turn--assistant .k-chat-turn__answer");
    const first = answerEl.querySelector(".k-chat-md__p");
    expect(first.querySelector(".k-chat-fade")).toBeNull();
    expect(answerEl.querySelectorAll(".k-chat-md__p")[1].querySelector(".k-chat-fade")).not.toBeNull();
  });

  it("does not fade code", () => {
    const { container } = render(<ChatThread messages={answer("```js\nconst a = 1", true)} />);
    expect(spans(container).length).toBe(0);
  });

  it("draws a recorded answer as it is", () => {
    const { container } = render(<ChatThread messages={answer("Hello world", false)} />);
    expect(spans(container).length).toBe(0);
  });

  it("does not restart or move when the live answer becomes the recorded one", () => {
    const { container, rerender } = render(<ChatThread messages={answer("Hello", true)} />);
    rerender(<ChatThread messages={answer("Hello world", true)} />);
    act(() => { vi.advanceTimersByTime(1000); });
    const node = container.querySelector(".k-chat-md__p");
    rerender(<ChatThread messages={answer("Hello world", false)} />);
    expect(container.querySelector(".k-chat-md__p")).toBe(node);
    expect(spans(container).length).toBe(0);
    expect(text(container)).toBe("Hello world");
  });

  it("draws text at once when motion is reduced", () => {
    const real = window.matchMedia;
    window.matchMedia = (q) => ({ matches: q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {} });
    try {
      const { container } = render(<ChatThread messages={answer("Hello world", true)} />);
      expect(spans(container).length).toBe(0);
    } finally {
      window.matchMedia = real;
    }
  });
});
