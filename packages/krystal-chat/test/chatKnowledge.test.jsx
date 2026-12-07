import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Chat, ChatActivity, createAssistantClient } from "@thekrystalship/krystal-chat";
import { ChatChangesDock } from "../src/chat/ChatChanges.jsx";
import { conversationsKey, reduceTurnFrame } from "../src/chat/conversation.js";
import {
  draftCount, groupKnowledge, groupNote, knowledgeKeyFrom, knowledgeMatches, knowledgeTitle, knowledgeValues, sectionWhen,
  sourceWhere, writeUpWho,
} from "../src/chat/knowledge.js";
import { REREAD_MS } from "../src/chat/useChatKnowledge.js";

afterEach(() => localStorage.clear());

const source = { title: "KGSM's game notes", address: "https://wiki.factorio.com/Multiplayer", licence: "CC BY-NC-SA 3.0",
  attribution: "Adapted from the Factorio Wiki, \"Multiplayer\", CC BY-NC-SA 3.0." };

const section = (key, heading, extra = {}) => ({
  key, heading, text: "Is it running? Check its status first.\n\nThe router forward must be UDP.", group: "Factorio troubleshooting",
  subject: "Factorio", kind: "trouble", source, draft: false, writtenBy: "assistant", writtenAt: "2026-12-07T10:00:00", confirmedAt: "2026-12-07T10:00:00", ...extra,
});

const CONFIRMED = [
  section("kn-factorio-a", "Factorio: friends cannot join"),
  section("kn-factorio-b", "Factorio: it says it started, but it is not running", { writtenBy: "person", confirmedAt: "2026-12-09T10:00:00" }),
  section("kn-factorio-c", "Factorio: lag"),
  section("kn-factorio-d", "Factorio: saves"),
  section("kn-valheim-a", "Valheim: friends cannot join", { group: "Valheim troubleshooting", subject: "Valheim", source: { title: "KGSM's game notes" } }),
];

const draft = (key, heading, extra = {}) => section(key, heading, {
  draft: true, writeUp: "w1", confirmedAt: undefined, writtenAt: "2026-12-07T11:00:00", ...extra,
});

const WRITE_UP = {
  id: "w1", title: "Factorio Wiki: Multiplayer", source, conversation: "c9", leftOut: "Installing the server by hand, since KGSM does it",
  writtenAt: "2026-12-07T11:00:00",
  sections: [
    draft("kn-d1", "Factorio: a player is refused for a version mismatch"),
    draft("kn-d2", "Factorio: players drop with a desync", { differs: "kn-factorio-a" }),
    draft("kn-d3", "Factorio: the server's admin list", { out: true }),
  ],
};

const MEMORIES = [{ key: "diet", summary: "Vegetarian", body: "", writtenAt: "2026-10-20T10:00:00Z", source: "conversation" }];

// A client that answers the knowledge and memory calls and leaves every other call the chat makes pending, so the chat
// stands still around what is being tested. `extra` adds or replaces calls, and `without` names calls it does not have.
function fakeClient({ sections = CONFIRMED, writeUps = [WRITE_UP], manages = true, maxWords = 300, extra = {}, without = [] } = {}) {
  const forbidden = Object.assign(new Error("You may not manage the assistant's knowledge."), { status: 403, userMessage: "You may not manage the assistant's knowledge." });
  const impl = {
    health: () => Promise.resolve({ status: "ok", registered: true }),
    memories: vi.fn(() => Promise.resolve(MEMORIES.slice())),
    memoryLimits: vi.fn(() => Promise.resolve({ maxSummaryLength: 160 })),
    writeMemory: vi.fn(),
    deleteMemory: vi.fn(() => Promise.resolve(null)),
    knowledge: vi.fn(() => Promise.resolve({ sections: sections.slice(), maxWords })),
    knowledgeDrafts: vi.fn(() => (manages ? Promise.resolve({ writeUps: writeUps.slice() }) : Promise.reject(forbidden))),
    writeKnowledge: vi.fn((key, w) => Promise.resolve({
      key, text: w.text, heading: w.heading, group: w.group || "Notes", subject: w.subject || undefined, kind: w.kind || undefined,
      source: w.source, draft: false, writtenBy: "person", writtenAt: "2026-12-10T10:00:00", confirmedAt: "2026-12-10T10:00:00",
    })),
    deleteKnowledge: vi.fn(() => Promise.resolve(null)),
    confirmWriteUp: vi.fn(() => Promise.resolve({ sections: CONFIRMED.concat(draft("kn-d1", "Factorio: a player is refused for a version mismatch", { draft: false })), maxWords })),
    discardWriteUp: vi.fn(() => Promise.resolve(null)),
    ...extra,
  };
  for (const call of without) delete impl[call];
  return new Proxy(impl, {
    get: (target, prop) => (prop in target ? target[prop]
      : prop === "declines" || prop === "then" || without.includes(prop) ? undefined : () => new Promise(() => {})),
  });
}

function renderChat(client, extra = {}) {
  return render(
    <Chat docked user={{ userId: "p" + Math.random() }} assistantName="KGSM assistant" assistantHost={{ id: "a", name: "Assistant" }}
      clientFor={() => client} authed {...extra} />,
  );
}

// A conversation this browser holds for `person`, so the chat opens on it.
function seeded(person, conversation) {
  localStorage.setItem(conversationsKey(person, "a"), JSON.stringify([{ hostId: "a", loaded: true, ...conversation }]));
  return { user: { userId: person } };
}

const headingBox = () => screen.getByRole("textbox", { name: /^Heading/ });
const sectionBox = () => document.querySelector(".k-assistant-memory-editor__textarea");

async function openMemory() {
  fireEvent.click(screen.getByRole("button", { name: "Options" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Memory" }));
}

async function openKnowledge() {
  await openMemory();
  fireEvent.click(await screen.findByRole("tab", { name: /Knowledge/ }));
}

describe("the knowledge client", () => {
  let fetchMock;
  beforeEach(() => { fetchMock = vi.fn(); vi.stubGlobal("fetch", fetchMock); });
  afterEach(() => vi.unstubAllGlobals());
  const reply = (status, body) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  const client = () => createAssistantClient({ baseUrl: "/a", session: { fresh: () => Promise.resolve("t") } });

  it("reads the list, the drafts and writes through the knowledge routes", async () => {
    const c = client();
    fetchMock.mockResolvedValueOnce(reply(200, { sections: [CONFIRMED[0]], maxWords: 300 }));
    expect(await c.knowledge()).toEqual({ sections: [CONFIRMED[0]], maxWords: 300 });
    fetchMock.mockResolvedValueOnce(reply(200, { writeUps: [WRITE_UP] }));
    expect((await c.knowledgeDrafts()).writeUps).toHaveLength(1);
    fetchMock.mockResolvedValueOnce(reply(200, CONFIRMED[0]));
    await c.writeKnowledge("kn-x", { heading: "H", text: "T" });
    fetchMock.mockResolvedValueOnce(reply(204));
    expect(await c.deleteKnowledge("kn-x")).toBeNull();
    fetchMock.mockResolvedValueOnce(reply(200, { sections: [], maxWords: 300 }));
    await c.confirmWriteUp("w1");
    fetchMock.mockResolvedValueOnce(reply(204));
    await c.discardWriteUp("w1");
    expect(fetchMock.mock.calls.map((x) => x[1].method + " " + x[0])).toEqual([
      "GET /a/knowledge", "GET /a/knowledge/drafts", "PUT /a/knowledge/kn-x", "DELETE /a/knowledge/kn-x",
      "POST /a/knowledge/write-ups/w1/confirm", "DELETE /a/knowledge/write-ups/w1",
    ]);
    expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toEqual({ heading: "H", text: "T" });
  });

  it("rejects the drafts of a person who does not manage the knowledge with the status", async () => {
    fetchMock.mockResolvedValueOnce(reply(403, { error: "You may not manage the assistant's knowledge.", code: "forbidden" }));
    await expect(client().knowledgeDrafts()).rejects.toMatchObject({ status: 403 });
  });
});

describe("the knowledge's words", () => {
  it("makes a key from the heading, numbered when taken", () => {
    expect(knowledgeKeyFrom("Valheim: friends can't join!")).toBe("kn-valheim-friends-can-t-join");
    expect(knowledgeKeyFrom("Valheim", ["kn-valheim", "kn-valheim-2"])).toBe("kn-valheim-3");
    expect(knowledgeKeyFrom("???")).toBe("kn-section");
  });

  it("groups, words and searches", () => {
    const groups = groupKnowledge(CONFIRMED);
    expect(groups.map((g) => g.group)).toEqual(["Factorio troubleshooting", "Valheim troubleshooting"]);
    expect(groupNote(4, groups[0].source)).toBe("· 4 sections · KGSM's game notes · CC BY-NC-SA 3.0");
    expect(groupNote(1, groups[1].source)).toBe("· 1 section · KGSM's game notes");
    expect(sectionWhen(CONFIRMED[0])).toMatch(/^Confirmed /);
    expect(sectionWhen(CONFIRMED[1])).toMatch(/^Written by hand, /);
    expect(sectionWhen({ ...CONFIRMED[1], writeUp: "wu-1" })).toMatch(/^Edited by hand, /);
    expect(groupNote(2, { title: "Valheim troubleshooting", licence: "CC BY-SA 4.0" }, "Valheim troubleshooting")).toBe("· 2 sections · CC BY-SA 4.0");
    expect(groupNote(2, { title: "Factorio troubleshooting", address: "https://wiki.factorio.com/Multiplayer" }, "Factorio troubleshooting"))
      .toBe("· 2 sections · from wiki.factorio.com/Multiplayer");
    expect(knowledgeMatches(CONFIRMED[0], "router udp")).toBe(true);
    expect(knowledgeMatches(CONFIRMED[0], "weekend")).toBe(false);
    expect(knowledgeTitle(null)).toBe("New section");
    expect(sourceWhere(source)).toBe("wiki.factorio.com/Multiplayer");
    expect(sourceWhere({ title: "A guide" })).toBe("No address");
    expect(sourceWhere(undefined)).toBe("No address");
    expect(draftCount([WRITE_UP])).toBe(2);
    expect(knowledgeValues(CONFIRMED, "subject")).toEqual(["Factorio", "Valheim"]);
    expect(knowledgeValues(CONFIRMED, "kind")).toEqual(["trouble"]);
    expect(writeUpWho(WRITE_UP, "Add the Factorio wiki page")).toMatch(/^Written by the assistant from wiki\.factorio\.com, in "Add the Factorio wiki page", /);
  });
});

describe("the Knowledge tab", () => {
  it("is the page's second tab for someone who reads it, and lists every section with no way to change one", async () => {
    renderChat(fakeClient({ manages: false }));
    await openMemory();
    const tab = await screen.findByRole("tab", { name: /Knowledge/ });
    expect(screen.getByRole("tab", { name: /Your memory/ })).toBeTruthy();
    fireEvent.click(tab);
    expect(await screen.findByRole("heading", { name: /Factorio troubleshooting/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Add knowledge" })).toBeNull();
    expect(screen.queryByRole("tab", { name: /Drafts/ })).toBeNull();
    expect(screen.queryByText("Waiting for you to confirm")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Valheim: friends cannot join" }));
    expect(await screen.findByText("Every conversation with KGSM assistant, when a message bears on it")).toBeTruthy();
    expect(screen.getAllByText(/Valheim troubleshooting/).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
  });

  it("is not there when the agent has no knowledge and the person does not manage it", async () => {
    renderChat(fakeClient({ sections: [], manages: false }));
    await openMemory();
    await screen.findByText("Vegetarian");
    await waitFor(() => expect(screen.queryByRole("tab", { name: /Knowledge/ })).toBeNull());
  });

  it("offers a manager the tab with an empty state that adds a section", async () => {
    renderChat(fakeClient({ sections: [], writeUps: [] }));
    await openKnowledge();
    expect(await screen.findByText("No knowledge yet")).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "Add knowledge" })[0]);
    expect(await screen.findByRole("textbox", { name: /^Heading/ })).toBeTruthy();
  });

  it("gives a manager the write-ups first, three rows a group and the rest on request", async () => {
    renderChat(fakeClient());
    await openKnowledge();
    await screen.findByRole("heading", { name: /Waiting for you to confirm/ });
    expect(screen.getByText("2 drafts")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Factorio Wiki: Multiplayer" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Factorio: friends cannot join" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Factorio: saves" })).toBeNull();
    expect(screen.getByText(/Written by hand, /)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Show 1 more" }));
    expect(screen.getByRole("button", { name: "Factorio: saves" })).toBeTruthy();
  });

  it("says why the sections could not be read and reads them again, in place of saying there are none", async () => {
    let down = true;
    const unreachable = Object.assign(new Error("HTTP 502"), { status: 502, userMessage: "The assistant is restarting." });
    const client = fakeClient({
      extra: { knowledge: vi.fn(() => (down ? Promise.reject(unreachable) : Promise.resolve({ sections: CONFIRMED.slice(), maxWords: 300 }))) },
    });
    renderChat(client);
    await openKnowledge();
    expect((await screen.findByRole("alert")).textContent).toContain("The assistant is restarting.");
    expect(screen.queryByText("No knowledge yet")).toBeNull();
    // What is known still stands: the drafts answered.
    expect(screen.getByRole("heading", { name: /Waiting for you to confirm/ })).toBeTruthy();
    down = false;
    fireEvent.click(screen.getByRole("button", { name: "Read again" }));
    expect(await screen.findByRole("heading", { name: /Factorio troubleshooting/ })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("offers the tab while a failed read leaves the knowledge unknown, to a person who does not manage it", async () => {
    let down = true;
    const unreachable = Object.assign(new Error("HTTP 502"), { status: 502, userMessage: "The assistant is restarting." });
    const client = fakeClient({
      manages: false,
      extra: { knowledge: vi.fn(() => (down ? Promise.reject(unreachable) : Promise.resolve({ sections: [], maxWords: 300 }))) },
    });
    renderChat(client);
    await openKnowledge();
    expect((await screen.findByRole("alert")).textContent).toContain("The assistant is restarting.");
    down = false;
    fireEvent.click(screen.getByRole("button", { name: "Read again" }));
    // Read, it holds nothing and the person may not add to it: the page is the memory alone.
    await waitFor(() => expect(screen.queryByRole("tab", { name: /Knowledge/ })).toBeNull());
    expect(screen.getByText("Vegetarian")).toBeTruthy();
  });

  it("filters to the drafts and searches the sections", async () => {
    renderChat(fakeClient());
    await openKnowledge();
    await screen.findByRole("heading", { name: /Waiting for you to confirm/ });
    fireEvent.click(screen.getByRole("tab", { name: /Drafts/ }));
    expect(screen.queryByRole("heading", { name: /Factorio troubleshooting/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Factorio Wiki: Multiplayer" })).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: /^All/ }));
    fireEvent.change(screen.getByRole("textbox", { name: "Search the knowledge" }), { target: { value: "saves" } });
    expect(screen.getByRole("button", { name: "Factorio: saves" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Valheim: friends cannot join" })).toBeNull();
    fireEvent.change(screen.getByRole("textbox", { name: "Search the knowledge" }), { target: { value: "lagoon" } });
    expect(screen.getByText(/Nothing in the knowledge mentions "lagoon"/)).toBeTruthy();
  });
});

describe("one section", () => {
  it("shows its text, attribution and details, and lets a manager delete it after asking", async () => {
    const client = fakeClient();
    renderChat(client);
    await openKnowledge();
    fireEvent.click(await screen.findByRole("button", { name: "Factorio: friends cannot join" }));
    expect(await screen.findByText("The router forward must be UDP.")).toBeTruthy();
    expect(screen.getByText(source.attribution)).toBeTruthy();
    expect(screen.getByText("wiki.factorio.com/Multiplayer · CC BY-NC-SA 3.0")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Edit" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(client.deleteKnowledge).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete section" }));
    await waitFor(() => expect(client.deleteKnowledge).toHaveBeenCalledWith("kn-factorio-a"));
    await screen.findByRole("heading", { name: /Factorio troubleshooting/ });
    expect(screen.queryByRole("button", { name: "Factorio: friends cannot join" })).toBeNull();
  });

  it("takes a section that is already gone for deleted", async () => {
    const missing = Object.assign(new Error("HTTP 404"), { status: 404, userMessage: "No such section." });
    const client = fakeClient({ extra: { deleteKnowledge: vi.fn(() => Promise.reject(missing)) } });
    renderChat(client);
    await openKnowledge();
    fireEvent.click(await screen.findByRole("button", { name: "Factorio: lag" }));
    fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete section" }));
    await waitFor(() => expect(client.deleteKnowledge).toHaveBeenCalledWith("kn-factorio-c"));
    await screen.findByRole("heading", { name: /Factorio troubleshooting/ });
    expect(screen.queryByText("No such section.")).toBeNull();
  });

  it("saves a correction as a confirmed section and says what saving does", async () => {
    const client = fakeClient();
    renderChat(client);
    await openKnowledge();
    fireEvent.click(await screen.findByRole("button", { name: "Factorio: friends cannot join" }));
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    expect(screen.getByText("Saving makes this what the assistant reads in every conversation, from the next message on.")).toBeTruthy();
    fireEvent.change(headingBox(), { target: { value: "Factorio: friends cannot get in" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(client.writeKnowledge).toHaveBeenCalledTimes(1));
    const [key, write] = client.writeKnowledge.mock.calls[0];
    expect(key).toBe("kn-factorio-a");
    // What did not change is left out, so the section keeps it.
    expect(write).toEqual({ heading: "Factorio: friends cannot get in", text: CONFIRMED[0].text });
    expect(await screen.findByRole("heading", { name: "Factorio: friends cannot get in" })).toBeTruthy();
  });

  it("writes a new section under a key made from its heading, and shows a refusal against what was typed", async () => {
    const client = fakeClient();
    client.writeKnowledge.mockRejectedValueOnce(Object.assign(new Error("x"), { userMessage: "That section is over 300 words." }));
    renderChat(client);
    await openKnowledge();
    fireEvent.click((await screen.findAllByRole("button", { name: "Add knowledge" }))[0]);
    fireEvent.change(await screen.findByRole("textbox", { name: /^Heading/ }), { target: { value: "Valheim: friends cannot join" } });
    fireEvent.change(sectionBox(), { target: { value: "Forward UDP 2456 to 2458." } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("That section is over 300 words.")).toBeTruthy();
    expect(screen.getByDisplayValue("Valheim: friends cannot join")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(client.writeKnowledge).toHaveBeenCalledTimes(2));
    expect(client.writeKnowledge.mock.calls[1]).toEqual(["kn-valheim-friends-cannot-join",
      { heading: "Valheim: friends cannot join", text: "Forward UDP 2456 to 2458.", create: true }]);
  });
});

describe("a section's subject, kind and group", () => {
  const subjectBox = () => screen.getByRole("combobox", { name: "Subject" });
  const groupBox = () => screen.getByRole("combobox", { name: "Group" });
  const kindBox = () => screen.getByRole("combobox", { name: "Kind" });

  async function adding(client) {
    renderChat(client);
    await openKnowledge();
    fireEvent.click((await screen.findAllByRole("button", { name: "Add knowledge" }))[0]);
    fireEvent.change(await screen.findByRole("textbox", { name: /^Heading/ }), { target: { value: "Terraria: the world is not saved" } });
    fireEvent.change(sectionBox(), { target: { value: "Run save in the console." } });
  }

  it("writes a new section with a subject of its own, a kind the notes carry, and a source that names no title or group", async () => {
    const client = fakeClient();
    await adding(client);
    fireEvent.change(subjectBox(), { target: { value: "Terraria" } });
    fireEvent.change(kindBox(), { target: { value: "trouble" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Source" }), { target: { value: " https://terraria.wiki.gg/wiki/Server " } });
    fireEvent.change(screen.getByRole("textbox", { name: "Licence" }), { target: { value: "CC BY-NC-SA 3.0" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(client.writeKnowledge).toHaveBeenCalledTimes(1));
    expect(client.writeKnowledge.mock.calls[0]).toEqual(["kn-terraria-the-world-is-not-saved", {
      heading: "Terraria: the world is not saved", text: "Run save in the console.", subject: "Terraria", kind: "trouble",
      source: { address: "https://terraria.wiki.gg/wiki/Server", licence: "CC BY-NC-SA 3.0" }, create: true,
    }]);
  });

  it("writes a licence alone as the source, and a group only when one is given", async () => {
    const client = fakeClient();
    await adding(client);
    fireEvent.change(screen.getByRole("textbox", { name: "Licence" }), { target: { value: "CC BY-SA 4.0" } });
    fireEvent.change(groupBox(), { target: { value: "Valheim troubleshooting" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(client.writeKnowledge).toHaveBeenCalledTimes(1));
    expect(client.writeKnowledge.mock.calls[0][1]).toEqual({
      heading: "Terraria: the world is not saved", text: "Run save in the console.", group: "Valheim troubleshooting",
      source: { licence: "CC BY-SA 4.0" }, create: true,
    });
  });

  it("offers the subjects and groups the knowledge holds, and takes one that is chosen", async () => {
    const client = fakeClient();
    await adding(client);
    fireEvent.click(subjectBox());
    const options = within(await screen.findByRole("listbox")).getAllByRole("option").map((o) => o.textContent);
    expect(options).toEqual(["Factorio", "Valheim"]);
    fireEvent.click(screen.getByRole("option", { name: "Valheim" }));
    expect(subjectBox().value).toBe("Valheim");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(client.writeKnowledge).toHaveBeenCalledTimes(1));
    expect(client.writeKnowledge.mock.calls[0][1]).toMatchObject({ subject: "Valheim" });
  });

  it("has no kind to choose when no section carries one, and plain fields when nothing is held to offer", async () => {
    const client = fakeClient({ sections: [], writeUps: [] });
    await adding(client);
    expect(screen.queryByRole("combobox", { name: "Kind" })).toBeNull();
    expect(screen.getByRole("textbox", { name: "Subject" })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Group" })).toBeTruthy();
  });

  it("opens a section on what it holds, and clears a subject and a kind with an empty one", async () => {
    const client = fakeClient();
    renderChat(client);
    await openKnowledge();
    fireEvent.click(await screen.findByRole("button", { name: "Factorio: friends cannot join" }));
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    expect(subjectBox().value).toBe("Factorio");
    expect(kindBox().value).toBe("trouble");
    expect(groupBox().value).toBe("Factorio troubleshooting");
    fireEvent.change(subjectBox(), { target: { value: "" } });
    fireEvent.change(kindBox(), { target: { value: "" } });
    fireEvent.change(groupBox(), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(client.writeKnowledge).toHaveBeenCalledTimes(1));
    // A section is always in a group, so an emptied group is left as it stands.
    expect(client.writeKnowledge.mock.calls[0]).toEqual(["kn-factorio-a", { heading: CONFIRMED[0].heading, text: CONFIRMED[0].text, subject: "", kind: "" }]);
  });

  it("writes a changed address with the source's own title and attribution", async () => {
    const client = fakeClient();
    renderChat(client);
    await openKnowledge();
    fireEvent.click(await screen.findByRole("button", { name: "Factorio: friends cannot join" }));
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Source" }), { target: { value: "https://wiki.factorio.com/Multiplayer_troubleshooting" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(client.writeKnowledge).toHaveBeenCalledTimes(1));
    expect(client.writeKnowledge.mock.calls[0][1].source).toEqual({ ...source, address: "https://wiki.factorio.com/Multiplayer_troubleshooting" });
  });
});

describe("a write-up", () => {
  async function review(client = fakeClient()) {
    renderChat(client);
    await openKnowledge();
    fireEvent.click(await screen.findByRole("button", { name: "Factorio Wiki: Multiplayer" }));
    await screen.findByText("No conversation reads them until you confirm them.");
    return client;
  }

  it("shows what it is made from, each draft in place and what confirming keeps", async () => {
    await review();
    expect(screen.getByText("2 drafts.")).toBeTruthy();
    expect(screen.getByText("wiki.factorio.com/Multiplayer")).toBeTruthy();
    expect(screen.getByText("CC BY-NC-SA 3.0 · each section carries its attribution")).toBeTruthy();
    expect(screen.getByText("Installing the server by hand, since KGSM does it")).toBeTruthy();
    expect(screen.getByText("Taken out")).toBeTruthy();
    expect(screen.getAllByText("Draft")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Confirm 2 sections" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Put back" })).toBeTruthy();
  });

  it("names the conversation it was written in, and opens it, only for a reader who holds it", async () => {
    await review();
    // The write-up came from a conversation of another person's: nothing names it or leads to it.
    expect(screen.getByText(/^The assistant, /)).toBeTruthy();
    expect(screen.queryByText(/, in /)).toBeNull();
    expect(screen.queryByRole("button", { name: "a conversation" })).toBeNull();
  });

  it("links the conversation of a reader who holds it", async () => {
    renderChat(fakeClient(), seeded("holder", { id: "c9", title: "Add the Factorio wiki page", messages: [{ role: "user", content: "Add this page", ts: 1 }] }));
    await openKnowledge();
    expect(await screen.findByText(/Written by the assistant from wiki\.factorio\.com, in "Add the Factorio wiki page"/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Factorio Wiki: Multiplayer" }));
    fireEvent.click(await screen.findByRole("button", { name: "Add the Factorio wiki page" }));
    // The conversation stands in the page's place.
    expect(await screen.findByText("Add this page")).toBeTruthy();
    expect(screen.queryByText("No conversation reads them until you confirm them.")).toBeNull();
  });

  it("says no address of a write-up that has none, and marks a draft a person changed", async () => {
    const edited = { ...WRITE_UP, source: { title: "A pasted guide" }, sections: [draft("kn-d1", "Factorio: a version mismatch", { writtenBy: "person" })] };
    await review(fakeClient({ writeUps: [edited] }));
    expect(screen.getByText("No address")).toBeTruthy();
    expect(screen.queryByText(/Pasted/)).toBeNull();
    expect(screen.getByText("Edited draft")).toBeTruthy();
  });

  it("keeps what was typed when the draft's write-up is gone, says it cannot be saved, and leads back to the list", async () => {
    let gone = false;
    const client = await review(fakeClient({
      extra: { knowledgeDrafts: vi.fn(() => Promise.resolve({ writeUps: gone ? [] : [WRITE_UP] })) },
    }));
    fireEvent.click(screen.getAllByRole("button", { name: "Edit" })[0]);
    fireEvent.change(headingBox(), { target: { value: "Factorio: a version mismatch refuses a player" } });
    // Someone else discards the write-up, and the page reads the drafts again as it comes back into view.
    gone = true;
    const before = client.knowledgeDrafts.mock.calls.length;
    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(client.knowledgeDrafts.mock.calls.length).toBe(before + 1);
    expect(await screen.findByText("This section has left the knowledge, so it cannot be saved.")).toBeTruthy();
    expect(headingBox().value).toBe("Factorio: a version mismatch refuses a player");
    expect(screen.getByRole("button", { name: "Save" }).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await screen.findByRole("heading", { name: /Factorio troubleshooting/ });
    expect(screen.queryByRole("heading", { name: /Waiting for you to confirm/ })).toBeNull();
  });

  it("returns to the list with what the assistant holds when the write-up to confirm is not there", async () => {
    let gone = false;
    const missing = Object.assign(new Error("HTTP 404"), { status: 404, userMessage: "No write-up with that id waits for confirmation." });
    const client = await review(fakeClient({
      extra: {
        knowledgeDrafts: vi.fn(() => Promise.resolve({ writeUps: gone ? [] : [WRITE_UP] })),
        confirmWriteUp: vi.fn(() => { gone = true; return Promise.reject(missing); }),
      },
    }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm 2 sections" }));
    await waitFor(() => expect(client.confirmWriteUp).toHaveBeenCalledWith("w1"));
    await screen.findByRole("heading", { name: /Factorio troubleshooting/ });
    expect(screen.queryByRole("heading", { name: /Waiting for you to confirm/ })).toBeNull();
    expect(screen.queryByText(/to confirm/)).toBeNull();
  });

  it("says where a draft disagrees and opens that section", async () => {
    await review();
    fireEvent.click(screen.getByRole("button", { name: /Factorio: players drop with a desync/ }));
    fireEvent.click(screen.getByRole("button", { name: "Factorio: friends cannot join" }));
    expect(await screen.findByText(/^Factorio troubleshooting/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Confirm/ })).toBeNull();
  });

  it("takes a draft out and puts it back as a write that keeps it a draft", async () => {
    const client = await review();
    client.writeKnowledge.mockImplementationOnce((key, w) => Promise.resolve({ ...WRITE_UP.sections[0], ...w, key }));
    fireEvent.click(screen.getAllByRole("button", { name: "Take out" })[0]);
    await waitFor(() => expect(client.writeKnowledge).toHaveBeenCalledTimes(1));
    expect(client.writeKnowledge.mock.calls[0][0]).toBe("kn-d1");
    expect(client.writeKnowledge.mock.calls[0][1]).toEqual({ out: true, heading: "Factorio: a player is refused for a version mismatch", text: WRITE_UP.sections[0].text });
    await screen.findByRole("button", { name: "Confirm 1 section" });
  });

  it("corrects a draft in the editor with no notice and returns to the review", async () => {
    const client = await review();
    client.writeKnowledge.mockImplementationOnce((key, w) => Promise.resolve({ ...WRITE_UP.sections[0], ...w, key }));
    fireEvent.click(screen.getAllByRole("button", { name: "Edit" })[0]);
    expect(screen.queryByText(/Saving makes this what the assistant reads/)).toBeNull();
    fireEvent.change(headingBox(), { target: { value: "Factorio: a version mismatch refuses a player" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(client.writeKnowledge).toHaveBeenCalledTimes(1));
    expect(client.writeKnowledge.mock.calls[0]).toEqual(["kn-d1",
      { heading: "Factorio: a version mismatch refuses a player", text: WRITE_UP.sections[0].text }]);
    expect(await screen.findByText("No conversation reads them until you confirm them.")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Factorio: a version mismatch refuses a player/ })).toBeTruthy();
  });

  it("confirms the write-up and returns to the list", async () => {
    const client = await review();
    fireEvent.click(screen.getByRole("button", { name: "Confirm 2 sections" }));
    await waitFor(() => expect(client.confirmWriteUp).toHaveBeenCalledWith("w1"));
    await screen.findByRole("heading", { name: /Factorio troubleshooting/ });
    expect(screen.queryByRole("heading", { name: /Waiting for you to confirm/ })).toBeNull();
  });

  it("asks before it discards", async () => {
    const client = await review();
    fireEvent.click(screen.getByRole("button", { name: "Discard all" }));
    expect(client.discardWriteUp).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Discard drafts" }));
    await waitFor(() => expect(client.discardWriteUp).toHaveBeenCalledWith("w1"));
    await screen.findByRole("heading", { name: /Factorio troubleshooting/ });
  });
});

describe("the drawer", () => {
  it("holds the drafts waiting for a manager and opens the review", async () => {
    renderChat(fakeClient());
    const bar = await screen.findByText("2 drafts to confirm");
    expect(bar).toBeTruthy();
    expect(screen.getByText("Factorio Wiki: Multiplayer")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    expect(await screen.findByText("No conversation reads them until you confirm them.")).toBeTruthy();
  });

  it("is not there for someone who does not manage the knowledge, or when nothing waits", async () => {
    const quiet = fakeClient({ manages: false });
    renderChat(quiet);
    await waitFor(() => expect(quiet.knowledgeDrafts).toHaveBeenCalled());
    expect(screen.queryByText(/to confirm/)).toBeNull();
  });

  it("counts the drafts confirming keeps, and leaves out a write-up with every draft taken out", async () => {
    const emptied = { ...WRITE_UP, id: "w2", title: "Valheim Wiki: Ports", sections: [draft("kn-v1", "Valheim: ports", { out: true, writeUp: "w2" })] };
    renderChat(fakeClient({ writeUps: [WRITE_UP, emptied] }));
    expect(await screen.findByText("2 drafts to confirm")).toBeTruthy();
    expect(screen.getByText("Factorio Wiki: Multiplayer")).toBeTruthy();
    expect(screen.queryByText("Valheim Wiki: Ports")).toBeNull();
  });

  it("takes the focus to the first write-up when its sheet opens", () => {
    render(<ChatChangesDock changes={[]} onKeep={() => {}} onUndo={() => {}} open onOpenChange={() => {}}
      knowledge={{ writeUps: [WRITE_UP], onReview: () => {} }} />);
    const sheet = screen.getByRole("dialog", { name: "Knowledge" });
    expect(document.activeElement).toBe(within(sheet).getByRole("group", { name: "2 drafts to confirm: Factorio Wiki: Multiplayer" }));
  });

  it("reads the drafts again now and then", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    try {
      const client = fakeClient();
      renderChat(client);
      await screen.findByText("2 drafts to confirm");
      const before = client.knowledgeDrafts.mock.calls.length;
      await act(async () => { vi.advanceTimersByTime(REREAD_MS); });
      expect(client.knowledgeDrafts.mock.calls.length).toBe(before + 1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("reads the drafts again when a turn ends", async () => {
    let emit = null;
    const client = fakeClient({
      writeUps: [],
      extra: {
        conversations: vi.fn(() => Promise.resolve([])),
        turns: vi.fn(() => Promise.resolve([])),
        events: ({ onEvent }) => { emit = onEvent; onEvent({ type: "hello" }); return new Promise(() => {}); },
        streamId: () => null,
      },
    });
    renderChat(client, seeded("turns", { id: "c1", title: "Servers", messages: [{ role: "user", content: "write up the wiki page", ts: 1 }] }));
    await waitFor(() => expect(emit).not.toBeNull());
    await waitFor(() => expect(client.knowledgeDrafts).toHaveBeenCalled());

    act(() => { emit({ type: "turn.started", turnId: "t1", conversationId: "c1" }); });
    const running = client.knowledgeDrafts.mock.calls.length;
    // The turn wrote a write-up, which the drawer learns of as the turn ends.
    client.knowledgeDrafts.mockResolvedValue({ writeUps: [WRITE_UP] });
    act(() => { emit({ type: "turn.ended", turnId: "t1", conversationId: "c1", outcome: "ok" }); });
    expect(client.knowledgeDrafts.mock.calls.length).toBe(running + 1);
    expect(await screen.findByText("2 drafts to confirm")).toBeTruthy();
  });
});

describe("Used the knowledge", () => {
  const bubble = { role: "assistant", content: "", live: true };
  const frame = (entries) => reduceTurnFrame([bubble], { type: "memory.used", entries })[0];

  it("carries the knowledge flag of a used entry", () => {
    const msg = frame([{ key: "kn-a", summary: "Factorio: friends cannot join", match: "meaning", knowledge: true }, { key: "diet", summary: "Vegetarian", match: "words" }]);
    expect(msg.memoryUses).toEqual([
      { key: "kn-a", summary: "Factorio: friends cannot join", match: "meaning", knowledge: true },
      { key: "diet", summary: "Vegetarian", match: "words" },
    ]);
  });

  it("says the knowledge alone, or both, and opens a section as knowledge", () => {
    const only = frame([{ key: "kn-a", summary: "Factorio: friends cannot join", match: "meaning", knowledge: true }]);
    const onOpenMemory = vi.fn();
    const { unmount } = render(<ChatActivity msg={{ ...only, live: false, content: "Check the router." }} onOpenMemory={onOpenMemory} />);
    const line = screen.getByRole("button", { name: /Used the knowledge/ });
    expect(line.textContent).toContain("1 section");
    fireEvent.click(line);
    expect(screen.getByText(/Found in the knowledge:/)).toBeTruthy();
    expect(screen.getByText(/found by meaning/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Factorio: friends cannot join" }));
    expect(onOpenMemory).toHaveBeenCalledWith("kn-a", { knowledge: true });
    unmount();

    const both = frame([{ key: "diet", summary: "Vegetarian", match: "words" }, { key: "kn-a", summary: "Valheim: friends cannot join", match: "both", knowledge: true }]);
    render(<ChatActivity msg={{ ...both, live: false, content: "Forward UDP." }} onOpenMemory={onOpenMemory} />);
    const summary = screen.getByRole("button", { name: /Used your memory and the knowledge/ });
    fireEvent.click(summary);
    expect(screen.getByText(/Found in your memory:/)).toBeTruthy();
    expect(screen.getByText(/found by its words and by meaning/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Vegetarian" }));
    expect(onOpenMemory).toHaveBeenLastCalledWith("diet");
  });

  // A conversation whose answer was written beside a section of the knowledge.
  const beside = (person) => seeded(person, {
    id: "c1", title: "Friends", messages: [
      { role: "user", content: "my friends cannot join", ts: 1 },
      { role: "assistant", content: "Check the router.", ts: 2, turnId: 1,
        memoryUses: [{ key: "kn-factorio-a", summary: "Factorio: friends cannot join", match: "meaning", knowledge: true }] },
    ],
  });

  it("opens the section on the Knowledge tab from a line in the conversation", async () => {
    renderChat(fakeClient({ manages: false }), beside("reader"));
    fireEvent.click(await screen.findByRole("button", { name: /Used the knowledge/ }));
    fireEvent.click(screen.getByRole("button", { name: "Factorio: friends cannot join" }));
    expect(await screen.findByText("Every conversation with KGSM assistant, when a message bears on it")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Factorio: friends cannot join" })).toBeTruthy();
    expect(screen.getByText("The router forward must be UDP.")).toBeTruthy();
    // Back leads to the Knowledge tab's list.
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(await screen.findByRole("tab", { name: /Knowledge/, selected: true })).toBeTruthy();
  });

  it("returns to the list when the section a line names is not in the knowledge", async () => {
    renderChat(fakeClient({ manages: false, sections: CONFIRMED.slice(1) }), beside("later"));
    fireEvent.click(await screen.findByRole("button", { name: /Used the knowledge/ }));
    fireEvent.click(screen.getByRole("button", { name: "Factorio: friends cannot join" }));
    expect(await screen.findByRole("tab", { name: /Knowledge/, selected: true })).toBeTruthy();
    expect(screen.getByRole("heading", { name: /Factorio troubleshooting/ })).toBeTruthy();
  });

  it("only reads the section's heading where the assistant's client has no knowledge to open", async () => {
    renderChat(fakeClient({ without: ["knowledge", "knowledgeDrafts"] }), beside("plain"));
    fireEvent.click(await screen.findByRole("button", { name: /Used the knowledge/ }));
    expect(screen.getByText("Factorio: friends cannot join")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Factorio: friends cannot join" })).toBeNull();
  });
});
