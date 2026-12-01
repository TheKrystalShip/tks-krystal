import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Chat } from "@thekrystalship/krystal-chat";
import { ChatThread } from "../src/chat/ChatThread.jsx";
import { conversationsKey, reduceTurnFrame, scaffoldHistory } from "../src/chat/conversation.js";
import { scheduleNotes } from "../src/chat/schedules.js";

afterEach(() => { cleanup(); localStorage.clear(); });

const ZONE = "UTC";
const MORNING = {
  id: "s1", conversationId: "c1", title: "Morning check", prompt: "Check every server and tell me what changed overnight",
  when: "Every day at 8:00 AM", kind: "cron", zone: ZONE, nextAt: "2099-01-02T08:00:00Z", createdAt: "2026-12-01T10:00:00Z", runs: [],
};
const PLAYERS = {
  id: "s2", conversationId: "c1", title: "Watch the players", prompt: "Restart Sunday Factory once it is empty",
  when: "Every 15 minutes", kind: "every", zone: ZONE, nextAt: "2099-01-01T20:45:00Z", createdAt: "2026-12-01T19:00:00Z",
  until: { tool: "server_status", says: "Sunday Factory has no players" }, runs: [],
};

function client(extra = {}) {
  let emit = null;
  const impl = {
    health: () => Promise.resolve({ status: "ok", registered: true }),
    conversations: vi.fn(() => Promise.resolve([])),
    commands: vi.fn(() => Promise.resolve([])),
    turns: vi.fn(() => Promise.resolve([])),
    inbox: vi.fn(() => Promise.resolve([])),
    schedules: vi.fn(() => Promise.resolve([MORNING, PLAYERS])),
    conversationSchedules: vi.fn(() => Promise.resolve([MORNING, PLAYERS])),
    removeSchedule: vi.fn(() => Promise.resolve(null)),
    events: ({ onEvent }) => { emit = onEvent; onEvent({ type: "hello" }); return new Promise(() => {}); },
    streamId: () => null,
    ...extra,
  };
  const proxy = new Proxy(impl, {
    get: (target, prop) => (prop in target ? target[prop] : prop === "declines" || prop === "then" ? undefined : () => new Promise(() => {})),
  });
  return { c: proxy, emit: (frame) => act(() => { emit(frame); }) };
}

const draw = (c, messages = [{ role: "user", content: "check every morning", ts: 1 }, { role: "assistant", content: "Done.", ts: 2, schedules: [MORNING] }]) => {
  localStorage.setItem(conversationsKey("p", "a"), JSON.stringify([{ id: "c1", title: "Server health", hostId: "a", loaded: true, messages }]));
  return render(<Chat docked user={{ userId: "p" }} assistantHost={{ id: "a", name: "Assistant" }} clientFor={() => c} authed />);
};

describe("a conversation's schedules", () => {
  it("draws the schedule a schedule_create call made as a card under the answer", () => {
    const msgs = [{ role: "user", content: "check every morning" }, { role: "assistant", content: "", live: true }];
    const out = [
      { type: "tool.started", callId: "k1", tool: "schedule_create", title: "Create a schedule" },
      { type: "tool.success", callId: "k1", tool: "schedule_create", text: "made", card: MORNING },
      { type: "turn.final", text: "Done.", outcome: "ok" },
    ].reduce((m, f) => reduceTurnFrame(m, f, { adaptCard: () => ({ product: true }) }), msgs).map((m) => ({ ...m, live: false }));
    expect(out[1].schedules).toEqual([MORNING]);
    expect(out[1].cards).toBeUndefined();

    render(<ChatThread messages={out} />);
    expect(screen.getByText("Morning check")).toBeTruthy();
    expect(screen.getByText(/^Every day at 8:00 AM · next /)).toBeTruthy();
    expect(screen.getByText(MORNING.prompt)).toBeTruthy();
  });

  it("removes a schedule from its card", async () => {
    const { c } = client();
    draw(c);
    const card = (await screen.findByText("Morning check")).closest(".k-chat-card");
    fireEvent.click(within(card).getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(c.removeSchedule).toHaveBeenCalledWith("c1", "s1"));
  });

  it("counts the standing schedules in the header and opens them", async () => {
    const { c } = client();
    draw(c);
    fireEvent.click(await screen.findByRole("button", { name: "2 schedules" }));
    const panel = await screen.findByRole("dialog", { name: "Schedules here" });
    expect(within(panel).getByText("Watch the players")).toBeTruthy();
    fireEvent.click(within(panel).getByRole("button", { name: "Remove Watch the players" }));
    await waitFor(() => expect(c.removeSchedule).toHaveBeenCalledWith("c1", "s2"));
  });

  it("follows schedules.updated: the count and the card", async () => {
    const { c, emit } = client();
    draw(c);
    await screen.findByRole("button", { name: "2 schedules" });

    emit({ type: "schedules.updated", conversationId: "c1", schedules: [
      { ...MORNING, nextAt: undefined, removedAt: "2026-12-01T21:20:00Z", removedBy: "person" }, PLAYERS,
    ] });
    expect(await screen.findByRole("button", { name: "1 schedule" })).toBeTruthy();
    const card = screen.getByText("Morning check").closest(".k-chat-card");
    expect(within(card).getByText("Removed by you")).toBeTruthy();
    expect(within(card).queryByRole("button", { name: "Remove" })).toBeNull();
  });

  it("offers nothing of schedules where the client has no schedule calls", async () => {
    const { c } = client({ schedules: undefined, conversationSchedules: undefined, removeSchedule: undefined });
    draw(c);
    await screen.findByText("Done.");
    expect(screen.queryByRole("button", { name: /schedule/ })).toBeNull();
  });
});

describe("a schedule's wake", () => {
  it("opens with the schedule's message, not the person's, and an answer that says what started it", () => {
    const source = { kind: "schedule", id: "s1", title: "Morning check" };
    const out = scaffoldHistory([{ kind: "turn", startedAt: "2026-12-01T08:00:00Z", createdAt: "2026-12-01T08:01:00Z", turn: {
      prompt: MORNING.prompt, final: "Nothing changed.", outcome: "ok", unattended: true, source,
    } }]);
    const { container } = render(<ChatThread messages={out} />);
    expect(container.querySelector(".k-chat-turn--user")).toBeNull();
    expect(screen.getByText(/^Schedule · Morning check/)).toBeTruthy();
    expect(screen.getByText("On its own")).toBeTruthy();
    expect(screen.getByText("Started by a schedule · the rules for this conversation apply")).toBeTruthy();
  });

  it("marks a live wake from its turn.admitted", () => {
    const source = { kind: "schedule", id: "s1", title: "Morning check" };
    const msgs = reduceTurnFrame([{ role: "user", content: MORNING.prompt, live: true }, { role: "assistant", content: "", live: true }],
      { type: "turn.admitted", turnId: "t1", conversationId: "c1", unattended: true, source });
    expect(msgs[0].source).toEqual(source);
    expect(msgs[1]).toMatchObject({ unattended: true, source });
  });

  it("draws a wake waiting in the inbox as the schedule's, with Send now and Skip", async () => {
    const { c } = client({
      turns: vi.fn(() => Promise.resolve([{ turnId: "t1", conversationId: "c1", prompt: "how is terraria", state: "running" }])),
      inbox: vi.fn(() => Promise.resolve([{
        inputId: "in1", delivery: "queue", text: MORNING.prompt, messageId: "m2", attachments: 0, createdAt: "2026-12-01T08:00:00Z",
        source: { kind: "schedule", id: "s1", title: "Morning check" },
      }])),
      cancelInput: vi.fn(() => Promise.resolve(null)),
    });
    draw(c, [{ role: "user", content: "how is terraria", ts: 1 }, { role: "assistant", content: "", ts: 2 }]);

    expect(await screen.findByText("Schedule · Morning check")).toBeTruthy();
    fireEvent.click(screen.getByText("1 waiting"));
    const sheet = await screen.findByRole("dialog");
    expect(within(sheet).getByText("Schedule · Morning check · waits for this answer")).toBeTruthy();
    fireEvent.click(within(sheet).getByRole("button", { name: "Skip this wake" }));
    expect(c.cancelInput).toHaveBeenCalledWith("c1", "in1");
  });
});

describe("what a schedule does without waking the model", () => {
  it("folds consecutive skips into one line, and draws an ended until and a removal", () => {
    const at = (m) => "2026-12-01T19:" + m + ":00Z";
    const notes = scheduleNotes([{
      ...PLAYERS, nextAt: undefined, removedAt: "2026-12-01T21:20:00Z", removedBy: "person",
      runs: [
        { due: at("00"), at: at("00"), outcome: "skipped", detail: "still 4 players" },
        { due: at("15"), at: at("15"), outcome: "skipped", detail: "still 4 players" },
        { due: at("30"), at: at("30"), outcome: "skipped", detail: "still 3 players" },
        { due: at("45"), at: at("45"), outcome: "ended", detail: "Sunday Factory has no players" },
      ],
    }], Date.parse("2026-12-01T22:00:00Z"));
    expect(notes.map((n) => n.text)).toEqual([
      "Watch the players: still 3 players, checked 3 times since 7:00 PM",
      "Watch the players ended: Sunday Factory has no players",
      "Watch the players removed by you",
    ]);
  });

  it("places the lines among the turns by time", () => {
    const notes = [{ key: "n", at: Date.parse("2026-12-01T10:30:00Z"), icon: "repeat", text: "Watch the players: still 4 players, checked 10:30 AM" }];
    const msgs = [
      { role: "user", content: "first", ts: Date.parse("2026-12-01T10:00:00Z") }, { role: "assistant", content: "one", ts: Date.parse("2026-12-01T10:01:00Z") },
      { role: "user", content: "second", ts: Date.parse("2026-12-01T11:00:00Z") }, { role: "assistant", content: "two", ts: Date.parse("2026-12-01T11:01:00Z") },
    ];
    const { container } = render(<ChatThread messages={msgs} notes={notes} />);
    const order = [...container.querySelectorAll(".k-chat-turn__said, .k-chat-turn__answer, .k-chat-event--schedule")].map((n) => n.textContent);
    expect(order).toEqual(["first", "one", "Watch the players: still 4 players, checked 10:30 AM", "second", "two"]);
  });
});

describe("the person's schedules, on the assistant's page", () => {
  it("lists every schedule, opens its conversation and removes it", async () => {
    const { AssistantSchedules } = await import("../src/assistant/AssistantSchedules.jsx");
    const { c } = client();
    const open = vi.fn();
    render(<AssistantSchedules client={c} titleOf={() => "Server health"} onOpenConversation={open} />);
    const row = (await screen.findByText("Morning check")).closest(".k-settings-row");
    fireEvent.click(within(row).getByRole("button", { name: "Open" }));
    expect(open).toHaveBeenCalledWith("c1");
    fireEvent.click(screen.getByRole("button", { name: "Remove Watch the players" }));
    await waitFor(() => expect(c.removeSchedule).toHaveBeenCalledWith("c1", "s2"));
    await waitFor(() => expect(screen.queryByText("Watch the players")).toBeNull());
  });
});
