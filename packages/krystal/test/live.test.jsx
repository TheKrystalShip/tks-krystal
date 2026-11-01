import { describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Live, NavItem } from "@thekrystalship/krystal";

describe("Live", () => {
  it("draws its content as it is while on", () => {
    render(<Live on><button type="button">Add to plan</button></Live>);
    const region = screen.getByRole("button", { name: "Add to plan" }).parentElement;
    expect(region.className).toBe("k-live");
    expect(region.hasAttribute("inert")).toBe(false);
    expect(screen.queryByText("Offline")).toBeNull();
  });

  it("powers the region off: inert, marked disabled, and named for a screen reader", () => {
    render(<Live on={false} label="No connection"><button type="button">Add to plan</button></Live>);
    const region = screen.getByText("No connection").parentElement;
    expect(region.classList.contains("k-is-off")).toBe(true);
    expect(region.hasAttribute("inert")).toBe(true);
    expect(region.getAttribute("aria-disabled")).toBe("true");
    expect(region.querySelector("button")).not.toBeNull();
  });

  it("flickers back to life once when it comes back on, and holds", () => {
    vi.useFakeTimers();
    try {
      const { container, rerender } = render(<Live on={false}>content</Live>);
      const region = () => container.firstElementChild;
      expect(region().classList.contains("k-is-powering-on")).toBe(false);
      rerender(<Live on>content</Live>);
      expect(region().classList.contains("k-is-powering-on")).toBe(true);
      act(() => { vi.advanceTimersByTime(1500); });
      expect(region().classList.contains("k-is-powering-on")).toBe(false);
      expect(region().className).toBe("k-live");
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not flicker on its first draw while on", () => {
    const { container } = render(<Live on>content</Live>);
    expect(container.firstElementChild.classList.contains("k-is-powering-on")).toBe(false);
  });
});

describe("NavItem disabled", () => {
  it("is powered off, cannot be pressed or focused, and is never lit as the current page", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(<NavItem icon="compass" label="Discover" active disabled onClick={onClick} />);
    const item = screen.getByRole("link", { name: "Discover" });
    expect(item.classList.contains("k-is-off")).toBe(true);
    expect(item.classList.contains("k-nav-item--active")).toBe(false);
    expect(item.getAttribute("aria-disabled")).toBe("true");
    expect(item.getAttribute("aria-current")).toBeNull();
    expect(item.tabIndex).toBe(-1);
    await user.click(item);
    item.focus();
    await user.keyboard("{Enter}");
    expect(onClick).not.toHaveBeenCalled();
  });
});
