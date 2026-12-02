import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { Story } from "../src/components/Story.jsx";

// The story's clock is the test's: every slide's time runs out only when the test moves the clock.
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

const SLIDES = [
  { id: "a", label: "First", content: <p>One</p>, seconds: 2 },
  { id: "b", label: "Second", content: <p>Two</p>, seconds: 2, footer: <button type="button">Share</button> },
  { id: "c", label: "Third", content: <p>Three</p>, seconds: 2 },
];

const status = () => screen.getByRole("status").textContent;
const story = () => screen.getByRole("region", { name: "The year" });
const tick = (ms) => act(() => { vi.advanceTimersByTime(ms); });

/** The frame a slide is drawn in, 300px wide from the left edge. */
function frameOf(name) {
  const frame = screen.getByRole("group", { name }).closest(".k-story__frame");
  vi.spyOn(frame, "getBoundingClientRect").mockReturnValue({ left: 0, top: 0, width: 300, height: 600, right: 300, bottom: 600, x: 0, y: 0, toJSON() {} });
  return frame;
}

/** A pointer event of `kind` (mouse or touch) at a point; jsdom builds no PointerEvent. */
function press(el, type, { x = 0, y = 0, kind = "mouse" } = {}) {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 });
  Object.defineProperties(event, { pointerId: { value: 1 }, pointerType: { value: kind }, isPrimary: { value: true } });
  act(() => { el.dispatchEvent(event); });
}

describe("Story", () => {
  it("draws a slide's aside beside its content, for the wide layout to place", () => {
    const slides = [{ id: "a", label: "First", content: <p>One</p>, aside: <img alt="A poster" src="data:," /> }];
    render(<Story label="The year" slides={slides} />);
    expect(within(screen.getByRole("group", { name: "First" })).getByAltText("A poster")).toBeTruthy();
  });

  it("names the story and its slide, takes focus when it mounts and says where it is", () => {
    render(<Story label="The year" slides={SLIDES} />);
    expect(story().getAttribute("aria-roledescription")).toBe("story");
    expect(document.activeElement).toBe(story());
    expect(screen.getByRole("group", { name: "First" }).getAttribute("aria-roledescription")).toBe("slide");
    expect(status()).toBe("Slide 1 of 3: First");
  });

  it("moves with ArrowRight and ArrowLeft, holds with Space and closes with Escape", () => {
    const onClose = vi.fn();
    render(<Story label="The year" slides={SLIDES} onClose={onClose} />);
    fireEvent.keyDown(story(), { key: "ArrowRight" });
    expect(status()).toBe("Slide 2 of 3: Second");
    fireEvent.keyDown(story(), { key: "ArrowRight" });
    fireEvent.keyDown(story(), { key: "ArrowRight" });
    expect(status()).toBe("Slide 3 of 3: Third");
    fireEvent.keyDown(story(), { key: "ArrowLeft" });
    expect(status()).toBe("Slide 2 of 3: Second");

    fireEvent.keyDown(story(), { key: " " });
    expect(screen.getByRole("button", { name: "Play" })).toBeTruthy();
    tick(10000);
    expect(status()).toBe("Slide 2 of 3: Second");
    fireEvent.keyDown(story(), { key: " " });
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();

    fireEvent.keyDown(story(), { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("keeps the keys working when the element focused in a slide goes away with it", () => {
    render(<Story label="The year" slides={SLIDES} initialIndex={1} />);
    screen.getByRole("button", { name: "Share" }).focus();
    fireEvent.keyDown(screen.getByRole("button", { name: "Share" }), { key: "ArrowRight" });
    expect(status()).toBe("Slide 3 of 3: Third");
    expect(document.activeElement).toBe(story());
  });

  it("goes back on a tap in the left third and forward on a tap anywhere else", () => {
    render(<Story label="The year" slides={SLIDES} />);
    fireEvent.click(frameOf("First"), { clientX: 200 });
    expect(status()).toBe("Slide 2 of 3: Second");
    fireEvent.click(frameOf("Second"), { clientX: 120 });
    expect(status()).toBe("Slide 3 of 3: Third");
    fireEvent.click(frameOf("Third"), { clientX: 60 });
    expect(status()).toBe("Slide 2 of 3: Second");
  });

  it("leaves a press on an interactive element in the slide to that element", () => {
    const shared = vi.fn();
    const slides = [
      { id: "a", label: "First", content: <span data-story-interactive="">Marked</span> },
      { id: "b", label: "Second", content: <p>Two</p>, footer: <button type="button" onClick={shared}>Share</button> },
      { id: "c", label: "Third", content: <p>Three</p> },
    ];
    render(<Story label="The year" slides={slides} />);
    frameOf("First");
    fireEvent.click(screen.getByText("Marked"), { clientX: 200 });
    expect(status()).toBe("Slide 1 of 3: First");
    fireEvent.keyDown(story(), { key: "ArrowRight" });
    frameOf("Second");
    fireEvent.click(screen.getByRole("button", { name: "Share" }), { clientX: 200 });
    expect(shared).toHaveBeenCalledTimes(1);
    expect(status()).toBe("Slide 2 of 3: Second");
  });

  it("moves on when the slide's seconds run out", () => {
    render(<Story label="The year" slides={SLIDES} />);
    tick(1999);
    expect(status()).toBe("Slide 1 of 3: First");
    tick(1);
    expect(status()).toBe("Slide 2 of 3: Second");
  });

  it("gives a slide without seconds seven of them", () => {
    render(<Story label="The year" slides={[{ id: "a", label: "First", content: null }, { id: "b", label: "Second", content: null }]} />);
    tick(6999);
    expect(status()).toBe("Slide 1 of 2: First");
    tick(1);
    expect(status()).toBe("Slide 2 of 2: Second");
  });

  it("keeps the last slide when its time runs out and says so once", () => {
    const onEnd = vi.fn();
    render(<Story label="The year" slides={SLIDES} initialIndex={2} onEnd={onEnd} />);
    tick(60000);
    expect(status()).toBe("Slide 3 of 3: Third");
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it("holds still while a press is held, and a hold is not a tap", () => {
    render(<Story label="The year" slides={SLIDES} />);
    const frame = frameOf("First");
    press(frame, "pointerdown", { x: 200 });
    tick(250);
    tick(10000);
    expect(status()).toBe("Slide 1 of 3: First");
    press(frame, "pointerup", { x: 200 });
    fireEvent.click(frame, { clientX: 200 });
    expect(status()).toBe("Slide 1 of 3: First");
    // The slide's time ran 250ms before the hold took; the rest of it is what remains.
    tick(1749);
    expect(status()).toBe("Slide 1 of 3: First");
    tick(1);
    expect(status()).toBe("Slide 2 of 3: Second");
  });

  it("takes a short press as a tap", () => {
    render(<Story label="The year" slides={SLIDES} />);
    const frame = frameOf("First");
    press(frame, "pointerdown", { x: 200 });
    tick(100);
    press(frame, "pointerup", { x: 200 });
    fireEvent.click(frame, { clientX: 200 });
    expect(status()).toBe("Slide 2 of 3: Second");
  });

  it("closes on a swipe down on a touch screen", () => {
    const onClose = vi.fn();
    render(<Story label="The year" slides={SLIDES} onClose={onClose} />);
    const frame = frameOf("First");
    press(frame, "pointerdown", { x: 150, y: 100, kind: "touch" });
    press(frame, "pointerup", { x: 160, y: 260, kind: "touch" });
    fireEvent.click(frame, { clientX: 160 });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(status()).toBe("Slide 1 of 3: First");
  });

  it("moves on by nothing but the person under reduced motion", () => {
    vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
      matches: query === "(prefers-reduced-motion: reduce)", media: query,
      addEventListener() {}, removeEventListener() {},
    }));
    render(<Story label="The year" slides={SLIDES} />);
    tick(60000);
    expect(status()).toBe("Slide 1 of 3: First");
    expect(screen.queryByRole("button", { name: "Pause" })).toBeNull();
    fireEvent.keyDown(story(), { key: "ArrowRight" });
    expect(status()).toBe("Slide 2 of 3: Second");
  });

  it("shows the slide `index` names and asks `onIndex` for the next", () => {
    const onIndex = vi.fn();
    const { rerender } = render(<Story label="The year" slides={SLIDES} index={1} onIndex={onIndex} />);
    expect(status()).toBe("Slide 2 of 3: Second");
    fireEvent.keyDown(story(), { key: "ArrowRight" });
    expect(onIndex).toHaveBeenLastCalledWith(2);
    expect(status()).toBe("Slide 2 of 3: Second");
    rerender(<Story label="The year" slides={SLIDES} index={2} onIndex={onIndex} />);
    expect(status()).toBe("Slide 3 of 3: Third");
    rerender(<Story label="The year" slides={SLIDES} index={0} onIndex={onIndex} />);
    tick(2000);
    expect(onIndex).toHaveBeenLastCalledWith(1);
    expect(status()).toBe("Slide 1 of 3: First");
  });

  it("holds still while `paused` and reports the pause button", () => {
    const onPausedChange = vi.fn();
    render(<Story label="The year" slides={SLIDES} paused onPausedChange={onPausedChange} />);
    tick(60000);
    expect(status()).toBe("Slide 1 of 3: First");
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    expect(onPausedChange).toHaveBeenCalledWith(false);
  });
});
