import { describe, expect, it } from "vitest";
import { contextRows, contextSignal, formatShare, formatTokens, isContextReport, totalWords, usedPercent } from "../src/chat/contextView.js";

const report = {
  lines: [
    { key: "system-prompt", tokens: 1187 },
    { key: "product-instructions", tokens: 1005 },
    { key: "base-tools", tokens: 4367 },
    { key: "product-tools", tokens: 4357 },
    { key: "deferred-tools", tokens: 0, count: 2 },
    { key: "skills", tokens: 377 },
    { key: "memory", tokens: 87 },
    { key: "summary", tokens: 0 },
    { key: "messages", tokens: 28 },
    { key: "replies", tokens: 51 },
    { key: "tool-calls", tokens: 1529 },
    { key: "images", tokens: 0, count: 0 },
  ],
  countAvailable: true, tokens: 12988, windowTokens: 34816, reserveTokens: 5222, freeTokens: 16606, running: false,
};

describe("formatTokens", () => {
  it("reads whole below a thousand and in thousands to one decimal above", () => {
    expect(formatTokens(0)).toBe("0");
    expect(formatTokens(999)).toBe("999");
    expect(formatTokens(4367)).toBe("4.4K");
    expect(formatTokens(12988)).toBe("13.0K");
    expect(formatTokens(34816)).toBe("34.8K");
    expect(formatTokens(1500000)).toBe("1.5M");
  });
  it("treats what is not a count as nothing", () => {
    expect(formatTokens(NaN)).toBe("0");
    expect(formatTokens(-4)).toBe("0");
  });
});

describe("formatShare", () => {
  it("rounds, and says less than one percent for something present", () => {
    expect(formatShare(4367, 34816)).toBe("13%");
    expect(formatShare(28, 34816)).toBe("<1%");
    expect(formatShare(0, 34816)).toBe("0%");
  });
});

describe("the total", () => {
  it("reads the exact count against the window, with no approximation mark", () => {
    expect(totalWords(report)).toBe("13.0K / 34.8K");
    expect(totalWords(report)).not.toContain("≈");
    expect(usedPercent(report)).toBe(37);
  });
  it("names only the window when the model cannot count", () => {
    const none = { lines: [], countAvailable: false, windowTokens: 34816, reserveTokens: 5222, running: false };
    expect(totalWords(none)).toBe("34.8K window");
    expect(usedPercent(none)).toBe(0);
    expect(contextRows(none)).toEqual([]);
  });
});

describe("contextRows", () => {
  const rows = contextRows(report);
  it("hides Summary and Images when empty, and keeps the order", () => {
    expect(rows.map((r) => r.label)).toEqual([
      "System prompt", "Product instructions", "Base tools", "Product tools", "2 deferred tools", "Skills", "Memory",
      "Your messages", "Replies", "Tool calls", "Reply reserve", "Free space",
    ]);
  });
  it("shows the deferred tools by count with an em dash, and no figure of approximation on a row", () => {
    const d = rows.find((r) => r.key === "deferred-tools");
    expect(d.tokens).toBe("—");
    expect(d.pct).toBe("");
    for (const r of rows) expect(r.tokens + r.pct).not.toContain("≈");
  });
  it("leaves deferred tools out at zero and says one in the singular", () => {
    const lines = report.lines.map((l) => (l.key === "deferred-tools" ? { ...l, count: 0 } : l));
    expect(contextRows({ ...report, lines }).some((r) => r.key === "deferred-tools")).toBe(false);
    const one = report.lines.map((l) => (l.key === "deferred-tools" ? { ...l, count: 1 } : l));
    expect(contextRows({ ...report, lines: one }).find((r) => r.key === "deferred-tools").label).toBe("1 deferred tool");
  });
  it("shows Summary, and Images with its count, when present", () => {
    const lines = report.lines.map((l) => (l.key === "summary" ? { ...l, tokens: 900 } : l.key === "images" ? { ...l, tokens: 1200, count: 3 } : l));
    const r = contextRows({ ...report, lines });
    expect(r.find((x) => x.key === "summary").tokens).toBe("900");
    expect(r.find((x) => x.key === "images").note).toBe("(3)");
  });
  it("sizes segments to the window and the line's colour does not depend on its neighbours", () => {
    const base = rows.find((r) => r.key === "base-tools");
    expect(base.width).toBeCloseTo((4367 / 34816) * 100, 5);
    const without = contextRows({ ...report, lines: report.lines.filter((l) => l.key !== "system-prompt") });
    expect(without.find((r) => r.key === "base-tools").swatch).toBe(base.swatch);
    const sum = rows.reduce((a, r) => a + r.width, 0);
    expect(sum).toBeLessThanOrEqual(100.0001);
  });
  it("leaves the reserve out when it is zero", () => {
    expect(contextRows({ ...report, reserveTokens: 0 }).some((r) => r.key === "reserve")).toBe(false);
  });
});

describe("isContextReport", () => {
  it("accepts the route's body and refuses anything else", () => {
    expect(isContextReport(report)).toBe(true);
    expect(isContextReport({ lines: [] })).toBe(false);
    expect(isContextReport(null)).toBe(false);
    expect(isContextReport({ ...report, countAvailable: undefined })).toBe(false);
    expect(isContextReport({ ...report, tokens: undefined })).toBe(false);
  });
  it("accepts an unavailable count, which carries no tokens or free space", () => {
    expect(isContextReport({ lines: [], countAvailable: false, windowTokens: 34816, reserveTokens: 5222 })).toBe(true);
  });
});

describe("contextSignal", () => {
  it("changes when a tool settles, a message arrives or the turn starts, and not otherwise", () => {
    const a = [{ role: "assistant", tools: [{ state: "pending" }] }];
    const b = [{ role: "assistant", tools: [{ state: "done" }] }];
    expect(contextSignal(a, true)).not.toBe(contextSignal(b, true));
    expect(contextSignal(b, true)).not.toBe(contextSignal(b, false));
    expect(contextSignal(b, false)).not.toBe(contextSignal([...b, { role: "user" }], false));
    expect(contextSignal(b, true)).toBe(contextSignal([{ ...b[0], content: "more text" }], true));
  });
});
