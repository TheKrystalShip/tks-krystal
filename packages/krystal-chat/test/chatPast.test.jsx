import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Chat } from "@thekrystalship/krystal-chat";
import { ChatThread } from "../src/chat/ChatThread.jsx";
import { conversationsKey, reduceTurnFrame, scaffoldHistory } from "../src/chat/conversation.js";
import { pastDay, pastLine, pastStanding, pastTurns } from "../src/chat/past.js";

afterEach(() => { cleanup(); localStorage.clear(); vi.useRealTimers(); });

const YEAR = new Date().getFullYear();
const LEAK = { conversationId: "leak", recordId: 7, title: "Leak under the sink", at: YEAR + "-10-14T12:00:00Z", said: "Marek from Nowak & Sons is coming at four" };
const PAINT = { conversationId: "paint", recordId: 12, title: "Colours for the hall", at: YEAR + "-05-21T12:00:00Z", said: "maybe the green one" };

const entry = (recordId, prompt, final, turn = {}) => ({
  kind: "turn", recordId, startedAt: YEAR + "-10-14T12:00:00Z", createdAt: YEAR + "-10-14T12:00:02Z", turn: { prompt, final, tools: [], outcome: "ok", ...turn },
});

function client(extra = {}) {
  let emit = null;
  const transcripts = {
    asks: [entry(40, "What was the plumber called?", "Marek, from Nowak & Sons.", { pastFound: [LEAK], past: [LEAK] })],
    leak: [entry(6, "the sink leaks", "Turn the valve first."), entry(7, "Marek from Nowak & Sons is coming at four", "Have the photo ready."), entry(8, "He's done, 85 euros", "Noted.")],
  };
  const impl = {
    health: () => Promise.resolve({ status: "ok", registered: true }),
    conversations: vi.fn(() => Promise.resolve([
      { id: "asks", title: "Boiler again", updatedAt: YEAR + "-12-01T10:00:00Z" }, { id: "leak", title: "Leak under the sink", updatedAt: YEAR + "-10-14T12:00:00Z" },
    ])),
    conversation: vi.fn((id) => Promise.resolve({ id, think: false, entries: transcripts[id] || [], subagents: [] })),
    deleteConversation: vi.fn(() => Promise.resolve(null)),
    commands: vi.fn(() => Promise.resolve([])),
    turns: vi.fn(() => Promise.resolve([])),
    inbox: vi.fn(() => Promise.resolve([])),
    memories: vi.fn(() => Promise.resolve([{ key: "tea", summary: "Likes tea", source: "person", writtenAt: "2026-10-20T10:00:00Z", pastMayHold: true }])),
    memoryLimits: vi.fn(() => Promise.resolve({ maxSummaryLength: 160 })),
    deleteMemory: vi.fn(() => Promise.resolve(null)),
    events: ({ onEvent }) => { emit = onEvent; onEvent({ type: "hello" }); return new Promise(() => {}); },
    streamId: () => null,
    ...extra,
  };
  const proxy = new Proxy(impl, {
    get: (target, prop) => (prop in target ? target[prop]
      : ["declines", "then", "pastConversations", "agentInfo"].includes(/** @type {string} */ (prop)) ? undefined : () => new Promise(() => {})),
  });
  return { c: proxy, emit: (frame) => act(() => { emit(frame); }) };
}

const draw = (c) => {
  localStorage.setItem(conversationsKey("p", "a"), JSON.stringify([
    { id: "asks", title: "Boiler again", hostId: "a", remote: true, messages: [] }, { id: "leak", title: "Leak under the sink", hostId: "a", remote: true, messages: [] },
  ]));
  return render(<Chat docked user={{ userId: "p" }} assistantHost={{ id: "a", name: "Assistant" }} clientFor={() => c} authed focus={{ conversationId: "asks", nonce: 1 }} />);
};
const card = (name = /^Leak under the sink.*Marek/) => screen.findByRole("button", { name });

async function openMemory() {
  fireEvent.click(screen.getByRole("button", { name: "Options" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Memory" }));
}

describe("what an answer drew on", () => {
  it("is a card for each conversation, with its title, the day and what was said", () => {
    const onOpenPast = vi.fn();
    render(<ChatThread messages={[{ role: "user", content: "which paint?" }, { role: "assistant", content: "Farrow Blue.", past: [LEAK, PAINT] }]} onOpenPast={onOpenPast} />);

    expect(screen.getByText(pastDay(LEAK.at) + " · “Marek from Nowak & Sons is coming at four”")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Colours for the hall/ }));
    expect(onOpenPast).toHaveBeenCalledWith(PAINT);
  });

  it("says a conversation was deleted since and opens nothing", () => {
    render(<ChatThread messages={[{ role: "assistant", content: "Marek.", past: [{ ...LEAK, said: undefined, deleted: true }, { ...PAINT, title: "", said: undefined, deleted: true }] }]} onOpenPast={() => {}} />);

    expect(screen.getByText(pastDay(LEAK.at) + " · Deleted since")).toBeTruthy();
    expect(screen.getByText("Past conversation")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Leak under the sink|Past conversation/ })).toBeNull();
  });

  it("comes with the turn's end on the stream and from the history alike", () => {
    const live = [{ role: "user", content: "x" }, { role: "assistant", content: "", live: true }];
    const found = reduceTurnFrame(live, { type: "past.found", turns: [LEAK, { title: "names nothing" }] });
    expect(found[1].pastFound).toEqual([LEAK]);
    expect(found[1].past).toBeUndefined();
    expect(reduceTurnFrame(found, { type: "turn.final", text: "Marek.", recordId: 40, past: [LEAK] })[1].past).toEqual([LEAK]);

    const stored = scaffoldHistory([entry(40, "x", "Marek.", { pastFound: [LEAK], past: [LEAK] })])[1];
    expect([stored.pastFound, stored.past]).toEqual([[LEAK], [LEAK]]);
    expect(scaffoldHistory([entry(41, "x", "y")])[1].past).toBeUndefined();
  });

  it("is a step of the answer's work, whoever searched", () => {
    render(<ChatThread messages={[{ role: "assistant", content: "Marek.", pastFound: [LEAK] }]} />);
    fireEvent.click(screen.getByRole("button", { name: "Looked through past conversations" }));
    expect(within(screen.getByRole("list")).getByText("Looked through past conversations").nextSibling.textContent).toBe(" · 1 found");
    cleanup();

    const asked = scaffoldHistory([entry(40, "x", "Marek.", {
      tools: [{ tool: "search_conversations", title: "Look through past conversations for \"plumber, kitchen\"", arguments: { query: "plumber, kitchen" }, class: "read", summary: "Quoted…", outcome: "1 found" }],
    })]);
    render(<ChatThread messages={asked} />);
    fireEvent.click(screen.getByRole("button", { name: /^Looked through past conversations.*2s$/ }));
    const row = within(screen.getByRole("list")).getByText("plumber, kitchen").closest("li");
    expect(row.textContent).toContain("Looked through past conversations for plumber, kitchen · 1 found");
  });
});

describe("a conversation opened at a turn", () => {
  it("rings the turn, names where it was asked and the day, and goes back there", async () => {
    const { c } = client();
    draw(c);
    fireEvent.click(await card());

    const said = await screen.findByText("Marek from Nowak & Sons is coming at four");
    const place = document.querySelector(".k-chat-thread__place");
    expect(place.contains(said)).toBe(true);
    expect(within(/** @type {HTMLElement} */ (place)).getByText("Have the photo ready.")).toBeTruthy();
    expect(place.textContent).not.toContain("Turn the valve first.");
    expect(place.textContent).not.toContain("Noted.");
    expect(screen.getByText("Boiler again ›")).toBeTruthy();
    expect(screen.getByText(pastDay(LEAK.at))).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Back to Boiler again" }));
    expect(await screen.findByText("Marek, from Nowak & Sons.")).toBeTruthy();
    expect(document.querySelector(".k-chat-thread__place")).toBeNull();
    expect(screen.queryByText("Boiler again ›")).toBeNull();
  });

  it("opens a conversation that shows the turn no more as it stands", async () => {
    const taken = { conversationId: "leak", title: "Leak under the sink", at: LEAK.at };
    const { c } = client();
    c.conversation.mockImplementation((id) => Promise.resolve({
      id, think: false, subagents: [],
      entries: id === "asks" ? [entry(40, "What was the plumber called?", "Marek, from Nowak & Sons.", { past: [taken] })] : [entry(6, "the sink leaks", "Turn the valve first.")],
    }));
    draw(c);

    const its = await card(/^Leak under the sink/);
    expect(its.textContent).toContain(pastDay(LEAK.at));
    fireEvent.click(its);

    await screen.findByText("Turn the valve first.");
    expect(document.querySelector(".k-chat-thread__place")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Back to Boiler again" }));
    await screen.findByText("Marek, from Nowak & Sons.");
  });

  it("loses the ring once the person scrolls, and the way back with any other pick", async () => {
    const { c } = client();
    draw(c);
    fireEvent.click(await card());
    await screen.findByText("Have the photo ready.");
    const place = document.querySelector(".k-chat-thread__place");
    const scroller = place.closest(".k-chat-scroll");
    expect(place.classList.contains("k-is-seen")).toBe(false);

    scroller.scrollTop = 120;
    fireEvent.scroll(scroller);
    expect(place.classList.contains("k-is-seen")).toBe(true);
    expect(screen.getByText("Boiler again ›")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Chat history" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: /Boiler again/ }));
    await screen.findByText("Marek, from Nowak & Sons.");
    fireEvent.click(screen.getByRole("button", { name: "Chat history" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: /Leak under the sink/ }));
    await screen.findByText("Have the photo ready.");
    expect(document.querySelector(".k-chat-thread__place")).toBeNull();
    expect(screen.queryByText("Boiler again ›")).toBeNull();
  });

  it("marks the card when the conversation is deleted, here or on another surface", async () => {
    const { c, emit } = client();
    draw(c);
    await card();
    await emit({ type: "conversation.deleted", conversationId: "leak" });
    expect(await screen.findByText(pastDay(LEAK.at) + " · Deleted since")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Leak under the sink/ })).toBeNull();
  });
});

describe("the switch on the Memory page", () => {
  const ON = { on: true, conversations: 142, since: YEAR + "-03-03T10:00:00Z" };

  it("says what it can search and is switched off and on", async () => {
    let on = true;
    const { c } = client({
      pastConversations: vi.fn(() => Promise.resolve(ON)),
      switchPastConversations: vi.fn((next) => { on = next; return Promise.resolve(on ? { on, conversations: 0, reading: { read: 40, of: 142 } } : { on, conversations: 0 }); }),
    });
    draw(c);
    await card();
    await openMemory();

    expect(await screen.findByText("142 conversations since " + pastDay(ON.since, { month: "long" }))).toBeTruthy();
    fireEvent.click(screen.getByRole("switch", { name: "Search past conversations" }));
    expect(await screen.findByText("Off")).toBeTruthy();
    expect(c.switchPastConversations).toHaveBeenCalledWith(false);
    fireEvent.click(screen.getByRole("switch", { name: "Search past conversations" }));
    expect(await screen.findByText("Reading · 40 of 142")).toBeTruthy();
    // The rest of the page is the memory's, and a search of it is not of this.
    fireEvent.change(screen.getByRole("textbox", { name: "Search your memory" }), { target: { value: "tea" } });
    expect(screen.queryByRole("switch", { name: "Search past conversations" })).toBeNull();
  });

  it("follows the reading of what is stored until it is done", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const states = [{ on: true, conversations: 40, reading: { read: 40, of: 142 } }, ON];
    const { c } = client({ pastConversations: vi.fn(() => Promise.resolve(states.length > 1 ? states.shift() : states[0])) });
    draw(c);
    await card();
    await openMemory();
    await screen.findByText("Reading · 40 of 142");
    await act(() => vi.advanceTimersByTimeAsync(10000));
    expect(screen.getByText(/^142 conversations since/)).toBeTruthy();
    await act(() => vi.advanceTimersByTimeAsync(30000));
    expect(c.pastConversations).toHaveBeenCalledTimes(2);
  });

  it("stands where it was, with the reason, when it could not be switched", async () => {
    const { c } = client({
      pastConversations: vi.fn(() => Promise.resolve(ON)),
      switchPastConversations: vi.fn(() => Promise.reject(Object.assign(new Error("x"), { userMessage: "The assistant can't be reached." }))),
    });
    draw(c);
    await card();
    await openMemory();
    fireEvent.click(await screen.findByRole("switch", { name: "Search past conversations" }));
    expect(await screen.findByText("The assistant can't be reached.")).toBeTruthy();
    expect(screen.getByRole("switch", { name: "Search past conversations" }).getAttribute("aria-checked")).toBe("true");
  });

  it("is the whole page of an assistant that keeps no memory, and no page is left when it searches nothing either", async () => {
    const agent = { id: "dnd", name: "D&D companion", memory: false };
    const { c } = client({ pastConversations: vi.fn(() => Promise.resolve(ON)), agentInfo: () => Promise.resolve(agent) });
    draw(c);
    await card();
    await openMemory();
    expect(await screen.findByRole("switch", { name: "Search past conversations" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Remember something" })).toBeNull();
    expect(screen.queryByRole("textbox", { name: "Search your memory" })).toBeNull();
    cleanup();

    const none = client({ pastConversations: vi.fn(() => Promise.resolve(ON)), agentInfo: () => Promise.resolve({ ...agent, pastConversations: false }) });
    draw(none.c);
    await card();
    await waitFor(() => {
      if (!screen.queryByRole("menu")) fireEvent.click(screen.getByRole("button", { name: "Options" }));
      expect(screen.queryByRole("menuitem", { name: "Memory" })).toBeNull();
    });
    expect(none.c.pastConversations).not.toHaveBeenCalled();
  });

  it("is not there with an assistant that has no such search", async () => {
    const { c } = client({ pastConversations: vi.fn(() => Promise.reject(Object.assign(new Error("x"), { status: 404 }))) });
    draw(c);
    await card();
    await openMemory();
    await screen.findByText("Likes tea");
    await waitFor(() => expect(screen.queryByText("Search past conversations")).toBeNull());
  });

  it("says before an entry of unknown source is forgotten that a past conversation may hold it", async () => {
    const { c } = client();
    draw(c);
    await card();
    await openMemory();
    fireEvent.click(await screen.findByRole("button", { name: "Likes tea" }));
    expect(screen.queryByText("A past conversation may still hold it.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Forget" }));
    expect(screen.getByText("A past conversation may still hold it.")).toBeTruthy();
    expect(c.deleteMemory).not.toHaveBeenCalled();
  });
});

describe("the words", () => {
  it("name a day with its year only when that is another", () => {
    const now = Date.parse("2026-12-25T12:00:00Z");
    expect(pastDay("2026-10-14T12:00:00Z", { now })).not.toContain("2026");
    expect(pastDay("2025-10-14T12:00:00Z", { now })).toContain("2025");
    expect(pastDay("nonsense")).toBe("");
    expect(pastLine({ ...LEAK, said: undefined }, now)).toBe(pastDay(LEAK.at, { now }));
  });

  it("count the conversations, and drop what names none", () => {
    expect(pastStanding({ on: true, conversations: 1, since: "2026-11-09T12:00:00Z" }, Date.parse("2026-12-25T12:00:00Z"))).toMatch(/^1 conversation since /);
    expect(pastStanding({ on: true, conversations: 0 })).toBe("No conversations yet");
    expect(pastTurns(undefined)).toEqual([]);
    expect(pastTurns([{ recordId: 7, title: "a" }, null])).toEqual([]);
    expect(pastTurns([{ conversationId: "a", title: "Paint", at: LEAK.at }])).toEqual([{ conversationId: "a", title: "Paint", at: LEAK.at }]);
  });
});
