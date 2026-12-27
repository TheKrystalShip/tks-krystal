import { describe, expect, it, vi } from "vitest";
import {
  NEW_CHAT_TITLE, adoptServerConversation, conversationTitle, groupConversations, mergeServerConversations, scaffoldConversation, scaffoldHistory,
} from "../src/chat/conversation.js";
import { answersText, questionMessage, toolLabel } from "../src/chat/entries.js";
import { sourceText, subagentStatus } from "../src/chat/subagents.js";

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

  it("restates a change where it stands, and keeps of an action that once waited to be confirmed only the line of its call", () => {
    const tool = (confirmation) => ({ tool: "restart", title: "Restart", summary: "s", confirmation });
    const out = scaffoldHistory([entry({}, { tools: [
      tool({ verb: "v", handle: "c", kind: "change", edits: [] }), tool({ verb: "v", handle: "w", summary: "Go?", expiresAt: "2999-01-01T00:00:00Z" }),
    ] })]);
    expect(out.filter((m) => m.role === "command").map((m) => [m.token, m.state])).toEqual([["c", "proposed"]]);
    expect(out[1].tools.map((t) => t.label)).toEqual(["Restart", "Restart"]);
  });

  it("reads a turn an agent tells in the protocol's own messages, with no time it was not told", () => {
    const say = (update) => ({ method: "session/update", params: { sessionId: "s", update } });
    const messages = scaffoldConversation({ entries: [{ kind: "turn", turn: { prompt: "look", messages: [
      say({ sessionUpdate: "tool_call_update", toolCallId: "k", name: "Read", kind: "read", title: "Read n.txt", status: "completed" }),
      say({ sessionUpdate: "agent_message", messageId: "a", content: [{ type: "text", text: "It is empty." }] }),
      say({ sessionUpdate: "state_update", state: "idle", stopReason: "max_tokens" }),
    ] } }] });
    expect(messages.map((m) => [m.role, m.content])).toEqual([["user", "look"], ["assistant", "It is empty."]]);
    expect(messages[1]).toMatchObject({ ended: "capHit", tools: [{ label: "Read n.txt", state: "done" }] });
    expect(messages[1].endedAt).toBeUndefined();
  });

  it("passes a stored card through the profile", () => {
    const profile = { adaptCard: (r) => ({ shown: r.tool }) };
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
      id: "a", title: "T", createdAt: "2026-10-14T09:00:00Z", lastActivityAt: "2026-10-14T10:00:00Z", turnCount: 3,
    }, "walter")).toMatchObject({ id: "a", title: "T", turns: 3, hostId: "walter", remote: true, loaded: false, messages: [] });
  });

  it("lets the assistant's name, time and count overwrite, and marks a grown conversation stale", () => {
    const local = [{ id: "a", title: "mine", messages: [{ role: "user" }], lastActivity: 1, turns: 2, loaded: true }];
    const out = mergeServerConversations(local, [
      { id: "a", title: "theirs", lastActivityAt: "2026-10-14T10:00:00Z", turnCount: 4 },
    ], "walter");
    expect(out[0]).toMatchObject({
      title: "theirs", lastActivity: Date.parse("2026-10-14T10:00:00Z"), turns: 4, stale: true, hostId: "walter", loaded: true,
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
  it("toolLabel prefers the label it is given, then reads the name", () => {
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
