import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import {
  Chat, ChatBranchMarker, ChatMessage, branchCut, groupConversations, holdsAfter, scaffoldHistory,
} from "@thekrystalship/krystal-chat";
import { ChatHistory } from "../src/chat/ChatHistory.jsx";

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

  it("puts the branch's marker where it parts, before the first message of its own", () => {
    const inherited = entries.slice(0, 2).map((e) => ({ ...e, conversationId: "orig" }));
    const own = [turn(21, "edited", "reply")];
    const out = scaffoldHistory([...inherited, ...own], undefined, {
      branchedFrom: { conversationId: "orig", title: "first", throughRecordId: 12 },
    });
    expect(out.map((m) => m.role)).toEqual(["user", "assistant", "user", "assistant", "branchFrom", "user", "assistant"]);
    expect(out[4].from.conversationId).toBe("orig");
  });

  it("makes it the first thing in a branch of the first message", () => {
    const out = scaffoldHistory([turn(21, "edited", "reply")], undefined, {
      branchedFrom: { conversationId: "orig", title: "first" },
    });
    expect(out.map((m) => m.role)).toEqual(["branchFrom", "user", "assistant"]);
  });

  it("stands at the end of a branch that has written nothing yet", () => {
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

  it("keeps the home of a decision on an inherited change", () => {
    const withEdit = { ...turn(11, "first", "one", { tools: [{ tool: "edit", confirmation: { handle: "h1", verb: "edit", kind: "edit", edits: [EDIT], summary: "Edit it" } }] }), conversationId: "orig" };
    const out = scaffoldHistory([withEdit, turn(21, "mine", "ok", { tools: [{ tool: "edit", confirmation: { handle: "h2", verb: "edit", kind: "edit", edits: [EDIT] } }] })]);
    const [inherited, own] = out.filter((m) => m.role === "command");
    expect(inherited.conversationId).toBe("orig");
    expect(own.conversationId).toBeUndefined();
  });
});

describe("ChatBranchMarker", () => {
  it("names the original in the branch and opens it", () => {
    const onOpen = vi.fn();
    render(<ChatBranchMarker from={{ conversationId: "orig", title: "why is factorio lagging" }} onOpen={onOpen} />);
    expect(document.querySelector(".k-chat-branch").textContent).toBe("Branched from why is factorio lagging");
    fireEvent.click(screen.getByRole("button", { name: "why is factorio lagging" }));
    expect(onOpen).toHaveBeenCalledWith("orig");
  });

  it("says where a deleted original was, with nothing to open", () => {
    render(<ChatBranchMarker from={{ conversationId: "", title: "", deleted: true }} onOpen={() => {}} />);
    expect(screen.getByText("Branched from a deleted chat")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("names the one branch from the original, and counts several and opens to them", () => {
    const onOpen = vi.fn();
    const { rerender } = render(<ChatBranchMarker branches={[{ conversationId: "b1", title: "edited once" }]} onOpen={onOpen} />);
    expect(document.querySelector(".k-chat-branch").textContent).toBe("Branched to edited once");
    rerender(<ChatBranchMarker branches={[{ conversationId: "b1", title: "edited once" }, { conversationId: "b2", title: "edited twice" }]} onOpen={onOpen} />);
    expect(screen.queryByRole("button", { name: "edited once" })).toBeNull();
    const count = screen.getByRole("button", { name: "2 branches" });
    expect(count.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(count);
    expect(count.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(within(screen.getByRole("list", { name: "Branches" })).getByRole("button", { name: "edited twice" }));
    expect(onOpen).toHaveBeenCalledWith("b2");
  });
});

describe("the meta rows", () => {
  it("gives a person's message its time, Copy and Edit, and an answer Retry beside Copy", () => {
    const onEdit = vi.fn();
    const onRetry = vi.fn();
    const { rerender } = render(<ChatMessage msg={{ role: "user", content: "hello", ts: Date.UTC(2026, 9, 30, 14, 2) }} onEdit={onEdit} />);
    expect(screen.getByRole("button", { name: "Copy message" })).toBeTruthy();
    expect(document.querySelector(".k-chat-turn--user time")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Edit message" }));
    expect(onEdit).toHaveBeenCalledTimes(1);
    rerender(<ChatMessage msg={{ role: "assistant", content: "hi", turnId: 5 }} onRetry={onRetry} />);
    const meta = document.querySelector(".k-chat-turn__meta");
    expect(within(meta).getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual(["Copy answer", "Retry"]);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("offers no Edit or Retry unless the chat can branch", () => {
    const { rerender } = render(<ChatMessage msg={{ role: "user", content: "hello" }} />);
    expect(screen.queryByRole("button", { name: "Edit message" })).toBeNull();
    expect(screen.getByRole("button", { name: "Copy message" })).toBeTruthy();
    rerender(<ChatMessage msg={{ role: "assistant", content: "hi", turnId: 5 }} />);
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });

  it("outlines the message being edited", () => {
    render(<ChatMessage msg={{ role: "user", content: "hello" }} onEdit={() => {}} editing />);
    expect(document.querySelector(".k-chat-turn--user").classList.contains("k-is-editing")).toBe(true);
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
  id: "orig", think: false, autorun: false,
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

/** A client with the conversation calls the branch flow makes; every other call stays pending. */
function branchingClient({ detail = ORIGINAL, turns = [] } = {}) {
  const branchDetail = {
    id: "br", think: false, autorun: false,
    branchedFrom: { conversationId: "orig", title: "my first question", throughRecordId: 11 },
    entries: [{ ...detail.entries[0], conversationId: "orig" }],
  };
  const impl = {
    conversations: vi.fn(() => Promise.resolve([])),
    conversation: vi.fn((id) => Promise.resolve(id === "br" ? branchDetail : detail)),
    branchConversation: vi.fn(() => Promise.resolve({
      id: "br", title: "edited", createdAt: "2026-10-30T12:00:00Z", lastActivityAt: "2026-10-30T12:00:00Z", turnCount: 0, think: false,
      branchedFrom: { conversationId: "orig", title: "my first question", throughRecordId: 11 },
    })),
    turn: vi.fn(async (_body, { onEvent }) => { onEvent({ type: "done", text: "sent", turnId: 31 }); }),
    stopTurn: vi.fn(() => Promise.resolve(null)),
    turns: vi.fn(() => Promise.resolve(turns)),
    follow: vi.fn(() => new Promise(() => {})),
    commands: vi.fn(() => Promise.resolve([])),
  };
  return new Proxy(impl, {
    get: (target, prop) => (prop in target ? target[prop] : prop === "declines" || prop === "then" ? undefined : () => new Promise(() => {})),
  });
}

function renderChat(client) {
  const storageKey = "test:" + Math.random();
  localStorage.setItem(storageKey, JSON.stringify([{ id: "orig", title: "my first question", messages: [], remote: true, loaded: false, hostId: "a" }]));
  return render(
    <Chat docked assistantHost={{ id: "a", name: "Assistant" }} clientFor={() => client} authed
      connection={{ tone: "online", label: "Connected", usable: true }} storageKey={storageKey} />,
  );
}

const composer = () => screen.getByPlaceholderText(/Message the assistant/);
const editButtons = () => screen.getAllByRole("button", { name: "Edit message" });

async function loaded() {
  await screen.findByText("DeepCave is starting");
}

describe("Chat editing a message", () => {
  it("puts the message in the composer, outlines the bubble and marks the composer", async () => {
    renderChat(branchingClient());
    await loaded();
    fireEvent.click(editButtons()[1]);
    expect(composer().value).toBe("ok keep it, and start it");
    expect(screen.getByText("Editing a message")).toBeTruthy();
    const bubbles = document.querySelectorAll(".k-chat-turn--user");
    expect(bubbles[0].classList.contains("k-is-editing")).toBe(false);
    expect(bubbles[1].classList.contains("k-is-editing")).toBe(true);
  });

  it("sets a draft aside and restores it when the cross or Escape stops editing", async () => {
    renderChat(branchingClient());
    await loaded();
    fireEvent.change(composer(), { target: { value: "half a thought" } });
    fireEvent.click(editButtons()[0]);
    expect(composer().value).toBe("my first question");
    fireEvent.click(screen.getByRole("button", { name: "Stop editing" }));
    expect(composer().value).toBe("half a thought");
    expect(screen.queryByText("Editing a message")).toBeNull();
    fireEvent.click(editButtons()[0]);
    fireEvent.keyDown(composer(), { key: "Escape" });
    expect(composer().value).toBe("half a thought");
    expect(screen.queryByText("Editing a message")).toBeNull();
  });

  it("edits one message at a time and keeps the first draft through a second edit", async () => {
    renderChat(branchingClient());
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

  it("warns once on Send, with what still holds after the message, and branches from the turn before it", async () => {
    const client = branchingClient();
    renderChat(client);
    await loaded();
    fireEvent.click(editButtons()[1]);
    fireEvent.change(composer(), { target: { value: "ok keep it, and start it now" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Send in a new chat?")).toBeTruthy();
    expect(within(dialog).getByText("The new chat starts from this message. This one stays as it is.")).toBeTruthy();
    expect(within(dialog).getByText("These happened after this message and still hold:")).toBeTruthy();
    const items = within(dialog).getAllByRole("listitem").map((li) => li.textContent);
    expect(items).toEqual(["Set executable_arguments of DeepCaveKept", "Started DeepCaveDone"]);
    expect(within(dialog).queryByText("The answer in progress stops first.")).toBeNull();
    expect(client.branchConversation).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole("button", { name: "Send in a new chat" }));
    await waitFor(() => expect(client.turn).toHaveBeenCalled());
    expect(client.branchConversation).toHaveBeenCalledWith("orig", { throughRecordId: 11 });
    expect(client.turn.mock.calls[0][0]).toMatchObject({ prompt: "ok keep it, and start it now", conversationId: "br" });
    // The chat is the branch now, with the marker where it parts.
    await waitFor(() => expect(document.querySelector(".k-chat-branch")).toBeTruthy());
    expect(document.querySelector(".k-chat-branch").textContent).toBe("Branched from my first question");
    expect(screen.queryByText("Editing a message")).toBeNull();
  });

  it("reads the original again once the branch has answered, so it shows the branch under the message", async () => {
    const client = branchingClient();
    const withBranch = { ...ORIGINAL, branches: [{ conversationId: "br", title: "edited", throughRecordId: 11 }] };
    renderChat(client);
    await loaded();
    fireEvent.click(editButtons()[1]);
    fireEvent.change(composer(), { target: { value: "edited" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Send in a new chat" }));
    await waitFor(() => expect(client.turn).toHaveBeenCalled());
    client.conversation.mockImplementation((id) => Promise.resolve(id === "orig" ? withBranch : { id }));

    fireEvent.click(await screen.findByRole("button", { name: "my first question" }));
    await waitFor(() => expect(document.querySelector(".k-chat-branch")?.textContent).toBe("Branched to edited"));
    expect(client.conversation.mock.calls.filter(([id]) => id === "orig").length).toBe(2);
  });

  it("branches with nothing kept when the first message is edited, and asks for no list when nothing holds", async () => {
    const client = branchingClient({ detail: { ...ORIGINAL, entries: [turn(11, "my first question", "first answer")] } });
    renderChat(client);
    await screen.findByText("first answer");
    fireEvent.click(editButtons()[0]);
    fireEvent.change(composer(), { target: { value: "my first question, better" } });
    fireEvent.keyDown(composer(), { key: "Enter" });
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).queryByText(/still hold/)).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Send in a new chat" }));
    await waitFor(() => expect(client.branchConversation).toHaveBeenCalled());
    expect(client.branchConversation).toHaveBeenCalledWith("orig", {});
  });

  it("returns to the composer with the text kept when the warning is cancelled", async () => {
    const client = branchingClient();
    renderChat(client);
    await loaded();
    fireEvent.click(editButtons()[0]);
    fireEvent.change(composer(), { target: { value: "changed" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(composer().value).toBe("changed");
    expect(screen.getByText("Editing a message")).toBeTruthy();
    expect(client.branchConversation).not.toHaveBeenCalled();
  });

  it("restores the draft after sending the edit", async () => {
    const client = branchingClient();
    renderChat(client);
    await loaded();
    fireEvent.change(composer(), { target: { value: "half a thought" } });
    fireEvent.click(editButtons()[0]);
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Send in a new chat" }));
    await waitFor(() => expect(client.turn).toHaveBeenCalled());
    await waitFor(() => expect(composer().value).toBe("half a thought"));
  });

  it("stops a running turn first and branches from the last recorded turn", async () => {
    const running = { turnId: "t1", conversationId: "orig", prompt: "a third message", state: "running" };
    const client = branchingClient({ turns: [running] });
    renderChat(client);
    await screen.findByText("a third message");
    fireEvent.click(editButtons()[2]);
    expect(composer().value).toBe("a third message");
    fireEvent.change(composer(), { target: { value: "a better third message" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("The answer in progress stops first.")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Send in a new chat" }));
    await waitFor(() => expect(client.branchConversation).toHaveBeenCalled());
    expect(client.stopTurn).toHaveBeenCalledWith("t1");
    expect(client.branchConversation).toHaveBeenCalledWith("orig", { throughRecordId: 12 });
  });

  it("shows the reason in the warning and starts nothing when the branch cannot be made", async () => {
    const client = branchingClient();
    client.branchConversation.mockRejectedValueOnce(Object.assign(new Error("no"), { userMessage: "That turn is not in this chat." }));
    renderChat(client);
    await loaded();
    fireEvent.click(editButtons()[0]);
    fireEvent.change(composer(), { target: { value: "changed" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Send in a new chat" }));
    expect(await screen.findByText("That turn is not in this chat.")).toBeTruthy();
    expect(client.turn).not.toHaveBeenCalled();
  });
});

describe("Chat retrying an answer", () => {
  it("goes straight to the warning and branches with the same message from the turn before it", async () => {
    const client = branchingClient();
    renderChat(client);
    await loaded();
    expect(screen.queryByText("Editing a message")).toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: "Retry" })[1]);
    expect(screen.queryByText("Editing a message")).toBeNull();
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Send in a new chat?")).toBeTruthy();
    expect(within(dialog).getAllByRole("listitem")).toHaveLength(2);
    fireEvent.click(within(dialog).getByRole("button", { name: "Send in a new chat" }));
    await waitFor(() => expect(client.turn).toHaveBeenCalled());
    expect(client.branchConversation).toHaveBeenCalledWith("orig", { throughRecordId: 11 });
    expect(client.turn.mock.calls[0][0]).toMatchObject({ prompt: "ok keep it, and start it", conversationId: "br" });
  });
});

describe("Chat where the assistant cannot branch", () => {
  it("offers neither Edit nor Retry", async () => {
    const client = branchingClient();
    const plain = new Proxy(client, { get: (target, prop) => (prop === "branchConversation" ? undefined : target[prop]) });
    renderChat(plain);
    await loaded();
    expect(screen.queryByRole("button", { name: "Edit message" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });

  it("offers them only where the site says a conversation may branch", async () => {
    const storageKey = "test:" + Math.random();
    localStorage.setItem(storageKey, JSON.stringify([{ id: "orig", title: "room", messages: [], remote: true, loaded: false, hostId: "a" }]));
    render(
      <Chat docked assistantHost={{ id: "a", name: "Assistant" }} clientFor={() => branchingClient()} authed
        connection={{ tone: "online", label: "Connected", usable: true }} storageKey={storageKey}
        branchable={(c) => c.id !== "orig"} />,
    );
    await loaded();
    expect(screen.queryByRole("button", { name: "Edit message" })).toBeNull();
  });
});

describe("Chat showing an original with branches", () => {
  it("puts the marker under the edited message and counts several", async () => {
    const detail = { ...ORIGINAL, branches: [
      { conversationId: "b1", title: "ok keep it, and start it now", throughRecordId: 11 },
      { conversationId: "b2", title: "ok keep it, and start it please", throughRecordId: 11 },
    ] };
    renderChat(branchingClient({ detail }));
    await loaded();
    expect(screen.getByRole("button", { name: "2 branches" })).toBeTruthy();
  });
});
