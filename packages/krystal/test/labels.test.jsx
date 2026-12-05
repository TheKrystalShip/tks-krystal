import React from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Button, List, ListRow, Meter, Pill, SelectionToolbar } from "@thekrystalship/krystal";

describe("Pill", () => {
  it("draws a spinner in the icon's place while busy", () => {
    const { container } = render(<Pill busy icon="lock">Reading</Pill>);
    expect(container.querySelector(".k-pill__spinner")).not.toBeNull();
    expect(container.querySelector(".k-pill__icon")).toBeNull();
    expect(screen.getByText("Reading")).toBeTruthy();
  });
});

describe("Meter legend", () => {
  it("lists each segment with its label and figure, or its share", () => {
    render(
      <Meter label="Card" legend max={100} segments={[
        { value: 60, tone: "neutral", label: "Language model", figure: "60 MiB" },
        { value: 25, tone: "accent", label: "Embedding model" },
      ]} />,
    );
    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(within(items[0]).getByText("Language model")).toBeTruthy();
    expect(within(items[0]).getByText("60 MiB")).toBeTruthy();
    expect(within(items[1]).getByText("25%")).toBeTruthy();
  });

  it("draws no legend without segments", () => {
    render(<Meter value={40} label="Plain" legend />);
    expect(screen.queryByRole("list")).toBeNull();
  });
});

describe("List with a title", () => {
  it("names the list by its heading, with the note beside it", () => {
    render(
      <List title="For now" note="read every turn">
        <ListRow title="Away until Sunday" />
      </List>,
    );
    const heading = screen.getByRole("heading", { level: 3 });
    expect(heading.textContent).toContain("For now");
    expect(heading.textContent).toContain("read every turn");
    expect(screen.getByRole("list", { name: "For now" })).toBeTruthy();
  });

  it("draws nothing, heading included, when it has no rows", () => {
    const { container } = render(<List title="Notes">{[]}</List>);
    expect(container.innerHTML).toBe("");
  });
});

describe("SelectionToolbar", () => {
  let rect, rects;
  beforeEach(() => {
    // jsdom lays nothing out, so a range has no box of its own.
    rect = Range.prototype.getBoundingClientRect;
    rects = Range.prototype.getClientRects;
    Range.prototype.getBoundingClientRect = () => /** @type {DOMRect} */ ({ x: 0, y: 0, top: 0, left: 0, right: 10, bottom: 10, width: 10, height: 10, toJSON() {} });
    Range.prototype.getClientRects = () => /** @type {any} */ ([]);
  });
  afterEach(() => {
    Range.prototype.getBoundingClientRect = rect;
    Range.prototype.getClientRects = rects;
    document.getSelection()?.removeAllRanges();
  });

  function Harness({ onKeep }) {
    const ref = React.useRef(null);
    return (
      <>
        <p ref={ref}>Dune Part Three, row H seat 12.</p>
        <p data-testid="outside">Somewhere else.</p>
        <SelectionToolbar within={ref} label="Selected text">
          {(sel) => <Button size="sm" onClick={() => onKeep(sel.text)}>Remember</Button>}
        </SelectionToolbar>
      </>
    );
  }

  function select(node, start, end) {
    const range = document.createRange();
    range.setStart(node.firstChild, start);
    range.setEnd(node.firstChild, end);
    const sel = document.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    act(() => { document.dispatchEvent(new Event("selectionchange")); });
  }

  it("shows the commands for a selection inside its element, and they act on the words selected", async () => {
    const kept = [];
    render(<Harness onKeep={(t) => kept.push(t)} />);
    expect(screen.queryByRole("toolbar")).toBeNull();
    select(screen.getByText(/Dune/), 0, 15);
    const bar = await screen.findByRole("toolbar", { name: "Selected text" });
    await userEvent.setup().click(within(bar).getByRole("button", { name: "Remember" }));
    expect(kept).toEqual(["Dune Part Three"]);
  });

  it("shows nothing for a selection outside its element, and hides on Escape", async () => {
    render(<Harness onKeep={() => {}} />);
    select(screen.getByTestId("outside"), 0, 9);
    expect(screen.queryByRole("toolbar")).toBeNull();
    select(screen.getByText(/Dune/), 0, 4);
    await screen.findByRole("toolbar");
    act(() => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
    act(() => { document.dispatchEvent(new Event("selectionchange")); });
    expect(screen.queryByRole("toolbar")).toBeNull();
  });
});
