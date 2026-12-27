// A site's client whose conversations go over the Agent Client Protocol: what goes on the connection, what stays with the routes,
// and what the assistant says handed on as it said it. The assistant speaks with the protocol's own library over a socket of the test's.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as acp from "@agentclientprotocol/sdk/experimental/v2";

import { createAssistantClient } from "../src/lib/assistantClient.js";

const { session } = acp.methods.agent;
const ours = (more) => ({ _meta: Object.fromEntries(Object.entries(more).map(([name, value]) => [`thekrystalship.com/${name}`, value])) });
const state = (state, turnId, turn, more) => ({ sessionUpdate: "state_update", state, ...more, ...ours({ turnId, ...(turn ? { turn } : {}) }) });
const text = (words) => ({ type: "text", text: words });
const chunk = (content) => ({ sessionUpdate: "agent_message_chunk", messageId: "t1/reply", content });
const call = (facts, more) => ({ sessionUpdate: "tool_call_update", toolCallId: "t1/a", ...more, ...ours({ call: { callId: "a", ...facts } }) });
const END = state("idle", "t1", { recordId: 7, outcome: "ok" }, { stopReason: "end_turn" });
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const SETTINGS = [
  { type: "boolean", configId: "think", name: "Thinking", currentValue: false, category: "thought_level" },
  { type: "select", configId: "model", name: "Model", currentValue: "gemma4:12b", options: [{ value: "gemma4:12b", name: "Gemma 4 12B" }], category: "model" },
  { type: "boolean", configId: "allow:shell", name: "Allow here: Run commands", description: "Run commands", currentValue: true, category: "_allow" },
];

let at;
beforeEach(() => {
  // `prompt` answers a message, `resume` tells what runs in a conversation that is opened.
  at = { asked: [], fetched: [], sockets: [], pages: null, standing: { turns: [], asks: [] }, happen: null, prompt: async (tell) => { await tell(END); return ours({ turnId: "t1" }); }, resume: async () => {}, agent: null };
  const agent = acp.agent({ name: "played" })
    .onRequest(acp.methods.agent.initialize, () => ({ protocolVersion: 2, info: { name: "played", version: "1" }, capabilities: { session: {} } }))
    .onRequest(session.resume, async ({ params, client }) => {
      at.asked.push(["resume", params]);
      await at.resume((update) => client.notify(acp.methods.client.session.update, { sessionId: params.sessionId, update }), client);
      return { configOptions: SETTINGS };
    })
    .onRequest(session.prompt, async ({ params, client }) => {
      at.asked.push(["prompt", params]);
      const answer = await at.prompt((update) => client.notify(acp.methods.client.session.update, { sessionId: params.sessionId, update }), client);
      return { messageId: params.idempotencyKey, ...answer };
    })
    .onRequest(session.options, ({ params }) => { at.asked.push(["options", params]); return { configOptions: SETTINGS }; })
    .onRequest(session.setConfigOption, ({ params }) => {
      at.asked.push(["set", params]);
      if (params.value === "other") throw new acp.RequestError(-32602, "There is no model other.");
      return { configOptions: SETTINGS };
    })
    .onRequest(session.setTitle, ({ params }) => { at.asked.push(["title", params]); return { title: params.title.slice(0, 5) }; })
    .onRequest(session.delete, ({ params }) => {
      at.asked.push(["delete", params]);
      if (params.sessionId === "kept") throw new acp.RequestError(-32603, "The assistant can't be reached.", { status: 503, code: "assistant-unavailable" });
      return {};
    })
    .onRequest(acp.methods.agent.terminal.cancel, ({ params }) => { at.asked.push(["stop", params]); return {}; })
    .onRequest("_thekrystalship.com/person/follow", (p) => p, ({ client }) => {
      at.asked.push(["follow"]);
      at.happen = (event) => client.notify("_thekrystalship.com/person", { event });
      at.early?.(at.happen);
      return at.standing;
    })
    .onRequest("_thekrystalship.com/voice/open", (p) => p, ({ params }) => { at.asked.push(["voice/open", params]); return { sessionId: "s1", ...params }; })
    .onRequest("_thekrystalship.com/voice/hear", (p) => p, ({ params }) => {
      at.asked.push(["voice/hear", params]);
      if (params.text === "late") throw new acp.RequestError(-32603, "There is no voice session open.", { status: 409, code: "voice-closed" });
      return { utteranceId: "u1", heard: "next", became: "turn", turnId: "t1" };
    })
    .onRequest("_thekrystalship.com/voice/close", (p) => p, () => { at.asked.push(["voice/close"]); return {}; })
    .onRequest("_thekrystalship.com/change/decide", (p) => p, ({ params }) => { at.asked.push(["decide", params]); return { status: "undone", result: "Restored it." }; })
    .onNotification(session.cancel, ({ params }) => { at.asked.push(["cancel", params]); });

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
    send(message) { this.out.write(JSON.parse(message)); }
    close() { this.readyState = 3; }
    lose() { this.readyState = 3; this.onclose(); }
  });
  vi.stubGlobal("fetch", vi.fn(async (url, init) => {
    const path = new URL(url).pathname;
    at.fetched.push(`${init.method ?? "GET"} ${path}`);
    if (path === "/acp") return at.refuses ?? json({ link: `l${at.sockets.length + 1}`, ticket: "x y", resumed: false, received: 0 });
    return json({ id: "c1", entries: [{ recordId: 3 }] });
  }));
});
afterEach(() => vi.unstubAllGlobals());

const client = () => createAssistantClient({ baseUrl: "https://assistant.example", session: { fresh: async () => "bearer" }, agent: "personal" });
/** Sends a message, and answers what was heard of it: what it began, and each thing said. */
const asking = async (it, request, opts = {}) => {
  const heard = { taken: [], said: [] };
  await it.turn({ conversationId: "c1", ...request }, {
    ...opts, onTaken: (taken) => heard.taken.push(taken), onMessage: (message) => { heard.said.push(message); opts.onMessage?.(message); },
  });
  return heard;
};
const updates = (said) => said.map((m) => m.params.update);
const ask = (it) => ({
  sessionId: "c1", title: "Run it", subject: { type: "tool_call", toolCall: { toolCallId: "t1/a" } },
  options: [{ optionId: "once", name: "Allow once", kind: "allow_once" }, { optionId: "reject", name: "Reject", kind: "reject_once" }],
  ...ours({ turnId: "t1", ask: { request: { requestId: "r1", callId: "a", tool: "shell", patterns: ["ls"] }, ...it } }),
});

it("sends a message and the terms it is to be taken on, and reads the history from the routes", async () => {
  const it = client();
  await asking(it, { prompt: "Hello", messageId: "m1", attachments: ["f 1"], rewindThrough: 0, speak: true, somethingElse: 1 });
  expect(at.sockets[0].address).toBe("wss://assistant.example/acp?ticket=x%20y");
  expect(at.asked).toEqual([["prompt", {
    sessionId: "c1", idempotencyKey: "m1", prompt: [text("Hello"), { type: "resource_link", name: "f 1", uri: "tks-file:f%201" }], ...ours({ message: { rewindThrough: 0, speak: true } }),
  }]]);
  await asking(it, { continue: true });
  expect(at.asked[1][1]).toMatchObject({ prompt: [text("")], ...ours({ message: { continue: true } }) });
  expect((await it.conversation("c1")).entries).toEqual([{ recordId: 3 }]);
  expect(at.fetched).toEqual(["POST /acp", "GET /conversations/c1"]);
});

it("says once what the message began, and hands on what is said as it came", async () => {
  const told = [
    state("running", "t1", { unattended: true, source: { kind: "monitor" } }), chunk(text("No")),
    { sessionUpdate: "agent_message", messageId: "t1/reply", content: [], ...ours({ hook: { title: "Check" } }) },
    call({ class: "shell" }, { name: "shell", title: "Run ls", status: "in_progress", rawInput: { command: "ls" } }), call({ progress: "half" }),
    chunk({ type: "audio", mimeType: "audio/wav", data: "AAA=" }), END,
  ];
  // The answer to the message comes first, so its sound, which is not kept, is heard too.
  at.prompt = async (tell) => { setTimeout(async () => { for (const update of told) await tell(update); }, 0); return ours({ turnId: "t1" }); };
  const { taken, said } = await asking(client(), { prompt: "Go" });
  expect(taken).toEqual([{ turnId: "t1" }]);
  expect(updates(said)).toEqual(told);
});

it("keeps what is said for those who come later, but for its sound", async () => {
  const it = client();
  at.prompt = async (tell) => { for (const update of [state("running", "t1"), chunk(text("Yes")), chunk({ type: "audio", mimeType: "audio/wav", data: "AAA=" }), END]) await tell(update); return ours({ turnId: "t1" }); };
  await asking(it, { prompt: "Go" });
  const said = [];
  await it.follow("t1", { onMessage: (m) => said.push(m) });
  expect(updates(said)).toEqual([state("running", "t1"), chunk(text("Yes")), END]);
});

it("says that a message waits, that a turn was stopped, and why one failed", async () => {
  const it = client();
  at.prompt = async () => ours({ held: true });
  expect(await asking(it, { prompt: "Later" })).toEqual({ taken: [{ turnId: null }], said: [] });
  at.prompt = async (tell) => { await tell(state("idle", "t2", { code: "cancelled" }, { stopReason: "cancelled" })); return ours({ turnId: "t2" }); };
  await expect(asking(it, { prompt: "x" })).rejects.toMatchObject({ name: "AbortError" });
  const broke = state("idle", "t3", { code: "interrupted", hook: { hook: "h" } }, { stopReason: "error", error: { code: -32603, message: "It broke." } });
  at.prompt = async (tell) => { await tell(broke); return ours({ turnId: "t3" }); };
  expect(updates((await asking(it, { prompt: "x" })).said)).toEqual([broke]);
});

it("reads a refusal as one of the routes", async () => {
  at.prompt = async () => { throw new acp.RequestError(-32602, "The conversation holds no such message to go back to.", { status: 400, code: "rewind-unknown" }); };
  await expect(asking(client(), { prompt: "x", rewindThrough: 9 })).rejects.toMatchObject({
    code: 400, envCode: "rewind-unknown", userMessage: "The conversation holds no such message to go back to." });
  at.refuses = json({ error: "Your sign-in has ended.", code: "grant-ended" }, 403);
  await expect(asking(client(), { prompt: "x" })).rejects.toMatchObject({ code: 403, envCode: "grant-ended" });
});

it("follows a turn begun elsewhere, by its name, once it is told of", async () => {
  const it = client();
  at.standing = { turns: [{ turnId: "t9", conversationId: "c1" }], asks: [] };
  await it.turns();
  const over = state("idle", "t9", { recordId: 1 }, { stopReason: "end_turn" });
  at.resume = async (tell) => { await tell(state("running", "t9")); setTimeout(() => tell(over), 0); };
  const said = [];
  await it.follow("t9", { onMessage: (m) => said.push(m) });
  expect(updates(said)).toEqual([state("running", "t9"), over]);
  expect(at.asked).toEqual([["follow"], ["resume", { sessionId: "c1", cwd: "/", ...ours({ turnId: "t9" }) }]]);
});

it("follows a turn it was not told of in the conversation it is given", async () => {
  at.resume = async (tell) => { await tell(state("idle", "t5", { recordId: 1 }, { stopReason: "end_turn" })); };
  const said = [];
  await client().follow("t5", { conversationId: "c1", onMessage: (m) => said.push(m) });
  expect(said).toHaveLength(1);
});

it("stops one turn alone", async () => {
  const it = client();
  at.standing = { turns: [{ turnId: "t9", conversationId: "c1" }], asks: [] };
  await it.turns();
  await it.stopTurn("t9");
  await vi.waitFor(() => expect(at.asked).toEqual([["follow"], ["cancel", { sessionId: "c1", ...ours({ turnId: "t9" }) }]]));
});

it("answers an ask with the person's words, and has none to answer once it was answered elsewhere", async () => {
  const it = client();
  const answers = [];
  at.prompt = async (tell, agent) => {
    (async () => {
      answers.push(await agent.request(acp.methods.client.session.requestPermission, ask({ notifyAfter: "2026-12-28T08:00:00Z" })));
      await tell(call({ reply: { requestId: "r1", reply: "reject", message: "Not there", source: "Cinema" } }));
      await tell(END);
    })();
    return ours({ turnId: "t1" });
  };
  let replied;
  const { said } = await asking(it, { prompt: "Go" }, { onMessage: (m) => { if (m.method === "session/request_permission") replied = it.reply("t1", "r1", { reply: "reject", message: "Not there" }); } });
  await replied;
  expect(answers).toEqual([{ outcome: { outcome: "selected", optionId: "reject" }, ...ours({ words: "Not there" }) }]);
  expect(said[0]).toMatchObject({ id: "r1", params: { title: "Run it" } });
  expect(said[1]).toEqual({ id: "r1", result: answers[0] });
  expect(updates(said.slice(2))).toEqual([call({ reply: { requestId: "r1", reply: "reject", message: "Not there", source: "Cinema" } }), END]);

  vi.useFakeTimers();
  try {
    const late = expect(it.reply("t1", "r1", { reply: "once" })).rejects.toMatchObject({ envCode: "permission-unknown" });
    await vi.runAllTimersAsync();
    await late;
  } finally { vi.useRealTimers(); }
});

it("says that the connection went, not that the turn did, and sends again a message that was not answered", async () => {
  const it = client();
  at.prompt = async (tell) => { await tell(state("running", "t1")); return ours({ turnId: "t1" }); };
  const error = await asking(it, { prompt: "x" }, { onMessage: () => at.sockets[0].lose() }).catch((e) => e);
  expect([error.name, error.code, error.message]).toEqual(["Error", undefined, "The connection to the assistant was lost."]);

  let first = true;
  at.asked = [];
  at.prompt = async (tell) => {
    if (first) { first = false; at.sockets.at(-1).lose(); return new Promise(() => {}); }
    await tell(END);
    return ours({ turnId: "t1" });
  };
  expect(updates((await asking(it, { prompt: "y", messageId: "m9" })).said)).toEqual([END]);
  expect(at.asked.map(([, p]) => p.idempotencyKey)).toEqual(["m9", "m9"]);
});

it("has the settings the assistant names, for a conversation and for one not begun, and says why one was not changed", async () => {
  const it = client();
  const [thinking, model] = await it.settings("");
  expect(thinking).toMatchObject({ id: "think", name: "Thinking", category: "thought_level", type: "boolean", value: false });
  expect(model).toMatchObject({ id: "model", name: "Model", category: "model", type: "select", value: "gemma4:12b", options: [{ value: "gemma4:12b", name: "Gemma 4 12B" }] });
  await it.settings("c1");
  await it.setSetting("c1", "think", true);
  await expect(it.setSetting("c1", "model", "other")).rejects.toMatchObject({ userMessage: "There is no model other." });
  expect(at.asked).toEqual([
    ["options", { cwd: "/" }], ["resume", { cwd: "/", sessionId: "c1" }],
    ["set", { sessionId: "c1", configId: "think", type: "boolean", value: true }], ["set", { sessionId: "c1", configId: "model", type: "id", value: "other" }],
  ]);
});

it("has what is allowed in a conversation as its rules, apart from its settings", async () => {
  const it = client();
  const rules = [{ permission: "shell", title: "Run commands", allowed: true }];
  expect((await it.settings("c1")).map((s) => s.id)).toEqual(["think", "model"]);
  expect(await it.conversationRules("c1")).toEqual(rules);
  at.asked = [];
  expect(await it.setConversationRule("c1", "shell", true)).toEqual(rules);
  expect(at.asked).toEqual([["set", { sessionId: "c1", configId: "allow:shell", type: "boolean", value: true }]]);
});

it("names and deletes a conversation and stops a command on the connection, and says why one was not deleted", async () => {
  const it = client();
  expect(await it.renameConversation("c1", "Date parser")).toEqual({ title: "Date " });
  await it.stopShell("c1", "x1");
  await it.deleteConversation("c1");
  expect(at.asked).toEqual([["title", { sessionId: "c1", title: "Date parser" }], ["stop", { sessionId: "c1", terminalId: "x1" }], ["delete", { sessionId: "c1" }]]);
  await expect(it.deleteConversation("kept")).rejects.toMatchObject({ status: 503, envCode: "assistant-unavailable" });
});

// ---- the person -----------------------------------------------------------------------------------

/** What a surface is told until it leaves. */
const listening = (it, signal) => {
  const told = [];
  const over = it.events({ onEvent: (event) => told.push(event), signal });
  over.catch(() => {});
  return { told, over };
};
const TURN = { turnId: "t9", conversationId: "c1", prompt: "Hello", startedAt: "2026-12-28T08:00:00Z" };
const ASK = { turnId: "t9", conversationId: "c1", request: { requestId: "r1", callId: "a", tool: "shell" } };

it("tells how things stand and then what happens, on one connection however many listen", async () => {
  at.standing = { turns: [TURN], asks: [ASK], voice: { sessionId: "s0", conversationId: "c1" } };
  const it = client();
  const one = listening(it);
  const two = listening(it);
  await vi.waitFor(() => expect(two.told).toHaveLength(2));
  expect(one.told).toEqual([{ type: "hello" }, { ...ASK, type: "permission.asked" }]);
  expect(await it.turns()).toEqual([TURN]);
  expect((await it.voice()).sessionId).toBe("s0");

  for (const event of [{ type: "permission.replied", requestId: "r1", reply: "once" }, { type: "turn.ended", turnId: "t9" }, { type: "voice.closed", sessionId: "s0", reason: "button" },
    { type: "turn.started", ...TURN, turnId: "t10" }]) await at.happen(event);
  await vi.waitFor(() => expect(two.told).toHaveLength(6));
  expect(one.told.map((e) => e.type)).toEqual(["hello", "permission.asked", "permission.replied", "turn.ended", "voice.closed", "turn.started"]);
  expect((await it.turns()).map((t) => t.turnId)).toEqual(["t10"]);
  expect(await it.voice()).toBeNull();
  expect(at.asked).toEqual([["follow"]]);
  expect(at.fetched).toEqual(["POST /acp"]);
});

it("loses nothing that happened as it was being told how things stand", async () => {
  at.standing = { turns: [TURN], asks: [] };
  at.early = (happen) => { happen({ type: "turn.ended", turnId: "t9" }); };
  expect(await client().turns()).toEqual([]);
});

it("tells who left no more, and ends for the others when the connection does", async () => {
  const it = client();
  const leaving = new AbortController();
  const left = listening(it, leaving.signal);
  const stays = listening(it);
  await vi.waitFor(() => expect(stays.told).toHaveLength(1));
  leaving.abort();
  await expect(left.over).rejects.toMatchObject({ name: "AbortError" });
  await at.happen({ type: "conversation.started", conversationId: "c2" });
  await vi.waitFor(() => expect(stays.told).toHaveLength(2));
  expect(left.told).toHaveLength(1);

  at.sockets[0].lose();
  await stays.over;
  // Asked again, it is told anew on a connection of its own.
  await vi.waitFor(async () => expect(await it.turns()).toEqual([]));
  expect(at.asked.filter(([what]) => what === "follow")).toHaveLength(2);
});

it("is refused for a person who may not, and is not told anything", async () => {
  at.refuses = json({ error: "Your sign-in has ended.", code: "grant-ended" }, 403);
  const { told, over } = listening(client());
  await expect(over).rejects.toMatchObject({ code: 403, envCode: "grant-ended" });
  expect(told).toEqual([]);
});

it("tells the settings and the rules of an open conversation as they are changed elsewhere", async () => {
  const it = client();
  const { told } = listening(it);
  let update;
  at.resume = async (tell) => { update = tell; };
  const [settings, rules] = await Promise.all([it.settings("c1"), it.conversationRules("c1")]);
  expect(at.asked.filter(([what]) => what === "resume")).toHaveLength(1);
  await update({ sessionUpdate: "config_option_update", configOptions: SETTINGS.map((o) => ({ ...o, ...(o.type === "boolean" ? { currentValue: !o.currentValue } : {}) })) });
  await vi.waitFor(() => expect(told).toHaveLength(3));
  expect(told[1]).toMatchObject({ type: "conversation.settings", conversationId: "c1", settings: [{ ...settings[0], value: true }, settings[1]] });
  expect(told[2]).toEqual({ type: "conversation.rules", conversationId: "c1", rules: [{ ...rules[0], allowed: false }] });
});

// ---- the voice session and a change ---------------------------------------------------------------

it("opens a hands-free session, sends what is said as sound or as words, and closes it", async () => {
  const it = client();
  expect(await it.openVoice({ conversationId: "c1", opener: "button", speak: true })).toMatchObject({ sessionId: "s1", speak: true });
  const pcm = new Int16Array([1, 2, 3]);
  const sound = { type: "audio", data: "AQACAAMA", mimeType: "audio/L16; rate=16000" };
  expect(await it.utterance(pcm.buffer)).toMatchObject({ became: "turn", turnId: "t1" });
  await it.utterance(pcm, { continues: "u0" });
  await it.utterance(new Int16Array(new Int16Array([9, 1, 2, 3]).buffer, 2), { muted: true });
  await it.utterance({ text: "set a timer" });
  await it.utterance({ continues: "u1" });
  expect(await it.closeVoice()).toBeNull();
  expect(at.asked.slice(1)).toEqual([
    ["voice/hear", { audio: sound }], ["voice/hear", { audio: sound, continues: "u0" }], ["voice/hear", { audio: sound, muted: true }],
    ["voice/hear", { text: "set a timer" }], ["voice/hear", { continues: "u1" }], ["voice/close"],
  ]);
  await expect(it.utterance({ text: "late" })).rejects.toMatchObject({ status: 409, envCode: "voice-closed" });
});

it("keeps a change or takes it back by its handle, once, and says what came of it", async () => {
  expect(await client().confirm({ token: "h1", decision: "undo", conversationId: "c1" })).toEqual({ status: "undone", result: "Restored it." });
  expect(at.asked).toEqual([["decide", { conversationId: "c1", handle: "h1", decision: "undo" }]]);
});
