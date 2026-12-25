import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Chat } from "@thekrystalship/krystal-chat";
import { conversationsKey } from "../src/chat/conversation.js";

// A conversation whose sub-agents report while others still work: the reports wait in its inbox until the last is done, or
// until the person writes.

afterEach(() => { cleanup(); localStorage.clear(); });

const sub = (id, description, extra) => ({ id, parentId: "c1", description, state: "working", step: 6, maxSteps: 20, turnId: "t_" + id, createdAt: "2026-12-01T20:00:00Z", ...extra });
const done = (s, extra) => ({ ...s, state: "reported", step: undefined, turnId: undefined, reportedAt: "2026-12-01T20:21:00Z", ...extra });
const BACKUPS = sub("s1", "Backups");
const UPDATES = sub("s2", "Updates");
const LOGS = sub("s3", "Ketchup logs");
const report = (s, text, extra) => ({ id: s.id, title: s.description, state: "reported", text, ...extra });
const row = (r) => ({
  inputId: "r_" + r.id, delivery: "queue", text: "<background-result>for the assistant</background-result>", messageId: "report_" + r.id, attachments: 0,
  createdAt: "2026-12-01T20:21:00Z", source: { kind: "subagent-report", title: r.title, reports: [r] },
});
const HELD = [row(report(BACKUPS, "valheim has no backup in 9 days.")), row(report(LOGS, "It ran out of memory."))];
const TOLD = { kind: "subagent-report", title: "Backups, Ketchup logs", reports: HELD.map((i) => i.source.reports[0]) };

function client(extra = {}) {
  let emit = null;
  const impl = {
    health: () => Promise.resolve({ status: "ok", registered: true }),
    conversations: vi.fn(() => Promise.resolve([])),
    conversation: vi.fn(() => Promise.resolve({ id: "c1", think: false, entries: [], subagents: [done(BACKUPS), UPDATES, done(LOGS)] })),
    commands: vi.fn(() => Promise.resolve([])),
    turns: vi.fn(() => Promise.resolve([])),
    inbox: vi.fn(() => Promise.resolve(HELD)),
    events: ({ onEvent }) => { emit = onEvent; onEvent({ type: "hello" }); return new Promise(() => {}); },
    streamId: () => null,
    ...extra,
  };
  const c = new Proxy(impl, {
    get: (target, prop) => (prop in target ? target[prop] : prop === "declines" || prop === "then" ? undefined : () => new Promise(() => {})),
  });
  return { c, emit: (...frames) => act(async () => { frames.forEach((f) => emit(f)); }) };
}

const draw = (c) => {
  localStorage.setItem(conversationsKey("p", "a"), JSON.stringify([{
    id: "c1", title: "Server health", hostId: "a", loaded: true, messages: [
      { role: "user", content: "How are my servers?", ts: Date.parse("2026-12-01T20:00:00Z") },
      { role: "assistant", content: "I'm looking.", ts: Date.parse("2026-12-01T20:00:05Z"), subagents: [BACKUPS, UPDATES, LOGS] },
    ],
  }]));
  return render(<Chat docked user={{ userId: "p" }} assistantHost={{ id: "a", name: "Assistant" }} clientFor={() => c} authed />);
};
const card = async (name) => within((await screen.findByText(name, { selector: ".k-chat-card__title" })).closest(".k-chat-card"));
const say = (text) => {
  fireEvent.change(document.querySelector("textarea"), { target: { value: text } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
};

describe("reports that wait for the other sub-agents", () => {
  it("are said on their cards, and are neither in the drawer nor under the answer", async () => {
    const { c } = client();
    draw(c);
    expect(await (await card("Backups")).findByText("Finished · waits for Updates")).toBeTruthy();
    expect((await card("Ketchup logs")).getByText("Finished · waits for Updates")).toBeTruthy();
    expect((await card("Updates")).getByText("Working · step 6 of up to 20")).toBeTruthy();
    expect(c.inbox).toHaveBeenCalled();
    expect(screen.queryByText(/waiting$/)).toBeNull();
    expect(screen.queryByText(/^Report from/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Skip this wake" })).toBeNull();
  });

  it("leave the conversation's row saying that a sub-agent works, and count no message waiting", async () => {
    const { c, emit } = client();
    draw(c);
    await (await card("Backups")).findByText("Finished · waits for Updates");
    await emit({ type: "subagents.updated", conversationId: "c1", subagents: [done(BACKUPS), UPDATES, done(LOGS)] }, { type: "inbox.updated", conversationId: "c1", inputs: HELD });
    expect(screen.getByRole("img", { name: "Working · 1 sub-agent" })).toBeTruthy();
  });

  it("name how many others work where there are several, however their own run ended", async () => {
    const { c, emit } = client();
    draw(c);
    await (await card("Backups")).findByText("Finished · waits for Updates");
    await emit({ type: "subagents.updated", conversationId: "c1", subagents: [
      done(BACKUPS, { state: "partial", limit: "steps", steps: 20 }), { ...UPDATES, state: "waiting" }, done(LOGS, { state: "failed", reason: "no logs" }), sub("s4", "Players"),
    ] });
    expect((await card("Backups")).getByText("Stopped itself after 20 steps · waits for 2 others")).toBeTruthy();
    expect((await card("Ketchup logs")).getByText("Failed: no logs · waits for 2 others")).toBeTruthy();
  });

  it("leave a sub-agent that works again saying so, though its earlier report still waits", async () => {
    const { c, emit } = client();
    draw(c);
    await (await card("Backups")).findByText("Finished · waits for Updates");
    await emit({ type: "subagents.updated", conversationId: "c1", subagents: [{ ...BACKUPS, followUp: true, step: 1 }, done(UPDATES), done(LOGS)] });
    expect((await card("Backups")).getByText("Working again · asked a follow-up · step 1 of up to 20")).toBeTruthy();
    expect((await card("Ketchup logs")).getByText("Finished · waits for Backups")).toBeTruthy();
    expect(screen.queryByText(/^Report from/)).toBeNull();
  });

  it("are listed as any wake once they wait for an answer alone", async () => {
    const { c, emit } = client({ follow: vi.fn(() => new Promise(() => {})) });
    draw(c);
    await (await card("Backups")).findByText("Finished · waits for Updates");
    await emit(
      { type: "turn.started", turnId: "t1", conversationId: "c1", prompt: "hello" },
      { type: "subagents.updated", conversationId: "c1", subagents: [done(BACKUPS), done(UPDATES), done(LOGS)] },
    );
    expect((await card("Backups")).getByText(/^Reported · .* · idle$/)).toBeTruthy();
    expect(screen.getByText("2 waiting")).toBeTruthy();
    expect(screen.getByText("Report from Backups")).toBeTruthy();
  });

  it("can be neither sent now nor skipped, in the thread, in the drawer and on its bar, while another wake can", async () => {
    const { c, emit } = client({ follow: vi.fn(() => new Promise(() => {})) });
    draw(c);
    await (await card("Backups")).findByText("Finished · waits for Updates");
    await emit(
      { type: "turn.started", turnId: "t1", conversationId: "c1", prompt: "hello" },
      { type: "subagents.updated", conversationId: "c1", subagents: [done(BACKUPS), done(UPDATES), done(LOGS)] },
      { type: "inbox.updated", conversationId: "c1", inputs: [HELD[0]] },
    );
    expect(screen.getByText("Waits for this answer")).toBeTruthy();
    fireEvent.click(screen.getByText("1 waiting"));
    const sheet = within(await screen.findByRole("dialog"));
    expect(sheet.getByText("Report from Backups · waits for this answer")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Send now" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Skip this wake" })).toBeNull();
    expect(screen.queryByText(/A message with files/)).toBeNull();

    const wake = { inputId: "w1", delivery: "queue", text: "Your monitor fired.", messageId: "m1", attachments: 0, createdAt: "2026-12-01T20:22:00Z", source: { kind: "monitor", id: "m1", title: "Ketchup ready" } };
    await emit({ type: "inbox.updated", conversationId: "c1", inputs: [HELD[0], wake] });
    // One under the answer and one in the drawer, each the monitor's.
    expect(screen.getAllByRole("button", { name: "Skip this wake" })).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: "Send now" })).toHaveLength(2);
  });
});

describe("a message sent while reports wait", () => {
  const started = { type: "turn.started", turnId: "t8", conversationId: "c1", prompt: "<background-result>", startedAt: "2026-12-01T20:24:00Z", unattended: true, source: TOLD };
  const mine = { inputId: "in9", delivery: "queue", text: "any news?", messageId: "m9", attachments: 0, createdAt: "2026-12-01T20:24:00Z" };

  // The one frame of the message, and what the event stream says beside it, in either order.
  for (const order of ["before", "after"]) {
    it("is answered after them: their turn is followed, and the message waits for it (its start heard " + order + " the message is held)", async () => {
      let hold;
      const holding = new Promise((resolve) => { hold = resolve; });
      const follow = vi.fn((_id, { onEvent }) => { onEvent({ type: "text.delta", text: "valheim needs a backup." }); return new Promise(() => {}); });
      const { c, emit } = client({
        follow,
        turn: vi.fn(async (_body, { onEvent }) => {
          await holding;
          onEvent({ type: "input.held", inputId: "in9", delivery: "queue", conversationId: "c1", turnId: "t8" });
        }),
      });
      draw(c);
      await (await card("Backups")).findByText("Finished · waits for Updates");
      say("any news?");
      await screen.findByText("any news?");

      const told = [{ type: "inbox.updated", conversationId: "c1", inputs: [...HELD, mine] }, started, { type: "inbox.updated", conversationId: "c1", inputs: [mine] }];
      if (order === "before") await emit(...told);
      await act(async () => { hold(); });
      if (order === "after") await emit(...told);

      await waitFor(() => expect(follow).toHaveBeenCalledWith("t8", expect.anything()));
      expect(await screen.findByText(/^2 reports · /)).toBeTruthy();
      const thread = () => document.querySelector(".k-chat-thread").textContent;
      await waitFor(() => expect(thread()).toContain("valheim needs a backup."));
      expect(thread().indexOf("valheim needs a backup.")).toBeLessThan(thread().indexOf("any news?"));
      expect(thread().match(/any news\?/g)).toHaveLength(1);
      expect(screen.getByText("Waits for this run, then runs as you")).toBeTruthy();
      expect((await card("Backups")).getByText(/^Reported · .* · idle$/)).toBeTruthy();
    });
  }
});
