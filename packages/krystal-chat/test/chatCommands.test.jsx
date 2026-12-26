import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Chat } from "@thekrystalship/krystal-chat";
import { conversationsKey } from "../src/chat/conversation.js";

afterEach(() => { cleanup(); localStorage.clear(); });

it("offers the commands an agent names later, and adds no words of its own to one that is answered by a turn", async () => {
  let tell;
  let named = [];
  const impl = {
    health: () => Promise.resolve({ status: "ok", registered: true }),
    conversations: () => Promise.resolve([]),
    turns: () => Promise.resolve([]),
    commands: vi.fn(() => Promise.resolve(named)),
    runCommand: vi.fn(() => Promise.resolve({ command: "compact", message: "" })),
    events: ({ onEvent }) => { tell = onEvent; onEvent({ type: "hello" }); return new Promise(() => {}); },
  };
  const client = new Proxy(impl, {
    get: (target, prop) => (prop in target ? target[prop] : prop === "declines" || prop === "then" ? undefined : () => new Promise(() => {})),
  });
  localStorage.setItem(conversationsKey("p", "a"), JSON.stringify([{
    id: "c1", title: "Servers", hostId: "a", loaded: true, messages: [{ role: "user", content: "hello", ts: 1 }, { role: "assistant", content: "Hi", ts: 2 }],
  }]));
  const { container } = render(<Chat docked user={{ userId: "p" }} assistantHost={{ id: "a", name: "Assistant" }} clientFor={() => client} authed />);
  await waitFor(() => expect(tell).toBeTruthy());
  const field = container.querySelector("textarea");

  named = [{ name: "compact", description: "Makes room" }];
  act(() => tell({ type: "commands.updated" }));
  await waitFor(() => expect(impl.commands).toHaveBeenCalledTimes(2));
  fireEvent.change(field, { target: { value: "/com" } });
  expect(await screen.findByText("Makes room")).toBeTruthy();

  const messages = container.querySelectorAll(".k-chat-msg").length;
  fireEvent.keyDown(field, { key: "Enter" });
  await waitFor(() => expect(impl.runCommand).toHaveBeenCalledWith("compact", { conversationId: "c1", argument: null }));
  await act(async () => {});
  expect(container.querySelectorAll(".k-chat-msg")).toHaveLength(messages);
});
