import { describe, expect, it } from "vitest";
import { groupMemories, memoryKeyFrom, memoryMatches, memoryOrigin, memoryTags, memoryTitle, memoryWho } from "../src/chat/memories.js";

const ticket = {
  key: "t", summary: "Cinema ticket: Dune Part Three, Mon 14 Dec, 20:30", source: "person", always: false,
  files: [{ id: "a", kind: "image", name: "a.png", mimeType: "image/png", size: 1 }], writtenAt: "2026-12-05T18:00:00",
};

describe("memoryTitle", () => {
  it("cuts a summary at its first break and names the other kinds", () => {
    expect(memoryTitle(ticket)).toBe("Cinema ticket");
    expect(memoryTitle(null)).toBe("New memory");
    expect(memoryTitle({ key: "k", summary: "Ketchup is a test server", source: "conversation" })).toBe("Note");
    expect(memoryTitle({ key: "k", summary: "A very long line without any break at all in it", source: "person" }).length).toBeLessThanOrEqual(33);
  });
});

describe("memoryKeyFrom", () => {
  it("lowercases, hyphenates, caps and numbers", () => {
    expect(memoryKeyFrom("Albéniz: you go at weekends!")).toBe("albeniz-you-go-at-weekends");
    expect(memoryKeyFrom("x".repeat(80)).length).toBe(40);
    expect(memoryKeyFrom("Diet", ["diet", "diet-2"])).toBe("diet-3");
  });
});

describe("groups, tags and words", () => {
  it("groups by how the entry is read, sinks ended ones and drops private ones", () => {
    const list = [
      { key: "a", summary: "a", until: "2026-01-01", expired: true, always: true },
      { key: "b", summary: "b", until: "2999-01-01", always: true },
      { key: "c", summary: "c" },
      { key: "d", summary: "d", private: true },
      ticket,
    ];
    const g = groupMemories(list);
    expect(g.now.map((m) => m.key)).toEqual(["b", "a"]);
    expect(g.notes.map((m) => m.key)).toEqual(["c"]);
    expect(g.shared.map((m) => m.key)).toEqual(["t"]);
  });

  it("tags only what changes things", () => {
    expect(memoryTags({ key: "x", summary: "x" })).toEqual([]);
    expect(memoryTags({ ...ticket, proposedDay: "2026-12-14", read: false }, false).map((t) => t.id)).toEqual(["proposed", "unread"]);
    expect(memoryTags({ ...ticket, read: false }, true).map((t) => t.id)).toEqual(["reading"]);
    expect(memoryTags({ key: "x", summary: "x", until: "2026-11-23", expired: true })[0].text).toMatch(/^Ended /);
  });

  it("says who put an entry there", () => {
    expect(memoryWho(ticket)).toMatch(/^Picture you shared/);
    expect(memoryWho({ key: "x", summary: "x", source: "person" })).toMatch(/^You wrote this/);
    expect(memoryWho({ key: "x", summary: "x", source: "conversation", from: { kind: "result", title: "Watchlist", at: "2026-12-02T10:00:00" } }))
      .toMatch(/^Saved by the assistant from the result of Watchlist, /);
    expect(memoryOrigin({ key: "x", summary: "x", source: "person" }).before).toBe("You wrote this.");
  });

  it("searches the summary and what was read", () => {
    expect(memoryMatches({ summary: "Cinema ticket", body: "FILA H · BUTACA 12" }, "butaca ticket")).toBe(true);
    expect(memoryMatches({ summary: "Cinema ticket", body: "" }, "weekend")).toBe(false);
  });
});
