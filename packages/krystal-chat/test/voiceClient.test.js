import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAssistantClient } from "@thekrystalship/krystal-chat/lib/assistantClient";

const held = () => ({ fresh: vi.fn((options) => Promise.resolve(options && options.force ? "renewed" : "held")) });
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

let fetchMock;
beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const session = { sessionId: "s1", conversationId: "c1", opener: "button", openedAt: "2026-12-15T10:00:00Z", speak: true, speechFormat: "wav", commands: [] };

describe("assistant client: the voice session's routes", () => {
  it("opens the session with PUT /voice and reads it with GET /voice", async () => {
    const client = createAssistantClient({ baseUrl: "/a", session: held() });
    fetchMock.mockResolvedValueOnce(json(200, session));
    await expect(client.openVoice({ conversationId: "c1", opener: "button", speak: true })).resolves.toEqual(session);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/a/voice");
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body)).toEqual({ conversationId: "c1", opener: "button", speak: true });

    fetchMock.mockResolvedValueOnce(json(200, session));
    await expect(client.voice()).resolves.toEqual(session);
    expect(fetchMock.mock.calls[1][1].method).toBe("GET");
  });

  it("reads a session that is not open as null", async () => {
    const client = createAssistantClient({ baseUrl: "/a", session: held() });
    fetchMock.mockResolvedValueOnce(json(404, { error: "No voice session is open.", code: "voice-closed" }));
    await expect(client.voice()).resolves.toBeNull();
  });

  it("closes with DELETE and keeps alive with POST /voice/alive, both answered 204", async () => {
    const client = createAssistantClient({ baseUrl: "/a", session: held() });
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await expect(client.closeVoice()).resolves.toBeNull();
    expect(fetchMock.mock.calls[0][1].method).toBe("DELETE");
    expect(fetchMock.mock.calls[0][0]).toBe("/a/voice");
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await expect(client.voiceAlive()).resolves.toBeNull();
    expect(fetchMock.mock.calls[1][0]).toBe("/a/voice/alive");
    expect(fetchMock.mock.calls[1][1].method).toBe("POST");
  });

  it("sends a recording as audio/L16 at 16 kHz and answers what it became", async () => {
    const client = createAssistantClient({ baseUrl: "/a", session: held() });
    const outcome = { utteranceId: "u1", heard: "next", became: "command", command: { name: "next", args: {} } };
    fetchMock.mockResolvedValueOnce(json(200, outcome));
    const pcm = new Int16Array([1, 2, 3]).buffer;
    await expect(client.utterance(pcm)).resolves.toEqual(outcome);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/a/voice/utterances");
    expect(init.method).toBe("POST");
    expect(init.headers["Content-Type"]).toBe("audio/L16; rate=16000");
    expect(init.body).toBe(pcm);
  });

  it("marks a recording heard while the session is muted by voice", async () => {
    const client = createAssistantClient({ baseUrl: "/a", session: held() });
    fetchMock.mockResolvedValueOnce(json(200, { utteranceId: "u3", heard: "", became: "muted" }));
    await client.utterance(new Int16Array([1, 2]).buffer, { muted: true });
    expect(fetchMock.mock.calls[0][1].headers["X-Voice-Muted"]).toBe("1");
    fetchMock.mockResolvedValueOnce(json(200, { utteranceId: "u4", heard: "so", became: "turn" }));
    await client.utterance(new Int16Array([1, 2]).buffer);
    expect(fetchMock.mock.calls[1][1].headers).not.toHaveProperty("X-Voice-Muted");
  });

  it("names the utterance a recording carries on, and sends a settle as JSON with no text", async () => {
    const client = createAssistantClient({ baseUrl: "/a", session: held() });
    fetchMock.mockResolvedValueOnce(json(200, { utteranceId: "u3", heard: "so", became: "pending" }));
    await client.utterance(new Int16Array([1, 2]).buffer, { continues: "u2" });
    expect(fetchMock.mock.calls[0][1].headers["X-Voice-Continues"]).toBe("u2");
    fetchMock.mockResolvedValueOnce(json(200, { utteranceId: "u4", heard: "so", became: "pending" }));
    await client.utterance(new Int16Array([1, 2]).buffer);
    expect(fetchMock.mock.calls[1][1].headers).not.toHaveProperty("X-Voice-Continues");
    fetchMock.mockResolvedValueOnce(json(200, { utteranceId: "u5", heard: "so", became: "settled", turnId: "t1" }));
    await client.utterance({ continues: "u3" });
    const init = fetchMock.mock.calls[2][1];
    expect(init.headers["Content-Type"]).toBe("application/json");
    expect(JSON.parse(init.body)).toEqual({ continues: "u3" });
  });

  it("sends text already read as JSON", async () => {
    const client = createAssistantClient({ baseUrl: "/a", session: held() });
    fetchMock.mockResolvedValueOnce(json(200, { utteranceId: "u2", heard: "set a timer", became: "turn", turnId: "t1" }));
    await client.utterance({ text: "set a timer" });
    const init = fetchMock.mock.calls[0][1];
    expect(init.headers["Content-Type"]).toBe("application/json");
    expect(JSON.parse(init.body)).toEqual({ text: "set a timer" });
  });

  it("acts on the refusal's code: voice-closed says the session is gone, and nothing else does", async () => {
    const client = createAssistantClient({ baseUrl: "/a", session: held() });
    fetchMock.mockResolvedValueOnce(json(409, { error: "No voice session is open.", code: "voice-closed" }));
    await expect(client.utterance(new Int16Array(4).buffer)).rejects.toMatchObject({ status: 409, envCode: "voice-closed" });
    fetchMock.mockResolvedValueOnce(json(409, { error: { code: "voice-closed", message: "No session." } }));
    await expect(client.voiceAlive()).rejects.toMatchObject({ envCode: "voice-closed" });
    fetchMock.mockResolvedValueOnce(json(409, { error: "The conversation's queue is full.", code: "queue-full" }));
    const full = await client.utterance(new Int16Array(4).buffer).catch((x) => x);
    expect(full.status).toBe(409);
    expect(full.envCode).toBe("queue-full");
    fetchMock.mockResolvedValueOnce(json(409, { error: "voice-closed" }));
    expect((await client.voiceAlive().catch((x) => x)).envCode).not.toBe("voice-closed");
  });

  it("leaves speech-unavailable a refusal of its own", async () => {
    const client = createAssistantClient({ baseUrl: "/a", session: held() });
    fetchMock.mockResolvedValueOnce(json(503, { error: "Speech is not available.", code: "speech-unavailable" }));
    const e = await client.utterance(new Int16Array(4).buffer).catch((x) => x);
    expect(e.status).toBe(503);
    expect(e.envCode).toBe("speech-unavailable");
  });

  it("renews a refused bearer and sends the utterance again", async () => {
    const session401 = held();
    const client = createAssistantClient({ baseUrl: "/a", session: session401 });
    fetchMock
      .mockResolvedValueOnce(json(401, { error: "expired" }))
      .mockResolvedValueOnce(json(200, { utteranceId: "u3", heard: "", became: "empty" }));
    await client.utterance(new Int16Array(4).buffer);
    expect(fetchMock.mock.calls[1][1].headers.Authorization).toBe("Bearer renewed");
  });
});
