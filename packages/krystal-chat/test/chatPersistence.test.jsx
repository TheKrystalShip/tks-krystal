import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { Chat, forgetConversations } from "@thekrystalship/krystal-chat";
import { conversationsKey } from "../src/chat/conversation.js";

const HOST = { id: "a", name: "Assistant" };

function client(health = { status: "ok", registered: true }) {
  const impl = { health: vi.fn(() => Promise.resolve(health)) };
  return new Proxy(impl, {
    get: (target, prop) => (prop in target ? target[prop] : prop === "then" ? undefined : () => new Promise(() => {})),
  });
}

const conversation = (text) => [{
  id: "c1", title: "Dinner", hostId: "a", loaded: true,
  messages: [{ role: "user", content: text, ts: 1 }, { role: "assistant", content: "Noted.", ts: 2 }],
}];

const keep = (person, text, host = "a") => localStorage.setItem(conversationsKey(person, host), JSON.stringify(conversation(text)));

function chat(person, c = client()) {
  return <Chat docked user={person ? { userId: person } : null} assistantHost={HOST} clientFor={() => c} authed />;
}

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe("the conversations this browser keeps", () => {
  it("are one person's with one assistant: another person on the same browser meets none of them", () => {
    keep("alice", "alice's secret");
    render(chat("alice"));
    expect(screen.getByText("alice's secret")).toBeTruthy();
    cleanup();
    render(chat("bob"));
    expect(screen.queryByText("alice's secret")).toBeNull();
  });

  it("are another assistant's own: the same person with another host meets none", () => {
    keep("alice", "kept for a");
    render(<Chat docked user={{ userId: "alice" }} assistantHost={{ id: "b", name: "B" }} clientFor={() => client()} authed />);
    expect(screen.queryByText("kept for a")).toBeNull();
  });

  it("are written under the person's key, and under no other", async () => {
    keep("alice", "hello");
    render(chat("alice"));
    await waitFor(() => expect(localStorage.getItem(conversationsKey("alice", "a"))).toContain("hello"));
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i));
    expect(keys).toEqual([conversationsKey("alice", "a")]);
  });

  it("are not kept when there is no person", async () => {
    render(chat(null));
    await Promise.resolve();
    expect(localStorage.length).toBe(0);
  });

  it("follow the person: a different one signing in on the mounted chat reads their own copy and writes nothing to the first's", async () => {
    keep("alice", "alice's secret");
    keep("bob", "bob's note");
    const { rerender } = render(chat("alice"));
    expect(screen.getByText("alice's secret")).toBeTruthy();
    rerender(chat("bob"));
    expect(screen.getByText("bob's note")).toBeTruthy();
    expect(screen.queryByText("alice's secret")).toBeNull();
    await waitFor(() => expect(localStorage.getItem(conversationsKey("alice", "a"))).toContain("alice's secret"));
    expect(localStorage.getItem(conversationsKey("alice", "a"))).not.toContain("bob's note");
    rerender(chat(null));
    expect(screen.queryByText("bob's note")).toBeNull();
  });

  it("leave no copy under a key that names no person, when the chat loads", () => {
    localStorage.setItem("krystal:chat:conversations", JSON.stringify(conversation("left behind")));
    localStorage.setItem("cinema:chat:anonymous", "[]");
    localStorage.setItem("galley:chat:42", "[]");
    localStorage.setItem("krystal:theme", "dark");
    keep("alice", "kept");
    render(chat("alice"));
    expect(localStorage.getItem("krystal:chat:conversations")).toBeNull();
    expect(localStorage.getItem("cinema:chat:anonymous")).toBeNull();
    expect(localStorage.getItem("galley:chat:42")).toBeNull();
    expect(localStorage.getItem("krystal:theme")).toBe("dark");
    expect(localStorage.getItem(conversationsKey("alice", "a"))).not.toBeNull();
  });

  it("take nothing with them that is no list of conversations: who talks is still chosen on the next visit", () => {
    localStorage.setItem("krystal:chat:who-talks:alice", "i-talk");
    const { unmount } = render(chat("alice"));
    unmount();
    forgetConversations();
    expect(localStorage.getItem("krystal:chat:who-talks:alice")).toBe("i-talk");
  });

  it("are all forgotten by forgetConversations, and nothing else is", () => {
    keep("alice", "one");
    keep("bob", "two", "b");
    localStorage.setItem("krystal:theme", "dark");
    forgetConversations();
    expect(localStorage.length).toBe(1);
    expect(localStorage.getItem("krystal:theme")).toBe("dark");
  });
});

describe("the key", () => {
  it("is null without a person or without an assistant", () => {
    expect(conversationsKey(null, "a")).toBeNull();
    expect(conversationsKey("", "a")).toBeNull();
    expect(conversationsKey("alice", undefined)).toBeNull();
  });

  it("does not let one person's id run into another's host", () => {
    expect(conversationsKey("a:b", "c")).not.toBe(conversationsKey("a", "b:c"));
  });
});

describe("the lines about the connection", () => {
  it("say once that the assistant stopped answering, and are gone when it is back, with no line saying so", async () => {
    keep("alice", "hello");
    const health = vi.fn(() => Promise.resolve({ status: "ok", registered: true }));
    const c = new Proxy({ health }, {
      get: (target, prop) => (prop in target ? target[prop] : prop === "then" ? undefined : () => new Promise(() => {})),
    });
    render(chat("alice", c));
    await waitFor(() => expect(health).toHaveBeenCalled());
    await screen.findByText("hello");

    health.mockImplementation(() => Promise.reject(new Error("down")));
    document.dispatchEvent(new Event("visibilitychange"));
    await screen.findByText(/The assistant stopped answering/);
    document.dispatchEvent(new Event("visibilitychange"));
    await waitFor(() => expect(health.mock.calls.length).toBeGreaterThanOrEqual(3));
    expect(screen.getAllByText(/The assistant stopped answering/)).toHaveLength(1);
    expect(localStorage.getItem(conversationsKey("alice", "a"))).not.toContain("assistant-down");

    health.mockImplementation(() => Promise.resolve({ status: "ok", registered: true }));
    document.dispatchEvent(new Event("visibilitychange"));
    await waitFor(() => expect(screen.queryByText(/The assistant stopped answering/)).toBeNull());
    expect(screen.queryByText(/Reconnected/)).toBeNull();
  });

  it("are never read back from a kept copy", () => {
    localStorage.setItem(conversationsKey("alice", "a"), JSON.stringify([{
      id: "c1", title: "Dinner", hostId: "a", loaded: true,
      messages: [
        { role: "user", content: "hello", ts: 1 },
        { role: "system", kind: "assistant-down", at: 2 },
        { role: "system", kind: "reconnected", at: 3 },
      ],
    }]));
    render(chat("alice"));
    expect(screen.getByText("hello")).toBeTruthy();
    expect(screen.queryByText(/The assistant stopped answering/)).toBeNull();
  });
});
