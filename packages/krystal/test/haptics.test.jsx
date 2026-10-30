import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  AppearancePage, Checkbox, ConfirmDialog, Drawer, HAPTIC, OptionList, RadioGroup, SubTabs, Tab, TabList, TabPanel, Tabs, Toggle, hapticsStore, toast,
} from "@thekrystalship/krystal";
import { pointer } from "./pointer.js";

let vibrate;
beforeEach(() => {
  vibrate = vi.fn();
  navigator.vibrate = vibrate;
  hapticsStore.set(true);
});
afterEach(() => {
  cleanup();
  delete navigator.vibrate;
  localStorage.clear();
});

describe("haptics", () => {
  it("ticks when a switch flips and when a box is ticked", () => {
    render(<><Toggle label="Sync" on={false} onChange={() => {}} /><Checkbox checked={false} onChange={() => {}}>Remember</Checkbox></>);
    fireEvent.click(screen.getByRole("switch", { name: "Sync" }));
    fireEvent.click(screen.getByRole("checkbox"));
    expect(vibrate.mock.calls).toEqual([[HAPTIC.TICK], [HAPTIC.TICK]]);
  });

  it("keeps still for a disabled switch", () => {
    render(<Toggle label="Sync" on={false} disabled onChange={() => {}} />);
    fireEvent.click(screen.getByRole("switch", { name: "Sync" }));
    expect(vibrate).not.toHaveBeenCalled();
  });

  it("ticks when a choice changes, and only then", () => {
    const options = [{ value: "a", label: "A" }, { value: "b", label: "B" }];
    render(<><OptionList variant="segmented" label="Pick" value="a" options={options} onChange={() => {}} />
      <RadioGroup label="Radio" value="a" options={options} onChange={() => {}} /></>);
    fireEvent.click(screen.getAllByRole("radio", { name: "B" })[0]);
    fireEvent.click(screen.getAllByRole("radio", { name: "B" })[1]);
    expect(vibrate).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getAllByRole("radio", { name: "A" })[1]);
    expect(vibrate).toHaveBeenCalledTimes(2);
  });

  it("ticks when another tab is chosen, not when the chosen one is pressed again", () => {
    render(
      <Tabs defaultValue="one">
        <TabList><Tab value="one">One</Tab><Tab value="two">Two</Tab></TabList>
        <TabPanel value="one">1</TabPanel><TabPanel value="two">2</TabPanel>
      </Tabs>,
    );
    fireEvent.click(screen.getByRole("tab", { name: "One" }));
    expect(vibrate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("tab", { name: "Two" }));
    expect(vibrate).toHaveBeenCalledTimes(1);
  });

  it("ticks when another sub-tab is pressed", () => {
    render(<SubTabs active="a" onChange={() => {}} tabs={[{ id: "a", label: "Alpha", icon: "house" }, { id: "b", label: "Beta", icon: "house" }]} />);
    fireEvent.click(screen.getByRole("button", { name: "Alpha" }));
    expect(vibrate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Beta" }));
    expect(vibrate).toHaveBeenCalledTimes(1);
  });

  it("ticks as a sheet pull reaches the distance that dismisses it, and again as it comes back", () => {
    render(<Drawer open side="bottom" title="Sheet" onClose={() => {}}>body</Drawer>);
    const top = document.querySelector(".k-drawer__top");
    pointer(top, "pointerdown", { y: 100, t: 1000 });
    pointer(top, "pointermove", { y: 130, t: 1100 });
    expect(vibrate).not.toHaveBeenCalled();
    pointer(top, "pointermove", { y: 300, t: 1200 });
    expect(vibrate).toHaveBeenCalledTimes(1);
    pointer(top, "pointermove", { y: 320, t: 1300 });
    expect(vibrate).toHaveBeenCalledTimes(1);
    pointer(top, "pointermove", { y: 110, t: 1400 });
    expect(vibrate).toHaveBeenCalledTimes(2);
  });

  it("keeps every surface still once the person has turned haptics off, and remembers it", () => {
    hapticsStore.set(false);
    render(<Toggle label="Sync" on={false} onChange={() => {}} />);
    fireEvent.click(screen.getByRole("switch", { name: "Sync" }));
    expect(vibrate).not.toHaveBeenCalled();
    expect(localStorage.getItem("krystal:haptics")).toBe("0");
  });

  it("offers the switch on Settings, Appearance only where the device can vibrate", () => {
    render(<AppearancePage />);
    expect(screen.queryByRole("switch", { name: "Haptic feedback" })).toBeNull();
    cleanup();
    const coarse = vi.spyOn(window, "matchMedia").mockImplementation((query) => ({ matches: query === "(pointer: coarse)", media: query, addEventListener() {}, removeEventListener() {} }));
    render(<AppearancePage />);
    const toggle = screen.getByRole("switch", { name: "Haptic feedback" });
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    expect(hapticsStore.getState().on).toBe(false);
    coarse.mockRestore();
  });

  it("runs the motor once for a success, as a double pulse for an error, and not for an info", () => {
    toast.success("Saved");
    expect(vibrate.mock.calls).toEqual([[HAPTIC.SUCCESS]]);
    toast.error("Could not save");
    expect(vibrate.mock.calls[1]).toEqual([[15, 40, 15]]);
    toast.info("Heads up");
    expect(vibrate).toHaveBeenCalledTimes(2);
  });

  it("buzzes firmly when a danger confirm is pressed, and not for a neutral one", () => {
    const { rerender } = render(<ConfirmDialog title="Delete" tone="danger" confirm="Delete it" onConfirm={() => {}} onClose={() => {}}>Sure?</ConfirmDialog>);
    fireEvent.click(screen.getByRole("button", { name: "Delete it" }));
    expect(vibrate.mock.calls).toEqual([[HAPTIC.HEAVY]]);
    rerender(<ConfirmDialog title="Stop" confirm="Stop it" onConfirm={() => {}} onClose={() => {}}>Sure?</ConfirmDialog>);
    fireEvent.click(screen.getByRole("button", { name: "Stop it" }));
    expect(vibrate).toHaveBeenCalledTimes(1);
  });
});

describe("haptics in the TKS shell", () => {
  afterEach(() => { delete window.TksShell; });

  it("hands the motor to the shell, a pattern as run and pause lengths, and leaves the browser's out of it", () => {
    const shell = { vibrate: vi.fn() };
    window.TksShell = shell;
    vibrate = vi.fn();
    navigator.vibrate = vibrate;
    render(<Toggle label="Sync" on={false} onChange={() => {}} />);
    fireEvent.click(screen.getByRole("switch", { name: "Sync" }));
    toast.error("Could not save");
    expect(shell.vibrate.mock.calls).toEqual([["10"], ["15,40,15"]]);
    expect(vibrate).not.toHaveBeenCalled();
  });

  it("uses the browser's when the shell is older and has no motor, and keeps still when haptics are off", () => {
    window.TksShell = {};
    render(<Toggle label="Sync" on={false} onChange={() => {}} />);
    fireEvent.click(screen.getByRole("switch", { name: "Sync" }));
    expect(vibrate).toHaveBeenCalledTimes(1);
    const shell = { vibrate: vi.fn() };
    window.TksShell = shell;
    hapticsStore.set(false);
    fireEvent.click(screen.getByRole("switch", { name: "Sync" }));
    expect(shell.vibrate).not.toHaveBeenCalled();
  });
});
