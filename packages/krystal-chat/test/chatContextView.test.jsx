import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Chat } from "@thekrystalship/krystal-chat";
import { conversationsKey } from "../src/chat/conversation.js";

const REPORT = {
  lines: [{ key: "system-prompt", tokens: 1187 }, { key: "messages", tokens: 28 }, { key: "deferred-tools", tokens: 0, count: 2 }],
  countAvailable: true, tokens: 1215, windowTokens: 34816, reserveTokens: 5222, freeTokens: 28379, running: false,
};

function client() {
  const impl = {
    health: () => Promise.resolve({ status: "ok", registered: true }),
    context: vi.fn(() => Promise.resolve(REPORT)),
  };
  return new Proxy(impl, {
    get: (target, prop) => (prop in target ? target[prop] : prop === "declines" || prop === "then" ? undefined : () => new Promise(() => {})),
  });
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(conversationsKey("p", "a"), JSON.stringify([{
    id: "c1", title: "Dinner", hostId: "a", loaded: true,
    messages: [{ role: "user", content: "hi", ts: 1 }, { role: "assistant", content: "Noted.", ts: 2, usage: { contextWindow: 34816, usedTokens: 1215 } }],
  }]));
});
afterEach(cleanup);

describe("the Context view", () => {
  it("opens from the ring row of the options menu, in the conversation's place, and leads back", async () => {
    const c = client();
    render(<Chat docked user={{ userId: "p" }} assistantHost={{ id: "a", name: "Assistant" }} clientFor={() => c} authed />);
    fireEvent.click(screen.getByRole("button", { name: /^Chat options/ }));
    fireEvent.click(await screen.findByRole("button", { name: /Context 3% used/ }));
    await screen.findByText("1.2K / 34.8K");
    expect(c.context).toHaveBeenCalledWith("c1");
    expect(screen.getByText("System prompt")).toBeTruthy();
    expect(screen.getByText("Free space")).toBeTruthy();
    expect(document.querySelector(".k-chat-composer").hidden).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    await waitFor(() => expect(screen.queryByText("1.2K / 34.8K")).toBeNull());
  });
});
