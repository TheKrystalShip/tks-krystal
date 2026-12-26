import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Chat } from "@thekrystalship/krystal-chat";
import { ChatThread } from "../src/chat/ChatThread.jsx";
import { conversationsKey, reduceTurnFrame, scaffoldHistory } from "../src/chat/conversation.js";

afterEach(() => { cleanup(); localStorage.clear(); });

// As a live run served them: the call's class is `write`, its result the child as it stood.
const CARD = { id: "sa_1", parentId: "c1", description: "List game servers", state: "working", createdAt: "2026-12-01T19:31:19Z" };
const ARGS = { agent: "general", description: "List game servers", prompt: "List all game servers in the cluster" };
const REPORT = { kind: "subagent-report", id: "sa_1", title: "List game servers", text: "valheim, terraria and factorio." };
const ENVELOPE = "<background-result kind=\"subagent\" sessionID=\"sa_1\" state=\"completed\" description=\"List game servers\">\nvalheim, terraria and factorio.\n</background-result>";

describe("a subagent call whose tool class is write", () => {
  it("is counted as a sub-agent asked, never as a change, and draws its line and its card (the live frames)", () => {
    const out = [
      { type: "tool.started", callId: "k1", tool: "subagent", class: "write", title: "Subagent \"List game servers\"", arguments: ARGS },
      { type: "tool.success", callId: "k1", tool: "subagent", class: "write", text: "The subagent is working in the background", card: CARD, durationMs: 10000 },
      { type: "turn.final", text: "Started it.", outcome: "ok" },
    ].reduce((m, f) => reduceTurnFrame(m, f), [{ role: "user", content: "go" }, { role: "assistant", content: "Started it.", live: true }]);
    render(<ChatThread messages={[{ ...out[0] }, { ...out[1], live: false, startedAt: 1, endedAt: 11000 }]} />);
    expect(screen.queryByText(/change/)).toBeNull();
    expect(screen.getByText(/asked 1 sub-agent/i)).toBeTruthy();
    expect(screen.getByText("List game servers").closest(".k-chat-card")).toBeTruthy();
  });

  it("is the same from the stored history", () => {
    const out = scaffoldHistory([{
      kind: "turn", createdAt: "2026-12-01T19:31:30Z", startedAt: "2026-12-01T19:31:19Z", recordId: 1,
      turn: { prompt: "go", final: "Started it.", outcome: "ok", tools: [{ tool: "subagent", class: "write", arguments: ARGS, card: CARD, summary: "The subagent is working", durationMs: 10000 }] },
    }]);
    render(<ChatThread messages={out} />);
    expect(screen.queryByText(/change/)).toBeNull();
    expect(screen.getByText(/asked 1 sub-agent/i)).toBeTruthy();
    expect(screen.getByText("List game servers").closest(".k-chat-card")).toBeTruthy();
  });
});

describe("a transcript a build kept before it knew sub-agents", () => {
  it("counts a subagent row by its tool, not as a change, even without what the call kept", () => {
    const row = { id: "k1", tool: "subagent", label: "Subagent", cls: "write", state: "done", summary: "working", durationMs: 10000 };
    render(<ChatThread messages={[{ role: "assistant", content: "Started it.", ts: 2, startedAt: 1, endedAt: 11000, tools: [row] }]} />);
    expect(screen.queryByText(/change/)).toBeNull();
  });

  it("is read again from the assistant when it is opened, and then draws the call's line and card", async () => {
    const old = { role: "assistant", content: "Started it.", ts: 2, tools: [{ id: "h0_0", tool: "subagent", label: "Subagent", cls: "write", state: "done", summary: "working" }] };
    localStorage.setItem(conversationsKey("p", "a"), JSON.stringify([{ id: "c1", title: "Servers", hostId: "a", remote: true, loaded: true, think: false, messages: [{ role: "user", content: "go", ts: 1 }, old] }]));
    const c = new Proxy({
      health: () => Promise.resolve({ status: "ok", registered: true }),
      conversations: vi.fn(() => Promise.resolve([])), commands: vi.fn(() => Promise.resolve([])), inbox: vi.fn(() => Promise.resolve([])),
      turns: vi.fn(() => Promise.resolve([])), streamId: () => null,
      conversation: vi.fn(() => Promise.resolve({ id: "c1", think: false, subagents: [CARD], entries: [{
        kind: "turn", createdAt: "2026-12-01T19:31:30Z", startedAt: "2026-12-01T19:31:19Z", recordId: 1,
        turn: { prompt: "go", final: "Started it.", outcome: "ok", tools: [{ tool: "subagent", class: "write", arguments: ARGS, card: CARD, summary: "working", durationMs: 10000 }] },
      }] })),
    }, { get: (t, p) => (p in t ? t[p] : p === "declines" || p === "then" ? undefined : () => new Promise(() => {})) });
    render(<Chat docked user={{ userId: "p" }} assistantHost={{ id: "a", name: "Assistant" }} clientFor={() => c} authed />);
    // Its card, and its row in the drawer while it works.
    expect(await screen.findAllByText("List game servers")).toHaveLength(2);
    expect(screen.getByText(/asked 1 sub-agent/i)).toBeTruthy();
  });
});

describe("a sub-agent's report", () => {
  it("is the report row, and never a generic wake, when it is a turn on the stored history", () => {
    const out = scaffoldHistory([{
      kind: "turn", createdAt: "2026-12-01T19:32:00Z", startedAt: "2026-12-01T19:31:50Z", recordId: 2,
      turn: { prompt: ENVELOPE, final: "Three servers.", outcome: "ok", unattended: true, source: REPORT },
    }]);
    render(<ChatThread messages={out} />);
    expect(screen.getByText(/^Report from List game servers/)).toBeTruthy();
    expect(screen.queryByText(/Subagent-report/)).toBeNull();
    expect(screen.queryByText(/background-result/)).toBeNull();
    expect(screen.getByText("valheim, terraria and factorio.")).toBeTruthy();
  });

  it("reads Report from its title without the envelope when the source carries no text", () => {
    const { text, ...bare } = REPORT;
    render(<ChatThread messages={[{ role: "user", content: ENVELOPE, ts: 1, source: bare }]} />);
    expect(screen.getByText(/^Report from List game servers/)).toBeTruthy();
    expect(screen.queryByText(/background-result/)).toBeNull();
  });

  function client(extra) {
    const impl = {
      health: () => Promise.resolve({ status: "ok", registered: true }),
      conversations: vi.fn(() => Promise.resolve([])),
      commands: vi.fn(() => Promise.resolve([])),
      inbox: vi.fn(() => Promise.resolve([])),
      streamId: () => null,
      ...extra,
    };
    return new Proxy(impl, {
      get: (t, p) => (p in t ? t[p] : p === "declines" || p === "then" ? undefined : () => new Promise(() => {})),
    });
  }
  const draw = (c) => {
    localStorage.setItem(conversationsKey("p", "a"), JSON.stringify([{ id: "c1", title: "Servers", hostId: "a", loaded: true, messages: [{ role: "user", content: "go", ts: 1 }, { role: "assistant", content: "On it.", ts: 2 }] }]));
    return render(<Chat docked user={{ userId: "p" }} assistantHost={{ id: "a", name: "Assistant" }} clientFor={() => c} authed />);
  };

  it("is the report row while the turn it starts is followed live", async () => {
    const c = client({
      turns: vi.fn(() => Promise.resolve([{ turnId: "t2", conversationId: "c1", prompt: ENVELOPE, state: "running", startedAt: "2026-12-01T19:32:00Z", unattended: true, source: REPORT }])),
      follow: vi.fn(() => new Promise(() => {})),
    });
    draw(c);
    expect(await screen.findByText(/^Report from List game servers/)).toBeTruthy();
    expect(screen.queryByText(/Subagent-report/)).toBeNull();
    expect(screen.queryByText(/background-result/)).toBeNull();
  });

  it("is the report row where it waits in the conversation's inbox, on the thread and on the drawer", async () => {
    const c = client({
      turns: vi.fn(() => Promise.resolve([{ turnId: "t1", conversationId: "c1", prompt: "go", state: "running", startedAt: "2026-12-01T19:30:00Z" }])),
      inbox: vi.fn(() => Promise.resolve([{ inputId: "r1", delivery: "queue", text: ENVELOPE, attachments: 0, createdAt: "2026-12-01T19:32:00Z", source: REPORT }])),
    });
    draw(c);
    await screen.findAllByText(/^Report from List game servers/);
    expect(screen.queryByText(/Subagent-report/)).toBeNull();
    expect(screen.queryByText(/background-result/)).toBeNull();
  });
});
