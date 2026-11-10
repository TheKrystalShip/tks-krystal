import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { SortableList } from "@thekrystalship/krystal";
import { pointer } from "./pointer.js";

// jsdom draws no layout: every row is 50 px tall and the rows stand one under another from the top of
// the page, in the order they are in the document. A scroller the test marks stands 0 to 200.
const ROW = 50;
const rects = new Map();
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function () {
    if (rects.has(this)) return rects.get(this);
    if (this.classList.contains("k-sortable__item")) {
      const at = [...this.parentElement.children].filter((c) => c.classList.contains("k-sortable__item")).indexOf(this);
      return { top: at * ROW, bottom: at * ROW + ROW, left: 0, right: 300, width: 300, height: ROW, x: 0, y: at * ROW };
    }
    return { top: 0, bottom: 600, left: 0, right: 300, width: 300, height: 600, x: 0, y: 0 };
  });
});
// The click that ends a drag is swallowed until the next task; a test lets that task pass before the next begins.
afterEach(async () => { await new Promise((r) => setTimeout(r, 0)); rects.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const ITEMS = [{ id: "a", name: "Alpha" }, { id: "b", name: "Bravo" }, { id: "c", name: "Charlie" }, { id: "d", name: "Delta" }];

function Harness({ items = ITEMS, onMove, onOpen }) {
  return (
    <SortableList label="Queue" items={items} itemLabel={(i) => i.name} onMove={onMove}
      renderItem={(i, s) => (
        <div>
          <button type="button" onClick={() => onOpen && onOpen(i.id)}>{i.name}</button>
          <button type="button" onClick={s.startMove}>{`Menu ${i.name}`}</button>
        </div>
      )} />
  );
}

const handle = (name) => screen.getByRole("button", { name: `Move ${name}` });
const order = () => within(screen.getByRole("list", { name: "Queue" })).getAllByRole("listitem")
  .filter((li) => li.classList.contains("k-sortable__item")).map((li) => li.textContent);
const key = (k, init = {}) => fireEvent.keyDown(document.body, { key: k, ...init });

describe("SortableList: dragging by the handle", () => {
  it("reports one move on drop and leaves the order to the site", () => {
    const onMove = vi.fn();
    render(<Harness onMove={onMove} />);
    const grip = handle("Alpha");
    pointer(grip, "pointerdown", { x: 10, y: 25 });
    pointer(grip, "pointermove", { x: 10, y: 80 });
    pointer(grip, "pointermove", { x: 10, y: 140 });
    expect(grip.closest("li").classList.contains("k-is-lifted")).toBe(true);
    expect(grip.closest("li").style.transform).toBe("translateY(115px)");
    expect(document.querySelector(".k-sortable__line")).not.toBeNull();
    pointer(grip, "pointerup", { x: 10, y: 140 });
    expect(onMove).toHaveBeenCalledTimes(1);
    expect(onMove).toHaveBeenCalledWith({ id: "a", item: ITEMS[0], from: 0, to: 2, afterId: "c" });
    expect(order().map((t) => t.slice(0, 5))).toEqual(["Alpha", "Bravo", "Charl", "Delta"]);
    expect(document.querySelector(".k-sortable__line")).toBeNull();
    expect(grip.closest("li").classList.contains("k-is-lifted")).toBe(false);
  });

  it("keeps the lifted row inside the list's box", () => {
    render(<Harness onMove={vi.fn()} />);
    rects.set(screen.getByRole("list", { name: "Queue" }), { top: 0, bottom: 4 * ROW, left: 0, right: 300, width: 300, height: 4 * ROW, x: 0, y: 0 });
    const grip = handle("Bravo");
    pointer(grip, "pointerdown", { x: 10, y: 75 });
    pointer(grip, "pointermove", { x: 10, y: 600 });
    expect(grip.closest("li").style.transform).toBe(`translateY(${2 * ROW}px)`);
    pointer(grip, "pointermove", { x: 10, y: -400 });
    expect(grip.closest("li").style.transform).toBe(`translateY(${-ROW}px)`);
    pointer(grip, "pointercancel", { x: 10, y: -400 });
  });

  it("reports a move to the top as after nothing", () => {
    const onMove = vi.fn();
    render(<Harness onMove={onMove} />);
    const grip = handle("Charlie");
    pointer(grip, "pointerdown", { y: 125 });
    pointer(grip, "pointermove", { y: 20 });
    pointer(grip, "pointerup", { y: 20 });
    expect(onMove).toHaveBeenCalledWith({ id: "c", item: ITEMS[2], from: 2, to: 0, afterId: null });
  });

  it("reports nothing when the row lands where it started, or the pointer is cancelled", () => {
    const onMove = vi.fn();
    render(<Harness onMove={onMove} />);
    const grip = handle("Bravo");
    pointer(grip, "pointerdown", { y: 75 });
    pointer(grip, "pointermove", { y: 90 });
    pointer(grip, "pointerup", { y: 90 });
    pointer(grip, "pointerdown", { y: 75 });
    pointer(grip, "pointermove", { y: 200 });
    pointer(grip, "pointercancel", { y: 200 });
    expect(onMove).not.toHaveBeenCalled();
    expect(grip.closest("li").style.transform).toBe("");
  });

  it("puts the row back on Escape", () => {
    const onMove = vi.fn();
    render(<Harness onMove={onMove} />);
    const grip = handle("Alpha");
    pointer(grip, "pointerdown", { y: 25 });
    pointer(grip, "pointermove", { y: 140 });
    key("Escape");
    pointer(grip, "pointerup", { y: 140 });
    expect(onMove).not.toHaveBeenCalled();
    expect(document.querySelector(".k-is-lifted")).toBeNull();
  });

  it("starts no drag from the rest of the row, and the row keeps its click", () => {
    const onMove = vi.fn(), onOpen = vi.fn();
    render(<Harness onMove={onMove} onOpen={onOpen} />);
    const body = screen.getByRole("button", { name: "Alpha" });
    pointer(body, "pointerdown", { y: 25 });
    pointer(body, "pointermove", { y: 140 });
    pointer(body, "pointerup", { y: 140 });
    fireEvent.click(body);
    expect(document.querySelector(".k-is-lifted")).toBeNull();
    expect(onMove).not.toHaveBeenCalled();
    expect(onOpen).toHaveBeenCalledWith("a");
  });

  it("scrolls the scrolling ancestor while the pointer is near its edge", () => {
    const frames = [];
    vi.stubGlobal("requestAnimationFrame", (f) => { frames.push(f); return frames.length; });
    vi.stubGlobal("cancelAnimationFrame", () => {});
    const onMove = vi.fn();
    render(<div data-testid="panel" style={{ overflowY: "auto" }}><Harness onMove={onMove} /></div>);
    const panel = screen.getByTestId("panel");
    Object.defineProperty(panel, "scrollHeight", { value: 800, configurable: true });
    Object.defineProperty(panel, "clientHeight", { value: 200, configurable: true });
    rects.set(panel, { top: 0, bottom: 200, left: 0, right: 300, width: 300, height: 200, x: 0, y: 0 });
    const grip = handle("Alpha");
    pointer(grip, "pointerdown", { y: 25 });
    pointer(grip, "pointermove", { y: 195 });
    expect(panel.scrollTop).toBe(0);
    act(() => { frames.shift()(0); });
    expect(panel.scrollTop).toBeGreaterThan(0);
    const before = panel.scrollTop;
    act(() => { frames.shift()(16); });
    expect(panel.scrollTop).toBeGreaterThan(before);
    pointer(grip, "pointerup", { y: 195 });
    expect(frames.length).toBeLessThanOrEqual(1);
  });
});

describe("SortableList: Move mode", () => {
  it("carries the row with the arrows, drops it on Enter and reports one move", () => {
    const onMove = vi.fn();
    render(<Harness onMove={onMove} />);
    fireEvent.click(handle("Alpha"));
    expect(document.querySelector(".k-is-moving")).not.toBeNull();
    key("ArrowDown");
    key("ArrowDown");
    expect(order()[2]).toContain("Alpha");
    expect(onMove).not.toHaveBeenCalled();
    key("ArrowUp");
    key("ArrowDown");
    key("Enter");
    expect(onMove).toHaveBeenCalledTimes(1);
    expect(onMove).toHaveBeenCalledWith({ id: "a", item: ITEMS[0], from: 0, to: 2, afterId: "c" });
    expect(document.querySelector(".k-is-moving")).toBeNull();
    expect(order()[0]).toContain("Alpha");
  });

  it("stops at the ends", () => {
    const onMove = vi.fn();
    render(<Harness onMove={onMove} />);
    fireEvent.click(handle("Delta"));
    key("ArrowDown");
    key("ArrowUp"); key("ArrowUp"); key("ArrowUp"); key("ArrowUp"); key("ArrowUp");
    key("Enter");
    expect(onMove).toHaveBeenCalledWith({ id: "d", item: ITEMS[3], from: 3, to: 0, afterId: null });
  });

  it("returns the row to where it started on Escape and reports nothing", () => {
    const onMove = vi.fn();
    render(<Harness onMove={onMove} />);
    fireEvent.click(screen.getByRole("button", { name: "Menu Bravo" }));
    key("ArrowDown");
    expect(order()[2]).toContain("Bravo");
    key("Escape");
    expect(order()[1]).toContain("Bravo");
    expect(document.querySelector(".k-is-moving")).toBeNull();
    key("Enter");
    expect(onMove).not.toHaveBeenCalled();
  });

  it("reports nothing when dropped where it started", () => {
    const onMove = vi.fn();
    render(<Harness onMove={onMove} />);
    fireEvent.click(handle("Bravo"));
    key("ArrowDown");
    key("ArrowUp");
    key("Enter");
    expect(onMove).not.toHaveBeenCalled();
  });

  it("keeps the arrows, Enter and Escape from the page while the row is lifted", () => {
    const seen = vi.fn();
    window.addEventListener("keydown", seen);
    render(<Harness onMove={() => {}} />);
    key("ArrowDown");
    expect(seen).toHaveBeenCalledTimes(1);
    fireEvent.click(handle("Alpha"));
    key("ArrowDown");
    key("Escape");
    expect(seen).toHaveBeenCalledTimes(1);
    key("Escape");
    expect(seen).toHaveBeenCalledTimes(2);
    window.removeEventListener("keydown", seen);
  });

  it("returns the row when a press lands outside it", () => {
    const onMove = vi.fn();
    render(<Harness onMove={onMove} />);
    fireEvent.click(handle("Alpha"));
    key("ArrowDown");
    pointer(document.body, "pointerdown");
    expect(document.querySelector(".k-is-moving")).toBeNull();
    expect(order()[0]).toContain("Alpha");
    expect(onMove).not.toHaveBeenCalled();
  });

  it("tells a screen reader where the row is", () => {
    render(<Harness onMove={() => {}} />);
    const status = screen.getByRole("status");
    fireEvent.click(handle("Alpha"));
    expect(status.textContent).toBe("Alpha, picked up, position 1 of 4");
    key("ArrowDown");
    expect(status.textContent).toBe("Alpha, position 2 of 4");
    key("Enter");
    expect(status.textContent).toBe("Alpha moved to position 2 of 4");
    fireEvent.click(handle("Alpha"));
    key("Escape");
    expect(status.textContent).toBe("Alpha back at position 1 of 4");
  });

  it("starts no move on a disabled list", () => {
    render(<SortableList label="Queue" items={ITEMS} itemLabel={(i) => i.name} onMove={() => {}} disabled
      renderItem={(i, s) => <button type="button" onClick={s.startMove}>{`Menu ${i.name}`}</button>} />);
    fireEvent.click(screen.getByRole("button", { name: "Menu Alpha" }));
    expect(document.querySelector(".k-is-moving")).toBeNull();
    expect(handle("Alpha").disabled).toBe(true);
  });
});
