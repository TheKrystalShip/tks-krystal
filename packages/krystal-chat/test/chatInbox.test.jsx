import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Chat } from "@thekrystalship/krystal-chat";
import { conversationsKey } from "../src/chat/conversation.js";

afterEach(() => { cleanup(); localStorage.clear(); });

const steer = { inputId: "in1", delivery: "steer", text: "and factorio too", messageId: "m2", attachments: 0, createdAt: "2026-11-28T10:00:00Z" };

// An assistant with a turn running on the open conversation, whose inbox holds what `inputs` says.
function client(inputs, extra = {}) {
  const impl = {
    health: () => Promise.resolve({ status: "ok", registered: true }),
    conversations: vi.fn(() => Promise.resolve([])),
    commands: vi.fn(() => Promise.resolve([])),
    turns: vi.fn(() => Promise.resolve([
      { turnId: "t1", conversationId: "c1", prompt: "how is terraria", state: "running", startedAt: "2026-11-28T10:00:00Z" },
    ])),
    inbox: vi.fn(() => Promise.resolve(inputs)),
    changeInput: vi.fn(() => Promise.resolve(null)),
    cancelInput: vi.fn(() => Promise.resolve(null)),
    turn: vi.fn(async (_body, { onEvent }) => {
      onEvent({ type: "input.held", inputId: "in2", delivery: "steer", conversationId: "c1", turnId: "t1" });
    }),
    ...extra,
  };
  return new Proxy(impl, {
    get: (target, prop) => (prop in target ? target[prop] : prop === "declines" || prop === "then" ? undefined : () => new Promise(() => {})),
  });
}

const draw = (c) => {
  localStorage.setItem(conversationsKey("p", "a"), JSON.stringify([{
    id: "c1", title: "Servers", hostId: "a", loaded: true,
    messages: [{ role: "user", content: "how is terraria", ts: 1 }, { role: "assistant", content: "", ts: 2 }],
  }]));
  return render(<Chat docked user={{ userId: "p" }} assistantHost={{ id: "a", name: "Assistant" }} clientFor={() => c} authed />);
};

describe("Chat's inbox", () => {
  it("shows what the conversation's inbox holds, and switches and cancels a message there", async () => {
    const c = client([steer]);
    draw(c);

    await screen.findByText("Sending now: and factorio too");
    fireEvent.click(screen.getByRole("button", { name: "Send after" }));
    expect(c.changeInput).toHaveBeenCalledWith("c1", "in1", "queue");
    fireEvent.click(screen.getByRole("button", { name: "Cancel this message" }));
    expect(c.cancelInput).toHaveBeenCalledWith("c1", "in1");
  });

  it("sends a message typed while a turn runs to the inbox, without drawing it into the transcript", async () => {
    const c = client([]);
    draw(c);
    await screen.findByRole("button", { name: "Stop the answer" });

    const area = document.querySelector("textarea");
    fireEvent.change(area, { target: { value: "and factorio too" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    await waitFor(() => expect(c.turn).toHaveBeenCalledTimes(1));
    expect(c.turn.mock.calls[0][0]).toMatchObject({ prompt: "and factorio too", conversationId: "c1" });
    expect(screen.queryByText("and factorio too")).toBeNull();
    expect(screen.getByRole("button", { name: "Stop the answer" })).toBeTruthy();
  });

  it("takes back what it drew for a message that another reached the conversation before, which is held as a steer", async () => {
    let answer;
    const answered = new Promise((resolve) => { answer = resolve; });
    const c = client([], {
      turns: vi.fn(() => Promise.resolve([])),
      turn: vi.fn(async (_body, { onEvent }) => {
        await answered;
        onEvent({ type: "input.held", inputId: "in2", delivery: "steer", conversationId: "c1", turnId: "t9" });
      }),
    });
    draw(c);
    const area = await waitFor(() => document.querySelector("textarea"));
    await screen.findByText("how is terraria");

    fireEvent.change(area, { target: { value: "and factorio too" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    await screen.findByText("and factorio too");
    answer();
    await waitFor(() => expect(screen.queryByText("and factorio too")).toBeNull());
  });

  it("offers a queued message with files no way to steer, since a steer is text", async () => {
    draw(client([{ ...steer, delivery: "queue", attachments: 1 }]));

    await screen.findByText("Sending after this answer: and factorio too");
    expect(screen.queryByRole("button", { name: "Send now" })).toBeNull();
  });
});
