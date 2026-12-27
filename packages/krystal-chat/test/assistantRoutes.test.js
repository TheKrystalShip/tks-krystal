import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAssistantRoutes } from "@thekrystalship/krystal-chat/lib/assistantRoutes";
import { FRONT_AGENT } from "./frontAgent.js";

/** A session in the auth client's shape: a held bearer, and a renewed one when forced. */
const held = (token = "held") => ({
  fresh: vi.fn((options) => Promise.resolve(options && options.force ? "renewed" : token)),
});
/** A session nobody is signed in to. */
const signedOutSession = () => ({ fresh: vi.fn(() => Promise.reject(Object.assign(new Error("none"), { code: "none" }))) });

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** An SSE response whose body holds `frames`, each `{ type, seq, ... }`. */
function sse(frames) {
  const enc = new TextEncoder();
  const text = frames.map((f) => "event: " + f.type + (f.seq != null ? "\nid: " + f.seq : "") + "\ndata: " + JSON.stringify(f) + "\n\n").join("");
  return new Response(enc.encode(text), { status: 200, headers: { "Content-Type": "text/event-stream" } });
}

const bearerOf = (call) => call[1].headers.Authorization;

let fetchMock;
beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("assistant routes: the person's clock", () => {
  it("names the browser's time zone on every call", async () => {
    const client = createAssistantRoutes({ baseUrl: "/a", session: held() });
    fetchMock.mockResolvedValue(json(200, { conversations: [] }));
    await client.conversations();
    expect(fetchMock.mock.calls[0][1].headers["X-Time-Zone"]).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
  });

  it("sends no zone where the browser names none", async () => {
    vi.spyOn(Intl, "DateTimeFormat").mockImplementation(() => ({ resolvedOptions: () => ({}) }));
    const client = createAssistantRoutes({ baseUrl: "/a", session: held() });
    fetchMock.mockResolvedValue(json(200, { conversations: [] }));
    await client.conversations();
    expect(fetchMock.mock.calls[0][1].headers).not.toHaveProperty("X-Time-Zone");
    vi.restoreAllMocks();
  });
});

describe("assistant routes: what always asks", () => {
  it("puts whether a kind of command still asks", async () => {
    const client = createAssistantRoutes({ baseUrl: "/a", session: held() });
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    await client.setAlwaysAsk("push", false);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/permissions\/always\/push$/);
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body)).toEqual({ asks: false });
  });
});

describe("assistant routes: a call that may be sent twice", () => {
  it("renews once on a 401, forced, and sends again with the new bearer", async () => {
    const session = held();
    const client = createAssistantRoutes({ baseUrl: "/a", session });
    fetchMock
      .mockResolvedValueOnce(json(401, { error: "expired", code: "unauthorized" }))
      .mockResolvedValueOnce(json(200, { conversations: [{ id: "c1" }] }));
    expect(await client.conversations()).toEqual([{ id: "c1" }]);
    expect(session.fresh.mock.calls).toEqual([[undefined], [{ force: true }]]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(bearerOf(fetchMock.mock.calls[0])).toBe("Bearer held");
    expect(bearerOf(fetchMock.mock.calls[1])).toBe("Bearer renewed");
  });

  it("does not renew a second time when the renewed bearer is refused as well", async () => {
    const session = held();
    const client = createAssistantRoutes({ baseUrl: "/a", session });
    fetchMock.mockResolvedValue(json(401, { error: "no", code: "unauthorized" }));
    await expect(client.conversations()).rejects.toMatchObject({ status: 401, envCode: "unauthorized" });
    expect(session.fresh.mock.calls.filter(([o]) => o && o.force)).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("reports a 401 of its own, without a request, when the session answers no bearer", async () => {
    const client = createAssistantRoutes({ baseUrl: "/a", session: signedOutSession() });
    await expect(client.conversations()).rejects.toMatchObject({ status: 401, userMessage: "Sign in to talk to the assistant." });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports a 401 as one when the session cannot renew the refused bearer", async () => {
    const session = { fresh: vi.fn((o) => (o && o.force ? Promise.reject(new Error("ended")) : Promise.resolve("held"))) };
    const client = createAssistantRoutes({ baseUrl: "/a", session });
    fetchMock.mockResolvedValue(json(401, { error: "Sign in.", code: "unauthorized" }));
    await expect(client.conversations()).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reports an unreachable assistant with code ECONNREFUSED", async () => {
    const client = createAssistantRoutes({ baseUrl: "/a", session: held() });
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));
    await expect(client.conversations()).rejects.toMatchObject({ code: "ECONNREFUSED", userMessage: "Can't reach the assistant." });
  });

  it("hands a wrapped list over as an array, and an empty one when the body has none", async () => {
    const client = createAssistantRoutes({ baseUrl: () => "/a/", session: held() });
    fetchMock.mockResolvedValueOnce(json(200, {})).mockResolvedValueOnce(json(200, { commands: [{ name: "help" }] }));
    expect(await client.conversations()).toEqual([]);
    expect(await client.commands()).toEqual([{ name: "help" }]);
    expect(fetchMock.mock.calls[0][0]).toBe("/a/conversations");
  });
});

describe("assistant routes: a call that must not be sent twice", () => {
  const once = {
    "runCommand": (c) => c.runCommand("think", { argument: "on" }),
    "confirm": (c) => c.confirm({ token: "h".repeat(32) }),
  };

  for (const [name, run] of Object.entries(once)) {
    it(name + " is sent once and a 401 is reported, never renewed and resent", async () => {
      const session = held();
      const client = createAssistantRoutes({ baseUrl: "/a", session });
      fetchMock.mockResolvedValue(json(401, { error: "no", code: "unauthorized" }));
      await expect(run(client)).rejects.toMatchObject({ status: 401 });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(session.fresh).toHaveBeenCalledTimes(1);
      expect(session.fresh).toHaveBeenCalledWith(undefined);
    });
  }
});

describe("assistant routes: its health", () => {
  it("asks GET /health with no credential and hands the answer over", async () => {
    const session = held();
    const client = createAssistantRoutes({ baseUrl: "/a", session });
    fetchMock.mockResolvedValue(json(200, { status: "ok", registered: true, profile: "abc" }));
    expect(await client.health()).toEqual({ status: "ok", registered: true, profile: "abc" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/a/health");
    expect(init.headers).not.toHaveProperty("Authorization");
    expect(session.fresh).not.toHaveBeenCalled();
  });

  it("is signed-out safe: it is asked of a session with no bearer", async () => {
    const client = createAssistantRoutes({ baseUrl: "/a", session: signedOutSession() });
    fetchMock.mockResolvedValue(json(200, { status: "ok", registered: false, profile: null }));
    expect(await client.health()).toMatchObject({ registered: false });
  });

  it("rejects when the assistant is unreachable or answers an error", async () => {
    const client = createAssistantRoutes({ baseUrl: "/a", session: held() });
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed")).mockResolvedValueOnce(json(502, { error: "bad gateway" }));
    await expect(client.health()).rejects.toMatchObject({ code: "ECONNREFUSED" });
    await expect(client.health()).rejects.toMatchObject({ status: 502 });
  });
});

describe("assistant routes: its agent's info", () => {
  it("is the front's GET /agent, the agent the site token reaches, with memory false when the agent keeps none", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(new Response(FRONT_AGENT, { status: 200, headers: { "Content-Type": "application/json" } })));
    const info = await createAssistantRoutes({ baseUrl: "/a", session: held() }).agentInfo();
    expect(info).toEqual({ id: "galley", name: "Galley", profileHash: "g1", memory: false });
    expect(fetchMock.mock.calls[0][0]).toBe("/a/agent");
    expect(bearerOf(fetchMock.mock.calls[0])).toBe("Bearer held");
  });

  it("rejects while the assistant serves no such agent", async () => {
    fetchMock.mockResolvedValue(json(503, { error: "The assistant is unavailable.", code: "assistant-unavailable" }));
    await expect(createAssistantRoutes({ baseUrl: "/a", session: held() }).agentInfo()).rejects.toMatchObject({ status: 503 });
  });
});

describe("assistant routes: confirm", () => {
  it("posts the handle as a decision and returns the terminal result, passing progress along", async () => {
    const client = createAssistantRoutes({ baseUrl: "/a", session: held() });
    fetchMock.mockResolvedValue(sse([
      { type: "progress", label: "Working" },
      { type: "result", status: "confirmed", success: true, text: "Done." },
    ]));
    const progress = [];
    const result = await client.confirm({ token: "ab".repeat(16), decision: "undo", conversationId: "c1" }, { onProgress: (p) => progress.push(p.label) });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ handle: "ab".repeat(16), decision: "undo", conversationId: "c1" });
    expect(progress).toEqual(["Working"]);
    expect(result).toMatchObject({ status: "confirmed", success: true });
  });

  it("fails with the stream's own message, and when the stream ends with no result", async () => {
    const client = createAssistantRoutes({ baseUrl: "/a", session: held() });
    fetchMock.mockResolvedValueOnce(sse([{ type: "error", message: "Refused." }]));
    await expect(client.confirm({ token: "x" })).rejects.toMatchObject({ userMessage: "Refused." });
    fetchMock.mockResolvedValueOnce(sse([]));
    await expect(client.confirm({ token: "x" })).rejects.toMatchObject({ userMessage: expect.stringContaining("without a result") });
  });

  it("surfaces a handle's refusal codes", async () => {
    const client = createAssistantRoutes({ baseUrl: "/a", session: held() });
    fetchMock.mockResolvedValue(json(410, { error: "That lapsed.", code: "confirmation-expired" }));
    await expect(client.confirm({ token: "x" })).rejects.toMatchObject({ status: 410, envCode: "confirmation-expired" });
  });
});

describe("assistant routes: speech", () => {
  it("says a line and answers the audio, or refuses with the assistant's words", async () => {
    const client = createAssistantRoutes({ baseUrl: "/a", session: held() });
    fetchMock.mockResolvedValueOnce(new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { "Content-Type": "audio/wav" } }));
    const blob = await client.say("Your potatoes are done.");
    expect(blob.size).toBe(3);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ text: "Your potatoes are done.", format: "wav" });
    fetchMock.mockResolvedValueOnce(new Response(new Uint8Array([1]), { status: 200, headers: { "Content-Type": "audio/wav" } }));
    await client.say("It is **done**.", { markdown: true });
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ text: "It is **done**.", format: "wav", markdown: true });
    fetchMock.mockResolvedValueOnce(json(503, { error: "Nothing can speak.", code: "speech-unavailable" }));
    await expect(client.say("Hello")).rejects.toMatchObject({ status: 503, envCode: "speech-unavailable" });
  });
});
