import { describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Drawer, DockHandle, Menu, MenuItem, Popover, useDrawerOpen } from "@thekrystalship/krystal";

describe("Drawer", () => {
  it("draws a menu's sheet at a finger's size, and any other sheet as it is", () => {
    const { rerender } = render(<Drawer role="menu" label="Arrival" onClose={() => {}}><MenuItem>Like</MenuItem></Drawer>);
    expect(screen.getByRole("menu", { name: "Arrival" }).className).toContain("k-drawer--menu");
    rerender(<Drawer title="Settings" onClose={() => {}}>Body</Drawer>);
    expect(screen.getByRole("dialog", { name: "Settings" }).className).not.toContain("k-drawer--menu");
  });

  it("says whether any drawer is open, for a card that gives way to it", () => {
    function Beneath() {
      return <span data-testid="beneath">{String(useDrawerOpen())}</span>;
    }
    const { rerender } = render(<Beneath />);
    expect(screen.getByTestId("beneath").textContent).toBe("false");
    rerender(<><Beneath /><Drawer title="Settings" onClose={() => {}}>Body</Drawer></>);
    expect(screen.getByTestId("beneath").textContent).toBe("true");
    rerender(<Beneath />);
    expect(screen.getByTestId("beneath").textContent).toBe("false");
  });
});

describe("Drawer palette", () => {
  it("carries no palette of its own, so it reads the page's", () => {
    document.documentElement.setAttribute("data-theme", "light");
    render(<Drawer title="Queue" onClose={() => {}}>Body</Drawer>);
    const sheet = screen.getByRole("dialog", { name: "Queue" });
    expect(sheet.hasAttribute("data-theme")).toBe(false);
    expect(sheet.closest("[data-theme]")).toBe(document.documentElement);
    document.documentElement.removeAttribute("data-theme");
  });

  it("drops a data-theme passed among the extra attributes", () => {
    render(<Drawer title="Queue" onClose={() => {}} {...{ "data-theme": "dark" }}>Body</Drawer>);
    expect(screen.getByRole("dialog", { name: "Queue" }).hasAttribute("data-theme")).toBe(false);
  });

  it("drops it on the dock handle, a menu and a popover too", async () => {
    render(<>
      <DockHandle label="Grip" {...{ "data-theme": "dark" }} />
      <Menu label="Actions" trigger={<button>Open</button>} {...{ "data-theme": "dark" }}><MenuItem>One</MenuItem></Menu>
    </>);
    screen.getByRole("button", { name: "Open" }).focus();
    await userEvent.keyboard("{ArrowDown}");
    await screen.findByRole("menu");
    expect(screen.getByRole("button", { name: "Grip" }).hasAttribute("data-theme")).toBe(false);
    expect(screen.getByRole("menu").hasAttribute("data-theme")).toBe(false);
    cleanup();
    render(<Popover defaultOpen label="Info" trigger={<button>Info</button>} {...{ "data-theme": "dark" }}>Text</Popover>);
    expect((await screen.findByRole("dialog", { name: "Info" })).hasAttribute("data-theme")).toBe(false);
  });
});
