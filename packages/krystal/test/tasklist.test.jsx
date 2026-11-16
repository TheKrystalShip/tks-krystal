import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { SegmentBar, TaskList } from "@thekrystalship/krystal";

const items = [
  { label: "Read the console", status: "done" },
  { label: "Check the config", status: "active" },
  { label: "Restart it", status: "pending" },
  { label: "Clear the cache", status: "skipped" },
];

describe("TaskList", () => {
  it("draws one row per item in order, each ahead of its words with its standing as text", () => {
    render(<TaskList aria-label="Plan" items={items} />);
    const rows = within(screen.getByRole("list", { name: "Plan" })).getAllByRole("listitem");
    expect(rows.map((r) => r.textContent)).toEqual([
      "Done: Read the console", "In progress: Check the config", "Pending: Restart it", "Skipped: Clear the cache",
    ]);
  });

  it("marks each standing on the row, a spinner only on the active one", () => {
    const { container } = render(<TaskList items={items} />);
    const rows = [...container.querySelectorAll(".k-tasklist__item")];
    expect(rows.map((r) => r.className.match(/k-tasklist__item--(\w+)/)[1])).toEqual(["done", "active", "pending", "skipped"]);
    expect(rows.map((r) => !!r.querySelector(".k-spinner"))).toEqual([false, true, false, false]);
    expect(rows.map((r) => !!r.querySelector("svg"))).toEqual([true, false, false, true]);
  });

  it("speaks the words it is given for a standing, and reads an unknown status as pending", () => {
    render(<TaskList labels={{ done: "Completed", skipped: "Cancelled" }}
      items={[...items, { label: "Odd", status: "later" }]} />);
    expect(screen.getByText("Completed:")).toBeTruthy();
    expect(screen.getByText("Cancelled:")).toBeTruthy();
    expect(screen.getByText("Odd").parentElement.textContent).toBe("Pending: Odd");
  });

  it("takes the compact size", () => {
    const { container } = render(<TaskList size="sm" items={items} />);
    expect(container.firstChild.classList.contains("k-tasklist--sm")).toBe(true);
  });
});

describe("SegmentBar", () => {
  it("is a progressbar of the segments lit in success out of all of them", () => {
    render(<SegmentBar label="Plan" segments={[{ tone: "success" }, { tone: "accent" }, {}]} />);
    const bar = screen.getByRole("progressbar", { name: "Plan" });
    expect(bar.getAttribute("aria-valuenow")).toBe("1");
    expect(bar.getAttribute("aria-valuemax")).toBe("3");
    expect([...bar.children].map((s) => s.className)).toEqual([
      "k-segbar__seg k-segbar__seg--success", "k-segbar__seg k-segbar__seg--accent", "k-segbar__seg k-segbar__seg--empty",
    ]);
  });

  it("speaks the value it is given", () => {
    render(<SegmentBar label="Plan" valueText="1 of 3 done" segments={[{ tone: "success" }, {}, {}]} />);
    expect(screen.getByRole("progressbar").getAttribute("aria-valuetext")).toBe("1 of 3 done");
  });
});
