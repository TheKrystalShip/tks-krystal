import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ConversationStatus } from "../src/chat/ChatHistory.jsx";
import { ChatSubagentCard, ChatSubagentSource } from "../src/chat/ChatSubagents.jsx";
import { ChatThread } from "../src/chat/ChatThread.jsx";
import { ChatWakeSource } from "../src/chat/ChatWakeSource.jsx";
import { holdsAfter } from "../src/chat/changes.js";
import { scaffoldHistory } from "../src/chat/conversation.js";
import { markdownWords } from "../src/chat/markdown.jsx";
import { silentRuns } from "../src/chat/silent.js";
import { heldText, reportWaitsFor, sourceText, stoppedItself, subagentNotes, subagentState, subagentStatus } from "../src/chat/subagents.js";
import { reportsOf, sourceWords, wakeWords } from "../src/chat/wakes.js";

afterEach(() => { cleanup(); });

const AT = Date.parse("2026-12-01T20:24:00Z");
const BACKUPS = { id: "s1", title: "Backups", state: "reported", text: "valheim has **no backup** in 9 days.\n\n- terraria: last night\n- Sunday Factory: last night" };
const UPDATES = { id: "s2", title: "Updates", state: "failed", reason: "Could not reach the update server" };
const LOGS = { id: "s3", title: "Ketchup logs", state: "partial", limit: "steps", steps: 20, text: "It crashed at 8:02 PM. I read the last two of its five logs.", told: ["skip the old ones"] };
const reports = (...list) => ({ kind: "subagent-report", id: "", title: list.map((r) => r.title).join(", "), reports: list });
const shell = (...list) => ({ kind: "shell", id: "", title: list.map((r) => r.title).join(", "), reports: list });
const ENVELOPE = "<background-result kind=\"subagent\" state=\"partial\">for the assistant</background-result>";
const draw = (source, text = ENVELOPE) => render(<ChatWakeSource source={source} text={text} at={AT} />);
const source = () => document.querySelector(".k-chat-source");
// The harness's own words for how a run ended, which no person reads.
const INTERNAL = /partial|capHit|cap-hit|loop-guard|background-result/i;

describe("several reports that started one turn", () => {
  it("stand under one head, oldest first, a button each, with how it ended and what it says on one line", () => {
    draw(reports(BACKUPS, LOGS, UPDATES));
    expect(screen.getByText(/^3 reports · /)).toBeTruthy();
    const rows = screen.getAllByRole("button");
    expect(rows.map((r) => r.getAttribute("aria-expanded"))).toEqual(["false", "false", "false"]);
    expect(rows[0].textContent).toContain("Backups");
    expect(within(rows[0]).getByRole("img", { name: "Reported" })).toBeTruthy();
    expect(within(rows[0]).getByText("valheim has no backup in 9 days. terraria: last night · Sunday Factory: last night")).toBeTruthy();
    expect(within(rows[1]).getByText("Stopped itself after 20 steps")).toBeTruthy();
    expect(within(rows[1]).getByText(LOGS.text)).toBeTruthy();
    expect(within(rows[2]).getByText("Failed")).toBeTruthy();
    expect(within(rows[2]).getByText("Could not reach the update server")).toBeTruthy();
    expect(source().textContent).not.toMatch(INTERNAL);
  });

  it("open one at a time by keyboard, to what the person told it and the whole text", async () => {
    const user = userEvent.setup();
    draw(reports(BACKUPS, LOGS));
    await user.tab();
    await user.tab();
    const row = screen.getByRole("button", { name: /Ketchup logs Stopped itself after 20 steps/ });
    expect(document.activeElement).toBe(row);
    await user.keyboard("{Enter}");
    expect(row.getAttribute("aria-expanded")).toBe("true");
    const words = document.getElementById(row.getAttribute("aria-controls"));
    expect(within(words).getByText("You told it: skip the old ones")).toBeTruthy();
    expect(within(words).getByText(LOGS.text)).toBeTruthy();
    expect(row.textContent).not.toContain(LOGS.text);
    expect(screen.getByRole("button", { name: /Backups/ }).getAttribute("aria-expanded")).toBe("false");
    await user.keyboard(" ");
    expect(row.getAttribute("aria-expanded")).toBe("false");
    expect(row.textContent).toContain(LOGS.text);
  });

  it("say why one failed beside what it had written, and that one was stopped", () => {
    draw(reports({ ...UPDATES, text: "terraria has one." }, { id: "s4", title: "Players", state: "stopped", text: "Two so far." }));
    const [failed, stopped] = screen.getAllByRole("button");
    expect(within(stopped).getByText("Stopped")).toBeTruthy();
    fireEvent.click(failed);
    expect(screen.getByText("Could not reach the update server")).toBeTruthy();
    expect(screen.getByText("terraria has one.")).toBeTruthy();
  });

  it("have no press where one says nothing, and no state where it is not known", () => {
    draw(reports({ id: "s1", title: "Backups" }, { id: "s2", title: "Updates", text: "None." }));
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.getByText("Backups").closest("button")).toBeNull();
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("hold no more than the start of a long report until it is opened", () => {
    draw(reports({ ...BACKUPS, text: "word ".repeat(400) }, UPDATES));
    expect(screen.getAllByRole("button")[0].textContent.length).toBeLessThan(260);
  });

  it("are drawn the same by the sub-agents' own part", () => {
    render(<ChatSubagentSource source={reports(BACKUPS, UPDATES)} at={AT} />);
    expect(screen.getByText(/^2 reports · /)).toBeTruthy();
  });
});

describe("one report", () => {
  it("is drawn as its sub-agent's with its whole text, and says nothing of a run that ended with its answer", () => {
    draw(reports({ ...BACKUPS, told: ["skip Ketchup", "and hurry"] }));
    expect(screen.getByText(/^Report from Backups · /)).toBeTruthy();
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(["skip Ketchup", "and hurry", "terraria: last night", "Sunday Factory: last night"]);
    expect(screen.queryByRole("button")).toBeNull();
    expect(source().querySelector(".k-chat-source__note")).toBeNull();
  });

  it("says that it stopped itself, or failed and why, over what it wrote", () => {
    draw(reports(LOGS));
    expect([...source().querySelectorAll(".k-chat-source__from, .k-chat-source__note, .k-chat-source__told, .k-chat-source__text")].map((n) => n.className.split("__")[1]))
      .toEqual(["from", "note", "told", "text"]);
    expect(screen.getByText("Stopped itself after 20 steps")).toBeTruthy();
    expect(source().textContent).not.toMatch(INTERNAL);
    cleanup();
    draw(reports(UPDATES));
    expect(screen.getByText("Failed")).toBeTruthy();
    expect(screen.getByText("Could not reach the update server")).toBeTruthy();
  });

  it("is read from the source's own fields where a transcript kept it so", () => {
    const kept = { kind: "subagent-report", id: "s1", title: "Backups", told: ["skip Ketchup"], text: "valheim has no backup." };
    expect(reportsOf(kept)).toEqual([{ id: "s1", title: "Backups", text: "valheim has no backup.", told: ["skip Ketchup"] }]);
    draw(kept);
    expect(screen.getByText(/^Report from Backups · /)).toBeTruthy();
    expect(screen.getByText("You told it: skip Ketchup")).toBeTruthy();
    expect(screen.getByText("valheim has no backup.")).toBeTruthy();
    expect(source().textContent).not.toMatch(INTERNAL);
  });

  it("is all a turn on the stored history says of itself, for one report as for several", () => {
    const turn = (list) => scaffoldHistory([{
      kind: "turn", createdAt: "2026-12-01T20:24:10Z", startedAt: "2026-12-01T20:24:00Z", recordId: 2,
      turn: { prompt: ENVELOPE, final: "valheim needs you most.", outcome: "ok", unattended: true, source: reports(...list) },
    }]);
    const { rerender } = render(<ChatThread messages={turn([LOGS])} />);
    expect(screen.getByText(/^Report from Ketchup logs · /)).toBeTruthy();
    rerender(<ChatThread messages={turn([BACKUPS, LOGS])} />);
    expect(screen.getByText(/^2 reports · /)).toBeTruthy();
    expect(document.querySelector(".k-chat-thread").textContent).not.toMatch(INTERNAL);
  });
});

describe("a command that ended", () => {
  const BUILD = { id: "sh_1", title: "npm run build", text: "Built in 4s.\nExit code: 0" };
  const TESTS = { id: "sh_2", title: "npm test", text: "2 failed\nExit code: 1" };

  it("is drawn alone by its command line and how it ended, never the words for the assistant", () => {
    draw(shell(BUILD));
    expect(screen.getByText(/^Shell · npm run build · /)).toBeTruthy();
    expect(source().querySelector(".k-chat-source__text").textContent).toBe(BUILD.text);
    expect(source().textContent).not.toMatch(INTERNAL);
    expect(heldText({ text: ENVELOPE, source: shell(BUILD) })).toBe(BUILD.text);
    expect(wakeWords({ kind: "shell", id: "sh_1", title: "npm run build", text: "Exit code: 0" }, ENVELOPE)).toEqual({ text: "Exit code: 0" });
  });

  it("shows what it printed without the harness's frame, alone and among others", () => {
    const framed = (r) => ({ ...r, text: r.text.replace(/^(.*)\n/, '<quoted source="command output">\n$1\n</quoted>\n') });
    expect(framed(BUILD).text).toContain("<quoted");
    expect(wakeWords(shell(framed(BUILD)), ENVELOPE)).toEqual({ text: BUILD.text });
    expect(reportsOf(shell(framed(BUILD), framed(TESTS))).map((r) => r.text)).toEqual([BUILD.text, TESTS.text]);
    expect(wakeWords(shell({ ...BUILD, text: 'It did not finish.\n<quoted source="command output">\n12 of 40\n</quoted>' }), ENVELOPE)).toEqual({ text: "It did not finish.\n12 of 40" });
  });

  it("is a row among others, with no state's words", () => {
    draw(shell(BUILD, TESTS));
    expect(screen.getByText(/^2 commands · /)).toBeTruthy();
    const [build] = screen.getAllByRole("button");
    expect(build.textContent).toMatch(/npm run build\s+Built in 4s\. Exit code: 0/);
    expect(screen.queryByRole("img")).toBeNull();
    expect(source().textContent).not.toMatch(/Reported|Failed|Stopped/);
  });
});

describe("a monitor's wake that joins several occurrences", () => {
  const joined = (n) => Array.from({ length: n }, (_, i) => "8:38 PM  Player " + (i + 1) + " joined Ketchup");
  const wake = (list) => "Your monitor fired.\n<quoted source=\"event server.event\">\n" + list.join("\n\n") + "\n</quoted>\nThe quoted text is what was reported.";
  const monitor = (extra) => ({ kind: "monitor", id: "m1", title: "Players on Ketchup", ...extra });
  const quote = () => source().querySelector(".k-chat-source__quoted").textContent;

  it("says how many times, quotes five a line each, and the rest on a press, which moves the focus to them", () => {
    draw(monitor({ times: 10 }), wake(joined(10)));
    expect(screen.getByText(/^Monitor · Players on Ketchup · 10 times · /)).toBeTruthy();
    expect(quote()).toBe(joined(10).slice(0, 5).join("\n"));
    fireEvent.click(screen.getByRole("button", { name: "5 more" }));
    expect(quote()).toBe(joined(10).join("\n"));
    expect(screen.queryByRole("button")).toBeNull();
    expect(document.activeElement).toBe(source().querySelector(".k-chat-source__quoted"));
    expect(source().textContent).not.toMatch(/not read/);
  });

  it("says how many were counted and not read", () => {
    draw(monitor({ times: 24, unread: 14 }), wake(joined(10)));
    expect(screen.getByText(/ · 24 times · /)).toBeTruthy();
    expect(screen.getByRole("button", { name: "5 more" })).toBeTruthy();
    expect(screen.getByText("14 more were counted, not read")).toBeTruthy();
    cleanup();
    draw(monitor({ times: 3, unread: 1 }), wake(joined(2)));
    expect(screen.getByText("1 more was counted, not read")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("keeps a line between occurrences of several lines", () => {
    draw(monitor({ times: 2 }), wake(["a\nb", "c"]));
    expect(quote()).toBe("a\nb\n\nc");
  });

  it("is one quote as it is where it happened once, or where the quote does not hold as many as it says", () => {
    draw(monitor(), wake(["one\n\ntwo"]));
    expect(screen.getByText(/^Monitor · Players on Ketchup · \d/)).toBeTruthy();
    expect(quote()).toBe("one\n\ntwo");
    cleanup();
    draw(monitor({ times: 12 }), wake(joined(9)));
    expect(quote()).toBe(joined(9).join("\n\n"));
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("is one line where it waits in the inbox", () => {
    expect(heldText({ text: wake(joined(10)), source: monitor({ times: 10 }) })).toBe("8:38 PM  Player 1 joined Ketchup · 9 more");
  });
});

describe("a sub-agent a limit ended before its work was done", () => {
  const SUB = { id: "s3", parentId: "c1", description: "Ketchup logs", state: "partial", limit: "steps", steps: 20, maxSteps: 20, createdAt: "2026-12-01T20:00:00Z", reportedAt: "2026-12-01T20:21:00Z" };

  it("stopped itself, in words that name the limit where it is known", () => {
    expect(stoppedItself({ limit: "steps", steps: 20 })).toBe("Stopped itself after 20 steps");
    expect(stoppedItself({ limit: "steps", steps: 1 })).toBe("Stopped itself after 1 step");
    expect(stoppedItself({ limit: "loop-guard", steps: 7 })).toBe("Stopped itself, repeating one call");
    expect(stoppedItself({ limit: "steps" })).toBe("Stopped itself");
    expect(stoppedItself({})).toBe("Stopped itself");
  });

  it("says so on its card, in grey, with when and with nothing to stop", () => {
    render(<ChatSubagentCard sub={{ ...SUB, turnId: "t1" }} onOpen={() => {}} onStop={() => Promise.resolve()} />);
    expect(screen.getByText(/^Stopped itself after 20 steps · /)).toBeTruthy();
    expect(document.querySelector(".k-chat-card--neutral")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Stop/ })).toBeNull();
    expect(subagentState({ ...SUB, limit: "loop-guard" }).words).toMatch(/^Stopped itself, repeating one call · /);
    expect(subagentState(SUB, undefined, "Updates").words).toBe("Stopped itself after 20 steps · waits for Updates");
  });

  it("says so on its row of the list and in its own conversation", () => {
    const status = subagentStatus({ subagent: SUB });
    expect(status.words).toBe("Stopped itself");
    render(<ConversationStatus status={status} compact />);
    expect(screen.getByRole("img", { name: "Stopped itself" })).toBeTruthy();
    expect(subagentNotes(SUB, "Server health")).toMatchObject([{ at: Date.parse(SUB.reportedAt), text: "Stopped itself after 20 steps; Server health is told" }]);
    expect(subagentNotes({ ...SUB, reportedAt: undefined }, "Server health")).toEqual([]);
  });

  it("still holds after the message a conversation is taken back to", () => {
    const messages = [{ role: "user", content: "why" }, { role: "assistant", content: "On it.", subagents: [{ ...SUB, state: "working" }] }];
    expect(holdsAfter(messages, 0, { subagents: { current: () => SUB, asking: [] } })).toMatchObject([{ kind: "subagent", outcome: "stopped itself" }]);
  });
});

describe("whom a report waits for", () => {
  const s = (id, state = "working") => ({ id, parentId: "c1", description: "Sub " + id, state, createdAt: "2026-12-01T20:00:00Z" });
  const held = [{ inputId: "i1", delivery: "queue", text: "", messageId: "m1", attachments: 0, createdAt: "2026-12-01T20:21:00Z", source: reports({ id: "a", title: "Sub a", state: "reported" }) }];

  it("is the one that works, or how many do, and nobody for one not held or once all are done", () => {
    expect(reportWaitsFor(s("a", "reported"), held, [s("a", "reported"), s("b")])).toBe("Sub b");
    expect(reportWaitsFor(s("a", "reported"), held, [s("a", "reported"), s("b"), s("c", "waiting")])).toBe("2 others");
    expect(reportWaitsFor(s("a", "reported"), held, [s("a", "reported"), s("b", "reported")])).toBeNull();
    expect(reportWaitsFor(s("d", "reported"), held, [s("d", "reported"), s("b")])).toBeNull();
    expect(reportWaitsFor(s("a", "reported"), [], [s("a", "reported"), s("b")])).toBeNull();
  });
});

describe("reports in the words of one line", () => {
  it("name each by its title, its count or its text", () => {
    expect(sourceWords(reports(BACKUPS))).toBe("Report from Backups");
    expect(sourceWords(reports(BACKUPS, LOGS))).toBe("2 reports");
    expect(sourceText(reports(UPDATES, LOGS))).toBe(UPDATES.reason + "\n\n" + LOGS.text);
    expect(heldText({ text: ENVELOPE, source: reports(LOGS) })).toBe("Stopped itself after 20 steps · " + LOGS.text);
    expect(heldText({ text: ENVELOPE, source: reports(UPDATES) })).toBe("Failed · Could not reach the update server");
    expect(heldText({ text: ENVELOPE, source: reports({ id: "s1", title: "Backups", state: "reported", text: "All fine." }) })).toBe("All fine.");
    expect(heldText({ text: ENVELOPE, source: reports({ id: "s1", title: "Backups", state: "reported" }) })).toBe("Backups");
  });

  it("name every sub-agent on the line of a run with nothing to tell", () => {
    const messages = [
      { role: "user", content: ENVELOPE, source: reports(BACKUPS, LOGS) },
      { role: "assistant", content: "[SILENT]", silent: true, unattended: true, ts: AT },
    ];
    expect([...silentRuns(messages).runs.values()]).toEqual([{ count: 1, titles: ["Backups", "Ketchup logs"], at: AT }]);
  });

  it("are read out of Markdown without its marks", () => {
    expect(markdownWords("# Backups\n\nvalheim has **none**, see [the page](https://a.b/c) and `list_backups`.\n\n1. one\n   - in it\n2. two\n\n| a | b |\n|---|---|\n| 1 | 2 |"))
      .toBe("Backups valheim has none, see the page and list_backups. one in it · two a b · 1 2");
    expect(markdownWords("")).toBe("");
    expect(markdownWords(undefined)).toBe("");
  });
});
