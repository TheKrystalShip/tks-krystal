import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import {
  Chat, ChatChange, ChatChangeDiff, ChatChangesDock, ChatCommand, ChatThread, numberedDiff, reduceTurnFrame, scaffoldHistory, settleProposal,
} from "@thekrystalship/krystal-chat";

import { conversationsKey } from "../src/chat/conversation.js";
const LATER = "2999-01-01T00:00:00Z";
const PAST = "2000-01-01T00:00:00Z";

const EDIT = {
  path: "saves/server.properties",
  before: "difficulty=easy\nmax-players=10\n",
  after: "difficulty=easy\nmax-players=20\n",
};

/** A change entry as the transcript holds it. */
function change(cmdId, fields = {}) {
  return {
    role: "command", kind: "change", cmdId, token: "h-" + cmdId, verb: "set", subject: "max-players", target: "Survival",
    summary: "Set max-players of Survival", edits: [EDIT], state: "proposed", ...fields,
  };
}

const item = (msg) => ({ msg, title: msg.summary, marks: [msg.subject, msg.target] });

describe("the reducer and changes", () => {
  it("reads a change or an edit frame's kind and edits, and a frame without kind as a proposal", () => {
    const bubble = [{ role: "assistant", content: "", live: true }];
    const out = reduceTurnFrame(bubble, {
      type: "tool.confirmation", confirmation: {
        handle: "h1", verb: "set", subject: "max-players", target: "Survival",
        summary: "Set max-players of Survival", expiresAt: LATER, kind: "change", edits: [EDIT],
      },
    });
    expect(out[0]).toMatchObject({ role: "command", kind: "change", token: "h1", state: "proposed", edits: [EDIT] });
    const edit = reduceTurnFrame(bubble, { type: "tool.confirmation", confirmation: { handle: "h3", verb: "edit", kind: "edit", edits: [EDIT] } });
    expect(edit[0]).toMatchObject({ kind: "edit", edits: [EDIT], state: "proposed" });
    const plain = reduceTurnFrame(bubble, { type: "tool.confirmation", confirmation: { handle: "h2", verb: "restart", expiresAt: LATER } });
    expect(plain[0].kind).toBe("proposal");
    expect(plain[0].edits).toBeUndefined();
  });

  it("settles a change at its own end, with the resolution's words, and adds no outcome entry", () => {
    const msgs = [change("a"), change("b"), change("c")];
    let out = settleProposal(msgs, "h-a", { status: "kept" });
    out = settleProposal(out, "h-b", { status: "undone", result: "max-players is 10 again" });
    out = settleProposal(out, "h-c", { status: "failed", result: "max-players changed since" });
    expect(out.map((m) => m.state)).toEqual(["kept", "undone", "failed"]);
    expect(out[1].outcome).toBe("max-players is 10 again");
    expect(out[2].outcome).toBe("max-players changed since");
    expect(out.some((m) => m.role === "verify")).toBe(false);
  });

  it("restates a stored change or edit: resolved at its end, and undecided without a resolution however old", () => {
    const tool = (confirmation) => ({ tool: "set_setting", summary: "", confirmation });
    const base = { verb: "set", kind: "change", edits: [EDIT] };
    const out = scaffoldHistory([
      { kind: "turn", turn: { prompt: "p", final: "done", tools: [
        tool({ ...base, handle: "x", expiresAt: PAST }),
        tool({ ...base, handle: "y", resolution: { status: "undone", result: "put back" } }),
        tool({ ...base, kind: "edit", handle: "z" }),
        tool({ verb: "restart", handle: "p", expiresAt: PAST }),
      ] } },
    ]);
    const entries = out.filter((m) => m.role === "command");
    expect(entries.map((m) => [m.token, m.kind, m.state])).toEqual([
      ["x", "change", "proposed"], ["y", "change", "undone"], ["z", "edit", "proposed"], ["p", "proposal", "expired"],
    ]);
    expect(entries[1].outcome).toBe("put back");
  });
});

describe("the line-number gutter", () => {
  it("numbers a removed line in before and an added or kept one in after, from startLine", () => {
    const rows = numberedDiff({ path: "f", before: "a\nb\nc\n", after: "a\nB\nnew\nc\n", startLine: 221 });
    expect(rows.map((r) => [r.type, r.line])).toEqual([
      ["same", 221], ["del", 222], ["add", 222], ["add", 223], ["same", 224],
    ]);
    // An added line ahead of a removed one moves the two numberings apart.
    const apart = numberedDiff({ path: "f", before: "a\nx\nb\n", after: "a\nNEW\nx\n" });
    expect(apart.map((r) => [r.type, r.line])).toEqual([["same", 1], ["add", 2], ["same", 3], ["del", 3]]);
  });

  it("draws the numbers beside the lines and folds long unchanged runs", () => {
    const lines = Array.from({ length: 20 }, (_, i) => "k" + (i + 1) + "=v");
    const after = lines.slice();
    after[9] = "k10=changed";
    render(<ChatChangeDiff edit={{ path: "cfg/server.ini", before: lines.join("\n"), after: after.join("\n"), startLine: 101 }} />);
    const diff = screen.getByRole("group", { name: "Changes to server.ini" });
    expect(within(diff).getByText("6 unchanged lines")).toBeTruthy();
    const removed = within(diff).getByText("k10=v").closest(".k-chat-diff__line");
    const added = within(diff).getByText("k10=changed").closest(".k-chat-diff__line");
    expect(removed.querySelector(".k-chat-diff__num").textContent).toBe("110");
    expect(added.querySelector(".k-chat-diff__num").textContent).toBe("110");
    expect(within(diff).getByText("k11=v").closest(".k-chat-diff__line").querySelector(".k-chat-diff__num").textContent).toBe("111");
  });
});

describe("ChatChange", () => {
  it("is one row with the title, the path and the line count, and opens the dock at itself", () => {
    const onOpen = vi.fn();
    const msg = change("a");
    render(<ChatChange msg={msg} title={msg.summary} marks={["max-players", "Survival"]} onOpen={onOpen} />);
    const row = screen.getByRole("button", { name: /Set max-players of Survival/ });
    expect(within(row).getByText("max-players").tagName).toBe("B");
    expect(within(row).getByText("Survival").tagName).toBe("B");
    expect(within(row).getByText("saves/server.properties")).toBeTruthy();
    expect(within(row).getByText("+1")).toBeTruthy();
    expect(within(row).getByText("−1")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Keep" })).toBeNull();
    expect(screen.queryByText("Kept")).toBeNull();
    fireEvent.click(row);
    expect(onOpen).toHaveBeenCalledWith(msg);
  });

  it("never reads as decided because time passed", () => {
    render(<ChatChange msg={change("a", { expiresAt: PAST })} title="Set max-players of Survival" onOpen={() => {}} />);
    expect(screen.queryByText("Kept")).toBeNull();
    expect(screen.getByRole("button", { name: /Set max-players/ }).getAttribute("aria-haspopup")).toBe("dialog");
  });

  it("says how an edit ended in its own words", () => {
    const { rerender } = render(<ChatChange msg={change("a", { kind: "edit", state: "kept" })} title="Edit server.properties" />);
    expect(screen.getByText("Applied")).toBeTruthy();
    rerender(<ChatChange msg={change("a", { kind: "edit", state: "undone" })} title="Edit server.properties" />);
    expect(screen.getByText("Discarded")).toBeTruthy();
    rerender(<ChatChange msg={change("a", { kind: "edit", state: "failed", decision: "keep", outcome: "the file changed since" })} title="Edit server.properties" />);
    expect(screen.getByText("Apply failed")).toBeTruthy();
    expect(screen.getByText(/the file changed since/)).toBeTruthy();
  });

  it("says how it ended once decided", () => {
    const { rerender } = render(<ChatChange msg={change("a", { state: "kept" })} title="Set max-players of Survival" />);
    expect(screen.getByText("Kept")).toBeTruthy();
    rerender(<ChatChange msg={change("a", { state: "failed", outcome: "max-players changed since" })} title="Set max-players of Survival" />);
    expect(screen.getByText("Undo failed")).toBeTruthy();
    expect(screen.getByText(/max-players changed since/)).toBeTruthy();
    rerender(<ChatChange msg={change("a", { state: "deciding", decision: "undo", progress: "Writing the old value back" })} title="Set max-players of Survival" />);
    expect(screen.getByRole("status").textContent).toContain("Writing the old value back");
  });

});

describe("ChatChangesDock", () => {
  const two = () => [
    item(change("a")),
    item(change("b", { summary: "Set difficulty of Survival", subject: "difficulty",
      edits: [{ path: "saves/server.properties", before: "difficulty=easy\nx=1\n", after: "difficulty=normal\ny=2\n" }] })),
    item(change("c", { state: "kept" })),
  ];

  it("collapsed, counts the undecided changes and their lines", () => {
    render(<ChatChangesDock changes={two()} onKeep={() => {}} onUndo={() => {}} open={false} onOpenChange={() => {}} />);
    const summary = screen.getByRole("button", { name: /2 changes/ });
    expect(summary.getAttribute("aria-expanded")).toBe("false");
    expect(within(summary).getByText("+3")).toBeTruthy();
    expect(within(summary).getByText("−3")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("Keep all keeps oldest first, one at a time, and stops at the first failure", async () => {
    const results = { a: "kept", b: "failed", d: "kept" };
    const order = [];
    const pending = {};
    const onKeep = vi.fn((m) => { order.push(m.cmdId); return new Promise((r) => { pending[m.cmdId] = () => r(results[m.cmdId]); }); });
    const changes = [...two(), item(change("d", { kind: "edit" }))];
    render(<ChatChangesDock changes={changes} onKeep={onKeep} onUndo={() => {}} open={false} onOpenChange={() => {}} />);
    expect(screen.getByRole("button", { name: /3 changes/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Keep all" }));
    expect(order).toEqual(["a"]);
    pending.a();
    await waitFor(() => expect(order).toEqual(["a", "b"]));
    pending.b();
    await new Promise((r) => setTimeout(r, 0));
    expect(order).toEqual(["a", "b"]);
  });

  it("Undo all undoes every undecided one, newest first, one at a time", async () => {
    const order = [];
    let release;
    const onUndo = vi.fn((m) => { order.push(m.cmdId); return new Promise((r) => { release = r; }); });
    render(<ChatChangesDock changes={two()} onKeep={() => {}} onUndo={onUndo} open={false} onOpenChange={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Undo all" }));
    expect(order).toEqual(["b"]);
    release();
    await waitFor(() => expect(order).toEqual(["b", "a"]));
  });

  it("folds a failed one below with its reason, and counts it decided", () => {
    const changes = [item(change("a")), item(change("f", { kind: "edit", state: "failed", decision: "keep", outcome: "the file changed since" }))];
    render(<ChatChangesDock changes={changes} onKeep={() => {}} onUndo={() => {}} open onOpenChange={() => {}} />);
    const sheet = screen.getByRole("dialog", { name: "Changes" });
    expect(within(sheet).getByText(/1 undecided/)).toBeTruthy();
    const failed = within(sheet).getAllByRole("group", { name: "Set max-players of Survival" })[1];
    expect(within(failed).getByText(/Apply failed/)).toBeTruthy();
    expect(within(failed).getByText("the file changed since")).toBeTruthy();
    expect(within(failed).queryByRole("button")).toBeNull();
  });

  it("opens at a change, with its diff and its own Keep and Undo, the decided ones folded", () => {
    const onKeep = vi.fn();
    const onUndo = vi.fn();
    const onOpenChange = vi.fn();
    render(<ChatChangesDock changes={two()} onKeep={onKeep} onUndo={onUndo} open onOpenChange={onOpenChange} at="b" />);
    const sheet = screen.getByRole("dialog", { name: "Changes" });
    expect(within(sheet).getByText(/2 undecided/)).toBeTruthy();
    const b = within(sheet).getByRole("group", { name: "Set difficulty of Survival" });
    expect(document.activeElement).toBe(b);
    expect(within(b).getByRole("group", { name: "Changes to server.properties" })).toBeTruthy();
    fireEvent.click(within(b).getByRole("button", { name: "Undo" }));
    expect(onUndo).toHaveBeenCalledWith(expect.objectContaining({ cmdId: "b" }));
    const a = within(sheet).getAllByRole("group", { name: "Set max-players of Survival" });
    fireEvent.click(within(a[0]).getByRole("button", { name: "Keep" }));
    expect(onKeep).toHaveBeenCalledWith(expect.objectContaining({ cmdId: "a" }));
    // The kept one is folded: no diff and no buttons of its own.
    expect(within(a[1]).queryByRole("button")).toBeNull();
    expect(within(a[1]).getByText(/Kept/)).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("goes away once no change is undecided", () => {
    const onOpenChange = vi.fn();
    const { rerender } = render(<ChatChangesDock changes={[item(change("a"))]} onKeep={() => {}} onUndo={() => {}} open onOpenChange={onOpenChange} />);
    expect(screen.getByRole("button", { name: /1 change/ })).toBeTruthy();
    rerender(<ChatChangesDock changes={[item(change("a", { state: "kept" }))]} onKeep={() => {}} onUndo={() => {}} open onOpenChange={onOpenChange} />);
    expect(screen.queryByRole("button", { name: /1 change/ })).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe("Chat with changes", () => {
  function chatWith(messages) {
    const person = "p" + Math.random();
    const storageKey = conversationsKey(person, "a");
    localStorage.setItem(storageKey, JSON.stringify([{ id: "c1", title: "Survival", messages, loaded: true }]));
    const confirm = vi.fn((body) => Promise.resolve({ handle: body.token, decision: body.decision, status: body.decision === "keep" ? "kept" : "undone", text: "" }));
    const impl = { confirm, health: () => Promise.resolve({ status: "ok", registered: true }) };
    const client = new Proxy(impl, {
      get: (target, prop) => (prop in target ? target[prop] : prop === "declines" || prop === "then" ? undefined : () => new Promise(() => {})),
    });
    render(
      <Chat docked user={{ userId: person }} assistantHost={{ id: "a", name: "Assistant" }} clientFor={() => client} authed />,
    );
    return confirm;
  }

  it("keeps every undecided change through confirm, and the dock goes", async () => {
    const confirm = chatWith([
      { role: "user", content: "raise it", ts: Date.now() },
      { role: "assistant", content: "Done.", ts: Date.now() },
      change("a"), change("b"), change("c", { state: "undone" }),
    ]);
    fireEvent.click(await screen.findByRole("button", { name: "Keep all" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Keep all" })).toBeNull());
    expect(confirm.mock.calls.map(([body]) => body)).toEqual([
      { token: "h-a", decision: "keep", conversationId: "c1" }, { token: "h-b", decision: "keep", conversationId: "c1" },
    ]);
    expect(screen.getAllByText("Kept")).toHaveLength(2);
  });
});

describe("ChatCommand's icon buttons", () => {
  const meta = { label: "Restart", icon: "rotate-cw" };
  const msg = { role: "command", state: "proposed", verb: "restart", summary: "Restart Survival." };

  it("confirms on the second press of Confirm, and declines with Decline", () => {
    const onRun = vi.fn();
    const onDecline = vi.fn();
    render(<ChatCommand msg={msg} onRun={onRun} onDecline={onDecline} meta={meta} target="Survival" />);
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(onRun).not.toHaveBeenCalled();
    const armed = screen.getByRole("button", { name: "Confirm restart" });
    expect(armed.className).toContain("k-is-armed");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(armed);
    expect(onRun).toHaveBeenCalledWith(msg);
  });

  it("declines with its own icon button", () => {
    const onDecline = vi.fn();
    render(<ChatCommand msg={msg} onRun={() => {}} onDecline={onDecline} meta={meta} target="Survival" />);
    const decline = screen.getByRole("button", { name: "Decline" });
    expect(decline.className).toContain("k-iconbtn");
    fireEvent.click(decline);
    expect(onDecline).toHaveBeenCalledWith(msg);
  });
});

describe("a change on the row of the call that made it", () => {
  const row = (id, extra = {}) => ({ id, tool: "set_setting", label: "Set max-players of Survival", values: ["max-players", "Survival"],
    state: "done", summary: "Set it.", cls: "reversible", durationMs: 200, ...extra });
  const answer = (tools, extra = {}) => ({ role: "assistant", content: "Raised it.", startedAt: 1_000, endedAt: 15_000, tools, ...extra });
  const thread = (messages, props = {}) => render(<ChatThread messages={messages} {...props} />);

  it("keeps the id of the call that made it, live and restated", () => {
    const live = reduceTurnFrame([{ role: "assistant", content: "" }], { type: "tool.confirmation", callId: "c7", confirmation: { handle: "h", kind: "change", edits: [EDIT] } });
    expect(live[0].toolId).toBe("c7");
    const plain = reduceTurnFrame([{ role: "assistant", content: "" }], { type: "tool.confirmation", callId: "c8", confirmation: { handle: "p", verb: "restart" } });
    expect(plain[0].toolId).toBeUndefined();
    const out = scaffoldHistory([{ kind: "turn", turn: { prompt: "p", final: "done", tools: [
      { tool: "server_status", summary: "up" },
      { tool: "set_setting", summary: "", confirmation: { handle: "x", verb: "set", kind: "change", edits: [EDIT] } },
    ] } }]);
    const bubble = out.find((m) => m.role === "assistant");
    expect(out.find((m) => m.role === "command").toolId).toBe(bubble.tools[1].id);
  });

  it("is not drawn in the thread; the folded line counts it as an edit with its lines", () => {
    thread([{ role: "user", content: "raise it" }, answer([row("c1")]), change("a", { toolId: "c1" })]);
    expect(screen.queryByRole("button", { name: /Set max-players of Survival/ })).toBeNull();
    const toggle = screen.getByRole("button", { expanded: false });
    expect(toggle.textContent).toBe("Made 1 edit +1 −1· 14s");
  });

  it("carries its counts and opens to its diff; pressing the counts of an undecided one opens the dock at it", () => {
    const onOpenChange = vi.fn();
    const msg = change("a", { toolId: "c1" });
    thread([answer([row("r0", { cls: "read", tool: "server_status", label: "Status of Survival" }), row("c1")]), msg], { onOpenChange });
    const toggle = screen.getByRole("button", { expanded: false });
    expect(toggle.textContent).toContain("Used 1 read· 1 edit +1 −1");
    fireEvent.click(toggle);
    const item = screen.getAllByRole("listitem")[1];
    expect(within(item).getByText("+1")).toBeTruthy();
    fireEvent.click(within(item).getByRole("button", { name: "Show the diff" }));
    expect(within(item).getByRole("group", { name: "Changes to server.properties" })).toBeTruthy();
    fireEvent.click(within(item).getByRole("button", { name: /Open the changes at this one/ }));
    expect(onOpenChange).toHaveBeenCalledWith(msg);
  });

  it("says how it ended after its counts, with an undo's reason under it", () => {
    const { rerender } = thread([answer([row("c1")]), change("a", { toolId: "c1", state: "kept" })], { onOpenChange: () => {} });
    fireEvent.click(screen.getByRole("button", { expanded: false }));
    let item = screen.getByRole("listitem");
    expect(item.textContent).toContain("· kept");
    expect(within(item).queryByRole("button", { name: /Open the changes/ })).toBeNull();
    rerender(<ChatThread messages={[answer([row("c1")]), change("a", { toolId: "c1", state: "failed", outcome: "max-players changed since" })]} />);
    item = screen.getByRole("listitem");
    expect(item.textContent).toContain("· undo failed");
    expect(within(item).getByText("max-players changed since")).toBeTruthy();
  });

  it("finds its answer ahead of it while the turn streams", () => {
    const renderCommand = (m, i) => <ChatChange key={i} msg={m} title={m.summary} />;
    thread([{ role: "user", content: "raise it" }, change("a", { toolId: "c1" }), answer([row("c1", { state: "pending" })], { endedAt: undefined, content: "" })],
      { renderCommand });
    expect(screen.queryByText("saves/server.properties")).toBeNull();
  });

  it("is drawn where it stands when no row of its answer made it", () => {
    const renderCommand = (m, i) => <ChatChange key={i} msg={m} title={m.summary} />;
    thread([answer([row("c1")]), change("a", { toolId: "c9" }), change("b")], { renderCommand });
    expect(screen.getAllByText("saves/server.properties")).toHaveLength(2);
  });
});
