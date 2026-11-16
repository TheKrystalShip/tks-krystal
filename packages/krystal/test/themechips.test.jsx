import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { ThemeChips } from "@thekrystalship/krystal";

describe("ThemeChips", () => {
  it("paints its four chips in the palette it names, hidden from a screen reader", () => {
    const { container } = render(<ThemeChips of="nord" className="row-chips" />);
    const chips = container.firstElementChild;
    expect(chips.getAttribute("data-theme")).toBe("nord");
    expect(chips.getAttribute("aria-hidden")).toBe("true");
    expect(chips.className).toBe("k-theme-chips row-chips");
    expect(chips.querySelectorAll(".k-theme-chips__chip")).toHaveLength(4);
  });
});
