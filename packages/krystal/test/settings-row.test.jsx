import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SettingsRow } from "../src/index.js";

afterEach(cleanup);

it("shows the rows under a row while it is open, and tells when its arrow is pressed", () => {
  const told = vi.fn();
  const row = (open) => <SettingsRow title="Claude" mark={<svg data-testid="mark" />} open={open} onOpenChange={told} rows={<SettingsRow icon="box" title="Model" />} />;
  const { rerender } = render(row(false));
  screen.getByTestId("mark");
  expect(screen.queryByText("Model")).toBeNull();
  const arrow = screen.getByRole("button", { name: "Claude" });
  expect(arrow.getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(arrow);
  expect(told).toHaveBeenCalledWith(true);

  rerender(row(true));
  screen.getByText("Model");
  expect(document.getElementById(screen.getByRole("button", { name: "Claude" }).getAttribute("aria-controls")).textContent).toBe("Model");
});

it("has no arrow without rows", () => {
  render(<><SettingsRow icon="box" title="One" /><SettingsRow icon="box" title="Two" rows={null} /></>);
  expect(screen.queryByRole("button")).toBeNull();
});
