import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatContextView } from "../src/chat/ChatContextView.jsx";

const body = (used) => ({
  lines: [{ key: "system-prompt", tokens: used }, { key: "deferred-tools", tokens: 0, count: 2 }],
  countAvailable: true, tokens: used, windowTokens: 10000, reserveTokens: 1000, freeTokens: 10000 - used - 1000, running: false,
});

describe("ChatContextView", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("draws the total once, a row per line and keeps the figures while reading again", async () => {
    let resolve;
    const context = vi.fn()
      .mockResolvedValueOnce(body(2000))
      .mockImplementationOnce(() => new Promise((r) => { resolve = r; }));
    const { rerender } = render(<ChatContextView client={{ context }} conversationId="c1" signal="a" />);
    await act(async () => {});
    expect(screen.getByText("2.0K / 10.0K")).toBeTruthy();
    expect(screen.getByText("System prompt")).toBeTruthy();
    expect(screen.getByText("2 deferred tools")).toBeTruthy();
    expect(document.body.textContent).not.toContain("≈");

    rerender(<ChatContextView client={{ context }} conversationId="c1" signal="b" />);
    await act(async () => { await vi.advanceTimersByTimeAsync(1100); });
    expect(context).toHaveBeenCalledTimes(2);
    expect(screen.getByText("2.0K / 10.0K")).toBeTruthy();
    await act(async () => { resolve(body(3000)); });
    expect(screen.getByText("3.0K / 10.0K")).toBeTruthy();
  });

  it("holds one request in flight and reads again once after it when the signal moved meanwhile", async () => {
    let resolve;
    const context = vi.fn().mockImplementationOnce(() => new Promise((r) => { resolve = r; })).mockResolvedValue(body(4000));
    const client = { context };
    const { rerender } = render(<ChatContextView client={client} conversationId="c1" signal="a" />);
    for (const s of ["b", "c", "d"]) rerender(<ChatContextView client={client} conversationId="c1" signal={s} />);
    expect(context).toHaveBeenCalledTimes(1);
    await act(async () => { resolve(body(2000)); });
    await act(async () => { await vi.advanceTimersByTimeAsync(1100); });
    expect(context).toHaveBeenCalledTimes(2);
    expect(screen.getByText("4.0K / 10.0K")).toBeTruthy();
  });

  it("says so when the first read fails", async () => {
    const context = vi.fn().mockRejectedValue(new Error("down"));
    render(<ChatContextView client={{ context }} conversationId="c1" signal="a" />);
    await act(async () => {});
    expect(screen.getByText(/can’t be read right now/)).toBeTruthy();
  });

  it("shows the window and a line, with no bar and no rows, when the model cannot count", async () => {
    const context = vi.fn().mockResolvedValue({ lines: [], countAvailable: false, windowTokens: 10000, reserveTokens: 1000, running: false });
    render(<ChatContextView client={{ context }} conversationId="c1" signal="a" />);
    await act(async () => {});
    expect(screen.getByText("10.0K window")).toBeTruthy();
    expect(screen.getByText("This model can’t count its context")).toBeTruthy();
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.queryByText("Free space")).toBeNull();
    expect(screen.queryByText(/% used/)).toBeNull();
  });
});
