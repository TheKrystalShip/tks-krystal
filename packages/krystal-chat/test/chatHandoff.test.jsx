import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { Chat, ChatCard, ChatEvidence, ChatGreeting } from "@thekrystalship/krystal-chat";
import { conversationsKey } from "../src/chat/conversation.js";
import { assistantSays } from "../src/lib/acpSays.js";

afterEach(() => { cleanup(); localStorage.clear(); });

function client(extra = {}) {
  const impl = {
    health: () => Promise.resolve({ status: "ok", registered: true }),
    conversations: vi.fn(() => Promise.resolve([])),
    commands: vi.fn(() => Promise.resolve([])),
    turn: vi.fn(async (_body, { onMessage }) => { onMessage(assistantSays("t1").wrote("sent")); onMessage(assistantSays("t1").ended({ recordId: 1 })); }),
    ...extra,
  };
  return new Proxy(impl, {
    get: (target, prop) => (prop in target ? target[prop] : prop === "then" ? undefined : () => new Promise(() => {})),
  });
}

const draw = (c, props = {}) => render(
  <Chat docked user={{ userId: "p" }} assistantHost={{ id: "a", name: "Assistant" }} clientFor={() => c} authed {...props} />,
);

describe("Chat's hand-off", () => {
  it("sends the words as the first message of a new conversation once the assistant answers, and says it took them", async () => {
    const c = client();
    const onHandoff = vi.fn();
    const handoff = { text: "A film I half remember" };
    draw(c, { handoff, onHandoff });
    await waitFor(() => expect(c.turn).toHaveBeenCalledTimes(1));
    expect(c.turn.mock.calls[0][0].prompt).toBe("A film I half remember");
    expect(onHandoff).toHaveBeenCalledWith(handoff);
  });

  it("waits while the assistant is not answering", async () => {
    const c = client({ health: () => Promise.reject(new Error("down")) });
    const onHandoff = vi.fn();
    draw(c, { handoff: { text: "later" }, onHandoff });
    await screen.findByText("Unavailable");
    expect(onHandoff).not.toHaveBeenCalled();
    expect(c.turn).not.toHaveBeenCalled();
  });

  it("sets an open conversation aside for a new one, and sends there", async () => {
    const c = client();
    localStorage.setItem(conversationsKey("p", "a"), JSON.stringify([{
      id: "old", title: "Dinner", hostId: "a", loaded: true,
      messages: [{ role: "user", content: "earlier question", ts: 1 }, { role: "assistant", content: "earlier answer", ts: 2 }],
    }]));
    draw(c, { handoff: { text: "a new thing" }, onHandoff: vi.fn() });
    await waitFor(() => expect(c.turn).toHaveBeenCalledTimes(1));
    expect(c.turn.mock.calls[0][0].prompt).toBe("a new thing");
    expect(c.turn.mock.calls[0][0].conversationId).not.toBe("old");
  });

  it("sends nothing in a transcript under review", async () => {
    const c = client();
    const review = { hostId: "a", conversation: { id: "r", user: { userId: "x" } } };
    draw(c, { handoff: { text: "no" }, onHandoff: vi.fn(), review, loadTranscript: () => new Promise(() => {}) });
    await new Promise((r) => setTimeout(r, 20));
    expect(c.turn).not.toHaveBeenCalled();
  });
});

describe("ChatGreeting", () => {
  const withHandle = (assistant, node) => draw(client(), {
    assistantHost: assistant, slots: { start: node },
    noAssistant: "Nothing here.",
  });

  it("draws the icon the site gives, and the bot by default", async () => {
    withHandle({ id: "a", name: "A" }, <ChatGreeting icon="chef-hat" greeting="Hello, Ana" />);
    await screen.findByText("Hello, Ana");
    expect(document.querySelector(".k-chat-start__disc svg.lucide-chef-hat")).not.toBeNull();
    cleanup();
    withHandle({ id: "a", name: "A" }, <ChatGreeting />);
    await waitFor(() => expect(document.querySelector(".k-chat-start__disc svg.lucide-bot")).not.toBeNull());
  });

  it("words the heading when there is no assistant", async () => {
    withHandle(undefined, <ChatGreeting icon="chef-hat" unavailable="Assistant unavailable" />);
    await screen.findByText("Assistant unavailable");
    expect(screen.getByText("Nothing here.")).toBeTruthy();
  });
});

describe("ChatCard as a link", () => {
  it("is an anchor with an artwork slot, and no open button", () => {
    const onClick = vi.fn((e) => e.preventDefault());
    render(
      <ChatEvidence>
        <ChatCard href="/film/1" onClick={onClick} onOpen={() => {}} art={<img src="/p.jpg" alt="" />} title="Heat" sub="1995 · In library" subMono={false} />
      </ChatEvidence>,
    );
    const link = screen.getByRole("link");
    expect(link.getAttribute("href")).toBe("/film/1");
    expect(link.classList.contains("k-chat-card--link")).toBe(true);
    expect(link.querySelector(".k-chat-card__art img")).not.toBeNull();
    expect(link.querySelector(".k-chat-card__icon")).toBeNull();
    expect(screen.getByText("Heat")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Open" })).toBeNull();
    link.click();
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("stays a plain card with an icon and an open button without an href", () => {
    render(<ChatCard icon="film" title="Heat" onOpen={() => {}} />);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByRole("button", { name: "Open" })).toBeTruthy();
  });
});
