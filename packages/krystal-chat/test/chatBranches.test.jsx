import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import {
  Chat, ChatBranchMarker, ChatMessage, ChatThread, branchCut, groupConversations, holdsAfter, rewindCut, scaffoldHistory,
} from "@thekrystalship/krystal-chat";
import { ChatHistory } from "../src/chat/ChatHistory.jsx";
import { conversationsKey } from "../src/chat/conversation.js";

const EDIT = { path: "saves/server.properties", before: "a=1\n", after: "a=2\n" };

/** A change, edit or proposal entry as the transcript holds it. */
const command = (cmdId, fields = {}) => ({
  role: "command", kind: "proposal", cmdId, token: "h-" + cmdId, verb: "set", summary: "Do " + cmdId, state: "proposed", ...fields,
});

describe("holdsAfter", () => {
  const user = { role: "user", content: "hello" };
  const answer = { role: "assistant", content: "hi", turnId: 5 };

  it("lists a change not undone, a kept edit and a confirmed proposal, each with how it stands", () => {
    const messages = [
      user, answer,
      command("c1", { kind: "change", edits: [EDIT], state: "proposed" }),
      command("c2", { kind: "change", edits: [EDIT], state: "kept" }),
      command("e1", { kind: "edit", edits: [EDIT], state: "kept" }),
      command("p1", { kind: "proposal", state: "confirmed" }),
    ];
    expect(holdsAfter(messages, 0).map((h) => [h.msg.cmdId, h.outcome])).toEqual([
      ["c1", "Done"], ["c2", "Kept"], ["e1", "Kept"], ["p1", "Done"],
    ]);
  });

  it("leaves out what did not happen or no longer holds", () => {
    const messages = [
      user, answer,
      command("c1", { kind: "change", edits: [EDIT], state: "undone" }),
      command("e1", { kind: "edit", edits: [EDIT], state: "proposed" }),
      command("e2", { kind: "edit", edits: [EDIT], state: "undone" }),
      command("e3", { kind: "edit", edits: [EDIT], state: "failed" }),
      command("p1", { kind: "proposal", state: "declined" }),
      command("p2", { kind: "proposal", state: "expired" }),
      command("p3", { kind: "proposal", state: "proposed" }),
      command("p4", { kind: "proposal", state: "confirmed" }),
      { role: "verify", cmdId: "p4", state: "done", result: { ok: false, headline: "Failed", lines: [] } },
    ];
    expect(holdsAfter(messages, 0)).toEqual([]);
  });

  it("looks only after the message, not before it", () => {
    const messages = [
      user, command("e0", { kind: "edit", edits: [EDIT], state: "kept" }), answer,
      { role: "user", content: "again" }, command("e1", { kind: "edit", edits: [EDIT], state: "kept" }),
    ];
    expect(holdsAfter(messages, 3).map((h) => h.msg.cmdId)).toEqual(["e1"]);
    expect(holdsAfter(messages, 0).map((h) => h.msg.cmdId)).toEqual(["e0", "e1"]);
  });
});

describe("holdsAfter, what the world keeps", () => {
  const user = { role: "user", content: "hello" };
  const schedule = (id, extra = {}) => ({ id, conversationId: "c", title: "Saturday restart", prompt: "restart", when: "Saturday", kind: "every", zone: "UTC", nextAt: "2026-11-07T08:00:00Z", createdAt: "2026-11-01T08:00:00Z", runs: [], ...extra });
  const subscription = (id, extra = {}) => ({ id, conversationId: "c", event: "player.joined", eventTitle: "Player joined", title: "Players joining", filter: "", arguments: {}, delivery: "push", createdAt: "2026-11-01T08:00:00Z", runs: [], ...extra });
  const sub = (id, state) => ({ id, parentId: "c", description: "Backups", state, createdAt: "2026-11-01T08:00:00Z" });
  const answer = (extra) => ({ role: "assistant", content: "done", turnId: 5, ...extra });

  it("lists a standing schedule and subscription and a working, waiting or reported sub-agent, each once", () => {
    const messages = [
      user,
      answer({ schedules: [schedule("s1")], subscriptions: [subscription("e1")], subagents: [sub("a1", "reported"), sub("a2", "working"), sub("a3", "waiting")] }),
      answer({ turnId: 6, schedules: [schedule("s1")] }),
    ];
    expect(holdsAfter(messages, 0).map((h) => [h.kind, h.item.id, h.outcome])).toEqual([
      ["schedule", "s1", "stands"], ["subscription", "e1", "stands"],
      ["subagent", "a1", "reported"], ["subagent", "a2", "working"], ["subagent", "a3", "waiting"],
    ]);
  });

  it("leaves out a schedule that is removed or over, a subscription removed, and a sub-agent that failed or was stopped", () => {
    const messages = [
      user,
      answer({
        schedules: [schedule("s1", { removedAt: "2026-11-02T08:00:00Z" }), schedule("s2", { nextAt: undefined })],
        subscriptions: [subscription("e1", { removedAt: "2026-11-02T08:00:00Z" })],
        subagents: [sub("a1", "failed"), sub("a2", "stopped")],
      }),
    ];
    expect(holdsAfter(messages, 0)).toEqual([]);
  });

  it("reads how each stands now from the conversation's lists, not from the card the answer drew", () => {
    const messages = [user, answer({ schedules: [schedule("s1")], subagents: [sub("a1", "working")] })];
    const standing = {
      schedules: { current: (s) => ({ ...s, removedAt: "2026-11-02T08:00:00Z" }) },
      subagents: { current: (s) => ({ ...s, state: "stopped" }) },
    };
    expect(holdsAfter(messages, 0, standing)).toEqual([]);
    expect(holdsAfter(messages, 0)).toHaveLength(2);
  });

  it("looks only after the message", () => {
    const messages = [user, answer({ schedules: [schedule("s1")] }), { role: "user", content: "again" }, answer({ turnId: 6 })];
    expect(holdsAfter(messages, 2)).toEqual([]);
  });
});

describe("rewindCut", () => {
  it("is the nearest recorded answer before the message, and 0 when nothing recorded comes first", () => {
    const messages = [
      { role: "user", content: "1" }, { role: "assistant", content: "a", turnId: 11 },
      { role: "user", content: "2" },
    ];
    expect(rewindCut(messages, 0)).toBe(0);
    expect(rewindCut(messages, 2)).toBe(11);
  });
});

describe("branchCut", () => {
  it("is the nearest recorded answer before the message, and nothing for the first message", () => {
    const messages = [
      { role: "user", content: "1" }, { role: "assistant", content: "a", turnId: 11 },
      { role: "user", content: "2" }, { role: "assistant", content: "no record" },
      { role: "user", content: "3" },
    ];
    expect(branchCut(messages, 0)).toBeUndefined();
    expect(branchCut(messages, 2)).toBe(11);
    expect(branchCut(messages, 4)).toBe(11);
  });
});

const turn = (recordId, prompt, final, extra = {}) => ({
  kind: "turn", recordId, startedAt: "2026-10-30T10:00:00Z", createdAt: "2026-10-30T10:00:05Z",
  turn: { prompt, final, ...extra },
});

describe("the markers in a history", () => {
  const entries = [turn(11, "first", "one"), turn(12, "second", "two"), turn(13, "third", "three")];

  it("puts the fork's marker where it parts, before the first message of its own", () => {
    const inherited = entries.slice(0, 2).map((e) => ({ ...e, conversationId: "orig" }));
    const own = [turn(21, "edited", "reply")];
    const out = scaffoldHistory([...inherited, ...own], undefined, {
      branchedFrom: { conversationId: "orig", title: "first", throughRecordId: 12 },
    });
    expect(out.map((m) => m.role)).toEqual(["user", "assistant", "user", "assistant", "branchFrom", "user", "assistant"]);
    expect(out[4].from.conversationId).toBe("orig");
  });

  it("makes it the first thing in a fork of the first message", () => {
    const out = scaffoldHistory([turn(21, "edited", "reply")], undefined, {
      branchedFrom: { conversationId: "orig", title: "first" },
    });
    expect(out.map((m) => m.role)).toEqual(["branchFrom", "user", "assistant"]);
  });

  it("stands at the end of a fork that has written nothing yet", () => {
    const inherited = entries.slice(0, 1).map((e) => ({ ...e, conversationId: "orig" }));
    const out = scaffoldHistory(inherited, undefined, { branchedFrom: { conversationId: "orig", title: "first", throughRecordId: 11 } });
    expect(out.map((m) => m.role)).toEqual(["user", "assistant", "branchFrom"]);
  });

  it("puts the original's marker under the message each branch was sent from", () => {
    const out = scaffoldHistory(entries, undefined, {
      branches: [
        { conversationId: "b1", title: "second, edited", throughRecordId: 11 },
        { conversationId: "b2", title: "first, edited" },
      ],
    });
    expect(out.map((m) => m.role)).toEqual([
      "user", "branchTo", "assistant", "user", "branchTo", "assistant", "user", "assistant",
    ]);
    expect(out[1].branches.map((b) => b.conversationId)).toEqual(["b2"]);
    expect(out[4].branches.map((b) => b.conversationId)).toEqual(["b1"]);
  });

  it("collects the branches sent from one message into one marker", () => {
    const out = scaffoldHistory(entries, undefined, {
      branches: [{ conversationId: "b1", title: "x", throughRecordId: 12 }, { conversationId: "b2", title: "y", throughRecordId: 12 }],
    });
    const markers = out.filter((m) => m.role === "branchTo");
    expect(markers).toHaveLength(1);
    expect(markers[0].branches).toHaveLength(2);
  });

  it("marks the message of an entry the conversation was rewound to as edited", () => {
    const out = scaffoldHistory([turn(11, "first", "one"), { ...turn(21, "second, again", "two"), edited: true }]);
    expect(out.filter((m) => m.role === "user").map((m) => !!m.edited)).toEqual([false, true]);
  });

  it("keeps the home of a decision on an inherited change", () => {
    const withEdit = { ...turn(11, "first", "one", { tools: [{ tool: "edit", confirmation: { handle: "h1", verb: "edit", kind: "edit", edits: [EDIT], summary: "Edit it" } }] }), conversationId: "orig" };
    const out = scaffoldHistory([withEdit, turn(21, "mine", "ok", { tools: [{ tool: "edit", confirmation: { handle: "h2", verb: "edit", kind: "edit", edits: [EDIT] } }] })]);
    const [inherited, own] = out.filter((m) => m.role === "command");
    expect(inherited.conversationId).toBe("orig");
    expect(own.conversationId).toBeUndefined();
  });
});

describe("ChatBranchMarker", () => {
  it("names the original in the fork and opens it", () => {
    const onOpen = vi.fn();
    render(<ChatBranchMarker from={{ conversationId: "orig", title: "why is factorio lagging" }} onOpen={onOpen} />);
    expect(document.querySelector(".k-chat-branch").textContent).toBe("Forked from why is factorio lagging");
    fireEvent.click(screen.getByRole("button", { name: "why is factorio lagging" }));
    expect(onOpen).toHaveBeenCalledWith("orig");
  });

  it("says where a deleted original was, with nothing to open", () => {
    render(<ChatBranchMarker from={{ conversationId: "", title: "", deleted: true }} onOpen={() => {}} />);
    expect(screen.getByText("Forked from a deleted chat")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("names the one fork from the original, and counts several and opens to them", () => {
    const onOpen = vi.fn();
    const { rerender } = render(<ChatBranchMarker branches={[{ conversationId: "b1", title: "edited once" }]} onOpen={onOpen} />);
    expect(document.querySelector(".k-chat-branch").textContent).toBe("Forked to edited once");
    rerender(<ChatBranchMarker branches={[{ conversationId: "b1", title: "edited once" }, { conversationId: "b2", title: "edited twice" }]} onOpen={onOpen} />);
    expect(screen.queryByRole("button", { name: "edited once" })).toBeNull();
    const count = screen.getByRole("button", { name: "2 forks" });
    expect(count.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(count);
    expect(count.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(within(screen.getByRole("list", { name: "Forks" })).getByRole("button", { name: "edited twice" }));
    expect(onOpen).toHaveBeenCalledWith("b2");
  });
});

const NOON = Date.UTC(2026, 9, 30, 14, 2);
const labels = (el) => within(el).getAllByRole("button").map((b) => b.getAttribute("aria-label"));

describe("the row under a person's message", () => {
  it("holds its time, then Fork, Edit and Copy, each as far as the chat offers it", () => {
    const calls = [];
    render(<ChatMessage msg={{ role: "user", content: "hello", ts: NOON }}
      onFork={() => calls.push("fork")} onEdit={() => calls.push("edit")} />);
    const meta = document.querySelector(".k-chat-turn--user .k-chat-turn__meta");
    expect(Array.from(meta.children).map((c) => c.tagName === "TIME" ? "time" : c.getAttribute("aria-label"))).toEqual(["time", "Fork", "Edit message", "Copy message"]);
    fireEvent.click(screen.getByRole("button", { name: "Fork" }));
    fireEvent.click(screen.getByRole("button", { name: "Edit message" }));
    expect(calls).toEqual(["fork", "edit"]);
  });

  it("names what each does when the button is pointed at", async () => {
    const user = userEvent.setup();
    render(<ChatMessage msg={{ role: "user", content: "hello" }} onFork={() => {}} onEdit={() => {}} />);
    await user.hover(screen.getByRole("button", { name: "Fork" }));
    expect((await screen.findByRole("tooltip")).textContent).toBe("Fork from here");
    await user.unhover(screen.getByRole("button", { name: "Fork" }));
    await user.hover(screen.getByRole("button", { name: "Edit message" }));
    await waitFor(() => expect(screen.getByRole("tooltip").textContent).toBe("Edit and send again"));
  });

  it("offers neither Fork nor Edit unless the chat does", () => {
    render(<ChatMessage msg={{ role: "user", content: "hello" }} />);
    expect(screen.queryByRole("button", { name: "Fork" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit message" })).toBeNull();
    expect(screen.getByRole("button", { name: "Copy message" })).toBeTruthy();
  });

  it("marks a message the conversation was rewound to as Edited beside its time, shown without pointing", () => {
    render(<ChatMessage msg={{ role: "user", content: "hello", ts: NOON, edited: true }} />);
    const time = document.querySelector(".k-chat-turn__time");
    expect(time.textContent).toMatch(/^Edited · /);
    expect(time.classList.contains("k-chat-turn__time--edited")).toBe(true);
    cleanup();
    render(<ChatMessage msg={{ role: "user", content: "hello", ts: NOON }} />);
    expect(document.querySelector(".k-chat-turn__time").textContent).not.toMatch(/Edited/);
  });

  it("keeps Fork and Edit on a voice message, whose words are its transcript", () => {
    const onEdit = vi.fn();
    render(<ChatMessage msg={{ role: "user", content: "start deepcave", voice: { id: "v1", duration: 2, peaks: [0.2, 0.4] } }} onFork={() => {}} onEdit={onEdit} />);
    expect(screen.getByRole("button", { name: "Fork" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Edit message" }));
    expect(onEdit).toHaveBeenCalledTimes(1);
  });

  it("outlines the message being edited", () => {
    render(<ChatMessage msg={{ role: "user", content: "hello" }} onEdit={() => {}} editing />);
    expect(document.querySelector(".k-chat-turn--user").classList.contains("k-is-editing")).toBe(true);
  });

  it("draws no row at all when rows are off", () => {
    render(<ChatMessage msg={{ role: "user", content: "hello", ts: NOON }} rows={false} onFork={() => {}} onEdit={() => {}} />);
    expect(document.querySelector(".k-chat-turn__meta")).toBeNull();
  });
});

describe("the row under an answer", () => {
  const finished = { role: "assistant", content: "hi", turnId: 5, ts: NOON };

  it("holds Fork, Retry and Copy, then the rating and the time", () => {
    const onFork = vi.fn();
    const onRetry = vi.fn();
    render(<ChatMessage msg={finished} onFork={onFork} onRetry={onRetry} onRate={() => {}} />);
    const meta = document.querySelector(".k-chat-turn--assistant .k-chat-turn__meta");
    expect(labels(meta).slice(0, 3)).toEqual(["Fork", "Retry", "Copy answer"]);
    expect(meta.querySelector(".k-chat-fb")).toBeTruthy();
    expect(meta.lastElementChild.tagName).toBe("TIME");
    fireEvent.click(screen.getByRole("button", { name: "Fork" }));
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect([onFork.mock.calls.length, onRetry.mock.calls.length]).toEqual([1, 1]);
  });

  it("names what Fork and Retry do when the button is pointed at", async () => {
    const user = userEvent.setup();
    render(<ChatMessage msg={finished} onFork={() => {}} onRetry={() => {}} />);
    await user.hover(screen.getByRole("button", { name: "Retry" }));
    expect((await screen.findByRole("tooltip")).textContent).toBe("Try this answer again");
  });

  it("offers neither Fork nor Retry unless the chat does", () => {
    render(<ChatMessage msg={finished} />);
    expect(screen.queryByRole("button", { name: "Fork" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });

  it("has no row while the answer is written, in a command's reply, or when rows are off", () => {
    const { rerender } = render(<ChatMessage msg={{ ...finished, live: true }} onFork={() => {}} onRetry={() => {}} />);
    expect(document.querySelector(".k-chat-turn__meta")).toBeNull();
    rerender(<ChatMessage msg={{ role: "assistant", content: "Thinking is on.", commandReply: true }} onFork={() => {}} />);
    expect(document.querySelector(".k-chat-turn__meta")).toBeNull();
    rerender(<ChatMessage msg={finished} rows={false} onFork={() => {}} />);
    expect(document.querySelector(".k-chat-turn__meta")).toBeNull();
  });
});

describe("Copy", () => {
  const writeText = vi.fn();
  const clipboard = (ok) => {
    writeText.mockImplementation(() => (ok ? Promise.resolve() : Promise.reject(new Error("denied"))));
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  };
  afterEach(() => { vi.useRealTimers(); });

  it("says Copied for two seconds, then Copy again", async () => {
    vi.useFakeTimers();
    clipboard(true);
    render(<ChatMessage msg={{ role: "user", content: "hello" }} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Copy message" })); });
    expect(writeText).toHaveBeenCalledWith("hello");
    expect(screen.getByRole("button", { name: "Copied" })).toBeTruthy();
    act(() => { vi.advanceTimersByTime(1999); });
    expect(screen.getByRole("button", { name: "Copied" })).toBeTruthy();
    act(() => { vi.advanceTimersByTime(1); });
    expect(screen.getByRole("button", { name: "Copy message" })).toBeTruthy();
  });

  it("says Couldn't copy when the browser refuses", async () => {
    clipboard(false);
    Object.defineProperty(document, "execCommand", { value: () => false, configurable: true });
    render(<ChatMessage msg={{ role: "user", content: "hello" }} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Copy message" })); });
    expect(screen.getByRole("button", { name: "Couldn’t copy" })).toBeTruthy();
  });
});

describe("ChatThread offering the actions", () => {
  const thread = [
    { role: "user", content: "first", ts: NOON },
    { role: "assistant", content: "one", turnId: 11, ts: NOON },
    { role: "user", content: "second", ts: NOON },
    { role: "assistant", content: "two", turnId: 12, ts: NOON },
    { role: "assistant", content: "unrecorded" },
  ];

  it("hands each action the place of its message, and Fork only to a recorded answer", () => {
    const onFork = vi.fn();
    const onEdit = vi.fn();
    const onRetry = vi.fn();
    render(<ChatThread messages={thread} onFork={onFork} onEdit={onEdit} onRetry={onRetry} />);
    fireEvent.click(screen.getAllByRole("button", { name: "Fork" })[2]);
    fireEvent.click(screen.getAllByRole("button", { name: "Fork" })[3]);
    expect(onFork.mock.calls.map(([i]) => i)).toEqual([2, 3]);
    expect(screen.getAllByRole("button", { name: "Fork" })).toHaveLength(4);
    fireEvent.click(screen.getAllByRole("button", { name: "Edit message" })[1]);
    expect(onEdit).toHaveBeenCalledWith(2);
    fireEvent.click(screen.getAllByRole("button", { name: "Retry" })[0]);
    expect(onRetry).toHaveBeenCalledWith(1);
  });

  it("draws a wake's message as its source, with no row of a person's, and still lets its answer fork and retry", () => {
    const source = { kind: "schedule", title: "Morning check", at: "2026-10-30T08:00:00Z" };
    render(<ChatThread messages={[
      { role: "user", content: "check the servers", source, ts: NOON },
      { role: "assistant", content: "All up.", turnId: 7, unattended: true, source, ts: NOON },
    ]} onFork={() => {}} onEdit={() => {}} onRetry={() => {}} />);
    expect(screen.queryByRole("button", { name: "Edit message" })).toBeNull();
    expect(screen.getAllByRole("button", { name: "Fork" })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Retry" })).toHaveLength(1);
  });

  it("draws no rows when they are off", () => {
    render(<ChatThread messages={thread} rows={false} onFork={() => {}} onEdit={() => {}} onRetry={() => {}} />);
    expect(document.querySelector(".k-chat-turn__meta")).toBeNull();
  });

  it("fades what follows the message being edited and leaves what precedes it", () => {
    render(<ChatThread messages={thread} editingIndex={2} onEdit={() => {}} />);
    const faded = document.querySelector(".k-chat-thread__rewound");
    expect(faded.textContent).toContain("two");
    expect(faded.textContent).not.toContain("second");
    expect(faded.textContent).not.toContain("one");
    expect(document.querySelector(".k-chat-thread").textContent).toContain("one");
  });

  it("fades nothing when no message is being edited", () => {
    render(<ChatThread messages={thread} />);
    expect(document.querySelector(".k-chat-thread__rewound")).toBeNull();
  });
});

describe("the conversation list", () => {
  const at = (id, lastActivity, extra = {}) => ({ id, title: id, messages: [], lastActivity, ...extra });
  const from = (id, extra = {}) => ({ conversationId: id, title: id, ...extra });

  it("puts a branch under its original and the family where its newest member stands", () => {
    // Newest activity first, as the list arrives: a branch of "old" is the newest chat of all.
    const rows = groupConversations([
      at("branch", 50, { branchedFrom: from("old") }),
      at("other", 40),
      at("old", 10),
      at("sub", 5, { branchedFrom: from("branch") }),
    ]);
    expect(rows.map((r) => [r.convo.id, r.depth])).toEqual([["old", 0], ["branch", 1], ["sub", 2], ["other", 0]]);
  });

  it("leaves a list without branches as it came", () => {
    const rows = groupConversations([at("a", 3), at("b", 2), at("c", 1)]);
    expect(rows.map((r) => [r.convo.id, r.depth])).toEqual([["a", 0], ["b", 0], ["c", 0]]);
  });

  it("stands a branch at the top level when its original is deleted or not listed", () => {
    const rows = groupConversations([
      at("gone", 30, { branchedFrom: from("", { deleted: true }) }),
      at("elsewhere", 20, { branchedFrom: from("not-listed") }),
      at("plain", 10),
    ]);
    expect(rows.map((r) => [r.convo.id, r.depth])).toEqual([["gone", 0], ["elsewhere", 0], ["plain", 0]]);
  });

  it("draws the history list with the branch indented under its original", () => {
    render(<ChatHistory activeId="b" onPick={() => {}} onDelete={() => {}} convos={[
      at("o", 20), at("b", 10, { title: "edited", branchedFrom: from("o") }),
    ]} />);
    fireEvent.click(screen.getByRole("button", { name: "Chat history" }));
    const rows = Array.from(document.querySelectorAll(".k-chat-hist__row"));
    expect(rows.map((r) => r.querySelector(".k-chat-hist__title").textContent)).toEqual(["o", "edited"]);
    expect(rows[0].classList.contains("k-chat-hist__row--branch")).toBe(false);
    expect(rows[1].classList.contains("k-chat-hist__row--branch")).toBe(true);
  });
});

// ---------- Chat ----------

const ORIGINAL = {
  id: "orig", think: false,
  entries: [
    turn(11, "my first question", "first answer"),
    turn(12, "ok keep it, and start it", "DeepCave is starting", { tools: [
      { tool: "edit_setting", confirmation: { handle: "h-kept", verb: "set", kind: "edit", edits: [EDIT], summary: "Set executable_arguments of DeepCave", resolution: { status: "kept" } } },
      { tool: "edit_setting", confirmation: { handle: "h-open", verb: "set", kind: "edit", edits: [EDIT], summary: "Set world name" } },
      { tool: "start", confirmation: { handle: "h-ran", verb: "start", summary: "Started DeepCave", resolution: { status: "confirmed" } } },
    ] }),
  ],
  branches: [],
};

/** A client with the conversation calls these flows make; every other call stays pending. */
function actingClient({ detail = ORIGINAL, turns = [] } = {}) {
  const forkDetail = {
    id: "br", think: false,
    branchedFrom: { conversationId: "orig", title: "my first question", throughRecordId: 11 },
    entries: [{ ...detail.entries[0], conversationId: "orig" }],
  };
  const impl = {
    health: () => Promise.resolve({ status: "ok", registered: true }),
    conversations: vi.fn(() => Promise.resolve([])),
    conversation: vi.fn((id) => Promise.resolve(id === "br" ? forkDetail : detail)),
    branchConversation: vi.fn(() => Promise.resolve({
      id: "br", title: "my first question", createdAt: "2026-10-30T12:00:00Z", lastActivityAt: "2026-10-30T12:00:00Z", turnCount: 0, think: false,
      branchedFrom: { conversationId: "orig", title: "my first question", throughRecordId: 11 },
    })),
    turn: vi.fn(async (_body, { onEvent }) => { onEvent({ type: "turn.final", text: "sent", recordId: 31 }); }),
    stopTurn: vi.fn(() => Promise.resolve(null)),
    turns: vi.fn(() => Promise.resolve(turns)),
    follow: vi.fn(() => new Promise(() => {})),
    commands: vi.fn(() => Promise.resolve([])),
  };
  return new Proxy(impl, {
    get: (target, prop) => (prop in target ? target[prop] : prop === "declines" || prop === "then" ? undefined : () => new Promise(() => {})),
  });
}

function renderChat(client, props = {}) {
  const storageKey = conversationsKey("p", "a");
  localStorage.setItem(storageKey, JSON.stringify([{ id: "orig", title: "my first question", messages: [], remote: true, loaded: false, hostId: "a" }]));
  return render(
    <Chat docked user={{ userId: "p" }} assistantHost={{ id: "a", name: "Assistant" }} clientFor={() => client} authed {...props} />,
  );
}

const composer = () => screen.getByPlaceholderText(/Message the assistant/);
const editButtons = () => screen.getAllByRole("button", { name: "Edit message" });
const STRIP = "Editing a message · what follows it is rewound when you send";

async function loaded() {
  await screen.findByText((_, el) => !!el && el.classList.contains("k-chat-turn__answer") && el.textContent === "DeepCave is starting");
}

/** The turn request stays open, as an answer being written does, so what the chat shows meanwhile can be read. */
const holdOpen = (client) => client.turn.mockImplementation(() => new Promise(() => {}));

describe("Chat editing a message", () => {
  it("puts the message in the composer, outlines the bubble, fades what follows and says what the send does", async () => {
    renderChat(actingClient());
    await loaded();
    fireEvent.click(editButtons()[1]);
    expect(composer().value).toBe("ok keep it, and start it");
    expect(screen.getByText(STRIP)).toBeTruthy();
    const bubbles = document.querySelectorAll(".k-chat-turn--user");
    expect(bubbles[0].classList.contains("k-is-editing")).toBe(false);
    expect(bubbles[1].classList.contains("k-is-editing")).toBe(true);
    expect(document.querySelector(".k-chat-thread__rewound").textContent).toContain("DeepCave is starting");
    expect(document.querySelector(".k-chat-thread__rewound").textContent).not.toContain("first answer");
  });

  it("sets a draft aside and restores it when the cross or Escape stops editing, changing nothing", async () => {
    const client = actingClient();
    renderChat(client);
    await loaded();
    fireEvent.change(composer(), { target: { value: "half a thought" } });
    fireEvent.click(editButtons()[0]);
    expect(composer().value).toBe("my first question");
    fireEvent.click(screen.getByRole("button", { name: "Stop editing" }));
    expect(composer().value).toBe("half a thought");
    expect(screen.queryByText(STRIP)).toBeNull();
    expect(document.querySelector(".k-chat-thread__rewound")).toBeNull();
    fireEvent.click(editButtons()[0]);
    fireEvent.keyDown(composer(), { key: "Escape" });
    expect(composer().value).toBe("half a thought");
    expect(screen.queryByText(STRIP)).toBeNull();
    expect(client.turn).not.toHaveBeenCalled();
    expect(screen.getByText("DeepCave is starting")).toBeTruthy();
  });

  it("edits one message at a time and keeps the first draft through a second edit", async () => {
    renderChat(actingClient());
    await loaded();
    fireEvent.change(composer(), { target: { value: "half a thought" } });
    fireEvent.click(editButtons()[0]);
    fireEvent.click(editButtons()[1]);
    expect(composer().value).toBe("ok keep it, and start it");
    const bubbles = document.querySelectorAll(".k-chat-turn--user");
    expect(bubbles[0].classList.contains("k-is-editing")).toBe(false);
    expect(bubbles[1].classList.contains("k-is-editing")).toBe(true);
    fireEvent.keyDown(composer(), { key: "Escape" });
    expect(composer().value).toBe("half a thought");
  });

  it("warns once on Send, with what still holds after the message, and rewinds this conversation to the turn before it", async () => {
    const client = actingClient();
    holdOpen(client);
    renderChat(client);
    await loaded();
    fireEvent.click(editButtons()[1]);
    fireEvent.change(composer(), { target: { value: "ok keep it, and start it now" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Rewind and send?")).toBeTruthy();
    expect(within(dialog).getByText("Everything after this message leaves the conversation.")).toBeTruthy();
    expect(within(dialog).getByText("These happened after it and still hold; the assistant is told about them.")).toBeTruthy();
    expect(within(dialog).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Set executable_arguments of DeepCaveKept", "Started DeepCaveDone"]);
    expect(within(dialog).queryByText("The answer being written")).toBeNull();
    expect(client.turn).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole("button", { name: "Rewind and send" }));
    await waitFor(() => expect(client.turn).toHaveBeenCalled());
    expect(client.turn.mock.calls[0][0]).toMatchObject({ prompt: "ok keep it, and start it now", conversationId: "orig", rewindThrough: 11 });
    expect(client.branchConversation).not.toHaveBeenCalled();
    // Until the assistant answers, the rewound turn is gone and the new one is drawn streaming, as the edited message.
    expect(screen.queryByText("DeepCave is starting")).toBeNull();
    expect(screen.queryByText("ok keep it, and start it")).toBeNull();
    expect(screen.getByText("ok keep it, and start it now")).toBeTruthy();
    expect(screen.getByText("first answer")).toBeTruthy();
    expect(document.querySelector(".k-chat-turn--assistant:last-child")).toBeTruthy();
    expect(document.querySelector(".k-chat-turn__time--edited")).toBeTruthy();
    expect(screen.queryByText(STRIP)).toBeNull();
    expect(document.querySelector(".k-chat-branch")).toBeNull();
  });

  it("sends at once, with no warning, when nothing after the message holds and no answer runs", async () => {
    const client = actingClient({ detail: { ...ORIGINAL, entries: [turn(11, "my first question", "first answer"), turn(12, "and then", "second answer")] } });
    holdOpen(client);
    renderChat(client);
    await screen.findByText("second answer");
    fireEvent.click(editButtons()[1]);
    fireEvent.change(composer(), { target: { value: "and then, please" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(client.turn).toHaveBeenCalled());
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(client.turn.mock.calls[0][0]).toMatchObject({ prompt: "and then, please", rewindThrough: 11 });
  });

  it("keeps nothing when the first message is edited", async () => {
    const client = actingClient({ detail: { ...ORIGINAL, entries: [turn(11, "my first question", "first answer")] } });
    holdOpen(client);
    renderChat(client);
    await screen.findByText("first answer");
    fireEvent.click(editButtons()[0]);
    fireEvent.change(composer(), { target: { value: "my first question, better" } });
    fireEvent.keyDown(composer(), { key: "Enter" });
    await waitFor(() => expect(client.turn).toHaveBeenCalled());
    expect(client.turn.mock.calls[0][0]).toMatchObject({ prompt: "my first question, better", rewindThrough: 0 });
  });

  it("returns to the composer with the text kept when the warning is cancelled", async () => {
    const client = actingClient();
    renderChat(client);
    await loaded();
    fireEvent.click(editButtons()[1]);
    fireEvent.change(composer(), { target: { value: "changed" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(composer().value).toBe("changed");
    expect(screen.getByText(STRIP)).toBeTruthy();
    expect(client.turn).not.toHaveBeenCalled();
    expect(screen.getByText("DeepCave is starting")).toBeTruthy();
  });

  it("restores the draft after sending the edit", async () => {
    const client = actingClient();
    renderChat(client);
    await loaded();
    fireEvent.change(composer(), { target: { value: "half a thought" } });
    fireEvent.click(editButtons()[0]);
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Rewind and send" }));
    await waitFor(() => expect(client.turn).toHaveBeenCalled());
    await waitFor(() => expect(composer().value).toBe("half a thought"));
  });

  it("names the answer being written in the warning, stops it, and rewinds to the last recorded turn", async () => {
    const running = { turnId: "t1", conversationId: "orig", prompt: "a third message", state: "running" };
    const client = actingClient({ detail: { ...ORIGINAL, entries: [turn(11, "my first question", "first answer"), turn(12, "and then", "second answer")] }, turns: [running] });
    renderChat(client);
    await screen.findByText("a third message");
    fireEvent.click(editButtons()[2]);
    expect(composer().value).toBe("a third message");
    fireEvent.change(composer(), { target: { value: "a better third message" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["The answer being writtenstops first"]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Rewind and send" }));
    await waitFor(() => expect(client.turn).toHaveBeenCalled());
    expect(client.stopTurn).toHaveBeenCalledWith("t1");
    expect(client.turn.mock.calls[0][0]).toMatchObject({ prompt: "a better third message", conversationId: "orig", rewindThrough: 12 });
  });

  it("puts the transcript back and says why when the assistant no longer holds the cut", async () => {
    const client = actingClient();
    client.turn.mockImplementation(() => Promise.reject(Object.assign(new Error("HTTP 400"), { code: 400, status: 400, envCode: "rewind-unknown", userMessage: "" })));
    renderChat(client);
    await loaded();
    fireEvent.click(editButtons()[1]);
    fireEvent.change(composer(), { target: { value: "changed" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Rewind and send" }));
    expect(await screen.findByText(/is no longer in the conversation, so it can’t be sent again/)).toBeTruthy();
    expect(screen.getByText("DeepCave is starting")).toBeTruthy();
    expect(screen.getByText("ok keep it, and start it")).toBeTruthy();
    expect(screen.queryByText("changed")).toBeNull();
  });
});

describe("Chat retrying an answer", () => {
  it("raises the warning, with no composer, and sends the same message with the same cut", async () => {
    const client = actingClient();
    holdOpen(client);
    renderChat(client);
    await loaded();
    fireEvent.click(screen.getAllByRole("button", { name: "Retry" })[1]);
    expect(screen.queryByText(STRIP)).toBeNull();
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Retry this answer?")).toBeTruthy();
    expect(within(dialog).getAllByRole("listitem")).toHaveLength(2);
    fireEvent.click(within(dialog).getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(client.turn).toHaveBeenCalled());
    expect(client.turn.mock.calls[0][0]).toMatchObject({ prompt: "ok keep it, and start it", conversationId: "orig", rewindThrough: 11 });
    expect(client.branchConversation).not.toHaveBeenCalled();
    expect(screen.queryByText("DeepCave is starting")).toBeNull();
    // The same message again is not an edit.
    expect(document.querySelector(".k-chat-turn__time--edited")).toBeNull();
  });

  it("sends at once when nothing after holds", async () => {
    const client = actingClient({ detail: { ...ORIGINAL, entries: [turn(11, "my first question", "first answer")] } });
    holdOpen(client);
    renderChat(client);
    await screen.findByText("first answer");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(client.turn).toHaveBeenCalled());
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(client.turn.mock.calls[0][0]).toMatchObject({ prompt: "my first question", rewindThrough: 0 });
  });

  it("sends a wake's prompt as the person's own message", async () => {
    const source = { kind: "schedule", scheduleId: "s1", title: "Morning check" };
    const client = actingClient({ detail: { ...ORIGINAL, entries: [turn(11, "my first question", "first answer"), turn(12, "check the servers", "All four are up.", { unattended: true, source })] } });
    holdOpen(client);
    renderChat(client);
    await screen.findByText("All four are up.");
    fireEvent.click(screen.getAllByRole("button", { name: "Retry" })[1]);
    await waitFor(() => expect(client.turn).toHaveBeenCalled());
    expect(client.turn.mock.calls[0][0]).toMatchObject({ prompt: "check the servers", conversationId: "orig", rewindThrough: 11 });
  });
});

describe("Chat forking", () => {
  it("forks from a person's message at the turn before it and puts the message in the fork's composer, sending nothing", async () => {
    const client = actingClient();
    renderChat(client);
    await loaded();
    fireEvent.click(screen.getAllByRole("button", { name: "Fork" })[2]);
    await waitFor(() => expect(client.branchConversation).toHaveBeenCalledWith("orig", { throughRecordId: 11 }));
    await waitFor(() => expect(document.querySelector(".k-chat-branch")?.textContent).toBe("Forked from my first question"));
    expect(composer().value).toBe("ok keep it, and start it");
    expect(client.turn).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("forks from the first message with nothing kept", async () => {
    const client = actingClient();
    renderChat(client);
    await loaded();
    fireEvent.click(screen.getAllByRole("button", { name: "Fork" })[0]);
    await waitFor(() => expect(client.branchConversation).toHaveBeenCalledWith("orig", {}));
    await waitFor(() => expect(composer().value).toBe("my first question"));
  });

  it("forks from an answer through that answer's turn and leaves the composer empty", async () => {
    const client = actingClient();
    renderChat(client);
    await loaded();
    fireEvent.click(screen.getAllByRole("button", { name: "Fork" })[3]);
    await waitFor(() => expect(client.branchConversation).toHaveBeenCalledWith("orig", { throughRecordId: 12 }));
    await waitFor(() => expect(document.querySelector(".k-chat-branch")).toBeTruthy());
    expect(composer().value).toBe("");
    expect(client.turn).not.toHaveBeenCalled();
  });

  it("leaves an edit in progress when it forks, with the draft set aside back in the composer first", async () => {
    renderChat(actingClient());
    await loaded();
    fireEvent.click(editButtons()[0]);
    fireEvent.click(screen.getAllByRole("button", { name: "Fork" })[3]);
    await waitFor(() => expect(document.querySelector(".k-chat-branch")).toBeTruthy());
    expect(screen.queryByText(STRIP)).toBeNull();
    expect(composer().value).toBe("");
  });

  it("says so in the chat when the fork cannot be made, and stays where it is", async () => {
    const client = actingClient();
    client.branchConversation.mockRejectedValueOnce(Object.assign(new Error("no"), { userMessage: "That turn is not in this chat." }));
    renderChat(client);
    await loaded();
    fireEvent.click(screen.getAllByRole("button", { name: "Fork" })[3]);
    expect(await screen.findByText("That turn is not in this chat.")).toBeTruthy();
    expect(document.querySelector(".k-chat-branch")).toBeNull();
  });

  it("is not offered in a sub-agent's conversation, which still has Edit and Retry", async () => {
    const detail = { ...ORIGINAL, subagent: { id: "orig", parentId: "parent", parentTitle: "Server health", description: "Backups", state: "reported", createdAt: "2026-10-30T10:00:00Z" } };
    renderChat(actingClient({ detail }));
    await loaded();
    expect(screen.queryByRole("button", { name: "Fork" })).toBeNull();
    expect(screen.getAllByRole("button", { name: "Edit message" }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: "Retry" }).length).toBeGreaterThan(0);
  });
});

describe("Chat where the assistant cannot fork", () => {
  it("offers Edit and Retry but no Fork", async () => {
    const client = actingClient();
    const plain = new Proxy(client, { get: (target, prop) => (prop === "branchConversation" ? undefined : target[prop]) });
    renderChat(plain);
    await loaded();
    expect(screen.queryByRole("button", { name: "Fork" })).toBeNull();
    expect(screen.getAllByRole("button", { name: "Edit message" }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: "Retry" }).length).toBeGreaterThan(0);
  });
});

describe("Chat in a room's conversation", () => {
  it("has no row under any message, and no Copy", async () => {
    renderChat(actingClient(), { branchable: (c) => c.id !== "orig" });
    await loaded();
    expect(document.querySelector(".k-chat-turn__meta")).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit message" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Fork" })).toBeNull();
  });
});

describe("Chat showing an original with forks", () => {
  it("puts the marker under the forked message and counts several", async () => {
    const detail = { ...ORIGINAL, branches: [
      { conversationId: "b1", title: "ok keep it, and start it now", throughRecordId: 11 },
      { conversationId: "b2", title: "ok keep it, and start it please", throughRecordId: 11 },
    ] };
    renderChat(actingClient({ detail }));
    await loaded();
    expect(screen.getByRole("button", { name: "2 forks" })).toBeTruthy();
  });
});
