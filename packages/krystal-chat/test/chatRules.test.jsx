import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Chat } from "@thekrystalship/krystal-chat";
import { ChatThread } from "../src/chat/ChatThread.jsx";
import { conversationsKey, reduceTurnFrame, scaffoldHistory } from "../src/chat/conversation.js";

afterEach(() => { cleanup(); localStorage.clear(); });

const RULES = [
  { permission: "server.lifecycle", title: "Start and stop servers", allowed: false },
  { permission: "server.update", title: "Update servers", allowed: false },
  { permission: "*", title: "", allowed: false },
];
const allow = (rules, ...permissions) => rules.map((r) => (permissions.includes(r.permission) ? { ...r, allowed: true } : r));

// An assistant with nothing running on the open conversation, whose rules are `rules`; `emit` delivers an event-stream
// frame once the stream is open.
function client(rules, extra = {}) {
  let emit = null;
  const impl = {
    health: () => Promise.resolve({ status: "ok", registered: true }),
    conversations: vi.fn(() => Promise.resolve([])),
    commands: vi.fn(() => Promise.resolve([])),
    turns: vi.fn(() => Promise.resolve([])),
    inbox: vi.fn(() => Promise.resolve([])),
    conversationRules: vi.fn(() => Promise.resolve(rules)),
    setConversationRule: vi.fn((_id, permission, allowed) => Promise.resolve(
      rules.map((r) => (r.permission === permission ? { ...r, allowed } : r)))),
    events: ({ onEvent }) => { emit = onEvent; onEvent({ type: "hello" }); return new Promise(() => {}); },
    streamId: () => null,
    ...extra,
  };
  const proxy = new Proxy(impl, {
    get: (target, prop) => (prop in target ? target[prop] : prop === "declines" || prop === "then" ? undefined : () => new Promise(() => {})),
    has: (target, prop) => prop in target,
  });
  return { c: proxy, emit: (frame) => act(() => { emit(frame); }) };
}

const draw = (c) => {
  localStorage.setItem(conversationsKey("p", "a"), JSON.stringify([{
    id: "c1", title: "Servers", hostId: "a", loaded: true,
    messages: [{ role: "user", content: "how is terraria", ts: 1 }, { role: "assistant", content: "Up.", ts: 2 }],
  }]));
  return render(<Chat docked user={{ userId: "p" }} assistantHost={{ id: "a", name: "Assistant" }} clientFor={() => c} authed />);
};

describe("a conversation's own rules", () => {
  it("are not offered where the agent has none", async () => {
    const { c } = client([]);
    draw(c);
    await waitFor(() => expect(c.conversationRules).toHaveBeenCalled());
    await act(async () => {});
    expect(screen.queryByRole("button", { name: "Rules here" })).toBeNull();
  });

  it("lists the rules in the drawer the Rules here button opens, and a switch allows one", async () => {
    const { c } = client(RULES);
    draw(c);

    fireEvent.click(await screen.findByRole("button", { name: "Rules here" }));
    const sheet = await screen.findByRole("dialog");
    expect(within(sheet).getByText("In this conversation, whoever is watching")).toBeTruthy();
    expect(within(sheet).getAllByText("Otherwise asks you each time")).toHaveLength(2);
    expect(within(sheet).getByText("Nothing here waits for you")).toBeTruthy();

    fireEvent.click(within(sheet).getByRole("switch", { name: "Update servers" }));
    expect(c.setConversationRule).toHaveBeenCalledWith("c1", "server.update", true);
    await waitFor(() => expect(within(sheet).getByRole("switch", { name: "Update servers" }).getAttribute("aria-checked")).toBe("true"));
    expect(within(sheet).getAllByText("Otherwise asks you each time")).toHaveLength(1);
  });

  it("puts a switch back and says so when the change does not go through", async () => {
    const { c } = client(RULES, {
      setConversationRule: vi.fn(() => Promise.reject(Object.assign(new Error("no"), { userMessage: "The assistant refused it" }))),
    });
    draw(c);

    fireEvent.click(await screen.findByRole("button", { name: "Rules here" }));
    const sheet = await screen.findByRole("dialog");
    const every = within(sheet).getByRole("switch", { name: "Allow every ask in this conversation" });
    fireEvent.click(every);
    expect((await within(sheet).findByRole("alert")).textContent).toBe("Not changed: The assistant refused it");
    expect(every.getAttribute("aria-checked")).toBe("false");
  });

  it("counts the rules allowed on the drawer's bar, and stands while any is", async () => {
    const { c } = client(allow(RULES, "server.lifecycle", "server.update"));
    draw(c);

    expect(await screen.findByText("2 rules here")).toBeTruthy();
  });

  it("follows a change to the rules made on another surface", async () => {
    const { c, emit } = client(RULES);
    draw(c);
    await screen.findByRole("button", { name: "Rules here" });
    expect(screen.queryByText("1 rule here")).toBeNull();

    emit({ type: "conversation.rules", conversationId: "c1", rules: allow(RULES, "server.update") });
    expect(await screen.findByText("1 rule here")).toBeTruthy();

    emit({ type: "conversation.rules", conversationId: "c1", rules: allow(RULES, "server.update", "*") });
    expect(await screen.findByText("Every ask allowed here")).toBeTruthy();

    emit({ type: "conversation.rules", conversationId: "c1", rules: RULES });
    await waitFor(() => expect(screen.queryByText("Every ask allowed here")).toBeNull());
    expect(document.querySelector(".k-chat-changes")).toBeNull();
  });

  it("offers no rules where the assistant's client has no routes for them", async () => {
    const { c } = client(RULES, { conversationRules: undefined, setConversationRule: undefined });
    draw(c);
    await screen.findByText("Up.");
    expect(screen.queryByRole("button", { name: "Rules here" })).toBeNull();
  });
});

describe("what ran without asking, and what nobody started", () => {
  const run = (frames) => frames.reduce((m, f) => reduceTurnFrame(m, f),
    [{ role: "user", content: "update every server" }, { role: "assistant", content: "", live: true }]);

  it("says a step the conversation's rules allowed was allowed here", () => {
    const msgs = run([
      { type: "turn.admitted", turnId: "t1", conversationId: "c1" },
      { type: "tool.started", callId: "k1", tool: "update_server", title: "Updated terraria" },
      { type: "tool.success", callId: "k1", tool: "update_server", text: "done", outcome: "1.4.4.9", allowedHere: true },
      { type: "turn.final", text: "Updated.", outcome: "ok" },
    ]).map((m) => ({ ...m, live: false }));
    render(<ChatThread messages={msgs} />);
    fireEvent.click(screen.getByRole("button", { expanded: false }));
    expect(screen.getByRole("listitem").textContent).toContain("Updated terraria · 1.4.4.9 · allowed here");
  });

  it("draws a rule switched in the drawer as a line among the turns, and its taking back", async () => {
    const { c } = client(RULES);
    draw(c);

    fireEvent.click(await screen.findByRole("button", { name: "Rules here" }));
    const sheet = await screen.findByRole("dialog");
    fireEvent.click(within(sheet).getByRole("switch", { name: "Update servers" }));
    expect(await screen.findByText("Allowed here: Update servers")).toBeTruthy();

    fireEvent.click(within(sheet).getByRole("switch", { name: "Update servers" }));
    expect(await screen.findByText("No longer allowed here: Update servers")).toBeTruthy();
  });

  it("draws no line for a rule the assistant refused to change", async () => {
    const { c } = client(RULES, { setConversationRule: vi.fn(() => Promise.reject(Object.assign(new Error("x"), { userMessage: "No." }))) });
    draw(c);

    fireEvent.click(await screen.findByRole("button", { name: "Rules here" }));
    const sheet = await screen.findByRole("dialog");
    fireEvent.click(within(sheet).getByRole("switch", { name: "Update servers" }));
    await screen.findByText("Not changed: No.");
    expect(screen.queryByText(/Allowed here/)).toBeNull();
  });

  it("states a rule's change from the conversation's history, with its moment", () => {
    const out = scaffoldHistory([
      { kind: "turn", startedAt: "2026-12-01T10:00:00Z", createdAt: "2026-12-01T10:00:05Z", turn: { prompt: "p", final: "Up.", outcome: "ok", tools: [] } },
      { kind: "rule", createdAt: "2026-12-01T20:20:00Z", rule: { permission: "server.lifecycle", title: "Start and stop servers", allowed: true } },
      { kind: "rule", createdAt: "2026-12-01T20:30:00Z", rule: { permission: "server.lifecycle", title: "Start and stop servers", allowed: false } },
      { kind: "rule", createdAt: "2026-12-01T20:40:00Z", rule: { permission: "*", title: "", allowed: true } },
    ]);
    expect(out.filter((m) => m.role === "rule").map((m) => [m.permission, m.allowed])).toEqual([
      ["server.lifecycle", true], ["server.lifecycle", false], ["*", true]]);
    render(<ChatThread messages={out} />);
    expect(screen.getByText("Allowed here: Start and stop servers")).toBeTruthy();
    expect(screen.getByText("No longer allowed here: Start and stop servers")).toBeTruthy();
    expect(screen.getByText("Allowed here: every ask")).toBeTruthy();
    const line = screen.getByText("Allowed here: Start and stop servers").closest(".k-chat-event");
    expect(line.querySelector(".k-chat-event__time").textContent).toMatch(/^· \d/);
  });

  it("reads an allowed-here call from the record, with no ask beside it", () => {
    const out = scaffoldHistory([{ kind: "turn", turn: {
      prompt: "p", final: "Updated.", outcome: "ok", unattended: true,
      tools: [{ tool: "update_server", title: "Updated terraria", summary: "done",
        permission: { reply: "here", request: { requestId: "r1", callId: "k1", tool: "update_server", permission: "server.update", patterns: [], always: [], title: "Update terraria" } } }],
    } }]);
    expect(out.some((m) => m.role === "ask")).toBe(false);
    expect(out.find((m) => m.role === "assistant").tools[0].allowedHere).toBe(true);
  });

  it("tags an answer nobody started once, at its head", () => {
    const msgs = run([
      { type: "turn.admitted", turnId: "t1", conversationId: "c1", unattended: true },
      { type: "text.delta", text: "Updating." },
    ]);
    expect(msgs[1].unattended).toBe(true);
    render(<ChatThread messages={msgs} />);
    expect(screen.getAllByText("On its own")).toHaveLength(1);
  });

  it("says a message sent while a run nobody started works waits for that run", async () => {
    const { c } = client(RULES, {
      turns: vi.fn(() => Promise.resolve([
        { turnId: "t1", conversationId: "c1", prompt: "Nightly updates", state: "running", startedAt: "2026-12-01T03:00:00Z", unattended: true },
      ])),
      inbox: vi.fn(() => Promise.resolve([
        { inputId: "in1", delivery: "queue", text: "skip valheim", messageId: "m2", attachments: 0, createdAt: "2026-12-01T03:01:00Z" },
      ])),
    });
    draw(c);

    expect(await screen.findByText("Waits for this run, then runs as you")).toBeTruthy();
  });
});
