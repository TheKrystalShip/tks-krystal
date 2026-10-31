import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MarkdownTextarea } from "../src/chat/MarkdownTextarea.jsx";

const LONG = "Message the assistant · / for commands";
const SHORT = "Message the assistant";

// A field this many pixels wide, in a font where every character is 7px.
function field(width) {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    /** @type {any} */ ({ font: "", measureText: (s) => ({ width: s.length * 7 }) }));
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
}

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("the words an empty composer shows", () => {
  it("are the longest that fit the field's one line", () => {
    field(LONG.length * 7 + 1);
    render(<MarkdownTextarea placeholder={[LONG, SHORT]} />);
    expect(screen.getByPlaceholderText(LONG)).toBeTruthy();
  });

  it("are the shorter ones where the longest would wrap", () => {
    field(LONG.length * 7 - 1);
    render(<MarkdownTextarea placeholder={[LONG, SHORT]} />);
    expect(screen.getByPlaceholderText(SHORT)).toBeTruthy();
  });

  it("are the last when none fits, and one string as it is", () => {
    field(10);
    render(<MarkdownTextarea placeholder={[LONG, SHORT]} />);
    expect(screen.getByPlaceholderText(SHORT)).toBeTruthy();
    cleanup();
    render(<MarkdownTextarea placeholder={LONG} />);
    expect(screen.getByPlaceholderText(LONG)).toBeTruthy();
  });
});
