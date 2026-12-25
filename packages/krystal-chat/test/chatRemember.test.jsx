import { describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Chat, ChatActivity } from "@thekrystalship/krystal-chat";
import { conversationsKey, reduceTurnFrame } from "../src/chat/conversation.js";
import { dayWords } from "../src/chat/memories.js";
import { lineOf } from "../src/chat/useChatMemory.js";
import { createAssistantClient } from "../src/lib/assistantClient.js";
import { FRONT_AGENT } from "./frontAgent.js";

// A client that answers the memory and model calls and leaves every other call pending.
function fakeClient(over = {}) {
  const impl = {
    health: () => Promise.resolve({ status: "ok", registered: true }),
    memories: vi.fn(() => Promise.resolve([])),
    memoryLimits: vi.fn(() => Promise.resolve({ maxSummaryLength: 160 })),
    writeMemory: vi.fn((key, m) => Promise.resolve({ key, ...m, writtenAt: "2026-12-05T19:12:00Z", source: "person", plugin: "movies" })),
    deleteMemory: vi.fn(() => Promise.resolve(null)),
    ...over,
  };
  return new Proxy(impl, {
    get: (target, prop) => (prop in target ? target[prop] : prop === "declines" || prop === "then" ? undefined : () => new Promise(() => {})),
  });
}

// A conversation this browser holds: a message and the answer to it, recorded as turn 7.
function seeded() {
  const person = "remember" + Math.random();
  localStorage.setItem(conversationsKey(person, "a"), JSON.stringify([{
    id: "c-film", title: "Weekend plans", hostId: "a", loaded: true,
    messages: [
      { role: "user", content: "Got tickets for Monday!", ts: Date.UTC(2026, 11, 5, 19, 12) },
      { role: "assistant", content: "Nice. Row H, seat 12.", turnId: 7, ts: Date.UTC(2026, 11, 5, 19, 13) },
    ],
  }]));
  return person;
}

function renderChat(client, person) {
  return render(
    <Chat docked user={{ userId: person }} assistantHost={{ id: "a", name: "Assistant" }} clientFor={() => client} authed />,
  );
}

describe("Remember in the chat", () => {
  it("keeps an answer at once, with where it came from, and the drawer confirms it with Edit and Undo", async () => {
    const client = fakeClient();
    renderChat(client, seeded());
    fireEvent.click(await screen.findByRole("button", { name: "Remember this answer" }));

    await waitFor(() => expect(client.writeMemory).toHaveBeenCalled());
    const [key, write] = client.writeMemory.mock.calls[0];
    expect(key).toMatch(/^kept-[a-z0-9]+-[a-z0-9]+$/);
    expect(write).toEqual({
      summary: "Nice. Row H, seat 12.", body: "Nice. Row H, seat 12.", always: false,
      from: { conversation: "c-film", recordId: 7, kind: "answer" },
    });
    const bar = await screen.findByRole("status", { name: "" });
    expect(bar.textContent).toContain("Remembered");
    // Kept, the mark fills and opens the entry rather than keeping a second copy.
    expect(screen.getByRole("button", { name: "Remembered: open it in Memory" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(client.deleteMemory).toHaveBeenCalledWith(key));
    await screen.findByRole("button", { name: "Remember this answer" });
  });

  it("keeps the person's message as theirs, from the turn that answered it", async () => {
    const client = fakeClient();
    renderChat(client, seeded());
    fireEvent.click(await screen.findByRole("button", { name: "Remember this message" }));
    await waitFor(() => expect(client.writeMemory).toHaveBeenCalled());
    expect(client.writeMemory.mock.calls[0][1].from).toEqual({ conversation: "c-film", recordId: 7, kind: "message" });
  });

  it("says when the same thing is already kept, and opens the one there is", async () => {
    const client = fakeClient({
      writeMemory: vi.fn(() => Promise.resolve({ key: "ticket", summary: "Cinema ticket: Dune", writtenAt: "2026-12-05T10:00:00Z", source: "person" })),
    });
    renderChat(client, seeded());
    fireEvent.click(await screen.findByRole("button", { name: "Remember this answer" }));
    expect(await screen.findByText("Already in your memory")).toBeTruthy();
    expect(screen.getByText("Cinema ticket: Dune")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Open" })).toBeTruthy();
  });
});

describe("What Remember writes", () => {
  it("names a kept answer in plain words, its Markdown left in the body", () => {
    const text = "Ketchup has 2 backups:\n- **e03f20** (3 Dec)\n- `2ba57b` (2 Dec)";
    expect(lineOf(text, 160)).toBe("Ketchup has 2 backups: e03f20 (3 Dec) 2ba57b (2 Dec)");
    expect(lineOf("A long line of words", 10)).toBe("A long li\u2026");
  });
});

describe("The drawer's questions about the memory", () => {
  it("names the question on the bar and answers it with the day found, full width over the other two", async () => {
    const client = fakeClient({
      memories: vi.fn(() => Promise.resolve([{
        key: "ticket", summary: "Cinema ticket: Dune Part Three, Mon 14 Dec", always: false, read: true, proposedDay: "2026-12-14",
        source: "person", writtenAt: "2026-12-05T10:00:00Z", files: [{ id: "f1", kind: "image", name: "t.png", mimeType: "image/png", size: 1 }],
      }])),
      answerMemoryProposal: vi.fn((key) => Promise.resolve({ key, summary: "Cinema ticket", until: "2026-12-14", always: false })),
    });
    renderChat(client, seeded());
    const bar = await screen.findByRole("button", { name: /1 question/ });
    const day = dayWords("2026-12-14");
    expect(bar.textContent).toContain("Keep Cinema ticket until " + day + "?");
    fireEvent.click(bar);

    const answers = (await screen.findByRole("button", { name: "Keep until " + day })).closest(".k-chat-changes__answers");
    expect([...answers.children].map((b) => b.textContent)).toEqual(["Keep until " + day, "Another day", "No last day"]);
    fireEvent.click(screen.getByRole("button", { name: "Keep until " + day }));
    await waitFor(() => expect(client.answerMemoryProposal).toHaveBeenCalledWith("ticket", { accept: true }));
  });
});

describe("Memory page of an agent", () => {
  async function menu(client) {
    renderChat(client, "m" + Math.random());
    await waitFor(() => expect(client.agentInfo).toHaveBeenCalled());
    await act(async () => {});
    fireEvent.click(screen.getByRole("button", { name: "Options" }));
  }

  it("is offered when the agent's info says nothing of memory", async () => {
    await menu(fakeClient({ agentInfo: vi.fn(() => Promise.resolve({ id: "movies" })) }));
    expect(await screen.findByRole("menuitem", { name: "Memory" })).toBeTruthy();
  });

  it("holds the search of past conversations alone when the front's GET /agent says memory is false, and is not offered without that", async () => {
    // The real client reads the front's real answer; only the network is stubbed.
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(FRONT_AGENT, { status: 200, headers: { "Content-Type": "application/json" } }))));
    try {
      const real = createAssistantClient({ baseUrl: "/a", session: { fresh: () => Promise.resolve("held") } });
      const past = vi.fn(() => Promise.resolve({ on: true, conversations: 18, since: "2026-11-09T12:00:00Z" }));
      const searched = fakeClient({ agentInfo: vi.fn(() => real.agentInfo()), pastConversations: past });
      await menu(searched);
      fireEvent.click(await screen.findByRole("menuitem", { name: "Memory" }));
      expect(await screen.findByText(/^18 conversations since /)).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Remember something" })).toBeNull();
      cleanup();

      await menu(fakeClient({ agentInfo: vi.fn(() => real.agentInfo().then((a) => ({ ...a, pastConversations: false }))), pastConversations: past }));
      await screen.findByRole("menuitem", { name: /Monitors/ });
      expect(screen.queryByRole("menuitem", { name: "Memory" })).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("is offered when the assistant cannot answer for the agent", async () => {
    await menu(fakeClient({ agentInfo: vi.fn(() => Promise.reject(Object.assign(new Error("unavailable"), { status: 503 }))) }));
    expect(await screen.findByRole("menuitem", { name: "Memory" })).toBeTruthy();
  });
});

describe("Models in the Options menu", () => {
  it("is offered to whoever the assistant answers the models for, and to nobody it refuses", async () => {
    const operator = fakeClient({ models: vi.fn(() => Promise.resolve({ jobs: [] })) });
    const { unmount } = renderChat(operator, "op" + Math.random());
    await waitFor(() => expect(operator.models).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "Options" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: /Models/ }));
    expect(document.querySelector(".k-chat-head__title").textContent).toBe("Models");
    unmount();

    const refused = Object.assign(new Error("forbidden"), { status: 403 });
    const person = fakeClient({ models: vi.fn(() => Promise.reject(refused)) });
    renderChat(person, "p" + Math.random());
    await waitFor(() => expect(person.models).toHaveBeenCalled());
    await act(async () => {});
    fireEvent.click(screen.getByRole("button", { name: "Options" }));
    await screen.findByRole("menuitem", { name: "Memory" });
    expect(screen.queryByRole("menuitem", { name: /Models/ })).toBeNull();
  });
});

describe("Used your memory", () => {
  const bubble = { role: "assistant", content: "", live: true };

  it("is a step of the answer's Activity line, from the memory.used frame, opening the entry", () => {
    const [msg] = reduceTurnFrame([bubble], {
      type: "memory.used", entries: [{ key: "ticket", summary: "Cinema ticket: Dune Part Three", match: "meaning" }],
    });
    const onOpenMemory = vi.fn();
    render(<ChatActivity msg={{ ...msg, live: false, content: "Row H, seat 12." }} onOpenMemory={onOpenMemory} />);

    const line = screen.getByRole("button", { name: /Used your memory/ });
    expect(line.textContent).toContain("1 entry");
    fireEvent.click(line);
    expect(screen.getByText(/found by meaning/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cinema ticket: Dune Part Three" }));
    expect(onOpenMemory).toHaveBeenCalledWith("ticket");
  });

  it("keeps a link match as its own value and words it apart from the others", () => {
    const [msg] = reduceTurnFrame([bubble], {
      type: "memory.used", entries: [{ key: "kn-spells", summary: "Spells: Fireball", match: "link", knowledge: true }, { key: "kn-x", summary: "X", match: "odd" }],
    });
    expect(msg.memoryUses.map((u) => u.match)).toEqual(["link", "words"]);
    render(<ChatActivity msg={{ ...msg, live: false, content: "x" }} />);
    fireEvent.click(screen.getByRole("button", { name: /Used your memory/ }));
    expect(screen.getByText(/found by a link/)).toBeTruthy();
  });

  it("joins the other work in lower case once something came before it", () => {
    const msg = { role: "assistant", content: "x", thinking: "hm", memoryUses: [{ key: "a", summary: "A", match: "words" }] };
    render(<ChatActivity msg={msg} />);
    expect(screen.getByRole("button", { name: /Used your memory · thought/ })).toBeTruthy();
  });
});
