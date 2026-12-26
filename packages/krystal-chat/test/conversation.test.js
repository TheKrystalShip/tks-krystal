import { describe, expect, it, vi } from "vitest";
import {
  NEW_CHAT_TITLE, adoptServerConversation, answersText, conversationTitle, groupConversations, mergeServerConversations,
  questionMessage, reduceTurnFrame, scaffoldConversation, scaffoldHistory, settleProposal,
  toolLabel, waitingProposal,
} from "../src/chat/conversation.js";
import { sourceText, subagentStatus } from "../src/chat/subagents.js";

const bubble = (extra) => ({ role: "assistant", content: "", ...extra });
const run = (messages, frames, profile) => frames.reduce((m, f) => reduceTurnFrame(m, f, profile), messages);

describe("reduceTurnFrame", () => {
  it("appends text and thinking deltas to the live bubble", () => {
    const out = run([{ role: "user", content: "hi" }, bubble()], [
      { type: "text.delta", text: "Hel" }, { type: "text.delta", text: "lo" },
      { type: "thinking.delta", text: "hmm" },
    ]);
    expect(out[1]).toMatchObject({ content: "Hello", thinking: "hmm" });
  });

  it("takes back the reply on a text reset, and the deltas that follow are the reply", () => {
    const out = run([bubble()], [
      { type: "text.delta", text: "I added it." }, { type: "text.reset" }, { type: "text.delta", text: "Proposed." },
    ]);
    expect(out[0].content).toBe("Proposed.");
  });

  it("draws a call told of again while it runs as one row, as it now stands", () => {
    const out = run([bubble()], [
      { type: "tool.started", callId: "c1", tool: "Bash", title: "Terminal" },
      { type: "tool.started", callId: "c1", tool: "Bash", title: "wc -l numbers.txt", arguments: { command: "wc -l numbers.txt" } },
      { type: "tool.success", callId: "c1", tool: "Bash", text: "3" },
    ]);
    expect(out[0].tools).toHaveLength(1);
    expect(out[0].tools[0]).toMatchObject({ label: "wc -l numbers.txt", state: "done", summary: "3" });
  });

  it("changes nothing when the last entry is not an assistant bubble", () => {
    const messages = [{ role: "user", content: "hi" }];
    expect(reduceTurnFrame(messages, { type: "text.delta", text: "x" })).toBe(messages);
  });

  it("marks a turn queued behind another, and clears the wait on the next frame", () => {
    let out = run([bubble()], [{ type: "turn.admitted", queuedBehind: "t0", ahead: 2 }]);
    expect(out[0].waiting).toBe(2);
    out = run(out, [{ type: "text.delta", text: "go" }]);
    expect(out[0].waiting).toBeUndefined();
    expect(out[0].content).toBe("go");
  });

  it("draws a message steered into the turn as the person's, within the answer it reached", () => {
    const out = run([bubble()], [
      { type: "tool.started", callId: "tc_1", tool: "get_status" },
      { type: "input.delivered", inputId: "in1", text: "and factorio too", messageId: "m2" },
      { type: "text.delta", text: "Both run." },
    ]);
    expect(out[0].steers).toEqual([{ text: "and factorio too", inputId: "in1", messageId: "m2" }]);
    expect(out[0].content).toBe("Both run.");
  });

  it("shows compaction by stage and ends it on the next frame of another kind", () => {
    let out = run([bubble()], [{ type: "context.compacting", stage: "summarizing" }]);
    expect(out[0].compacting).toBe("summarizing");
    out = run([bubble()], [{ type: "context.compacting", stage: "clearing" }]);
    expect(out[0].compacting).toBe("clearing");
    out = run(out, [{ type: "text.delta", text: "x" }]);
    expect(out[0].compacting).toBeUndefined();
  });

  it("runs a tool from start to result, naming it by its title, else its label, else its name", () => {
    const out = run([bubble()], [
      { type: "tool.started", callId: "1", tool: "server_console", arguments: { server: "DeepCave", run: 0 },
        title: "Console of DeepCave, run 0", class: "read" },
      { type: "tool.started", callId: "2", tool: "list_servers", label: "Listing servers" },
      { type: "tool.started", callId: "3", tool: "get_status" },
      { type: "tool.success", callId: "1", tool: "server_console", text: "212 lines of the console", outcome: "212 lines", durationMs: 600 },
    ]);
    expect(out[0].tools[0]).toEqual({
      id: "1", tool: "server_console", label: "Console of DeepCave, run 0", values: ["DeepCave", "0"], cls: "read",
      state: "done", summary: "212 lines of the console", outcome: "212 lines", durationMs: 600,
    });
    expect(out[0].tools[1]).toMatchObject({ label: "Listing servers", state: "pending" });
    expect(out[0].tools[2]).toMatchObject({ label: "Get status", state: "pending" });
    expect(typeof out[0].tools[2].startedAt).toBe("number");
  });

  it("settles a failed call as failed and one turned away before it ran as refused", () => {
    const out = run([bubble()], [
      { type: "tool.started", callId: "1", tool: "read_file" },
      { type: "tool.started", callId: "2", tool: "change_setting" },
      { type: "tool.failed", callId: "1", tool: "read_file", text: "There is no folder 'saves/worlds'." },
      { type: "tool.failed", callId: "2", tool: "change_setting", text: "Not allowed.", refused: true },
    ]);
    expect(out[0].tools.map((t) => t.state)).toEqual(["failed", "refused"]);
    expect(out[0].tools[0].startedAt).toBeUndefined();
  });

  it("draws a result whose start it never saw from the result alone, and no row for a question", () => {
    const out = run([bubble()], [
      { type: "tool.success", callId: "9", tool: "web_search", text: "5 results", outcome: "5 results" },
      { type: "tool.started", callId: "q", tool: "ask_question", arguments: { questions: [] } },
      { type: "tool.success", callId: "q", tool: "ask_question", text: "Asked." },
    ]);
    expect(out[0].tools).toEqual([
      { id: "9", tool: "web_search", label: "Web search", values: [], state: "done", summary: "5 results", outcome: "5 results" },
    ]);
  });

  it("marks a loaded skill with its name and the file it read", () => {
    const out = run([bubble()], [
      { type: "tool.started", callId: "1", tool: "use_skill", arguments: { name: "troubleshoot", file: "references/corekeeper.md" } },
    ]);
    expect(out[0].tools[0].skill).toEqual({ name: "troubleshoot", file: "references/corekeeper.md" });
  });

  it("holds a card back until done, then moves it below the answer", () => {
    const profile = { ...{ adaptCard: (r) => ({ kind: "card", tool: r.tool }), proposalLabel: (v) => v, proposal: () => ({}), verdict: () => ({}) } };
    let out = run([bubble()], [
      { type: "tool.started", callId: "1", tool: "t" },
      { type: "tool.success", callId: "1", tool: "t", text: "s", card: { tool: "t" } },
      { type: "text.delta", text: "answer" },
    ], profile);
    expect(out[0].cards).toBeUndefined();
    expect(out[0].pendingCards).toEqual([{ kind: "card", tool: "t" }]);
    out = run(out, [{ type: "turn.final", text: "answer", recordId: 12, usage: { in: 1 } }], profile);
    expect(out[0].cards).toEqual([{ kind: "card", tool: "t" }]);
    expect(out[0].pendingCards).toBeUndefined();
    expect(out[0]).toMatchObject({ content: "answer", turnId: 12, usage: { in: 1 }, ts: expect.any(Number) });
  });

  it("takes the memory the assistant wrote or forgot as a note, never as a product's card", () => {
    const adaptCard = vi.fn(() => ({ kind: "card" }));
    const profile = { adaptCard, proposalLabel: (v) => v, proposal: () => ({}), verdict: () => ({}) };
    const out = run([bubble()], [
      { type: "tool.success", callId: "1", tool: "remember", text: "Remembered", card: { kind: "memory", action: "remembered", key: "drink", summary: "Prefers tea." } },
      { type: "tool.success", callId: "2", tool: "forget", text: "Forgotten", card: { kind: "memory", action: "forgotten", key: "old", summary: "Likes coffee." } },
      { type: "turn.final", text: "ok" },
    ], profile);
    expect(out[0].memories).toEqual([
      { action: "remembered", key: "drink", summary: "Prefers tea." },
      { action: "forgotten", key: "old", summary: "Likes coffee." },
    ]);
    expect(out[0].cards).toBeUndefined();
    expect(adaptCard).not.toHaveBeenCalled();
  });

  it("falls back to the summary alone for a tool whose result the product draws no card for", () => {
    const out = run([bubble()], [
      { type: "tool.started", callId: "1", tool: "novel" },
      { type: "tool.success", callId: "1", tool: "novel", text: "did it", card: { shape: "unknown" } },
      { type: "turn.final", text: "ok" },
    ]);
    expect(out[0].cards).toBeUndefined();
    expect(out[0].tools[0].summary).toBe("did it");
  });

  it("keys a stepping tool's progress by key or by call and words, checking earlier steps off", () => {
    const out = run([bubble()], [
      { type: "tool.progress", callId: "1", text: "Draft" },
      { type: "tool.progress", callId: "1", text: "Verify" },
      { type: "tool.progress", callId: "1", text: "Draft" },
    ]);
    expect(out[0].steps.map((s) => [s.label, s.status])).toEqual([["Draft", "active"], ["Verify", "done"]]);
    const keyed = run([bubble()], [
      { type: "tool.progress", key: "a", text: "One" },
      { type: "tool.progress", key: "a", text: "One again" },
    ]);
    expect(keyed[0].steps).toEqual([{ key: "a", label: "One again", status: "active" }]);
  });

  it("checks off active steps when the turn errors or ends", () => {
    const stepping = [{ type: "tool.progress", callId: "1", text: "Draft" }];
    expect(run([bubble()], [...stepping, { type: "turn.final", text: "ok" }])[0].steps[0].status).toBe("done");
    const errored = run([bubble({ content: "partial" })], [...stepping, { type: "turn.error", code: "assistant_failed", message: "No model." }]);
    expect(errored[0]).toMatchObject({ error: true, errorText: "No model.", content: "partial" });
    expect(errored[0].steps[0].status).toBe("done");
  });

  it("states a default reason when an error frame carries none", () => {
    expect(run([bubble()], [{ type: "turn.error" }])[0].errorText).toBe("The assistant failed.");
  });

  it("places a proposal before the live bubble, as the card a stored conversation restates", () => {
    const confirmation = {
      handle: "a".repeat(32), verb: "restart_server",
      subject: "factorio", target: "Factorio", summary: "Restart Factorio?", expiresAt: "2026-10-14T11:00:00Z",
    };
    const frame = { type: "tool.confirmation", callId: "p1", tool: "restart", confirmation };
    const out = run([{ role: "user", content: "restart it" }, bubble()], [frame]);
    expect(out.map((m) => m.role)).toEqual(["user", "command", "assistant"]);
    expect(out[1]).toMatchObject({
      verb: "restart_server", token: "a".repeat(32), summary: "Restart Factorio?", confirm: "Restart Factorio?", state: "proposed",
    });
    const { cmdId: _a, ...live } = out[1];
    const { cmdId: _b, ...stored } = waitingProposal({
      verb: confirmation.verb, subject: confirmation.subject, target: confirmation.target, summary: confirmation.summary, handle: confirmation.handle, expiresAt: confirmation.expiresAt,
    });
    expect(live).toEqual(stored);
  });

  it("places questions before the bubble and keeps them and proposals ahead of the answer at done", () => {
    const out = run([{ role: "user", content: "?" }, bubble()], [
      { type: "question", callId: "q", questions: [{ question: "Which?", options: [{ label: "A" }, { label: "B" }] }] },
      { type: "tool.confirmation", confirmation: { handle: "h", verb: "v" } },
      { type: "turn.final", text: "Choose." },
    ]);
    expect(out.map((m) => m.role)).toEqual(["user", "assistant", "question", "command"]);
    expect(out[1].content).toBe("Choose.");
  });

  it("ignores a frame it does not know", () => {
    const start = [bubble({ content: "x" })];
    const out = reduceTurnFrame(start, { type: "future.frame", seq: 3 });
    expect(out[0]).toEqual(start[0]);
  });

  it("supersedes an earlier open blueprint draft when a new one is proposed", () => {
    const earlier = { role: "command", verb: "blueprint", bpState: "proposed", token: "t1" };
    const out = run([earlier, bubble()], [{ type: "command.proposed", verb: "blueprint", token: "t2", id: 1 }]);
    expect(out[0].bpState).toBe("superseded");
    expect(out[1]).toMatchObject({ verb: "blueprint", bpState: "proposed", token: "t2" });
  });
});

describe("settleProposal", () => {
  const card = () => waitingProposal({ verb: "restart_server", handle: "h1", subject: "s", target: "Factorio" });

  it("marks a declined or expired proposal as that, with no outcome row", () => {
    const messages = [card()];
    expect(settleProposal(messages, "h1", { status: "declined" })[0].state).toBe("declined");
    expect(settleProposal(messages, "h1", { status: "expired" })[0].state).toBe("expired");
    expect(settleProposal(messages, "h1", { status: "declined" })).toHaveLength(1);
  });

  it("marks a confirmed one and puts the outcome beside it once", () => {
    const out = settleProposal([card()], "h1", { status: "confirmed", result: "Restarted.", at: 5 });
    expect(out.map((m) => m.role)).toEqual(["command", "verify"]);
    expect(out[0].state).toBe("confirmed");
    expect(out[1].result).toMatchObject({ ok: true, headline: "Restarted." });
    const again = settleProposal(out, "h1", { status: "confirmed", result: "Restarted." });
    expect(again).toHaveLength(2);
  });

  it("records a failed confirmation as an unsuccessful outcome", () => {
    const out = settleProposal([card()], "h1", { status: "failed", result: "Port busy." });
    expect(out[1].result.ok).toBe(false);
  });

  it("returns the messages as they were for an unknown handle or no resolution", () => {
    const messages = [card()];
    expect(settleProposal(messages, "nope", { status: "declined" })).toBe(messages);
    expect(settleProposal(messages, "h1", null)).toBe(messages);
  });
});

describe("scaffoldHistory and scaffoldConversation", () => {
  const entry = (extra, turn) => ({
    kind: "turn", createdAt: "2026-10-14T10:00:02Z", startedAt: "2026-10-14T10:00:00Z", recordId: 41,
    turn: { prompt: "hi", final: "hello", outcome: "ok", ...turn }, ...extra,
  });

  it("rebuilds what a turn wrote to the person's memory from its calls' cards", () => {
    const out = scaffoldHistory([entry({}, { tools: [
      { tool: "remember", summary: "Remembered", card: { kind: "memory", action: "remembered", key: "drink", summary: "Prefers tea." } },
      { tool: "recall", summary: "'drink': Prefers tea." },
    ] })]);
    expect(out[1].memories).toEqual([{ action: "remembered", key: "drink", summary: "Prefers tea." }]);
    expect(out[1].cards).toBeUndefined();
  });

  it("rebuilds a prompt and its reply with the record id, timing and verdict", () => {
    const out = scaffoldHistory([entry({ feedback: { rating: "up", note: "good" } })]);
    expect(out[0]).toMatchObject({ role: "user", content: "hi", ts: Date.parse("2026-10-14T10:00:00Z") });
    expect(out[1]).toMatchObject({
      role: "assistant", content: "hello", turnId: 41, feedback: { rating: "up", note: "good" },
      startedAt: Date.parse("2026-10-14T10:00:00Z"), endedAt: Date.parse("2026-10-14T10:00:02Z"),
    });
  });

  it("rebuilds what the person steered into a turn, within its answer", () => {
    const out = scaffoldHistory([entry({}, { steers: [{ text: "and factorio too", messageId: "m2", after: 1 }] })]);
    expect(out).toHaveLength(2);
    expect(out[1].steers).toEqual([{ text: "and factorio too", messageId: "m2" }]);
  });

  it("draws a notice the harness wrote as one line, and nothing for a notice with no words", () => {
    const out = scaffoldHistory([
      { kind: "notice", notice: "This work waits until you sign in again.", createdAt: "2026-12-01T10:00:00Z" },
      { kind: "notice", createdAt: "2026-12-01T10:01:00Z" },
    ]);
    expect(out).toHaveLength(1);
    expect(out[0].role).toBe("notice");
    expect(out[0].label).toBe("This work waits until you sign in again.");
  });

  it("draws a checkpoint, skips empty entries and tolerates a non-array", () => {
    expect(scaffoldHistory(undefined)).toEqual([]);
    const out = scaffoldHistory([null, { kind: "checkpoint", createdAt: "x" }, { kind: "turn" }]);
    expect(out).toHaveLength(1);
    expect(out[0].role).toBe("checkpoint");
  });

  it("marks a turn that never completed as failed", () => {
    const out = scaffoldHistory([entry({}, { final: "", outcome: "error" })]);
    expect(out[1]).toMatchObject({ error: true });
  });

  it("rebuilds a recorded call with its title, class, outcome, time and whether it failed", () => {
    const out = scaffoldHistory([entry({}, {
      tools: [
        { tool: "search_files", arguments: { server: "DeepCave", text: "crash" }, title: "Search \"crash\" in DeepCave",
          class: "search", summary: "3 files", outcome: "3 matches", durationMs: 812 },
        { tool: "read_file", summary: "No such folder.", isError: true },
      ],
    })]);
    expect(out[1].tools[0]).toMatchObject({
      label: "Search \"crash\" in DeepCave", values: ["DeepCave", "crash"], cls: "search",
      state: "done", outcome: "3 matches", durationMs: 812,
    });
    expect(out[1].tools[1].state).toBe("failed");
  });

  it("rebuilds tools as done rows and leaves out the question tool, which is drawn as a question", () => {
    const out = scaffoldHistory([entry({}, {
      tools: [
        { tool: "list_servers", summary: "3" },
        { tool: "ask_question", arguments: { questions: [{ question: "Which?", options: [{ label: "A" }] }] } },
      ],
    })]);
    expect(out[1].tools).toEqual([{ id: "h0_0", tool: "list_servers", label: "List servers", values: [], state: "done", summary: "3" }]);
    const q = out.find((m) => m.role === "question");
    expect(q).toMatchObject({ state: "open" });
    expect(q.questions[0]).toMatchObject({ question: "Which?", multiple: false, custom: true });
  });

  it("opens only the last turn's question; an earlier one is asked, not open", () => {
    const asking = (n) => entry({}, { final: "", tools: [{ tool: "ask_question", arguments: { questions: [{ question: "Q" + n, options: [] }] } }] });
    const out = scaffoldHistory([asking(1), asking(2)]);
    expect(out.filter((m) => m.role === "question").map((m) => m.state)).toEqual(["asked", "open"]);
    expect(out.filter((m) => m.role === "assistant")).toHaveLength(0);
  });

  it("restates a waiting proposal, settles a resolved one and expires a lapsed one", () => {
    const tool = (confirmation) => ({ tool: "restart", summary: "s", confirmation });
    const waiting = { verb: "v", handle: "w", summary: "Go?", expiresAt: "2999-01-01T00:00:00Z" };
    const lapsed = { verb: "v", handle: "l", summary: "Go?", expiresAt: "2000-01-01T00:00:00Z" };
    const done = { verb: "v", handle: "d", summary: "Go?", resolution: { status: "confirmed", result: "Ran." } };
    const out = scaffoldHistory([entry({}, { tools: [tool(waiting), tool(lapsed), tool(done)] })]);
    const states = Object.fromEntries(out.filter((m) => m.role === "command").map((m) => [m.token, m.state]));
    expect(states).toEqual({ w: "proposed", l: "expired", d: "confirmed" });
    expect(out.some((m) => m.role === "verify")).toBe(true);
  });

  it("puts a conversation's pending proposals at the end", () => {
    const out = scaffoldConversation({
      entries: [entry({})],
      pending: [{ verb: "blueprint", token: "t", subject: { id: "s", resource: "server" } }],
    });
    expect(out.map((m) => m.role)).toEqual(["user", "assistant", "command"]);
    expect(out[2]).toMatchObject({ verb: "blueprint", token: "t", subjectId: "s" });
  });

  it("passes a stored card through the profile", () => {
    const profile = { adaptCard: (r) => ({ shown: r.tool }), proposalLabel: (v) => v, proposal: () => ({}), verdict: () => ({}) };
    const out = scaffoldHistory([entry({}, { tools: [{ tool: "t", card: { tool: "t" } }] })], profile);
    expect(out[1].cards).toEqual([{ shown: "t" }]);
  });
});

describe("the conversation list", () => {
  it("never leaves a conversation without a title", () => {
    expect(conversationTitle({})).toBe(NEW_CHAT_TITLE);
    expect(conversationTitle({ title: "Hello" })).toBe("Hello");
    expect(adoptServerConversation({ id: "a", title: "" }).title).toBe(NEW_CHAT_TITLE);
  });

  it("adopts an unknown conversation with its transcript not yet loaded", () => {
    expect(adoptServerConversation({
      id: "a", title: "T", createdAt: "2026-10-14T09:00:00Z", lastActivityAt: "2026-10-14T10:00:00Z", turnCount: 3, think: true,
    }, "walter")).toMatchObject({ id: "a", title: "T", turns: 3, think: true, hostId: "walter", remote: true, loaded: false, messages: [] });
  });

  it("lets the assistant's name, time, switch and count overwrite, and marks a grown conversation stale", () => {
    const local = [{ id: "a", title: "mine", messages: [{ role: "user" }], lastActivity: 1, turns: 2, think: false, loaded: true }];
    const out = mergeServerConversations(local, [
      { id: "a", title: "theirs", lastActivityAt: "2026-10-14T10:00:00Z", turnCount: 4, think: true },
    ], "walter");
    expect(out[0]).toMatchObject({
      title: "theirs", lastActivity: Date.parse("2026-10-14T10:00:00Z"), turns: 4, think: true, stale: true, hostId: "walter", loaded: true,
    });
    expect(out[0].messages).toHaveLength(1);
  });

  it("does not mark stale when the count is the same, and keeps a host already set", () => {
    const local = [{ id: "a", title: "t", messages: [], turns: 2, hostId: "jessie" }];
    const out = mergeServerConversations(local, [{ id: "a", title: "t", turnCount: 2 }], "walter");
    expect(out[0].stale).toBeUndefined();
    expect(out[0].hostId).toBe("jessie");
  });

  it("adds the unknown, orders newest activity first, and returns the list untouched for an empty answer", () => {
    const local = [{ id: "a", title: "A", messages: [], lastActivity: 10 }];
    const out = mergeServerConversations(local, [
      { id: "b", title: "B", lastActivityAt: "2026-10-14T10:00:00Z" },
      null,
      { title: "no id" },
    ]);
    expect(out.map((c) => c.id)).toEqual(["b", "a"]);
    expect(mergeServerConversations(local, [])).toBe(local);
    expect(mergeServerConversations(local, undefined)).toBe(local);
  });
});

describe("small helpers", () => {
  it("toolLabel prefers the frame's label, then reads the name", () => {
    expect(toolLabel("get_status", "Checking")).toBe("Checking");
    expect(toolLabel("get_status")).toBe("Get status");
    expect(toolLabel(undefined)).toBe("Working");
  });

  it("answersText states each answer on one line under its header, else its question", () => {
    expect(answersText([
      { header: "Game", question: "Which game?", labels: ["Factorio"], text: " and  more " },
      { question: "Why?", labels: [], text: "because" },
    ])).toBe("Answers: Game: Factorio, and more; Why?: because");
    expect(answersText([])).toBe("");
    expect(answersText(undefined)).toBe("");
  });

  it("questionMessage normalises options and defaults", () => {
    const m = questionMessage({ questions: [{ question: "Q", options: [{ label: "A", description: "d" }], multiple: true, custom: false }] });
    expect(m.state).toBe("open");
    expect(m.questions[0]).toEqual({ question: "Q", header: null, options: [{ label: "A", description: "d" }], multiple: true, custom: false });
  });
});

// ---------- sub-agents and the memory review ----------
const SUB = {
  id: "c2", parentId: "c1", description: "Backups", state: "working", step: 3, maxSteps: 20, createdAt: "2026-12-01T20:00:00Z",
};
const turnEntry = (turn, extra) => ({
  kind: "turn", createdAt: "2026-12-01T20:21:05Z", startedAt: "2026-12-01T20:21:00Z", recordId: 7,
  turn: { prompt: "", final: "ok", outcome: "ok", ...turn }, ...extra,
});

describe("a sub-agent's report as the parent's input", () => {
  it("keeps the source, with its text and what the person told the sub-agent, on the message and the answer", () => {
    const source = { kind: "subagent-report", id: "c2", title: "Backups", told: ["skip Ketchup, it is a test server"], text: "valheim has no backup in 9 days." };
    const out = scaffoldHistory([turnEntry({
      prompt: "<background-result>the model's own reading</background-result>", final: "Valheim needs a backup.", unattended: true, source,
    })]);
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ role: "user", source });
    expect(out[1]).toMatchObject({ role: "assistant", unattended: true, source });
    expect(sourceText(out[0].source)).toBe("valheim has no backup in 9 days.");
  });

  it("reads a child's task from its source, and nothing from one that carries none", () => {
    expect(sourceText({ kind: "subagent", id: "c1", title: "Backups", text: "check the backups" })).toBe("check the backups");
    expect(sourceText({ kind: "subagent", id: "c1", title: "Backups" })).toBe("");
  });
});

describe("the subagent call", () => {
  const call = (card, args) => ({ tool: "subagent", arguments: args, summary: "The subagent is working in the background", card });

  it("draws the sub-agent a call started as a card, and leaves it out of the product's cards", () => {
    const adaptCard = vi.fn(() => ({ product: true }));
    const out = scaffoldHistory([turnEntry({ tools: [
      call(SUB, { agent: "general", description: "Backups", prompt: "check every server's backups" }),
    ] })], { adaptCard });
    expect(out[1].subagents).toEqual([SUB]);
    expect(out[1].cards).toBeUndefined();
    expect(adaptCard).not.toHaveBeenCalled();
    expect(out[1].tools[0].subagent).toMatchObject({ prompt: "check every server's backups", again: false, card: SUB });
  });

  it("sends a follow-up to the card of the call that started the child", () => {
    const asked = { ...SUB, asked: "also check jessie's servers" };
    const out = scaffoldHistory([turnEntry({ tools: [
      call(SUB, { description: "Backups", prompt: "check" }),
      call(asked, { sessionID: "c2", description: "Backups", prompt: "also check jessie's servers" }),
    ] })]);
    expect(out[1].subagents).toEqual([SUB]);
    expect(out[1].tools[1].subagent).toMatchObject({ again: true, card: asked });
  });

  it("keeps a refused call as a failed row with its reason and no card", () => {
    const out = scaffoldHistory([turnEntry({ tools: [
      { tool: "subagent", arguments: { description: "x", prompt: "y" }, summary: "10 subagents already run in this conversation", isError: true },
    ] })]);
    expect(out[1].subagents).toBeUndefined();
    expect(out[1].tools[0]).toMatchObject({ state: "failed", summary: "10 subagents already run in this conversation" });
  });

  it("draws a call's card as its result arrives on the stream", () => {
    const out = run([{ role: "user", content: "check" }, bubble({ live: true })], [
      { type: "tool.started", callId: "k1", tool: "subagent", arguments: { prompt: "check", description: "Backups" } },
      { type: "tool.success", callId: "k1", tool: "subagent", text: "working", card: SUB },
    ], { adaptCard: () => ({ product: true }) });
    expect(out[1].subagents).toEqual([SUB]);
    expect(out[1].pendingCards).toBeUndefined();
  });
});

describe("the memory review entry", () => {
  const review = { remembered: [{ key: "weekends", text: "You play on Sunday Factory on weekends.", from: { kind: "message", at: "2026-12-01T20:04:00Z", recordId: 3 } }, { key: "ketchup-host", text: "Ketchup runs on jessie." }],
    forgotten: [{ key: "daily", text: "You restart Sunday Factory every day.", from: { kind: "message", at: "2026-12-01T20:04:00Z" } }] };

  it("becomes one line with the lines it wrote, each with where it came from", () => {
    const out = scaffoldHistory([turnEntry({ prompt: "hi" }), { kind: "review", recordId: 0, createdAt: "2026-12-01T20:30:00Z", review }]);
    expect(out.map((m) => m.role)).toEqual(["user", "assistant", "review"]);
    expect(out[2]).toMatchObject({ at: "2026-12-01T20:30:00Z", remembered: [
      { key: "weekends", text: "You play on Sunday Factory on weekends.", from: { kind: "message", recordId: 3 } }, { key: "ketchup-host", text: "Ketchup runs on jessie." },
    ], forgotten: [{ key: "daily", text: "You restart Sunday Factory every day." }] });
    expect(out[2].remembered[1]).not.toHaveProperty("from");
  });

  it("leaves no line for a review that wrote nothing", () => {
    expect(scaffoldHistory([{ kind: "review", createdAt: "2026-12-01T20:30:00Z", review: { remembered: [], forgotten: [] } }])).toEqual([]);
  });
});

describe("sub-agents in the conversation list", () => {
  const listing = [
    { id: "c1", title: "Server health", createdAt: "2026-12-01T20:00:00Z", lastActivityAt: "2026-12-01T20:30:00Z", turnCount: 2, think: false, subagentsWorking: 1, subagentAsking: true },
    { id: "c2", title: "Backups", createdAt: "2026-12-01T20:01:00Z", lastActivityAt: "2026-12-01T20:21:00Z", turnCount: 1, think: false, subagent: { ...SUB, state: "reported" } },
    { id: "c3", title: "Updates", createdAt: "2026-12-01T20:02:00Z", lastActivityAt: "2026-12-01T20:25:00Z", turnCount: 1, think: false, subagent: { ...SUB, id: "c3", description: "Updates", state: "waiting" } },
    { id: "c4", title: "Elsewhere", createdAt: "2026-12-01T19:00:00Z", lastActivityAt: "2026-12-01T19:10:00Z", turnCount: 1, think: false },
  ];

  it("nests each sub-agent under the conversation that started it, whatever its own activity", () => {
    const rows = groupConversations(mergeServerConversations([], listing, "walter"));
    expect(rows.map(({ convo, depth }) => convo.id + ":" + depth)).toEqual(["c1:0", "c3:1", "c2:1", "c4:0"]);
  });

  it("keeps what a sub-agent's row and its parent's row say, and the task a conversation read keeps", () => {
    const local = mergeServerConversations([], listing, "walter");
    expect(local.find((c) => c.id === "c1")).toMatchObject({ subagentsWorking: 1, subagentAsking: true });
    const read = local.map((c) => (c.id === "c2" ? { ...c, subagent: { ...c.subagent, prompt: "check", parentTitle: "Server health" } } : c));
    const again = mergeServerConversations(read, listing.map((r) => (r.id === "c2" ? { ...r, subagent: { ...r.subagent, state: "failed", reason: "no" } } : r)), "walter");
    expect(again.find((c) => c.id === "c2").subagent).toMatchObject({ state: "failed", prompt: "check", parentTitle: "Server health" });
  });

  it("says what the card says on a sub-agent's row, and counts them on the parent's", () => {
    const [parent, backups, updates] = mergeServerConversations([], listing, "walter")
      .sort((a, b) => a.id.localeCompare(b.id)).slice(0, 3);
    expect(subagentStatus(backups)).toEqual({ kind: "done", words: "Reported" });
    expect(subagentStatus(updates)).toEqual({ kind: "asks", words: "Waiting on you" });
    expect(subagentStatus(parent)).toEqual({ kind: "asks", words: "Working \u00b7 1 sub-agent" });
    expect(subagentStatus({ subagentsWorking: 0 })).toBeNull();
  });
});
