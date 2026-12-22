import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Bands, Pips, Stepper, TurnOrder } from "@thekrystalship/krystal";

describe("Pips", () => {
  it("is one image reading the label and n of max", () => {
    const { container } = render(<Pips value={2} max={3} label="Hit Dice" />);
    expect(screen.getByRole("img", { name: "Hit Dice: 2 of 3" })).toBeTruthy();
    expect(container.querySelectorAll(".k-pips__pip").length).toBe(3);
    expect(container.querySelectorAll(".k-pips__pip.k-is-lit").length).toBe(2);
  });

  it("reads without a label, in the caller's word, and holds the count inside the pips", () => {
    render(<Pips value={9} max={3} labels={{ of: "sur" }} />);
    expect(screen.getByRole("img", { name: "3 sur 3" })).toBeTruthy();
  });

  it("takes the tone, size and spent as classes", () => {
    const { container } = render(<Pips value={1} max={2} tone="danger" size="lg" spent label="x" />);
    const root = container.firstElementChild;
    expect(root.classList.contains("k-pips--danger")).toBe(true);
    expect(root.classList.contains("k-pips--lg")).toBe(true);
    expect(root.classList.contains("k-pips--spent")).toBe(true);
  });
});

function Held({ initial = 5, onChange, ...props }) {
  const [v, setV] = React.useState(initial);
  return <Stepper label="Damage" value={v} onChange={(n) => { onChange?.(n); setV(n); }} {...props} />;
}
describe("Stepper", () => {
  it("steps by one and by the quick amounts, and reports the new number", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Held onChange={onChange} quick={[1, 5, -3]} />);
    await user.click(screen.getByRole("button", { name: "Damage: more" }));
    expect(onChange).toHaveBeenLastCalledWith(6);
    await user.click(screen.getByRole("button", { name: "+5" }));
    expect(onChange).toHaveBeenLastCalledWith(11);
    await user.click(screen.getByRole("button", { name: "−3" }));
    expect(onChange).toHaveBeenLastCalledWith(8);
    await user.click(screen.getByRole("button", { name: "Damage: less" }));
    expect(onChange).toHaveBeenLastCalledWith(7);
  });

  it("stands unavailable at its bounds and clamps a quick amount to them", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Held initial={8} min={0} max={10} quick={[5]} onChange={onChange} />);
    await user.click(screen.getByRole("button", { name: "+5" }));
    expect(onChange).toHaveBeenLastCalledWith(10);
    expect(screen.getByRole("button", { name: "Damage: more" }).disabled).toBe(true);
    expect(screen.getByRole("button", { name: "+5" }).disabled).toBe(true);
    expect(screen.getByRole("button", { name: "Damage: less" }).disabled).toBe(false);
  });

  it("types a number, tolerating an empty field, and settles it on blur", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Held typed initial={7} min={0} max={20} onChange={onChange} />);
    const field = screen.getByRole("textbox", { name: "Damage" });
    await user.clear(field);
    expect(field.value).toBe("");
    expect(onChange).not.toHaveBeenCalled();
    await user.type(field, "12");
    expect(onChange).toHaveBeenLastCalledWith(12);
    await user.clear(field);
    await user.tab();
    expect(field.value).toBe("12");
    await user.clear(field);
    await user.type(field, "99");
    expect(field.getAttribute("aria-invalid")).toBe("true");
    expect(onChange).toHaveBeenLastCalledWith(9);
    await user.tab();
    expect(onChange).toHaveBeenLastCalledWith(20);
    expect(field.value).toBe("20");
  });

  it("refuses letters, steps with the arrow keys and holds a number under the minimum until it is settled", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Held typed initial={10} min={5} onChange={onChange} />);
    const field = screen.getByRole("textbox", { name: "Damage" });
    await user.clear(field);
    await user.type(field, "a1");
    expect(field.value).toBe("1");
    expect(onChange).not.toHaveBeenCalled();
    await user.type(field, "{Enter}");
    expect(onChange).toHaveBeenLastCalledWith(5);
    await user.keyboard("{ArrowUp}");
    expect(onChange).toHaveBeenLastCalledWith(6);
  });

  it("blocks every control when disabled, and takes the caller's words", () => {
    render(<Stepper label="Joueurs" value={3} quick={[1]} typed disabled labels={{ less: "moins", more: "plus" }} />);
    expect(screen.getByRole("button", { name: "Joueurs: moins" }).disabled).toBe(true);
    expect(screen.getByRole("button", { name: "Joueurs: plus" }).disabled).toBe(true);
    expect(screen.getByRole("button", { name: "+1" }).disabled).toBe(true);
    expect(screen.getByRole("textbox", { name: "Joueurs" }).disabled).toBe(true);
    expect(screen.getByRole("group", { name: "Joueurs" })).toBeTruthy();
  });
});

const ORDER = [
  { id: "a", figure: 18, name: "Wren" },
  { id: "g", figure: 14, name: "Rats", count: 2, sub: "gauge", subOpens: "set how many stand", members: [{ id: "g1", name: "Rat" }, { id: "g2", name: "Rat" }] },
  { id: "o", figure: 12, name: "Out", out: true },
  { id: "n", figure: null, name: "Mira", panel: <button type="button">Quick</button> },
];

describe("TurnOrder", () => {
  it("marks the current entry by id and names the one after, skipping an entry that is out", () => {
    render(<TurnOrder round={2} current="g" entries={ORDER} />);
    const items = screen.getAllByRole("listitem").filter((li) => li.classList.contains("k-turn-order__entry"));
    expect(items.map((li) => li.getAttribute("aria-current"))).toEqual([null, "true", null, null]);
    expect(within(items[1]).getByText("Now")).toBeTruthy();
    expect(within(items[3]).getByText("Next")).toBeTruthy();
    expect(within(items[2]).queryByText("Next")).toBeNull();
    expect(screen.getByText("Round 2")).toBeTruthy();
  });

  it("wraps Next round to the first entry still in play", () => {
    render(<TurnOrder current="n" entries={ORDER} />);
    expect(within(screen.getByText("Wren").closest("li")).getByText("Next")).toBeTruthy();
  });

  it("opens an entry and a group's member by id, a member with its group's", async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    render(<TurnOrder current="a" entries={ORDER} onOpen={onOpen} />);
    await user.click(screen.getByRole("button", { name: /Wren/ }));
    expect(onOpen).toHaveBeenLastCalledWith("a");
    const members = screen.getAllByRole("button", { name: "Rat" });
    await user.click(members[1]);
    expect(onOpen).toHaveBeenLastCalledWith("g2", "g");
  });

  it("makes the sub a button of its own, named from subOpens, only with a handler", async () => {
    const user = userEvent.setup();
    const onOpenSub = vi.fn();
    const { rerender } = render(<TurnOrder current="a" entries={ORDER} onOpenSub={onOpenSub} />);
    await user.click(screen.getByRole("button", { name: "Rats: set how many stand" }));
    expect(onOpenSub).toHaveBeenCalledWith("g");
    rerender(<TurnOrder current="a" entries={ORDER} />);
    expect(screen.queryByRole("button", { name: "Rats: set how many stand" })).toBeNull();
    expect(screen.getByText("gauge")).toBeTruthy();
  });

  it("shows a panel under its entry, and says Not rolled for a null figure", () => {
    render(<TurnOrder current="a" entries={ORDER} labels={{ unrolled: "Pas lancé" }} />);
    expect(within(screen.getByText("Mira").closest("li")).getByRole("button", { name: "Quick" })).toBeTruthy();
    expect(screen.getByText("Pas lancé")).toBeTruthy();
  });

  it("draws the strip with the current entry first, and its chips open by id", async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    render(<TurnOrder variant="strip" round={3} current="g" entries={ORDER} onOpen={onOpen} />);
    const chips = screen.getAllByRole("listitem");
    expect(chips.map((c) => c.textContent)).toEqual(["14Rats", "12Out", "–Not rolledMira", "18Wren"]);
    expect(chips[0].getAttribute("aria-current")).toBe("true");
    await user.click(within(chips[3]).getByRole("button"));
    expect(onOpen).toHaveBeenCalledWith("a");
  });
});

const BANDS = [
  { id: "e", name: "Engaged", span: "5 ft", items: [{ id: "w", name: "Wren" }] },
  { name: "Far", span: "120 ft", items: [{ id: "r", name: "Rat", stated: "70 ft", chips: <span>Move</span> }, { id: "x", name: "Rat", dim: true }] },
];

describe("Bands", () => {
  it("draws each band as a named region with its items, their stated figure, dim and chips", () => {
    const { container } = render(<Bands subject="From the group" bands={BANDS} />);
    expect(screen.getByText("From the group")).toBeTruthy();
    const far = screen.getByRole("region", { name: "Far" });
    expect(within(far).getByText("70 ft")).toBeTruthy();
    expect(within(far).getByText("Move")).toBeTruthy();
    expect(container.querySelectorAll(".k-bands__item.k-is-dim").length).toBe(1);
    expect(screen.queryAllByRole("button").length).toBe(0);
  });

  it("opens an item by id, with its band's key, even when names repeat", async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    render(<Bands bands={BANDS} onOpen={onOpen} />);
    await user.click(screen.getAllByRole("button", { name: /Rat/ })[1]);
    expect(onOpen).toHaveBeenCalledWith("x", "Far");
    await user.click(screen.getByRole("button", { name: "Wren" }));
    expect(onOpen).toHaveBeenLastCalledWith("w", "e");
  });
});
