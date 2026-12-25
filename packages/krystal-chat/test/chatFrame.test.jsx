import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { toastStore } from "@thekrystalship/krystal";
import { Chat } from "@thekrystalship/krystal-chat";
import { conversationsKey } from "../src/chat/conversation.js";

afterEach(() => { cleanup(); localStorage.clear(); toastStore.setState({ live: [] }); });

const NEVER = () => new Promise(() => {});
function client(extra = {}) {
  const impl = {
    health: () => Promise.resolve({ status: "ok", registered: true }),
    conversations: () => NEVER(),
    commands: () => Promise.resolve([]),
    memories: () => Promise.resolve([{ key: "boiler", summary: "The boiler is a Vaillant", updatedAt: "2026-12-01T10:00:00Z" }]),
    memoryLimits: () => Promise.resolve({ maxSummaryLength: 160 }),
    ...extra,
  };
  return new Proxy(impl, {
    get: (target, prop) => (prop in target ? target[prop] : prop === "declines" || prop === "then" ? undefined : NEVER),
  });
}

const CHATS = [["one", "Dinner"], ["two", "The rent"]].map(([id, title], i) => ({
  id, title, hostId: "a", loaded: true, created: 100 - i, lastActivity: 100 - i,
  messages: [{ role: "user", content: title, ts: 1 }, { role: "assistant", content: "Yes", ts: 2 }],
}));
function draw(c, props = {}, chats = CHATS) {
  localStorage.setItem(conversationsKey("p", "a"), JSON.stringify(chats));
  const list = document.body.appendChild(document.createElement("div"));
  const node = (more) => <Chat layout="page" user={{ userId: "p" }} assistantHost={{ id: "a", name: "Assistant" }} clientFor={() => c} authed listTarget={list} {...props} {...more} />;
  const drawn = render(node());
  return { list, again: (more) => drawn.rerender(node(more)) };
}

describe("a page of the chat's own that the site's frame opened", () => {
  it("stands in the conversation's place with no way back, and goes when the frame says", async () => {
    const { again } = draw(client(), { page: "memory" });
    await screen.findByText("The boiler is a Vaillant");
    expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
    again({ page: null });
    expect(screen.queryByText("The boiler is a Vaillant")).toBeNull();
    expect(screen.getByRole("button", { name: "Back" })).toBeTruthy();
  });

  it("has a way back from what was opened inside it", async () => {
    draw(client(), { page: "memory" });
    fireEvent.click(await screen.findByText("The boiler is a Vaillant"));
    fireEvent.click(await screen.findByRole("button", { name: "Back" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Back" })).toBeNull());
    expect(screen.getByText("The boiler is a Vaillant")).toBeTruthy();
  });

  it("is left out of the chat's own menu when the frame lists it", async () => {
    draw(client(), { framePages: ["memory", "about", "skills"] });
    await waitFor(() => expect(screen.queryByText("Connecting")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Options" }));
    expect(await screen.findByRole("menuitem", { name: "Tools" })).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: "Memory" })).toBeNull();
    expect(screen.queryByRole("menuitem", { name: "About you" })).toBeNull();
    expect(screen.getByRole("menuitem", { name: "Delete conversation" })).toBeTruthy();
  });
});

describe("a chat deleted from its row", () => {
  it("asks twice, and a press elsewhere takes the first back", () => {
    const deleteConversation = vi.fn(() => Promise.resolve(null));
    const { list } = draw(client({ deleteConversation }));
    fireEvent.click(within(list).getByRole("button", { name: "Delete The rent" }));
    fireEvent.pointerDown(document.body);
    expect(within(list).queryByText("Delete for good")).toBeNull();
    expect(deleteConversation).not.toHaveBeenCalled();
    fireEvent.click(within(list).getByRole("button", { name: "Delete The rent" }));
    fireEvent.click(within(list).getByRole("button", { name: "Delete The rent for good" }));
    expect(deleteConversation).toHaveBeenCalledWith("two");
    expect(within(list).queryByText("The rent")).toBeNull();
  });

  it("comes back, and is said, when it could not be deleted", async () => {
    const { list } = draw(client({ deleteConversation: () => Promise.reject(Object.assign(new Error("no"), { status: 502 })) }));
    fireEvent.click(within(list).getByRole("button", { name: "Delete Dinner" }));
    fireEvent.click(within(list).getByRole("button", { name: "Delete Dinner for good" }));
    await waitFor(() => expect(toastStore.getState().live.map((t) => t.title)).toEqual(["“Dinner” could not be deleted"]));
    const rows = within(list).getAllByText(/Dinner|The rent/).map((n) => n.textContent);
    expect(rows).toEqual(["Dinner", "The rent"]);
  });

  it("is gone when it was gone already", async () => {
    const { list } = draw(client({ deleteConversation: () => Promise.reject(Object.assign(new Error("no"), { status: 404 })) }));
    fireEvent.click(within(list).getByRole("button", { name: "Delete Dinner" }));
    await act(async () => { fireEvent.click(within(list).getByRole("button", { name: "Delete Dinner for good" })); });
    expect(within(list).queryByText("Dinner")).toBeNull();
    expect(toastStore.getState().live).toEqual([]);
  });
});

describe("what waits on the person", () => {
  it("is told to the frame: an ask in another chat, and not the one on screen", async () => {
    const onWaiting = vi.fn();
    let send;
    draw(client({ events: ({ onEvent }) => { send = onEvent; return NEVER(); }, conversations: () => Promise.resolve([]) }), { onWaiting });
    await waitFor(() => expect(send).toBeTruthy());
    const ask = (conversationId, id) => send({ type: "permission.asked", conversationId, turnId: "t-" + id, request: { id, tool: "web_search", patterns: ["x"], title: "Search" } });
    await act(async () => ask("one", "r1"));
    expect(onWaiting).toHaveBeenLastCalledWith({ asks: 0, answers: 0, notifications: 0 });
    await act(async () => ask("two", "r2"));
    await waitFor(() => expect(onWaiting).toHaveBeenLastCalledWith({ asks: 1, answers: 0, notifications: 0 }));
  });
});

describe("the site's own words", () => {
  it("stand under the empty composer and where nothing can be sent", async () => {
    draw(client({ health: () => Promise.reject(new Error("down")) }), { privacyNotice: "Kept until you delete it.", awayNotice: "You are offline" }, []);
    await screen.findByText("You are offline");
    expect(screen.getByText("Kept until you delete it.")).toBeTruthy();
    expect(screen.queryByText(/may be reviewed/)).toBeNull();
  });
});
