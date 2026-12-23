import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Chat } from "@thekrystalship/krystal-chat";
import { conversationsKey } from "../src/chat/conversation.js";

afterEach(() => { cleanup(); localStorage.clear(); });

const BROKEN = {
  name: "own-1", title: "Ketchup stays", description: "", source: "operator", point: "before-call", on: true, does: "script", tools: ["remove_server"],
  script: "jq", timeoutSeconds: 10, broken: { hook: "own-1", title: "Ketchup stays", point: "before-call", tool: "remove_server", reason: "jq is missing.", at: "2026-12-23T20:42:00Z" },
};
const LIST = { hooks: [BROKEN], scripts: true, tools: [{ name: "remove_server", sample: "{}" }] };
const MENDED = { ...LIST, hooks: [{ ...BROKEN, broken: undefined, script: "exit 0" }] };

function draw(extra) {
  const impl = {
    health: () => Promise.resolve({ status: "ok", registered: true }),
    conversations: () => Promise.resolve([]), commands: () => Promise.resolve([]), turns: () => Promise.resolve([]), inbox: () => Promise.resolve([]),
    events: ({ onEvent }) => { onEvent({ type: "hello" }); return new Promise(() => {}); }, streamId: () => null, ...extra,
  };
  const client = new Proxy(impl, {
    get: (target, prop) => (prop in target ? target[prop] : prop === "declines" || prop === "then" ? undefined : () => new Promise(() => {})),
  });
  const messages = [
    { role: "user", content: "Remove Ketchup", ts: 1 },
    { role: "assistant", content: "", ts: 2, endedAt: 2, ended: "cutoff", brokenBy: { hook: "own-1", title: "Ketchup stays", point: "before-call", tool: "remove_server" } },
  ];
  localStorage.setItem(conversationsKey("p", "a"), JSON.stringify([{ id: "c1", title: "Ketchup", hostId: "a", loaded: true, messages }]));
  return render(<Chat docked user={{ userId: "p" }} assistantHost={{ id: "a", name: "Assistant" }} clientFor={() => client} authed focus={{ conversationId: "c1", nonce: 1 }} />);
}

describe("a hook that broke, in the chat", () => {
  it("leads an operator from the answer to its form, and back to the conversation once it is saved", async () => {
    const writeHook = vi.fn(() => Promise.resolve(MENDED));
    draw({ hooks: vi.fn(() => Promise.resolve(LIST)), writeHook });
    expect(await screen.findByText("“Ketchup stays” broke: jq is missing.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Options, 1 hook broke" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Open the hook" }));
    fireEvent.change(await screen.findByLabelText(/^Script/), { target: { value: "exit 0" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(writeHook).toHaveBeenCalled());
    expect(await screen.findByRole("button", { name: "Continue" })).toBeTruthy();
    expect(screen.queryByLabelText(/^Script/)).toBeNull();
    expect(screen.getByRole("button", { name: "Options" })).toBeTruthy();
  });

  it("offers anyone else no hooks, and says no reason", async () => {
    draw({ hooks: () => Promise.reject({ status: 403 }) });
    expect(await screen.findByText(/A check of the assistant broke/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Options" }));
    expect(screen.queryByRole("menuitem", { name: /Hooks/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Open the hook" })).toBeNull();
  });
});
