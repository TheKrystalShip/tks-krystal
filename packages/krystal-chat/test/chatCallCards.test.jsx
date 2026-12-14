import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Chat, ChatCard } from "@thekrystalship/krystal-chat";
import { ChatActivity } from "../src/chat/ChatActivity.jsx";
import { conversationsKey, isProductResult, loadConversations, reduceTurnFrame, scaffoldHistory } from "../src/chat/conversation.js";

afterEach(() => { cleanup(); localStorage.clear(); });

const STATUS = { kind: "server-status", server: "Bellwright", state: "running" };
const TEXT = "Bellwright is running.\nPorts: 7777/udp.";

const answer = {
  role: "assistant",
  content: "Bellwright is up.",
  startedAt: 1_000,
  endedAt: 7_000,
  tools: [
    { id: "1", tool: "server_status", label: "Status of Bellwright", values: ["Bellwright"], cls: "read", state: "done",
      outcome: "running", summary: TEXT, card: STATUS, durationMs: 1000 },
    { id: "2", tool: "web_search", label: "Web search \"bellwright mods\"", values: ["bellwright mods"], cls: "search", state: "done",
      outcome: "3 results", summary: "1. Workshop\n2. Mods\n3. Server", durationMs: 1000 },
  ],
};

const statusCard = (row) => (row.card && row.card.kind === "server-status"
  ? <ChatCard icon="server" title={"Status · " + row.card.server} sub={row.card.state} />
  : null);

const openList = () => fireEvent.click(screen.getByRole("button", { expanded: false, name: /Used 1 read/ }));
const statusRow = () => screen.getAllByRole("listitem")[0];

describe("a call's structured result", () => {
  it("stays on the call's row, live and from the record", () => {
    const profile = { adaptCard: (r) => r, proposalLabel: (v) => v, proposal: () => ({}), verdict: () => ({}) };
    const live = [
      { type: "tool.started", callId: "1", tool: "server_status" },
      { type: "tool.success", callId: "1", tool: "server_status", text: TEXT, card: STATUS },
    ].reduce((m, f) => reduceTurnFrame(m, f, profile), [{ role: "assistant", content: "" }]);
    expect(live[0].tools[0].card).toEqual(STATUS);

    const recorded = scaffoldHistory([{
      kind: "turn", createdAt: "2026-12-14T10:00:02Z", startedAt: "2026-12-14T10:00:00Z", recordId: 7,
      turn: { prompt: "status?", final: "up", outcome: "ok", tools: [{ tool: "server_status", summary: TEXT, card: STATUS }] },
    }]);
    expect(recorded[1].tools[0].card).toEqual(STATUS);
  });

  it("reads again a copy this browser kept before its rows held their results", () => {
    const { card, ...bare } = answer.tools[0];
    expect(card).toEqual(STATUS);
    const kept = [
      { id: "old", loaded: true, messages: [{ ...answer, tools: [bare], cards: [STATUS] }] },
      { id: "new", loaded: true, messages: [{ ...answer, cards: [STATUS] }] },
      { id: "plain", loaded: true, messages: [{ role: "assistant", content: "hi" }] },
    ];
    localStorage.setItem("k", JSON.stringify(kept));
    expect(loadConversations("k").map((c) => [c.id, !!c.stale])).toEqual([["old", true], ["new", false], ["plain", false]]);
  });

  it("is the product's to draw unless the chat draws it itself", () => {
    expect(isProductResult("server_status", STATUS)).toBe(true);
    expect(isProductResult("server_status", undefined)).toBe(false);
    for (const tool of ["generate_image", "todowrite", "monitor", "subagent"]) expect(isProductResult(tool, { kind: "x" })).toBe(false);
    expect(isProductResult("remember", { kind: "memory", action: "remembered", key: "k", summary: "s" })).toBe(false);
  });
});

describe("a call's card in its row", () => {
  it("marks the row and keeps the card folded until the row is opened", () => {
    render(<ChatActivity msg={answer} renderCard={statusCard} />);
    openList();
    const row = statusRow();
    expect(row.querySelector(".k-chat-activity__card-mark")).not.toBeNull();
    expect(within(row).queryByText("Status · Bellwright")).toBeNull();

    fireEvent.click(within(row).getByRole("button", { name: "Show the card" }));
    expect(within(row).getByText("Status · Bellwright")).toBeTruthy();
    expect(row.querySelector("pre")).toBeNull();
  });

  it("opens a call with no card to the text the model read, with no card mark", () => {
    render(<ChatActivity msg={answer} renderCard={statusCard} />);
    openList();
    const search = screen.getAllByRole("listitem")[1];
    expect(search.querySelector(".k-chat-activity__card-mark")).toBeNull();
    fireEvent.click(within(search).getByRole("button", { name: "Show what it read" }));
    expect(search.querySelector("pre").textContent).toBe("1. Workshop\n2. Mods\n3. Server");
  });

  it("switches to the raw result from the card's head, and back to the card", () => {
    render(<ChatActivity msg={answer} renderCard={statusCard} />);
    openList();
    const row = statusRow();
    fireEvent.click(within(row).getByRole("button", { name: "Show the card" }));
    fireEvent.click(within(row).getByRole("button", { name: "Raw result" }));

    const blocks = row.querySelectorAll("pre");
    expect(blocks).toHaveLength(2);
    expect(JSON.parse(blocks[0].textContent)).toEqual(STATUS);
    expect(blocks[1].textContent).toBe(TEXT);
    expect(within(row).queryByText("Status · Bellwright")).toBeNull();

    fireEvent.click(within(row).getByRole("button", { name: "Card" }));
    expect(within(row).getByText("Status · Bellwright")).toBeTruthy();
    expect(row.querySelector("pre")).toBeNull();
  });

  it("copies the raw result with the text the model read", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    try {
      render(<ChatActivity msg={answer} renderCard={statusCard} />);
      openList();
      const row = statusRow();
      fireEvent.click(within(row).getByRole("button", { name: "Show the card" }));
      fireEvent.click(within(row).getByRole("button", { name: "Raw result" }));
      fireEvent.click(within(row).getByRole("button", { name: "Copy" }));
      await waitFor(() => expect(within(row).getByRole("button", { name: "Copied" })).toBeTruthy());
      expect(writeText).toHaveBeenCalledWith(JSON.stringify(STATUS, null, 2) + "\n\n" + TEXT);
    } finally {
      delete navigator.clipboard;
    }
  });

  it("gives a card outside a call's row no raw result", () => {
    render(<ChatCard icon="server" title="Status · Bellwright" />);
    expect(screen.queryByRole("button", { name: "Raw result" })).toBeNull();
  });

  it("gives a card that is a link no raw result, in a row or not", () => {
    const link = (row) => (row.card ? <ChatCard href="/servers/bellwright" icon="server" title="Bellwright" /> : null);
    render(<ChatActivity msg={answer} renderCard={link} />);
    openList();
    fireEvent.click(within(statusRow()).getByRole("button", { name: "Show the card" }));
    expect(within(statusRow()).queryByRole("button", { name: "Raw result" })).toBeNull();
  });
});

describe("the chat's call cards", () => {
  function client() {
    const impl = {
      health: () => Promise.resolve({ status: "ok", registered: true }),
      conversations: vi.fn(() => Promise.resolve([])),
      commands: vi.fn(() => Promise.resolve([])),
      turns: vi.fn(() => Promise.resolve([])),
      inbox: vi.fn(() => Promise.resolve([])),
      events: ({ onEvent }) => { onEvent({ type: "hello" }); return new Promise(() => {}); },
      streamId: () => null,
    };
    return new Proxy(impl, {
      get: (target, prop) => (prop in target ? target[prop] : prop === "declines" || prop === "then" ? undefined : () => new Promise(() => {})),
    });
  }

  it("draws what the profile made of a call's result in its row, and the answer's own cards under it", async () => {
    const messages = [{ role: "user", content: "is bellwright up?", ts: 1 }, { ...answer, ts: 2, cards: [{ kind: "named", name: "Bellwright" }] }];
    localStorage.setItem(conversationsKey("p", "a"), JSON.stringify([{ id: "c1", title: "Bellwright", hostId: "a", loaded: true, messages }]));
    const adaptCard = (r) => (r && r.kind === "server-status" ? { kind: "status", server: r.server } : null);
    const renderCallCard = vi.fn((card) => <ChatCard icon="server" title={"Status · " + card.server} />);
    const renderCards = (msg) => <div data-testid="under">{msg.cards.map((c) => c.name).join(",")}</div>;
    const c = client();
    render(<Chat docked user={{ userId: "p" }} assistantHost={{ id: "a", name: "Assistant" }} clientFor={() => c} authed
      profile={{ adaptCard }} renderCallCard={renderCallCard} renderCards={renderCards} />);

    await waitFor(() => expect(screen.getByTestId("under").textContent).toBe("Bellwright"));
    expect(screen.queryByText("Status · Bellwright")).toBeNull();
    await act(async () => { openList(); });
    fireEvent.click(screen.getByRole("button", { name: "Show the card" }));
    expect(screen.getByText("Status · Bellwright")).toBeTruthy();
    expect(renderCallCard).toHaveBeenCalledWith({ kind: "status", server: "Bellwright" }, expect.objectContaining({ run: expect.any(Function) }));
  });
});
