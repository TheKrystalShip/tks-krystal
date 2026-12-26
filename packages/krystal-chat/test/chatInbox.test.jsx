import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
  it("draws a waiting message under the answer and on the drawer, and sends it now, or cancels it", async () => {
    const c = client([{ ...steer, delivery: "queue" }]);
    draw(c);

    await screen.findByText("Waits for this answer");
    expect(screen.getByText("1 waiting")).toBeTruthy();
    const sendNow = screen.getAllByRole("button", { name: "Send now" });
    expect(sendNow).toHaveLength(2);
    fireEvent.click(sendNow[0]);
    expect(c.changeInput).toHaveBeenCalledWith("c1", "in1", "steer");
    fireEvent.click(screen.getByRole("button", { name: "Cancel this message" }));
    expect(c.cancelInput).toHaveBeenCalledWith("c1", "in1");
  });

  it("offers no Send now and no Delete with a client that has no call for them", async () => {
    draw(client([{ ...steer, delivery: "queue" }], { changeInput: undefined, deleteConversation: undefined }));

    await screen.findByText("Waits for this answer");
    expect(screen.queryByRole("button", { name: "Send now" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Delete/ })).toBeNull();
    expect(screen.getAllByRole("button", { name: "Cancel this message" }).length).toBeGreaterThan(0);
  });

  it("has a message sent now wait for the answer instead", async () => {
    const c = client([steer]);
    draw(c);

    await screen.findByText("Sending now, after its next step");
    fireEvent.click(screen.getByRole("button", { name: "Wait for the answer" }));
    expect(c.changeInput).toHaveBeenCalledWith("c1", "in1", "queue");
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
    expect(c.turn.mock.calls[0][0].delivery).toBeUndefined();
    expect(screen.queryByText("and factorio too")).toBeNull();
    expect(screen.getByRole("button", { name: "Stop the answer" })).toBeTruthy();
  });

  it("takes back what it drew for a message that another reached the conversation before, which is held", async () => {
    let answer;
    const answered = new Promise((resolve) => { answer = resolve; });
    const c = client([], {
      turns: vi.fn(() => Promise.resolve([])),
      turn: vi.fn(async (_body, { onEvent }) => {
        await answered;
        onEvent({ type: "input.held", inputId: "in2", delivery: "queue", conversationId: "c1", turnId: "t9" });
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

  it("follows the turn a held message waits for, whose start was told while the message was being sent", async () => {
    let answer;
    let emit;
    const answered = new Promise((resolve) => { answer = resolve; });
    const follow = vi.fn((_id, { onEvent }) => { onEvent({ type: "text.delta", text: "Terraria is up." }); return new Promise(() => {}); });
    const c = client([], {
      follow,
      streamId: () => null,
      events: ({ onEvent }) => { emit = onEvent; onEvent({ type: "hello" }); return new Promise(() => {}); },
      turns: vi.fn(() => Promise.resolve([])),
      turn: vi.fn(async (_body, { onEvent }) => {
        await answered;
        onEvent({ type: "input.held", inputId: "in2", delivery: "queue", conversationId: "c1", turnId: "t9" });
      }),
    });
    draw(c);
    const area = await waitFor(() => document.querySelector("textarea"));
    await screen.findByText("how is terraria");

    fireEvent.change(area, { target: { value: "and factorio too" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await screen.findByText("and factorio too");
    await act(async () => { emit({ type: "turn.started", turnId: "t9", conversationId: "c1", prompt: "is it up yet", startedAt: "2026-11-28T10:01:00Z" }); });
    expect(follow).not.toHaveBeenCalled();
    await act(async () => { answer(); });

    await waitFor(() => expect(follow).toHaveBeenCalledWith("t9", expect.anything()));
    expect(await screen.findByText("is it up yet")).toBeTruthy();
    await waitFor(() => expect(document.querySelector(".k-chat-thread").textContent).toContain("Terraria is up."));
  });

  it("offers a waiting message with files no way to send it now, since a steer is text", async () => {
    draw(client([{ ...steer, delivery: "queue", attachments: 1 }]));

    await screen.findByText("Waits for this answer · 1 file");
    expect(screen.queryByRole("button", { name: "Send now" })).toBeNull();
  });
});
