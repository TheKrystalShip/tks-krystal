import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Chat } from "@thekrystalship/krystal-chat";
import { conversationsKey } from "../src/chat/conversation.js";

afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); });

// What the assistant holds: each conversation's recorded turns. A turn "started and ended" while the tab slept is one
// pushed here with no frame delivered to the chat.
function server() {
  const turns = { c1: [["how is terraria", "Up."]], c2: [["how is valheim", "Up."]] };
  const entry = ([prompt, final], i) => ({
    kind: "turn", recordId: i + 1, startedAt: "2026-12-01T10:00:00Z", createdAt: "2026-12-01T10:00:0" + (i % 10) + "Z",
    turn: { prompt, final, outcome: "ok", tools: [] },
  });
  return {
    turns,
    finish: (id, prompt, final) => turns[id].push([prompt, final]),
    list: () => Object.keys(turns).map((id, i) => ({
      id, title: id === "c1" ? "Servers" : "Games", turnCount: turns[id].length, createdAt: "2026-12-01T09:00:00Z",
      lastActivityAt: "2026-12-01T10:0" + (turns[id].length + i) + ":00Z",
    })),
    detail: (id) => ({ id, think: false, entries: turns[id].map(entry) }),
  };
}

// The open conversation is `c1`. `streams` is called with each opening of the event stream, in order.
function client(srv, streams) {
  let opened = 0;
  const impl = {
    health: () => Promise.resolve({ status: "ok", registered: true }),
    conversations: vi.fn(() => Promise.resolve(srv.list())),
    conversation: vi.fn((id) => Promise.resolve(srv.detail(id))),
    commands: vi.fn(() => Promise.resolve([])),
    turns: vi.fn(() => Promise.resolve([])),
    inbox: vi.fn(() => Promise.resolve([])),
    events: (opts) => streams[Math.min(opened++, streams.length - 1)](opts),
    streamId: () => null,
  };
  return new Proxy(impl, {
    get: (target, prop) => (prop in target ? target[prop] : prop === "declines" || prop === "then" ? undefined : () => new Promise(() => {})),
  });
}

const kept = (srv) => Object.keys(srv.turns).map((id, i) => ({
  id, title: id === "c1" ? "Servers" : "Games", hostId: "a", loaded: true, remote: true, turns: 1, lastActivity: 100 - i,
  messages: [{ role: "user", content: srv.turns[id][0][0], ts: 1 }, { role: "assistant", content: srv.turns[id][0][1], ts: 2 }],
}));

function draw(c, srv) {
  localStorage.setItem(conversationsKey("p", "a"), JSON.stringify(kept(srv)));
  return render(<Chat docked user={{ userId: "p" }} assistantHost={{ id: "a", name: "Assistant" }} clientFor={() => c} authed />);
}

// A stream that opens, says hello and stays open.
const open = ({ onEvent }) => { onEvent({ type: "hello" }); return new Promise(() => {}); };

const goHidden = () => {
  Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
};
const comeBack = () => {
  Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
};

async function listed() {
  fireEvent.click(screen.getByRole("button", { name: "Chat history" }));
  return within(await screen.findByRole("menu", { name: "Chat history" }));
}

describe("a conversation opened by its id in a browser that has never listed it", () => {
  const props = (c) => ({ docked: true, assistantHost: { id: "a", name: "Assistant" }, clientFor: () => c, authed: true, focus: { conversationId: "c2", nonce: 1 } });

  it("shows what was said once the list has it", async () => {
    const srv = server();
    srv.turns.c2 = [["is factorio up", "Factorio is up."]];
    const c = client(srv, [open]);
    render(<Chat {...props(c)} user={{ userId: "p" }} />);

    expect(await screen.findByText("Factorio is up.")).toBeTruthy();
  });

  it("is still the one opened when the chat learns who the person is after it", async () => {
    const srv = server();
    srv.turns.c2 = [["is factorio up", "Factorio is up."]];
    const c = client(srv, [open]);
    const { rerender } = render(<Chat {...props(c)} user={null} authed={false} />);

    rerender(<Chat {...props(c)} user={{ userId: "p" }} />);

    expect(await screen.findByText("Factorio is up.")).toBeTruthy();
  });

  it("gives way to the conversation the person turns to", async () => {
    const srv = server();
    srv.turns.c2 = [["is factorio up", "Factorio is up."]];
    const c = client(srv, [open]);
    const { rerender } = render(<Chat {...props(c)} user={{ userId: "p" }} />);
    await screen.findByText("Factorio is up.");

    fireEvent.click((await listed()).getByText("Servers"));
    expect(await screen.findByText("Up.")).toBeTruthy();
    rerender(<Chat {...props(c)} user={{ userId: "p", name: "Pat" }} />);

    expect(screen.queryByText("Factorio is up.")).toBeNull();
  });
});

describe("a chat that comes back after its tab slept", () => {
  it("shows the turn that ended on the open conversation, and marks the others in the list", async () => {
    const srv = server();
    const c = client(srv, [open]);
    draw(c, srv);
    await screen.findByText("Up.");
    await waitFor(() => expect(c.conversations).toHaveBeenCalled());

    goHidden();
    srv.finish("c1", "and valheim?", "Valheim is down.");
    srv.finish("c2", "and factorio?", "Factorio is up.");
    comeBack();

    expect(await screen.findByText("Valheim is down.")).toBeTruthy();
    const menu = await listed();
    await waitFor(() => expect(menu.getAllByRole("img", { name: "New answer" })).toHaveLength(1));
    expect(menu.getByText("Games").closest(".k-chat-hist__row").querySelector(".k-chat-status--new")).toBeTruthy();
  });

  it("shows the same when the event stream drops and reopens", async () => {
    const srv = server();
    // The first stream says hello and ends; the second opens after the reconnect delay.
    const dropped = ({ onEvent }) => { onEvent({ type: "hello" }); return Promise.resolve(); };
    const c = client(srv, [dropped, open]);
    draw(c, srv);
    await screen.findByText("Up.");
    srv.finish("c1", "and valheim?", "Valheim is down.");
    srv.finish("c2", "and factorio?", "Factorio is up.");

    expect(await screen.findByText("Valheim is down.", {}, { timeout: 4000 })).toBeTruthy();
    const menu = await listed();
    await waitFor(() => expect(menu.getAllByRole("img", { name: "New answer" })).toHaveLength(1));
  });

  it("shows it when the stream could not open at first and opens later", async () => {
    const srv = server();
    const refused = () => Promise.reject(new Error("down"));
    const c = client(srv, [refused, open]);
    draw(c, srv);
    await screen.findByText("Up.");
    await waitFor(() => expect(c.conversations).toHaveBeenCalled());
    srv.finish("c1", "and valheim?", "Valheim is down.");

    expect(await screen.findByText("Valheim is down.", {}, { timeout: 4000 })).toBeTruthy();
  });

  it("reopens a stream that stayed silent while the tab was hidden, and reads what it missed", async () => {
    const srv = server();
    const aborted = [];
    const hung = ({ onEvent, signal }) => {
      onEvent({ type: "hello" });
      return new Promise((_, reject) => signal.addEventListener("abort", () => { aborted.push(1); reject(new DOMException("x", "AbortError")); }));
    };
    const c = client(srv, [hung, open]);
    draw(c, srv);
    await screen.findByText("Up.");

    goHidden();
    srv.finish("c1", "and valheim?", "Valheim is down.");
    comeBack();

    expect(await screen.findByText("Valheim is down.")).toBeTruthy();
    expect(aborted).toHaveLength(1);
  });
});
