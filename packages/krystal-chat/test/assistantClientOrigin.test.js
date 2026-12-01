import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAssistantClient } from "@thekrystalship/krystal-chat/lib/assistantClient";

// The assistant is a service at another origin than the site's. Every call goes to that origin by an
// absolute address and names the site's bearer; none sends a cookie.

const ORIGIN = "https://assistant.example";
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const sse = (frames) => new Response(
  frames.map((f) => "event: " + f.type + "\nid: " + (f.seq ?? 0) + "\ndata: " + JSON.stringify(f) + "\n\n").join(""),
  { status: 200, headers: { "Content-Type": "text/event-stream" } },
);

let fetchMock;
beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const session = () => ({ fresh: vi.fn(() => Promise.resolve("site-token")) });
const bearerOf = (call) => call[1].headers.Authorization;

// What each request of the client is, run once against a fetch that answers whatever it is asked.
const CALLS = {
  "a read": (c) => c.conversations(),
  "a write": (c) => c.writeMemory("diet", { summary: "Vegetarian" }),
  "a delete": (c) => c.deleteMemory("diet"),
  "a turn": (c) => c.turn({ prompt: "hi" }),
  "following a turn": (c) => c.follow("t1"),
  "the event stream": (c) => c.events(),
  "a confirmation": (c) => c.confirm({ token: "h" }),
  "a transcription": (c) => c.transcribe(new Uint8Array(4)),
  "a scan": (c) => c.scan(new Uint8Array(4)),
  "saying a line": (c) => c.say("hello"),
  "an attachment read": (c) => c.attachment("c1", "a1"),
  "a picture read": (c) => c.image("c1", "i1"),
  "a review read": (c) => c.reviewAttachment("p1", "c1", "a1"),
  "a product's own route": (c) => c.request("GET", "/notifications/kinds"),
  "reading the profile": (c) => c.profile(),
  "setting a profile field": (c) => c.writeProfileField("name", { value: "Ana" }),
  "clearing a profile field": (c) => c.clearProfileField("name"),
};

describe("assistant client: another origin", () => {
  for (const [name, call] of Object.entries(CALLS)) {
    it(name + " goes to the assistant's origin with the site's bearer and no cookie", async () => {
      fetchMock.mockImplementation(() => Promise.resolve(
        name === "a turn" || name === "following a turn"
          ? sse([{ type: "turn.admitted", turnId: "t1", seq: 1 }, { type: "turn.final", text: "ok", seq: 2 }])
          : name === "the event stream"
            ? sse([{ type: "log.gap", firstSeq: 1 }])
            : name === "a confirmation"
              ? sse([{ type: "result", ok: true }])
              : json(200, {})));
      const client = createAssistantClient({ baseUrl: ORIGIN + "/", session: session() });
      await call(client).catch(() => {});
      expect(fetchMock).toHaveBeenCalled();
      for (const sent of fetchMock.mock.calls) {
        expect(String(sent[0]).startsWith(ORIGIN + "/")).toBe(true);
        expect(bearerOf(sent)).toBe("Bearer site-token");
        expect(sent[1].credentials).not.toBe("include");
      }
    });
  }

  it("sends an upload to the assistant's origin with the bearer", async () => {
    const opened = [];
    const headers = {};
    class FakeXhr {
      constructor() { this.upload = {}; this.status = 200; this.responseText = JSON.stringify({ id: "a1" }); }
      open(method, url) { opened.push([method, url]); }
      setRequestHeader(k, v) { headers[k] = v; }
      send() { this.onload(); }
    }
    vi.stubGlobal("XMLHttpRequest", FakeXhr);
    const client = createAssistantClient({ baseUrl: ORIGIN, session: session() });
    await client.uploadAttachment(new Blob(["x"]), "note.txt");
    expect(opened).toEqual([["POST", ORIGIN + "/attachments?name=note.txt"]]);
    expect(headers.Authorization).toBe("Bearer site-token");
  });

  it("asks the address on every call when it is a function", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(json(200, { conversations: [] })));
    let origin = ORIGIN;
    const client = createAssistantClient({ baseUrl: () => origin, session: session() });
    await client.conversations();
    origin = "https://other.example";
    await client.conversations();
    expect(fetchMock.mock.calls.map((c) => String(c[0]))).toEqual([ORIGIN + "/conversations", "https://other.example/conversations"]);
  });

  it("opens the event stream by fetch, with the bearer a fresh session gives and no EventSource", async () => {
    vi.stubGlobal("EventSource", vi.fn(() => { throw new Error("EventSource cannot send a header"); }));
    const fresh = vi.fn().mockResolvedValueOnce("first").mockResolvedValueOnce("second");
    fetchMock.mockImplementation(() => Promise.resolve(sse([{ type: "turn.started", seq: 7, turnId: "t", conversationId: "c" }])));
    const client = createAssistantClient({ baseUrl: ORIGIN, session: { fresh } });
    const seen = [];
    await client.events({ onEvent: (e) => seen.push(e.type) });
    await client.events({ onEvent: () => {} });
    expect(seen).toEqual(["hello", "turn.started"]);
    expect(fetchMock.mock.calls.map(bearerOf)).toEqual(["Bearer first", "Bearer second"]);
    expect(String(fetchMock.mock.calls[1][0])).toBe(ORIGIN + "/events?after=7");
  });
});

describe("assistant client: the person's profile", () => {
  it("reads the fields and facts from /profile", async () => {
    const body = { fields: [{ key: "name", label: "Name", type: "text" }], facts: [{ key: "name", value: "Ana" }] };
    fetchMock.mockResolvedValue(json(200, body));
    const client = createAssistantClient({ baseUrl: ORIGIN, session: session() });
    expect(await client.profile()).toEqual(body);
    expect(fetchMock.mock.calls[0][0]).toBe(ORIGIN + "/profile");
    expect(fetchMock.mock.calls[0][1].method).toBe("GET");
  });

  it("sets one field with its value or its entries, and clears one", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { key: "name", value: "Ana" }))
      .mockResolvedValueOnce(json(200, { key: "people", entries: [{ name: "Bea" }] }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const client = createAssistantClient({ baseUrl: ORIGIN, session: session() });
    await client.writeProfileField("name", { value: "Ana" });
    await client.writeProfileField("people", { entries: [{ name: "Bea" }] });
    expect(await client.clearProfileField("name")).toBeNull();
    const [a, b, c] = fetchMock.mock.calls;
    expect([a[0], a[1].method, a[1].body]).toEqual([ORIGIN + "/profile/name", "PUT", JSON.stringify({ value: "Ana" })]);
    expect([b[0], b[1].method, b[1].body]).toEqual([ORIGIN + "/profile/people", "PUT", JSON.stringify({ entries: [{ name: "Bea" }] })]);
    expect([c[0], c[1].method]).toEqual([ORIGIN + "/profile/name", "DELETE"]);
  });

  it("reports a refused value with the assistant's own sentence", async () => {
    fetchMock.mockResolvedValue(json(400, { error: { code: "bad-request", message: "A date is yyyy-MM-dd." } }));
    const client = createAssistantClient({ baseUrl: ORIGIN, session: session() });
    await expect(client.writeProfileField("birthday", { value: "soon" })).rejects.toMatchObject({ status: 400, userMessage: "A date is yyyy-MM-dd." });
  });
});
