import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Chat, createAssistantClient } from "@thekrystalship/krystal-chat";
import { AssistantKnowledge } from "../src/assistant/AssistantKnowledge.jsx";
import { ChatChangesDock } from "../src/chat/ChatChanges.jsx";
import { conversationsKey } from "../src/chat/conversation.js";
import {
  draftCount, knowledgeBack, parentPath, pathIn, pathName, rowLine, sourceWhere, writeUpWho,
} from "../src/chat/knowledge.js";
import { REREAD_MS } from "../src/chat/useChatKnowledge.js";

afterEach(() => { cleanup(); localStorage.clear(); });

const forbidden = () => Object.assign(new Error("Only the host's operators manage the knowledge."), { status: 403, userMessage: "Only the host's operators manage the knowledge." });

const FOLDER = { id: "folder", kind: "folder", folders: 3, documents: 44, read: 44, waiting: 0, failed: 0, reading: false };
const GUIDES = {
  id: "game-guides", kind: "directory", root: "/srv/shared/game-guides", folders: 2, documents: 23, read: 22, waiting: 0, failed: 1,
  addedBy: "ana", addedAt: "2026-12-09T10:00:00", readAt: "2026-12-13T09:00:00", reading: false,
};
const MANUALS = {
  id: "server-manuals", kind: "directory", root: "/srv/shared/server-manuals", folders: 0, documents: 6, read: 2, waiting: 4, failed: 0,
  addedBy: "ana", addedAt: "2026-12-12T10:00:00", reading: true,
};
const LIST = { agent: "kgsm", title: "KGSM assistant", sources: [FOLDER, GUIDES, MANUALS], drafts: 2 };

const source = { title: "Factorio Wiki: Multiplayer", address: "https://wiki.factorio.com/Multiplayer", licence: "CC BY-NC-SA 3.0",
  attribution: "Adapted from the Factorio Wiki, CC BY-NC-SA 3.0." };
const draft = (key, heading, extra = {}) => ({
  key, heading, text: "Is it running? Check its status first.", subject: "Factorio", kind: "trouble", source, draft: true, writeUp: "w1",
  writtenBy: "assistant", writtenAt: "2026-12-07T11:00:00", ...extra,
});
const WRITE_UP = {
  id: "w1", title: "Factorio Wiki: Multiplayer", source, conversation: "c9", leftOut: "Installing the server by hand", writtenAt: "2026-12-07T11:00:00",
  sections: [draft("kn-d1", "Factorio: a version mismatch"), draft("kn-d2", "Factorio: a desync", { differs: "Factorio: lag" }),
    draft("kn-d3", "Factorio: the admin list", { out: true })],
};

const row = (path, extra = {}) => ({ path, name: pathName(path), fileKind: "text", passages: 3, state: "read", ...extra });

const FOLDER_ENTRIES = {
  source: "folder", path: "", more: false,
  folders: [
    { path: "game-notes", name: "game-notes", documents: 21, subject: undefined, kind: "trouble" },
    { path: "valheim", name: "valheim", documents: 14, subject: "Valheim" },
  ],
  documents: [
    row("house-rules.md", { editedBy: "you", editedAt: "2026-12-11T10:00:00" }),
    row("port-forwarding.png", { fileKind: "picture", passages: 1, description: "A router's page forwarding UDP 2456 to 2458" }),
  ],
  removed: [{ path: "old-beta-notes.md", removedBy: "you", removedAt: "2026-12-10T10:00:00" }],
};
const DIRECTORY_ENTRIES = {
  source: "game-guides", path: "", more: true, folders: [],
  documents: [
    row("friends-cannot-join.md", { subject: "Valheim", kind: "trouble", passages: 6, readAt: "2026-12-09T10:00:00" }),
    row("dedicated-server-manual.pdf", { fileKind: "document", state: "failed", size: 4404019, day: "2026-11-03T10:00:00" }),
  ],
  removed: [],
};

const DOCUMENT = {
  path: "valheim/friends-cannot-join.md", name: "friends-cannot-join.md", fileKind: "text", state: "read", size: 7168, readAt: "2026-12-09T10:00:00",
  subject: "Valheim", subjectFrom: "folder", kind: "trouble", kindFrom: "document", editable: false,
  passages: [1, 2, 3, 4, 5].map((n) => ({ title: "Friends cannot join › Part " + n, text: "Check UDP 2456 to 2458 " + n })),
};
const FOLDER_DOCUMENT = {
  path: "game-notes/factorio.md", name: "factorio.md", fileKind: "text", state: "read", editable: true, markdown: "# Factorio\n\nUDP 34197.",
  subject: "Factorio", subjectFrom: "document", attribution: { title: "Factorio Wiki: Multiplayer", address: "wiki.factorio.com", licence: "CC BY-NC-SA 3.0", credit: "Adapted from the Factorio Wiki." },
  passages: [{ title: "Factorio", text: "UDP 34197." }],
};
const PICTURE = {
  path: "port-forwarding.png", name: "port-forwarding.png", fileKind: "picture", state: "read", editable: false, passages: [],
  description: "A router's page forwarding UDP ports.", descriptionBy: "reader", descriptionModel: "gemma", descriptionAt: "2026-12-09T10:00:00",
};
const FAILED = { path: "dedicated-server-manual.pdf", name: "dedicated-server-manual.pdf", fileKind: "document", state: "failed", size: 4404019, day: "2026-11-03T10:00:00", editable: false, passages: [] };

// The knowledge's calls of one agent, each a spy that resolves as the assistant would.
function fakeApi(extra = {}) {
  return {
    sources: vi.fn(() => Promise.resolve(LIST)),
    browse: vi.fn((path) => Promise.resolve(path === "/srv/shared/mod-lists"
      ? { path, parent: "/srv/shared", entries: [] }
      : { path: path || "/", parent: path && path !== "/" ? "/" : undefined, entries: [
        { name: "game-guides", path: "/srv/shared/game-guides", files: 23, added: true },
        { name: "mod-lists", path: "/srv/shared/mod-lists", files: 11, added: false },
      ] })),
    addDirectory: vi.fn((add) => Promise.resolve({ ...GUIDES, id: "mod-lists", root: add.path })),
    removeSource: vi.fn(() => Promise.resolve(null)),
    readSource: vi.fn(() => Promise.resolve(null)),
    entries: vi.fn((id, query) => Promise.resolve(id === "folder" ? { ...FOLDER_ENTRIES, path: (query && query.path) || "", folders: query && query.path ? [] : FOLDER_ENTRIES.folders } : DIRECTORY_ENTRIES)),
    document: vi.fn((id, path) => Promise.resolve(path === PICTURE.path ? PICTURE : path === FAILED.path ? FAILED : path === FOLDER_DOCUMENT.path ? FOLDER_DOCUMENT : DOCUMENT)),
    setLabels: vi.fn(() => Promise.resolve(null)),
    removeEntry: vi.fn(() => Promise.resolve(null)),
    putBack: vi.fn(() => Promise.resolve(null)),
    setDescription: vi.fn(() => Promise.resolve(null)),
    clearDescription: vi.fn(() => Promise.resolve(null)),
    newFolder: vi.fn(() => Promise.resolve(null)),
    newDocument: vi.fn((path) => Promise.resolve(row(path))),
    saveDocument: vi.fn((path) => Promise.resolve(row(path))),
    upload: vi.fn((blob, folder, name) => Promise.resolve(row(pathIn(folder, name)))),
    drafts: vi.fn(() => Promise.resolve({ writeUps: [WRITE_UP] })),
    saveDraft: vi.fn((key, write) => Promise.resolve({ ...WRITE_UP.sections.find((s) => s.key === key), ...write })),
    confirmWriteUp: vi.fn((id, confirm) => Promise.resolve(row(pathIn(confirm.folder, "factorio-wiki-multiplayer.md")))),
    discardWriteUp: vi.fn(() => Promise.resolve(null)),
    ...extra,
  };
}

function fakeClient(api = fakeApi(), extra = {}) {
  return {
    knowledge: vi.fn(() => api.sources()),
    knowledgeAgents: vi.fn(() => Promise.resolve({ agents: [
      { agent: "kgsm", title: "KGSM assistant", sources: 3, documents: 73, drafts: 6 },
      { agent: "cinema", title: "Cinema assistant", sources: 1, documents: 3, drafts: 0 },
    ] })),
    knowledgeDrafts: vi.fn(() => api.drafts()),
    knowledgeOf: vi.fn(() => api),
    ...extra,
  };
}

// The pages stand where the chat puts them: a view held in state, moved by the pages themselves.
function Pages({ client, start = { agent: null, know: { page: "sources" } }, ...rest }) {
  const [view, setView] = React.useState(start);
  return (
    <>
      <output data-testid="view">{JSON.stringify(view)}</output>
      <AssistantKnowledge client={client} view={view} onView={setView} {...rest} />
    </>
  );
}
const viewNow = () => JSON.parse(screen.getByTestId("view").textContent);

const at = (know, agent = null) => ({ agent, know });

describe("the knowledge client", () => {
  let fetchMock;
  beforeEach(() => { fetchMock = vi.fn(); vi.stubGlobal("fetch", fetchMock); });
  afterEach(() => vi.unstubAllGlobals());
  const reply = (status, body) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  const client = () => createAssistantClient({ baseUrl: "/a", session: { fresh: () => Promise.resolve("t") } });
  const sent = () => fetchMock.mock.calls.map((x) => x[1].method + " " + x[0]);

  it("reads the sources, the agents and the machine's directories", async () => {
    const c = client();
    fetchMock.mockResolvedValueOnce(reply(200, LIST));
    expect((await c.knowledge()).sources).toHaveLength(3);
    fetchMock.mockResolvedValueOnce(reply(200, { agents: [{ agent: "kgsm", title: "KGSM assistant", sources: 1, documents: 0, drafts: 0 }] }));
    expect((await c.knowledgeAgents()).agents).toHaveLength(1);
    fetchMock.mockResolvedValueOnce(reply(200, { path: "/srv", entries: [{ name: "a", path: "/srv/a", added: false }] }));
    await c.knowledgeOf().browse("/srv");
    fetchMock.mockResolvedValueOnce(reply(200, { path: "/", entries: [] }));
    await c.knowledgeOf().browse();
    expect(sent()).toEqual(["GET /a/knowledge", "GET /a/knowledge/agents", "GET /a/knowledge/browse?path=%2Fsrv", "GET /a/knowledge/browse"]);
  });

  it("writes through the source, folder and draft routes of the site's agent", async () => {
    const api = client().knowledgeOf();
    fetchMock.mockImplementation(() => Promise.resolve(reply(204)));
    await api.addDirectory({ path: "/srv/a", subject: "Valheim" });
    await api.removeSource("game-guides");
    await api.readSource("game-guides");
    await api.readSource("game-guides", "a.pdf");
    await api.setLabels("folder", { path: "", subject: "X" });
    await api.removeEntry("folder", "old.md");
    await api.putBack("folder", "old.md");
    await api.setDescription("folder", "p.png", "Mine");
    await api.clearDescription("folder", "p.png");
    await api.newFolder("valheim");
    await api.newDocument("valheim/a.md", "# A");
    await api.saveDocument("valheim/a.md", "# B");
    await api.saveDraft("kn-d1", { heading: "H", text: "T" });
    await api.confirmWriteUp("w1", { folder: "valheim" });
    await api.discardWriteUp("w1");
    expect(sent()).toEqual([
      "POST /a/knowledge/directories", "DELETE /a/knowledge/sources/game-guides", "POST /a/knowledge/sources/game-guides/read",
      "POST /a/knowledge/sources/game-guides/read", "PUT /a/knowledge/sources/folder/labels", "POST /a/knowledge/sources/folder/remove",
      "POST /a/knowledge/sources/folder/put-back", "PUT /a/knowledge/sources/folder/description",
      "DELETE /a/knowledge/sources/folder/description?path=p.png", "POST /a/knowledge/folder/folders", "POST /a/knowledge/folder/documents",
      "PUT /a/knowledge/folder/documents", "PUT /a/knowledge/drafts/kn-d1", "POST /a/knowledge/write-ups/w1/confirm", "DELETE /a/knowledge/write-ups/w1",
    ]);
    const bodies = fetchMock.mock.calls.map((x) => (x[1].body ? JSON.parse(x[1].body) : null));
    expect(bodies[0]).toEqual({ path: "/srv/a", subject: "Valheim" });
    expect(bodies[2]).toEqual({});
    expect(bodies[3]).toEqual({ path: "a.pdf" });
    expect(bodies[13]).toEqual({ folder: "valheim" });
  });

  it("reads entries and documents, and names another agent in the path", async () => {
    const api = client().knowledgeOf("cinema");
    fetchMock.mockResolvedValueOnce(reply(200, FOLDER_ENTRIES));
    const list = await api.entries("folder", { path: "game notes", offset: 100, limit: 50 });
    expect(list.folders).toHaveLength(2);
    fetchMock.mockResolvedValueOnce(reply(200, DOCUMENT));
    expect((await api.document("game-guides", "valheim/a.md")).passages).toHaveLength(5);
    fetchMock.mockResolvedValueOnce(reply(200, { writeUps: [WRITE_UP] }));
    expect((await api.drafts()).writeUps).toHaveLength(1);
    fetchMock.mockResolvedValueOnce(reply(200, LIST));
    await api.sources();
    expect(sent()).toEqual([
      "GET /a/knowledge/agents/cinema/sources/folder/entries?path=game%20notes&offset=100&limit=50",
      "GET /a/knowledge/agents/cinema/sources/game-guides/document?path=valheim%2Fa.md",
      "GET /a/knowledge/agents/cinema/drafts", "GET /a/knowledge/agents/cinema",
    ]);
  });

  it("sends an upload as the file's bytes to the folder, with the name in the query", async () => {
    const opened = [];
    const headers = {};
    class FakeXhr {
      constructor() { this.upload = {}; this.status = 200; this.responseText = JSON.stringify({ path: "valheim/world seed.png", name: "world seed.png" }); }
      open(method, url) { opened.push([method, url]); }
      setRequestHeader(k, v) { headers[k] = v; }
      send() { this.onload(); }
    }
    vi.stubGlobal("XMLHttpRequest", FakeXhr);
    const row = await client().knowledgeOf("kgsm").upload(new Blob(["x"]), "valheim", "world seed.png");
    expect(opened).toEqual([["POST", "/a/knowledge/agents/kgsm/folder/upload?folder=valheim&name=world%20seed.png"]]);
    expect(headers["Content-Type"]).toBe("application/octet-stream");
    expect(headers.Authorization).toBe("Bearer t");
    expect(row.path).toBe("valheim/world seed.png");
  });

  it("refuses a taken upload name with the assistant's sentence and 409", async () => {
    class FakeXhr {
      constructor() { this.upload = {}; this.status = 409; this.responseText = JSON.stringify({ error: { message: "That name is taken.", code: "conflict" } }); }
      open() {}
      setRequestHeader() {}
      send() { this.onload(); }
    }
    vi.stubGlobal("XMLHttpRequest", FakeXhr);
    await expect(client().knowledgeOf().upload(new Blob(["x"]), "", "a.md")).rejects.toMatchObject({ status: 409, userMessage: "That name is taken." });
  });

  it("rejects the sources of a person who does not run the host with the status", async () => {
    fetchMock.mockResolvedValueOnce(reply(403, { error: "Only the host's operators manage the knowledge.", code: "forbidden" }));
    await expect(client().knowledge()).rejects.toMatchObject({ status: 403 });
  });
});

describe("the knowledge's words", () => {
  it("cuts a path into its folder and its name", () => {
    expect(parentPath("a/b/c.md")).toBe("a/b");
    expect(parentPath("c.md")).toBe("");
    expect(pathName("a/b/c.md")).toBe("c.md");
    expect(pathIn("", "c.md")).toBe("c.md");
    expect(pathIn("a", "c.md")).toBe("a/c.md");
  });

  it("leads Back one step up from each page", () => {
    expect(knowledgeBack(at({ page: "sources" }))).toBeNull();
    expect(knowledgeBack(at({ page: "sources" }, "cinema"))).toEqual(at({ page: "agents" }));
    expect(knowledgeBack(at({ page: "agents" }))).toEqual(at({ page: "sources" }));
    expect(knowledgeBack(at({ page: "source", source: "folder", path: "" }))).toEqual(at({ page: "sources" }));
    expect(knowledgeBack(at({ page: "source", source: "folder", path: "a/b" }))).toEqual(at({ page: "source", source: "folder", path: "a" }));
    expect(knowledgeBack(at({ page: "document", source: "folder", path: "a/b.md" }))).toEqual(at({ page: "source", source: "folder", path: "a" }));
    expect(knowledgeBack(at({ page: "edit", source: "folder", path: "a/b.md" }))).toEqual(at({ page: "document", source: "folder", path: "a/b.md" }));
    expect(knowledgeBack(at({ page: "writeUp", id: "w1" }))).toEqual(at({ page: "source", source: "folder", path: "" }));
    expect(knowledgeBack(at({ page: "draft", id: "w1", key: "kn-d1" }))).toEqual(at({ page: "writeUp", id: "w1" }));
  });

  it("words rows, write-ups and sources", () => {
    expect(rowLine(row("a.md", { subject: "Valheim", kind: "trouble", passages: 6 }))).toBe("6 passages · Valheim · trouble");
    expect(rowLine(row("a.pdf", { fileKind: "document", passages: 5, pages: 3 }))).toBe("3 pages, 5 passages");
    expect(rowLine(row("a.png", { fileKind: "picture", description: "A router" }))).toBe("A router");
    expect(rowLine(row("a.pdf", { fileKind: "document", state: "failed", size: 4404019 }))).toMatch(/^PDF · 4\.2 MB/);
    expect(sourceWhere(source)).toBe("wiki.factorio.com/Multiplayer");
    expect(sourceWhere({ title: "A guide" })).toBe("No address");
    expect(draftCount([WRITE_UP])).toBe(2);
    expect(writeUpWho(WRITE_UP)).toMatch(/^By the assistant · wiki\.factorio\.com · /);
  });
});

describe("the menu's Knowledge", () => {
  const MEMORIES = [{ key: "diet", summary: "Vegetarian", body: "", writtenAt: "2026-10-20T10:00:00Z", source: "conversation" }];
  // A client that answers the knowledge and memory calls and leaves every other call the chat makes pending, so the chat
  // stands still around what is being tested.
  function chatClient({ api = fakeApi(), models = true, without = [], extra = {} } = {}) {
    const impl = {
      health: () => Promise.resolve({ status: "ok", registered: true }),
      memories: vi.fn(() => Promise.resolve(MEMORIES.slice())),
      memoryLimits: vi.fn(() => Promise.resolve({ maxSummaryLength: 160 })),
      ...fakeClient(api),
      ...(models ? { models: vi.fn(() => Promise.resolve({ jobs: [] })) } : {}),
      ...extra,
    };
    for (const call of without) delete impl[call];
    return new Proxy(impl, {
      get: (target, prop) => (prop in target ? target[prop]
        : prop === "declines" || prop === "then" || without.includes(prop) ? undefined : () => new Promise(() => {})),
    });
  }
  const renderChat = (client, extra = {}) => render(
    <Chat docked user={{ userId: "p" + Math.random() }} assistantName="KGSM assistant" assistantHost={{ id: "a", name: "Assistant" }}
      clientFor={() => client} authed {...extra} />,
  );
  // The menu is opened once the probes of the routes behind its entries have answered: they are promises that settle within a task.
  const openMenu = async () => {
    await screen.findByRole("button", { name: "Options" });
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
    fireEvent.click(screen.getByRole("button", { name: "Options" }));
    await screen.findByRole("menu", { name: "Options" });
  };

  it("is offered to an operator under Models, with the Operators tag", async () => {
    renderChat(chatClient());
    await openMenu();
    const items = screen.getAllByRole("menuitem").map((i) => i.textContent);
    expect(items.indexOf("KnowledgeOperators")).toBe(items.indexOf("ModelsOperators") + 1);
    expect(screen.getByRole("menuitem", { name: /Knowledge/ }).textContent).toContain("Operators");
  });

  it("is not offered when the knowledge's routes refuse, though Models is", async () => {
    const api = fakeApi({ sources: vi.fn(() => Promise.reject(forbidden())) });
    const client = chatClient({ api });
    renderChat(client);
    await openMenu();
    expect(client.knowledge).toHaveBeenCalled();
    expect(screen.getByRole("menuitem", { name: /Models/ })).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: /Knowledge/ })).toBeNull();
  });

  it("is not offered by an assistant whose client has no knowledge call", async () => {
    renderChat(chatClient({ without: ["knowledge"] }));
    await openMenu();
    expect(screen.getByRole("menuitem", { name: /Models/ })).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: /Knowledge/ })).toBeNull();
  });

  it("opens the agent's sources, and Back leaves them", async () => {
    renderChat(chatClient());
    await openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: /Knowledge/ }));
    expect(await screen.findByRole("heading", { name: "KGSM assistant" })).toBeTruthy();
    expect(screen.getByText("Knowledge")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "All agents" }));
    expect(await screen.findByRole("heading", { name: "All agents" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(await screen.findByRole("heading", { name: "KGSM assistant" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "KGSM assistant" })).toBeNull());
  });

  it("leaves the Memory page the person's memory alone, with no Knowledge tab", async () => {
    renderChat(chatClient());
    await openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "Memory" }));
    await screen.findByText("Vegetarian");
    expect(screen.queryByRole("tab", { name: /Knowledge/ })).toBeNull();
    expect(screen.queryByRole("tab", { name: /Your memory/ })).toBeNull();
  });

  it("holds the drafts waiting for an operator in the drawer and opens their review", async () => {
    renderChat(chatClient());
    expect(await screen.findByText("2 drafts to confirm")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    expect(await screen.findByRole("heading", { name: "Factorio Wiki: Multiplayer" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Confirm 2 sections" })).toBeTruthy();
  });

  it("has no drawer entry for a person refused the drafts, or when nothing waits", async () => {
    const api = fakeApi({ drafts: vi.fn(() => Promise.reject(forbidden())) });
    renderChat(chatClient({ api }));
    await waitFor(() => expect(api.drafts).toHaveBeenCalled());
    expect(screen.queryByText(/to confirm/)).toBeNull();
  });

  it("reads the drafts again now and then", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    try {
      const api = fakeApi();
      renderChat(chatClient({ api }));
      await screen.findByText("2 drafts to confirm");
      const before = api.drafts.mock.calls.length;
      await act(async () => { vi.advanceTimersByTime(REREAD_MS); });
      expect(api.drafts.mock.calls.length).toBe(before + 1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("only reads the knowledge lines of an answer, where a memory line opens its entry", async () => {
    const person = "reader";
    localStorage.setItem(conversationsKey(person, "a"), JSON.stringify([{ hostId: "a", loaded: true, id: "c1", title: "Friends", messages: [
      { role: "user", content: "my friends cannot join", ts: 1 },
      { role: "assistant", content: "Check the router.", ts: 2, turnId: 1, memoryUses: [
        { key: "kn-a", summary: "Factorio: friends cannot join", match: "meaning", knowledge: true },
        { key: "diet", summary: "Vegetarian", match: "words" }] },
    ] }]));
    renderChat(chatClient(), { user: { userId: person } });
    fireEvent.click(await screen.findByRole("button", { name: /Used your memory and the knowledge/ }));
    expect(screen.getByText("Factorio: friends cannot join")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Factorio: friends cannot join" })).toBeNull();
    expect(screen.getByRole("button", { name: "Vegetarian" })).toBeTruthy();
  });

  it("takes the focus to the first write-up when the drawer's sheet opens", () => {
    render(<ChatChangesDock changes={[]} onKeep={() => {}} onUndo={() => {}} open onOpenChange={() => {}}
      knowledge={{ writeUps: [WRITE_UP], onReview: () => {} }} />);
    const sheet = screen.getByRole("dialog", { name: "Knowledge" });
    expect(document.activeElement).toBe(within(sheet).getByRole("group", { name: "2 drafts to confirm: Factorio Wiki: Multiplayer" }));
  });
});

describe("the sources", () => {
  it("lists the agent's folder first and each added directory with its state", async () => {
    render(<Pages client={fakeClient()} />);
    expect(await screen.findByRole("heading", { name: "KGSM assistant" })).toBeTruthy();
    const items = screen.getAllByRole("listitem");
    expect(within(items[0]).getByRole("button", { name: "KGSM assistant's folder" })).toBeTruthy();
    expect(within(items[0]).getByText("3 folders · 44 documents")).toBeTruthy();
    expect(within(items[0]).getByText("2 drafts to confirm")).toBeTruthy();
    expect(within(items[0]).queryByRole("button", { name: /Remove/ })).toBeNull();
    expect(within(items[1]).getByRole("button", { name: "/srv/shared/game-guides" })).toBeTruthy();
    expect(within(items[1]).getByText(/^23 documents · added by ana, /)).toBeTruthy();
    expect(within(items[1]).getByText("Read only")).toBeTruthy();
    expect(within(items[1]).getByText("1 couldn't be read")).toBeTruthy();
    expect(within(items[2]).getByText("Reading 2 of 6")).toBeTruthy();
  });

  it("reads a directory again", async () => {
    const api = fakeApi();
    render(<Pages client={fakeClient(api)} />);
    fireEvent.click(await screen.findByRole("button", { name: "Read again /srv/shared/game-guides" }));
    await waitFor(() => expect(api.readSource).toHaveBeenCalledWith("game-guides"));
    await waitFor(() => expect(api.sources.mock.calls.length).toBeGreaterThan(1));
  });

  it("asks before it removes a directory, with the documents at stake, and never offers to remove the folder", async () => {
    const api = fakeApi();
    render(<Pages client={fakeClient(api)} />);
    fireEvent.click(await screen.findByRole("button", { name: "Remove /srv/shared/game-guides" }));
    const dialog = screen.getByRole("dialog", { name: "Remove /srv/shared/game-guides?" });
    expect(within(dialog).getByText("23 documents")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Keep it" }));
    expect(api.removeSource).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Remove /srv/shared/game-guides" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(api.removeSource).toHaveBeenCalledWith("game-guides"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("shows the refusal of a removal against the dialog", async () => {
    const api = fakeApi({ removeSource: vi.fn(() => Promise.reject(Object.assign(new Error("x"), { userMessage: "The agent's folder is never removed." }))) });
    render(<Pages client={fakeClient(api)} />);
    fireEvent.click(await screen.findByRole("button", { name: "Remove /srv/shared/server-manuals" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Remove" }));
    expect(await screen.findByText("The agent's folder is never removed.")).toBeTruthy();
  });

  it("says why the sources could not be read and reads them again", async () => {
    const api = fakeApi({ sources: vi.fn().mockRejectedValueOnce(Object.assign(new Error("x"), { userMessage: "The harness is not answering." })).mockResolvedValue(LIST) });
    render(<Pages client={fakeClient(api)} />);
    expect(await screen.findByText("The harness is not answering.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Read again" }));
    expect(await screen.findByRole("heading", { name: "KGSM assistant" })).toBeTruthy();
  });

  it("shows unavailable for a client with no knowledge calls", () => {
    render(<Pages client={{}} unavailable={<p>Nothing here</p>} />);
    expect(screen.getByText("Nothing here")).toBeTruthy();
  });
});

describe("adding a directory", () => {
  async function open(api = fakeApi()) {
    render(<Pages client={fakeClient(api)} />);
    fireEvent.click(await screen.findByRole("button", { name: "Add a directory" }));
    const dialog = await screen.findByRole("dialog", { name: "Add a directory" });
    await within(dialog).findByText("mod-lists");
    return { api, dialog };
  }

  it("browses the machine, keeps what is already a source from being picked, and adds the one chosen with its labels", async () => {
    const { api, dialog } = await open();
    expect(within(dialog).getByText("Added")).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: /game-guides/ }).disabled).toBe(true);
    expect(within(dialog).getByText("11 files")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: /mod-lists/ }));
    await waitFor(() => expect(api.browse).toHaveBeenLastCalledWith("/srv/shared/mod-lists"));
    fireEvent.change(within(dialog).getByRole("textbox", { name: "Subject" }), { target: { value: "Valheim" } });
    fireEvent.change(within(dialog).getByRole("textbox", { name: "Kind" }), { target: { value: "settings" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Add /srv/shared/mod-lists" }));
    await waitFor(() => expect(api.addDirectory).toHaveBeenCalledWith({ path: "/srv/shared/mod-lists", subject: "Valheim", kind: "settings" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("sends the name typed, and refuses a name that breaks the rule before asking", async () => {
    const { api, dialog } = await open();
    fireEvent.click(within(dialog).getByRole("button", { name: /mod-lists/ }));
    await waitFor(() => expect(api.browse).toHaveBeenLastCalledWith("/srv/shared/mod-lists"));
    const name = within(dialog).getByRole("textbox", { name: "Name" });
    fireEvent.change(name, { target: { value: "dir-1234" } });
    expect(name.getAttribute("aria-invalid")).toBe("true");
    expect(within(dialog).getByRole("button", { name: "Add /srv/shared/mod-lists" }).disabled).toBe(true);
    fireEvent.change(name, { target: { value: "srd-5.1" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Add /srv/shared/mod-lists" }));
    await waitFor(() => expect(api.addDirectory).toHaveBeenCalledWith({ path: "/srv/shared/mod-lists", name: "srd-5.1" }));
  });

  it("shows the harness's refusal of a name the sources hold", async () => {
    const api = fakeApi({ addDirectory: vi.fn(() => Promise.reject(Object.assign(new Error("x"), { status: 409, userMessage: "A source is already named srd." }))) });
    const { dialog } = await open(api);
    fireEvent.click(within(dialog).getByRole("button", { name: /mod-lists/ }));
    await waitFor(() => expect(api.browse).toHaveBeenLastCalledWith("/srv/shared/mod-lists"));
    fireEvent.change(within(dialog).getByRole("textbox", { name: "Name" }), { target: { value: "srd" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Add /srv/shared/mod-lists" }));
    expect(await within(dialog).findByText("A source is already named srd.")).toBeTruthy();
  });

  it("goes up a level, and has nothing to add at the root", async () => {
    const { api, dialog } = await open();
    expect(within(dialog).getByRole("button", { name: /^Add \/$/ }).disabled).toBe(true);
    fireEvent.click(within(dialog).getByRole("button", { name: /mod-lists/ }));
    fireEvent.click(await within(dialog).findByRole("button", { name: ".." }));
    await waitFor(() => expect(api.browse).toHaveBeenLastCalledWith("/srv/shared"));
  });

  it("shows the refusal of an overlapping directory and keeps the dialog", async () => {
    const api = fakeApi({ addDirectory: vi.fn(() => Promise.reject(Object.assign(new Error("x"), { status: 409, userMessage: "It holds /srv/shared/game-guides, which is a source." }))) });
    const { dialog } = await open(api);
    fireEvent.click(within(dialog).getByRole("button", { name: /mod-lists/ }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Add /srv/shared/mod-lists" }));
    expect(await within(dialog).findByText("It holds /srv/shared/game-guides, which is a source.")).toBeTruthy();
  });
});

describe("a source's documents", () => {
  const folderPage = (extra = {}) => ({ agent: null, know: { page: "source", source: "folder", path: "", ...extra } });

  it("groups the agent's folder by what waits, what is in it and what was removed, with Remove on every row", async () => {
    const api = fakeApi();
    render(<Pages client={fakeClient(api)} start={folderPage()} />);
    expect(await screen.findByRole("heading", { name: "KGSM assistant's folder" })).toBeTruthy();
    for (const name of ["New folder", "New document", "Upload"]) expect(screen.getByRole("button", { name })).toBeTruthy();
    expect(screen.getByRole("list", { name: "To confirm" })).toBeTruthy();
    expect(screen.getByText("2 headings")).toBeTruthy();
    expect(within(screen.getByRole("list", { name: "Folders" })).getByText("21 documents · trouble")).toBeTruthy();
    expect(within(screen.getByRole("list", { name: "Folders" })).getByText("14 documents · Valheim")).toBeTruthy();
    const docs = screen.getByRole("list", { name: "Documents" });
    expect(within(docs).getByText(/^3 passages · edited by you, /)).toBeTruthy();
    expect(within(docs).getByText("A router's page forwarding UDP 2456 to 2458")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /^Remove / })).toHaveLength(4);
    expect(within(screen.getByRole("list", { name: "Removed" })).getByText(/^Removed by you, /)).toBeTruthy();
  });

  it("removes a file and puts it back", async () => {
    const api = fakeApi();
    render(<Pages client={fakeClient(api)} start={folderPage()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Remove house-rules.md" }));
    await waitFor(() => expect(api.removeEntry).toHaveBeenCalledWith("folder", "house-rules.md"));
    fireEvent.click(await screen.findByRole("button", { name: "Put back old-beta-notes.md" }));
    await waitFor(() => expect(api.putBack).toHaveBeenCalledWith("folder", "old-beta-notes.md"));
  });

  it("opens a folder, a document and a write-up", async () => {
    render(<Pages client={fakeClient()} start={folderPage()} />);
    fireEvent.click(await screen.findByRole("button", { name: "valheim" }));
    expect(viewNow().know).toEqual({ page: "source", source: "folder", path: "valheim" });
    fireEvent.click(await screen.findByRole("button", { name: "house-rules.md" }));
    expect(viewNow().know).toEqual({ page: "document", source: "folder", path: "house-rules.md" });
  });

  it("opens a write-up from To confirm", async () => {
    render(<Pages client={fakeClient()} start={folderPage()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Factorio Wiki: Multiplayer" }));
    expect(viewNow().know).toEqual({ page: "writeUp", id: "w1" });
  });

  it("makes a folder inside the one it stands in", async () => {
    const api = fakeApi();
    render(<Pages client={fakeClient(api)} start={folderPage({ path: "valheim" })} />);
    fireEvent.click(await screen.findByRole("button", { name: "New folder" }));
    const dialog = screen.getByRole("dialog", { name: "New folder" });
    fireEvent.change(within(dialog).getByRole("textbox", { name: "Name" }), { target: { value: "ports" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Create" }));
    await waitFor(() => expect(api.newFolder).toHaveBeenCalledWith("valheim/ports"));
  });

  it("makes a Markdown document and opens it", async () => {
    const api = fakeApi();
    render(<Pages client={fakeClient(api)} start={folderPage()} />);
    fireEvent.click(await screen.findByRole("button", { name: "New document" }));
    const dialog = screen.getByRole("dialog", { name: "New document" });
    fireEvent.change(within(dialog).getByRole("textbox", { name: "Name" }), { target: { value: "ports" } });
    fireEvent.change(within(dialog).getByRole("textbox", { name: "Text" }), { target: { value: "# Ports" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Create" }));
    await waitFor(() => expect(api.newDocument).toHaveBeenCalledWith("ports.md", "# Ports"));
    await waitFor(() => expect(viewNow().know).toEqual({ page: "document", source: "folder", path: "ports.md" }));
  });

  it("refuses an upload whose name is taken, before it is sent and when the assistant finds it taken", async () => {
    const api = fakeApi({
      upload: vi.fn((blob, folder, name) => (name === "race.md"
        ? Promise.reject(Object.assign(new Error("x"), { status: 409, userMessage: "That name is taken." }))
        : Promise.resolve(row(pathIn(folder, name))))),
    });
    render(<Pages client={fakeClient(api)} start={folderPage({ path: "valheim" })} />);
    fireEvent.click(await screen.findByRole("button", { name: "Upload" }));
    const dialog = screen.getByRole("dialog", { name: "Upload to valheim" });
    const files = [new File(["a"], "world-seed.png", { type: "image/png" }), new File(["b"], "house-rules.md"), new File(["c"], "race.md")];
    fireEvent.change(within(dialog).getByLabelText("Files to upload"), { target: { files } });
    expect(within(dialog).getAllByText("Name taken")).toHaveLength(1);
    const send = within(dialog).getByRole("button", { name: "Upload 2 files" });
    fireEvent.click(send);
    await waitFor(() => expect(api.upload).toHaveBeenCalledTimes(2));
    expect(api.upload.mock.calls.map((c) => [c[1], c[2]])).toEqual([["valheim", "world-seed.png"], ["valheim", "race.md"]]);
    expect(await within(dialog).findAllByText("Name taken")).toHaveLength(2);
    expect(within(dialog).getByText("Added")).toBeTruthy();
  });

  it("offers an added directory no New or Upload, only Read again and its documents' groups", async () => {
    const api = fakeApi();
    render(<Pages client={fakeClient(api)} start={{ agent: null, know: { page: "source", source: "game-guides", path: "" } }} />);
    expect(await screen.findByRole("heading", { name: /\/srv\/shared\/game-guides/ })).toBeTruthy();
    expect(screen.getAllByText("Read only").length).toBeGreaterThan(0);
    for (const name of ["New folder", "New document", "Upload"]) expect(screen.queryByRole("button", { name })).toBeNull();
    expect(screen.getByRole("list", { name: "Couldn't be read" })).toBeTruthy();
    expect(within(screen.getByRole("list", { name: "Couldn't be read" })).getByText(/^PDF · 4\.2 MB/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again dedicated-server-manual.pdf" }));
    await waitFor(() => expect(api.readSource).toHaveBeenCalledWith("game-guides", "dedicated-server-manual.pdf"));
    fireEvent.click(screen.getByRole("button", { name: "Read again" }));
    await waitFor(() => expect(api.readSource).toHaveBeenCalledWith("game-guides", ""));
  });

  it("asks for the rest of a long list", async () => {
    const api = fakeApi();
    render(<Pages client={fakeClient(api)} start={{ agent: null, know: { page: "source", source: "game-guides", path: "" } }} />);
    fireEvent.click(await screen.findByRole("button", { name: "Show more" }));
    await waitFor(() => expect(api.entries).toHaveBeenLastCalledWith("game-guides", { path: "", offset: 2, limit: 100 }));
  });

  it("sets the labels of the whole source", async () => {
    const api = fakeApi();
    render(<Pages client={fakeClient(api)} start={folderPage()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Labels" }));
    const dialog = screen.getByRole("dialog", { name: "Labels" });
    fireEvent.change(within(dialog).getByRole("textbox", { name: "Subject" }), { target: { value: "Factorio" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(api.setLabels).toHaveBeenCalledWith("folder", { path: "", subject: "Factorio", kind: "" }));
  });
});

describe("one document", () => {
  const doc = (path, source = "game-guides", agent = null) => ({ agent, know: { page: "document", source, path } });

  it("shows the details, where each label comes from, and the passages a few at a time", async () => {
    render(<Pages client={fakeClient()} start={doc("valheim/friends-cannot-join.md")} />);
    expect(await screen.findByRole("heading", { name: "friends-cannot-join.md" })).toBeTruthy();
    expect(screen.getByText("/srv/shared/game-guides/valheim")).toBeTruthy();
    expect(screen.getByText("Valheim")).toBeTruthy();
    expect(screen.getByText("· from the folder")).toBeTruthy();
    expect(screen.getByText("· its own")).toBeTruthy();
    expect(screen.getByText("Friends cannot join › Part 1")).toBeTruthy();
    expect(screen.queryByText("Friends cannot join › Part 4")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show 2 more" }));
    expect(screen.getByText("Friends cannot join › Part 5")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    expect(screen.getByRole("button", { name: "Read again" })).toBeTruthy();
  });

  it("removes a document and goes back to its folder", async () => {
    const api = fakeApi();
    render(<Pages client={fakeClient(api)} start={doc("valheim/friends-cannot-join.md")} />);
    fireEvent.click(await screen.findByRole("button", { name: "Remove" }));
    await waitFor(() => expect(api.removeEntry).toHaveBeenCalledWith("game-guides", "valheim/friends-cannot-join.md"));
    await waitFor(() => expect(viewNow().know).toEqual({ page: "source", source: "game-guides", path: "valheim" }));
  });

  it("sets a label of the document's own", async () => {
    const api = fakeApi();
    render(<Pages client={fakeClient(api)} start={doc("valheim/friends-cannot-join.md")} />);
    fireEvent.click(await screen.findByRole("button", { name: "Labels" }));
    const dialog = screen.getByRole("dialog", { name: "Labels" });
    expect(within(dialog).getByRole("textbox", { name: "Subject" }).value).toBe("");
    expect(within(dialog).getByRole("textbox", { name: "Kind" }).value).toBe("trouble");
    fireEvent.change(within(dialog).getByRole("textbox", { name: "Kind" }), { target: { value: "settings" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(api.setLabels).toHaveBeenCalledWith("game-guides", { path: "valheim/friends-cannot-join.md", subject: "", kind: "settings" }));
  });

  it("offers Edit for a Markdown document of the agent's folder, with its credit and licence, and saves the whole text", async () => {
    const api = fakeApi();
    render(<Pages client={fakeClient(api)} start={doc("game-notes/factorio.md", "folder")} />);
    expect(await screen.findByText("KGSM assistant's folder › game-notes")).toBeTruthy();
    expect(screen.getByText("CC BY-NC-SA 3.0")).toBeTruthy();
    expect(screen.getByText("Adapted from the Factorio Wiki.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Read again" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(viewNow().know).toEqual({ page: "edit", source: "folder", path: "game-notes/factorio.md" });
    const box = await screen.findByRole("textbox", { name: "Text" });
    expect(box.value).toBe("# Factorio\n\nUDP 34197.");
    expect(screen.getByRole("button", { name: "Save" }).disabled).toBe(true);
    fireEvent.change(box, { target: { value: "# Factorio\n\nUDP 34197 and TCP 27015." } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(api.saveDocument).toHaveBeenCalledWith("game-notes/factorio.md", "# Factorio\n\nUDP 34197 and TCP 27015."));
    await waitFor(() => expect(viewNow().know.page).toBe("document"));
  });

  it("shows a picture's description and who wrote it, and takes an operator's own", async () => {
    const api = fakeApi();
    render(<Pages client={fakeClient(api)} start={doc("port-forwarding.png", "folder")} />);
    expect(await screen.findByText("A router's page forwarding UDP ports.")).toBeTruthy();
    expect(screen.getByText(/^Described by the image reader, gemma, /)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Write your own" }));
    const dialog = screen.getByRole("dialog", { name: "Your description" });
    fireEvent.change(within(dialog).getByRole("textbox", { name: /^Description/ }), { target: { value: "A forwarding rule." } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(api.setDescription).toHaveBeenCalledWith("folder", "port-forwarding.png", "A forwarding rule."));
  });

  it("discards an operator's own description", async () => {
    const api = fakeApi({ document: vi.fn(() => Promise.resolve({ ...PICTURE, descriptionBy: "operator" })) });
    render(<Pages client={fakeClient(api)} start={doc("port-forwarding.png", "folder")} />);
    expect(await screen.findByText(/^Written by an operator, /)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Discard mine" }));
    await waitFor(() => expect(api.clearDescription).toHaveBeenCalledWith("folder", "port-forwarding.png"));
  });

  it("shows a file that could not be read by its state, with Try again", async () => {
    const api = fakeApi();
    render(<Pages client={fakeClient(api)} start={doc("dedicated-server-manual.pdf")} />);
    expect(await screen.findByText("Couldn't be read")).toBeTruthy();
    expect(screen.getByText(/^4\.2 MB · PDF/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Labels" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(api.readSource).toHaveBeenCalledWith("game-guides", "dedicated-server-manual.pdf"));
  });
});

describe("all agents", () => {
  it("lists each agent with what its knowledge holds and opens one through its own routes", async () => {
    const api = fakeApi();
    const client = fakeClient(api);
    render(<Pages client={client} start={at({ page: "agents" })} />);
    expect(await screen.findByText("Its folder · 2 directories · 73 documents")).toBeTruthy();
    expect(screen.getByText("Its folder · 3 documents")).toBeTruthy();
    expect(screen.getByText("6 drafts")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cinema assistant" }));
    expect(viewNow()).toEqual({ agent: "cinema", know: { page: "sources" } });
    await waitFor(() => expect(client.knowledgeOf).toHaveBeenCalledWith("cinema"));
  });

  it("offers All agents only where the host can list them", async () => {
    const client = fakeClient(fakeApi(), { knowledgeAgents: undefined });
    render(<Pages client={client} />);
    await screen.findByRole("heading", { name: "KGSM assistant" });
    expect(screen.queryByRole("button", { name: "All agents" })).toBeNull();
  });
});

describe("a write-up", () => {
  const review = (api = fakeApi(), extra = {}) => {
    const client = fakeClient(api);
    render(<Pages client={client} start={at({ page: "writeUp", id: "w1" })} {...extra} />);
    return { api, client };
  };

  it("shows what it is made from, each draft in place and what confirming keeps", async () => {
    review();
    expect(await screen.findByRole("heading", { name: "Factorio Wiki: Multiplayer" })).toBeTruthy();
    expect(screen.getByText("2 drafts")).toBeTruthy();
    expect(screen.getByText("wiki.factorio.com/Multiplayer")).toBeTruthy();
    expect(screen.getByText("CC BY-NC-SA 3.0 · each section carries its attribution")).toBeTruthy();
    expect(screen.getByText("Installing the server by hand")).toBeTruthy();
    expect(screen.getByText("Taken out")).toBeTruthy();
    expect(screen.getAllByText("Draft")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Confirm 2 sections" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Put back" })).toBeTruthy();
    expect(screen.queryByText(/No conversation reads/)).toBeNull();
  });

  it("names the conversation it was written in only for a reader who holds it", async () => {
    review(fakeApi(), { titleOf: (id) => (id === "c9" ? "Add the Factorio wiki page" : ""), onOpenConversation: vi.fn() });
    expect(await screen.findByRole("button", { name: "Add the Factorio wiki page" })).toBeTruthy();
    cleanup();
    review();
    await screen.findByText(/^The assistant, /);
    expect(screen.queryByText(/, in /)).toBeNull();
  });

  it("confirms into the folder chosen, and opens the document it wrote", async () => {
    const { api } = review();
    const select = await screen.findByRole("combobox", { name: "Confirm into" });
    await waitFor(() => expect(within(select).getByRole("option", { name: "game-notes" })).toBeTruthy());
    expect(within(select).getAllByRole("option").map((o) => o.textContent)).toEqual(["The agent's folder", "game-notes", "valheim"]);
    fireEvent.change(select, { target: { value: "game-notes" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirm 2 sections" }));
    await waitFor(() => expect(api.confirmWriteUp).toHaveBeenCalledWith("w1", { folder: "game-notes" }));
    await waitFor(() => expect(viewNow().know).toEqual({ page: "document", source: "folder", path: "game-notes/factorio-wiki-multiplayer.md" }));
  });

  it("confirms into the agent's folder itself by default", async () => {
    const { api } = review();
    fireEvent.click(await screen.findByRole("button", { name: "Confirm 2 sections" }));
    await waitFor(() => expect(api.confirmWriteUp).toHaveBeenCalledWith("w1", { folder: "" }));
  });

  it("keeps the review and says why when confirming is refused", async () => {
    const api = fakeApi({ confirmWriteUp: vi.fn(() => Promise.reject(Object.assign(new Error("x"), { status: 409, userMessage: "A document of that name is there." }))) });
    review(api);
    fireEvent.click(await screen.findByRole("button", { name: "Confirm 2 sections" }));
    expect(await screen.findByText("A document of that name is there.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Confirm 2 sections" }).disabled).toBe(false);
  });

  it("takes a draft out and puts it back as a write that keeps it a draft", async () => {
    const { api } = review();
    await screen.findByRole("button", { name: "Put back" });
    fireEvent.click(screen.getByRole("button", { name: "Put back" }));
    await waitFor(() => expect(api.saveDraft).toHaveBeenCalledWith("kn-d3", expect.objectContaining({ out: false })));
    expect(await screen.findByRole("button", { name: "Confirm 3 sections" })).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "Take out" })[0]);
    await waitFor(() => expect(api.saveDraft).toHaveBeenCalledWith("kn-d1", expect.objectContaining({ out: true })));
  });

  it("says where a draft disagrees", async () => {
    review();
    await screen.findByRole("heading", { name: "Factorio Wiki: Multiplayer" });
    fireEvent.click(screen.getByRole("button", { name: /Factorio: a desync/ }));
    expect(await screen.findByText("Disagrees with Factorio: lag")).toBeTruthy();
  });

  it("corrects a draft in the editor and returns to the review", async () => {
    const api = fakeApi();
    const changed = vi.fn();
    render(<Pages client={fakeClient(api)} start={at({ page: "draft", id: "w1", key: "kn-d1" })} onChanged={changed} />);
    const heading = await screen.findByRole("textbox", { name: "Heading" });
    expect(screen.getByRole("button", { name: "Save" }).disabled).toBe(true);
    fireEvent.change(heading, { target: { value: "Factorio: a mismatch" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(api.saveDraft).toHaveBeenCalledWith("kn-d1", { heading: "Factorio: a mismatch", text: "Is it running? Check its status first." }));
    await waitFor(() => expect(viewNow().know).toEqual({ page: "writeUp", id: "w1" }));
    expect(changed).toHaveBeenCalled();
  });

  it("clears a subject and a kind with an empty one", async () => {
    const api = fakeApi();
    render(<Pages client={fakeClient(api)} start={at({ page: "draft", id: "w1", key: "kn-d1" })} />);
    fireEvent.change(await screen.findByRole("textbox", { name: "Subject" }), { target: { value: "" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Kind" }), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(api.saveDraft).toHaveBeenCalledWith("kn-d1", expect.objectContaining({ subject: "", kind: "" })));
  });

  it("asks before it discards, with the write-up at stake", async () => {
    const { api } = review();
    fireEvent.click(await screen.findByRole("button", { name: "Discard all" }));
    expect(api.discardWriteUp).not.toHaveBeenCalled();
    const dialog = screen.getByRole("dialog", { name: "Discard these drafts?" });
    expect(within(dialog).getByText("Factorio Wiki: Multiplayer")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Discard drafts" }));
    await waitFor(() => expect(api.discardWriteUp).toHaveBeenCalledWith("w1"));
    await waitFor(() => expect(viewNow().know).toEqual({ page: "source", source: "folder", path: "" }));
  });

  it("leads back to the folder when the write-up is gone", async () => {
    review(fakeApi({ drafts: vi.fn(() => Promise.resolve({ writeUps: [] })) }));
    await waitFor(() => expect(viewNow().know).toEqual({ page: "source", source: "folder", path: "" }));
  });
});
