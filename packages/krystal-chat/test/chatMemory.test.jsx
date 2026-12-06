import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Chat } from "@thekrystalship/krystal-chat";
import { conversationsKey } from "../src/chat/conversation.js";

const MEMORIES = [
  { key: "diet", summary: "Vegetarian; eats fish occasionally", body: "", writtenAt: "2026-10-20T10:00:00Z", source: "conversation", plugin: "galley" },
  { key: "no-horror", summary: "Does not like horror films", body: "", writtenAt: "2026-10-19T10:00:00Z", source: "person", plugin: "moviebot" },
];

// A client that answers the memory calls and leaves every other call the chat makes pending, so the
// chat stands still around what is being tested.
function fakeClient() {
  const impl = {
    health: () => Promise.resolve({ status: "ok", registered: true }),
    memories: vi.fn(() => Promise.resolve(MEMORIES.slice())),
    memoryLimits: vi.fn(() => Promise.resolve({ maxSummaryLength: 160 })),
    writeMemory: vi.fn((key, m) => Promise.resolve({ key, ...m, writtenAt: "2026-10-23T10:00:00Z", source: "person", plugin: "kgsm" })),
    deleteMemory: vi.fn(() => Promise.resolve(null)),
    tools: vi.fn(() => Promise.resolve([
      { name: "server_status", class: "read", description: "Current state of game servers, read live.\n- With server: running or stopped." },
      { name: "server_action", class: "write", description: "Propose an action on one server. Nothing happens until the person confirms; say it is waiting for them.\n- One action per call." },
    ])),
    skills: vi.fn(() => Promise.resolve([
      { name: "restore-backup", description: "Roll a server back to an earlier backup safely." },
      { name: "find-a-forgotten-film", description: "Identify a film someone half remembers." },
    ])),
  };
  return new Proxy(impl, {
    get: (target, prop) => (prop in target ? target[prop] : prop === "declines" || prop === "then" ? undefined : () => new Promise(() => {})),
  });
}

function renderChat(client, person = "p" + Math.random()) {
  return render(
    <Chat docked user={{ userId: person }} assistantHost={{ id: "a", name: "Assistant" }} clientFor={() => client} authed />,
  );
}

async function openMemory() {
  fireEvent.click(screen.getByRole("button", { name: "Options" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Memory" }));
  await screen.findByText("Vegetarian; eats fish occasionally");
}

describe("Chat's memory", () => {
  it("opens from the header's options in the conversation's place and leads back", async () => {
    renderChat(fakeClient());
    expect(screen.queryByRole("menuitem", { name: "Compact" })).toBeNull();
    await openMemory();
    expect(screen.getByText("Memory")).toBeTruthy();
    expect(screen.getByRole("heading", { name: /Notes/ })).toBeTruthy();
    expect(document.querySelector(".k-chat-composer").hidden).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.queryByText("Vegetarian; eats fish occasionally")).toBeNull();
    expect(document.querySelector(".k-chat-composer").hidden).toBe(false);
  });

  it("filters by who put it there and by what is typed", async () => {
    renderChat(fakeClient());
    await openMemory();
    fireEvent.click(screen.getByRole("tab", { name: /You shared/ }));
    expect(screen.queryByText("Vegetarian; eats fish occasionally")).toBeNull();
    expect(screen.getByText("Does not like horror films")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: /^All/ }));
    fireEvent.change(screen.getByRole("textbox", { name: "Search your memory" }), { target: { value: "weekend" } });
    expect(screen.getByText(/Nothing in your memory mentions "weekend"/)).toBeTruthy();
  });

  it("opens an entry, corrects it and saves it", async () => {
    const client = fakeClient();
    renderChat(client);
    await openMemory();
    fireEvent.click(screen.getByRole("button", { name: "Does not like horror films" }));
    const summary = screen.getByDisplayValue("Does not like horror films");
    fireEvent.change(summary, { target: { value: "Does not like horror or gore" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText("Does not like horror or gore");
    expect(client.writeMemory).toHaveBeenCalledWith("no-horror", { summary: "Does not like horror or gore", body: "", always: true });
  });

  it("makes a key from the summary of a new entry", async () => {
    const client = fakeClient();
    renderChat(client);
    await openMemory();
    fireEvent.click(screen.getByRole("button", { name: "Remember something" }));
    fireEvent.change(screen.getByPlaceholderText(/States the fact itself/), { target: { value: "Diet" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(client.writeMemory).toHaveBeenCalled());
    expect(client.writeMemory.mock.calls[0][0]).toBe("diet-2");
  });

  it("forgets from the entry on the second press, back in the list", async () => {
    const client = fakeClient();
    renderChat(client);
    await openMemory();
    fireEvent.click(screen.getByRole("button", { name: "Vegetarian; eats fish occasionally" }));
    fireEvent.click(screen.getByRole("button", { name: "Forget" }));
    expect(client.deleteMemory).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Forget for good" }));
    await screen.findByText("Does not like horror films");
    expect(client.deleteMemory).toHaveBeenCalledWith("diet");
    expect(screen.queryByText("Vegetarian; eats fish occasionally")).toBeNull();
  });

  it("shows a saved line alone, with room for detail only when asked", async () => {
    renderChat(fakeClient());
    await openMemory();
    fireEvent.click(screen.getByRole("button", { name: /Vegetarian; eats fish occasionally/ }));
    await screen.findByDisplayValue("Vegetarian; eats fish occasionally");
    expect(screen.queryByText("Details")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add details" }));
    expect(screen.getByText("Details")).toBeTruthy();
  });

  it("asks the question a reading left and answers it", async () => {
    const client = fakeClient();
    client.memories.mockResolvedValue([{
      key: "ticket", summary: "Cinema ticket: Dune", body: "DUNE", always: false, read: true, proposedDay: "2026-12-14",
      source: "person", writtenAt: "2026-12-05T10:00:00Z", files: [{ id: "f1", kind: "image", name: "t.png", mimeType: "image/png", size: 1 }],
    }]);
    client.answerMemoryProposal = vi.fn((key) => Promise.resolve({ key, summary: "Cinema ticket: Dune", until: "2026-12-14", always: false, read: true, files: [] }));
    renderChat(client);
    fireEvent.click(screen.getByRole("button", { name: "Options" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Memory" }));
    fireEvent.click(await screen.findByRole("button", { name: "Cinema ticket: Dune" }));
    expect(screen.getByRole("group", { name: "A question about this entry" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Keep until/ }));
    expect(client.answerMemoryProposal).toHaveBeenCalledWith("ticket", { accept: true });
    await waitFor(() => expect(screen.queryByRole("group", { name: "A question about this entry" })).toBeNull());
  });
});

describe("What the assistant wrote down, in the conversation", () => {
  // A conversation this browser holds, whose answer wrote one memory and forgot another.
  function seeded() {
    const person = "seeded" + Math.random();
    localStorage.setItem(conversationsKey(person, "a"), JSON.stringify([{
      id: "c1", title: "Dinner", hostId: "a", loaded: true,
      messages: [
        { role: "user", content: "I don't eat meat" },
        { role: "assistant", content: "Noted.", memories: [
          { action: "remembered", key: "diet", summary: "Vegetarian; eats fish occasionally" },
          { action: "forgotten", key: "old-diet", summary: "Eats everything" },
        ] },
      ],
    }]));
    return person;
  }

  it("follows the answer as one line per change, and Edit opens that memory", async () => {
    renderChat(fakeClient(), seeded());
    await waitFor(() => expect(screen.queryByText("Connecting")).toBeNull());
    expect(screen.getByText("Remembered: Vegetarian; eats fish occasionally")).toBeTruthy();
    expect(screen.getByText("Forgot: Eats everything")).toBeTruthy();
    // Only the memory written is offered for correcting.
    expect(screen.getAllByRole("button", { name: "Edit" })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(await screen.findByDisplayValue("Vegetarian; eats fish occasionally")).toBeTruthy();
    // The header names the entry by what it is: a line the assistant saved is a note.
    expect(document.querySelector(".k-chat-head__title").textContent).toBe("Note");
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    await screen.findByText("Does not like horror films");
  });
});

describe("Chat's skills", () => {
  it("lists each skill by a readable name and its description, in the conversation's place", async () => {
    const client = fakeClient();
    renderChat(client);
    fireEvent.click(screen.getByRole("button", { name: "Options" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Skills" }));
    expect(await screen.findByText("Restore backup")).toBeTruthy();
    expect(screen.getByText("Roll a server back to an earlier backup safely.")).toBeTruthy();
    expect(screen.getByText("Find a forgotten film")).toBeTruthy();
    expect(screen.getByText("Skills")).toBeTruthy();
    expect(document.querySelector(".k-chat-composer").hidden).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.queryByText("Restore backup")).toBeNull();
  });
});

describe("Chat's tools", () => {
  it("lists each tool by a readable name and the first sentence of its description", async () => {
    renderChat(fakeClient());
    fireEvent.click(screen.getByRole("button", { name: "Options" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Tools" }));
    expect(await screen.findByText("Server status")).toBeTruthy();
    expect(screen.getByText("Current state of game servers, read live.")).toBeTruthy();
    // What it tells the model about calling it is not the person's to read.
    expect(screen.queryByText(/With server/)).toBeNull();
    expect(screen.getByText("Propose an action on one server.")).toBeTruthy();
    expect(screen.getByText("Tools")).toBeTruthy();
  });
});
