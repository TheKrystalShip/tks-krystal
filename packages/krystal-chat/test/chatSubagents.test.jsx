import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Chat } from "@thekrystalship/krystal-chat";
import { ChatThread } from "../src/chat/ChatThread.jsx";
import { conversationsKey } from "../src/chat/conversation.js";

afterEach(() => { cleanup(); localStorage.clear(); });

const WORKING = {
  id: "c2", parentId: "c1", description: "Backups", state: "working", step: 3, maxSteps: 20, turnId: "t9", createdAt: "2026-12-01T20:00:00Z",
};
const ASK = { requestId: "r1", callId: "k5", tool: "backup_create", title: "Back up valheim now?", summary: "The last backup is 9 days old" };

function client(extra = {}) {
  let emit = null;
  const impl = {
    health: () => Promise.resolve({ status: "ok", registered: true }),
    conversations: vi.fn(() => Promise.resolve([])),
    conversation: vi.fn(() => Promise.resolve({ id: "c1", think: false, entries: [], subagents: [WORKING] })),
    commands: vi.fn(() => Promise.resolve([])),
    turns: vi.fn(() => Promise.resolve([])),
    inbox: vi.fn(() => Promise.resolve([])),
    stopTurn: vi.fn(() => Promise.resolve(null)),
    reply: vi.fn(() => Promise.resolve(null)),
    memories: vi.fn(() => Promise.resolve([])),
    deleteMemory: vi.fn(() => Promise.resolve(null)),
    events: ({ onEvent }) => { emit = onEvent; onEvent({ type: "hello" }); return new Promise(() => {}); },
    streamId: () => null,
    ...extra,
  };
  const proxy = new Proxy(impl, {
    get: (target, prop) => (prop in target ? target[prop] : prop === "declines" || prop === "then" ? undefined : () => new Promise(() => {})),
  });
  return { c: proxy, emit: (frame) => act(() => { emit(frame); }) };
}

const PARENT = [
  { role: "user", content: "check the backups", ts: Date.parse("2026-12-01T20:00:00Z") },
  { role: "assistant", content: "On it.", ts: Date.parse("2026-12-01T20:00:05Z"), subagents: [WORKING],
    tools: [{ id: "h0_0", tool: "subagent", label: "Subagent", state: "done", summary: "working", subagent: { prompt: "check every server's backups", description: "Backups", again: false, card: WORKING } }] },
];

const draw = (c, convos) => {
  localStorage.setItem(conversationsKey("p", "a"), JSON.stringify(convos));
  return render(<Chat docked user={{ userId: "p" }} assistantHost={{ id: "a", name: "Assistant" }} clientFor={() => c} authed />);
};
const PARENT_CONVO = { id: "c1", title: "Server health", hostId: "a", loaded: true, messages: PARENT };

describe("a sub-agent in its parent's answer", () => {
  it("words the call as the prompt it asked, and the card by how the sub-agent stands", async () => {
    const { c } = client();
    draw(c, [PARENT_CONVO]);
    const card = (await screen.findByText("Backups")).closest(".k-chat-card");
    expect(within(card).getByText("Working · step 3 of up to 20")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Used|Asked 1 sub-agent|Asked a sub-agent/ }));
    expect(screen.getByText("Asked a sub-agent: check every server's backups")).toBeTruthy();
  });

  it("follows subagents.updated: the card, and the ask it waits on in the parent", async () => {
    const { c, emit } = client();
    draw(c, [PARENT_CONVO]);
    await screen.findByText("Working · step 3 of up to 20");
    await emit({ type: "subagents.updated", conversationId: "c1", subagents: [{ ...WORKING, state: "waiting", ask: ASK }] });
    expect(await screen.findByText("Waiting on you: Back up valheim now?")).toBeTruthy();
    expect(screen.getByText("Backups asks")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Allow once" }));
    await waitFor(() => expect(c.reply).toHaveBeenCalledWith("t9", "r1", { reply: "once", message: null }));
    await waitFor(() => expect(screen.queryByText("Backups asks")).toBeNull());
    await emit({ type: "subagents.updated", conversationId: "c1", subagents: [{ ...WORKING, state: "reported", turnId: undefined, reportedAt: "2026-12-01T20:21:00Z" }] });
    expect(await screen.findByText(/^Reported · .* · idle$/)).toBeTruthy();
  });

  it("stops the sub-agent from its card through its turn, while it runs", async () => {
    const { c, emit } = client();
    draw(c, [PARENT_CONVO]);
    fireEvent.click(await screen.findByRole("button", { name: "Stop Backups" }));
    await waitFor(() => expect(c.stopTurn).toHaveBeenCalledWith("t9"));
    await emit({ type: "subagents.updated", conversationId: "c1", subagents: [{ ...WORKING, state: "stopped", turnId: undefined, stoppedAt: "2026-12-01T20:19:00Z", parentTold: true }] });
    await waitFor(() => expect(screen.queryByRole("button", { name: "Stop Backups" })).toBeNull());
    expect(screen.getByText(/^Stopped · /)).toBeTruthy();
  });

  it("draws a report as the sub-agent's, with what the person told it above its whole answer", () => {
    const messages = [
      { role: "user", content: "<background-result kind=\"subagent\" sessionID=\"c2\">the model's own reading</background-result>",
        ts: Date.parse("2026-12-01T20:34:00Z"), source: { kind: "subagent-report", id: "c2", title: "Backups", told: ["skip Ketchup"], text: "valheim has no backup in 9 days." } },
      { role: "assistant", content: "Valheim needs one.", ts: Date.parse("2026-12-01T20:34:05Z"), unattended: true, source: { kind: "subagent-report", id: "c2", title: "Backups", told: ["skip Ketchup"] } },
    ];
    render(<ChatThread messages={messages} />);
    expect(screen.getByText(/^Report from Backups · /)).toBeTruthy();
    expect(screen.getByText("You told it: skip Ketchup")).toBeTruthy();
    expect(screen.getByText("valheim has no backup in 9 days.")).toBeTruthy();
    expect(screen.queryByText(/background-result/)).toBeNull();
  });

  it("refuses at the cap as a failed row with the reason", () => {
    const messages = [{ role: "assistant", content: "Not now.", ts: 1, tools: [{ id: "a", tool: "subagent", label: "Subagent", state: "failed", summary: "10 are already running in this conversation", subagent: { prompt: "p", description: "d", again: false } }] }];
    render(<ChatThread messages={messages} />);
    fireEvent.click(screen.getByRole("button", { name: /failed/ }));
    expect(screen.getByText("Could not ask a sub-agent")).toBeTruthy();
    expect(screen.getByText(/10 are already running in this conversation/)).toBeTruthy();
  });
});

describe("a sub-agent's own conversation", () => {
  const CHILD = {
    id: "c2", title: "Backups", hostId: "a", loaded: true, subagent: { ...WORKING, parentTitle: "Server health", prompt: "check every server's backups" },
    messages: [
      { role: "user", content: "You are a subagent spawned by another session.\nthe model's own reading", ts: Date.parse("2026-12-01T20:00:01Z"), source: { kind: "subagent", id: "c1", title: "Backups", text: "check every server's backups" } },
      { role: "assistant", content: "valheim: 9 days.", ts: Date.parse("2026-12-01T20:21:00Z") },
    ],
  };

  it("names its parent over the title with a tag, quotes the task, and says who hears the person", async () => {
    const reported = { ...CHILD.subagent, state: "reported", reportedAt: "2026-12-01T20:21:30Z", turnId: undefined };
    const { c } = client({ conversation: vi.fn(() => Promise.resolve({ id: "c2", think: false, entries: [], subagent: reported, subagents: [] })) });
    draw(c, [PARENT_CONVO, { ...CHILD, subagent: reported }]);
    fireEvent.click(await screen.findByRole("button", { name: "Chat history" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: /Backups/ }));
    expect(await screen.findByText("Server health ›")).toBeTruthy();
    expect(screen.getByText("Sub-agent")).toBeTruthy();
    expect(screen.getByText("From the assistant in Server health")).toBeTruthy();
    expect(screen.getByText("check every server's backups")).toBeTruthy();
    expect(screen.getByText(/^Reported to Server health/)).toBeTruthy();
    expect(screen.getByPlaceholderText("Message this sub-agent")).toBeTruthy();
    expect(screen.getByText("Server health hears what you said in its next report")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Back to Server health" }));
    expect(await screen.findByText("check the backups")).toBeTruthy();
  });
});

describe("a memory review in the transcript", () => {
  const REVIEW = {
    role: "review", id: "review:1", at: "2026-12-01T20:30:00Z",
    remembered: [
      { key: "weekends", text: "You play on Sunday Factory on weekends.", from: { kind: "message", at: "2026-12-01T20:04:00Z" } },
      { key: "ketchup-host", text: "Ketchup runs on jessie.", from: { kind: "result", at: "2026-12-01T20:12:00Z", title: "List servers" } },
    ],
    forgotten: [{ key: "daily", text: "You restart Sunday Factory every day.", from: { kind: "message", at: "2026-12-01T20:04:00Z" } }],
  };

  it("says what it wrote and opens the lines with their sources, the removed one struck", () => {
    render(<ChatThread messages={[REVIEW]} review={{}} />);
    expect(screen.getByText("Remembered 2 things and forgot 1 from this conversation")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    expect(screen.getByText(/^From your message at /)).toBeTruthy();
    expect(screen.getByText(/^From the result of List servers at /)).toBeTruthy();
    expect(screen.getByText(/^Forgot · from your message at /)).toBeTruthy();
    expect(screen.getByText("You restart Sunday Factory every day.").closest(".k-chat-review__line--forgot")).toBeTruthy();
  });

  it("forgets a remembered line on the second press, through the memory route, and strikes it", async () => {
    const onForget = vi.fn(() => Promise.resolve());
    render(<ChatThread messages={[REVIEW]} review={{ onForget, onOpenMemories: vi.fn() }} />);
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    const forget = screen.getByRole("button", { name: "Forget: Ketchup runs on jessie." });
    fireEvent.click(forget);
    expect(onForget).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Forget: Ketchup runs on jessie." }));
    await waitFor(() => expect(onForget).toHaveBeenCalledWith(REVIEW.remembered[1]));
    await waitFor(() => expect(screen.getByText("Ketchup runs on jessie.").closest(".k-chat-review__line--forgot")).toBeTruthy());
  });

  it("offers neither Forget nor All memories where the memory is somebody else's", () => {
    render(<ChatThread messages={[REVIEW]} />);
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    expect(screen.queryByRole("button", { name: /^Forget/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "All memories" })).toBeNull();
  });

  it("forgets through the memory route of the chat's client, by the line's key", async () => {
    const { c } = client();
    draw(c, [{ id: "c1", title: "Server health", hostId: "a", loaded: true, messages: [REVIEW] }]);
    fireEvent.click(await screen.findByRole("button", { name: "Review" }));
    const name = "Forget: Ketchup runs on jessie.";
    // The chat reads the memory for itself as it opens; forgetting a line reads nothing more.
    await waitFor(() => expect(c.memories).toHaveBeenCalled());
    const read = c.memories.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: name }));
    fireEvent.click(screen.getByRole("button", { name: name }));
    await waitFor(() => expect(c.deleteMemory).toHaveBeenCalledWith("ketchup-host"));
    expect(c.memories).toHaveBeenCalledTimes(read);
  });
});
