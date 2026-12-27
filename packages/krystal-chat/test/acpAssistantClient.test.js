// A site's client whose conversations go over the Agent Client Protocol: which side answers what, and what the chat hears
// once although both tell of it. The agent speaks with the protocol's own library over a socket of the test's.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as acp from "@agentclientprotocol/sdk/experimental/v2";

import { createAcpAssistantClient } from "../src/lib/acpAssistantClient.js";

const { session } = acp.methods.agent;
const ours = (more) => Object.fromEntries(Object.entries(more).map(([name, value]) => [`thekrystalship.com/${name}`, value]));
const idle = { sessionUpdate: "state_update", state: "idle", stopReason: "end_turn" };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

let at;
beforeEach(() => {
  at = { asked: [], fetched: [], sockets: [], listed: [{ sessionId: "c1", cwd: "/", title: "One", updatedAt: "2026-12-01T12:00:00Z" }], pages: null, answer: async () => {} };
  const tell = (client, update) => client.notify(acp.methods.client.session.update, { sessionId: "c1", update });
  const agent = acp.agent({ name: "played" })
    .onRequest(acp.methods.agent.initialize, ({ params }) => {
      at.asked.push(["initialize", params._meta]);
      return { protocolVersion: 2, info: { name: "played", version: "1" }, capabilities: { session: {} } };
    })
    .onRequest(session.list, () => ({ sessions: at.listed }))
    .onRequest(session.new, ({ params }) => { at.asked.push(["new", params._meta]); return { sessionId: params._meta["thekrystalship.com/sessionId"], configOptions: [] }; })
    .onRequest(session.resume, async ({ client }) => {
      await tell(client, { sessionUpdate: "user_message", messageId: "m0", content: [{ type: "text", text: "Before" }, { type: "resource_link", name: "a.png", mimeType: "image/png", uri: "tks-file:f1" }] });
      await tell(client, { sessionUpdate: "agent_message", messageId: "m0/1", content: [{ type: "text", text: "Then" }] });
      await tell(client, { sessionUpdate: "user_message", messageId: "m0s", content: [{ type: "text", text: "Also" }], _meta: ours({ steers: "m0" }) });
      await tell(client, { sessionUpdate: "replay_complete" });
      return { configOptions: [{ type: "boolean", configId: "think", name: "Think", category: "thought_level", currentValue: true }] };
    })
    .onRequest(session.prompt, async ({ params, client }) => {
      at.asked.push(["prompt", params.prompt]);
      const told = (update) => client.notify(acp.methods.client.session.update, { sessionId: params.sessionId, update });
      await told({ sessionUpdate: "user_message", messageId: "m1", content: params.prompt, _meta: ours({ turnId: "t1" }) });
      at.answer(told, client);
      return { messageId: "m1" };
    });

  vi.stubGlobal("WebSocket", class {
    constructor(address) {
      this.address = address;
      this.readyState = 0;
      at.sockets.push(this);
      const [there, back] = [new TransformStream(), new TransformStream()];
      this.out = there.writable.getWriter();
      agent.connect({ readable: there.readable, writable: back.writable });
      const reader = back.readable.getReader();
      queueMicrotask(async () => {
        this.readyState = 1;
        this.onopen();
        for (;;) { const { done, value } = await reader.read(); if (done) return; this.onmessage?.({ data: JSON.stringify(value) }); }
      });
    }
    send(text) { this.out.write(JSON.parse(text)); }
    close() { this.readyState = 3; }
    lose() { this.readyState = 3; this.onclose(); }
  });
  vi.stubGlobal("fetch", vi.fn(async (url, init) => {
    const path = new URL(url).pathname;
    at.fetched.push([init.method ?? "GET", path, init.body && JSON.parse(init.body)]);
    if (path === "/acp") return json({ link: `l${at.sockets.length + 1}`, ticket: "x y", resumed: false, received: 0 });
    if (path === "/events") return new Response(new ReadableStream({ start: (c) => { at.pages = (event) => c.enqueue(new TextEncoder().encode(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`)); } }), { headers: { "Content-Type": "text/event-stream" } });
    if (path === "/turn") return new Response(`event: turn.final\ndata: {"type":"turn.final","seq":1}\n\n`, { headers: { "Content-Type": "text/event-stream" } });
    if (path === "/turns") return json({ turns: [{ turnId: "t9", conversationId: "c1", state: "running" }] });
    return json({});
  }));
});
afterEach(() => vi.unstubAllGlobals());

const client = () => createAcpAssistantClient({ baseUrl: "https://assistant.example", session: { fresh: async () => "bearer" }, agent: "personal" });
const paths = () => at.fetched.map(([method, path]) => `${method} ${path}`);

it("begins a conversation by the chat's own name for it, and the turn has the harness's", async () => {
  at.listed = [];
  at.answer = async (told) => {
    await told({ sessionUpdate: "agent_message_chunk", messageId: "m1/1", content: { type: "text", text: "Hi" } });
    await told(idle);
  };
  const frames = [];
  await client().turn({ conversationId: "mine", prompt: "Hello" }, { onEvent: (f) => frames.push(f) });
  expect(at.sockets[0].address).toBe("wss://assistant.example/acp?ticket=x%20y");
  expect(at.asked).toEqual([
    ["initialize", ours({ files: true })], ["new", ours({ sessionId: "mine" })], ["prompt", [{ type: "text", text: "Hello" }]]]);
  expect(frames.map((f) => [f.type, f.turnId ?? f.text])).toEqual([["turn.admitted", "t1"], ["text.delta", "Hi"], ["turn.final", undefined]]);
  expect(paths()).not.toContain("POST /turn");
});

it("reads a conversation with its files where the pages keep them, and a steer within the answer it reached", async () => {
  const { entries, think } = await client().conversation("c1");
  expect(think).toBe(true);
  expect(entries).toHaveLength(1);
  expect(entries[0].turn).toMatchObject({
    prompt: "Before", final: "Then", attachments: [{ id: "f1", kind: "image", name: "a.png", mimeType: "image/png" }], steers: [{ text: "Also", messageId: "m0s", replyAt: 4 }] });
});

it("leaves to the assistant's own turn what the protocol has no word for", async () => {
  const it = client();
  for (const more of [{ rewindThrough: 0 }, { continue: true }, { speak: true }, { answers: [] }]) await it.turn({ conversationId: "c1", prompt: "x", ...more });
  expect(paths().filter((p) => p === "POST /turn")).toHaveLength(4);
  expect(at.asked).toEqual([]);
});

it("tells the chat once of what both sides tell", async () => {
  const it = client();
  const heard = [];
  const stop = new AbortController();
  const over = it.events({ signal: stop.signal, onEvent: (e) => heard.push([e.type, e.turnId ?? e.conversationId]) });
  await vi.waitFor(() => expect(at.pages).not.toBeNull());
  at.pages({ type: "turn.started", turnId: "t8", conversationId: "c2" });
  await vi.waitFor(() => expect(heard).toContainEqual(["turn.started", "t8"]));
  await it.conversation("c1");
  const looked = new AbortController();
  await it.turn({ conversationId: "c1", prompt: "Hello" }, { onEvent: () => looked.abort(), signal: looked.signal }).catch(() => {});
  at.pages({ type: "turn.started", turnId: "t1", conversationId: "c1" });
  at.pages({ type: "conversation.switches", conversationId: "c1" });
  await vi.waitFor(() => expect(heard).toContainEqual(["conversation.switches", "c1"]));
  expect(heard).toEqual([["hello", undefined], ["turn.started", "t8"], ["turn.started", "t1"], ["conversation.switches", "c1"]]);
  stop.abort();
  await over;
});

it("says that the connection went, not that the turn did, when the assistant no longer holds it", async () => {
  const asked = client().turn({ conversationId: "c1", prompt: "Hello" }, { onEvent: () => at.sockets[0].lose() });
  const error = await asked.catch((e) => e);
  expect([error.name, error.code, error.message]).toEqual(["Error", undefined, "The connection to the assistant was lost."]);
});

it("answers an ask over the connection by the harness's name for it, though both sides tell of it", async () => {
  const it = client();
  const heard = [];
  const stop = new AbortController();
  const over = it.events({ signal: stop.signal, onEvent: (e) => heard.push(e) });
  await vi.waitFor(() => expect(at.pages).not.toBeNull());
  let chosen;
  at.answer = async (told, client) => {
    chosen = await client.request(acp.methods.client.session.requestPermission, {
      sessionId: "c1", title: "Watch it", subject: { type: "tool_call", toolCall: { toolCallId: "a", title: "Watch", status: "pending" } },
      options: [{ optionId: "once", name: "Allow", kind: "allow_once" }, { optionId: "reject", name: "Reject", kind: "reject_once" }], _meta: ours({ requestId: "r1" }),
    });
    await told(idle);
  };
  const done = it.turn({ conversationId: "c1", prompt: "Watch" });
  await vi.waitFor(() => expect(heard.some((e) => e.type === "permission.asked")).toBe(true));
  at.pages({ type: "permission.asked", conversationId: "c1", turnId: "t1", request: { requestId: "r1" } });
  await it.reply("t1", "r1", { reply: "once" });
  await done;
  expect(chosen.outcome).toEqual({ outcome: "selected", optionId: "once" });
  expect(heard.filter((e) => e.type === "permission.asked").map((e) => [e.turnId, e.request.requestId])).toEqual([["t1", "r1"]]);
  expect(paths().some((p) => p.includes("permissions"))).toBe(false);
  stop.abort();
  await over;
});

it("follows a turn on the assistant's own stream while this page talks with it, since its sound is there", async () => {
  const it = client();
  await it.conversation("c1");
  await it.turns();
  await it.openVoice({ conversationId: "c1", opener: "button" });
  await it.follow("t9", { signal: AbortSignal.abort() }).catch(() => {});
  expect(paths()).toContain("GET /turns/t9/events");
});
