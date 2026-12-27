// What an agent asks for and what goes on beside its answers, as the chat draws it.
import { Buffer } from "node:buffer";
import assert from "node:assert/strict";
import { test } from "vitest";

import * as acp from "@agentclientprotocol/sdk/experimental/v2";

import { scaffoldConversation } from "../src/chat/conversation.js";
import { createAcpClient } from "../src/lib/acpClient.js";
import { fieldsOf } from "../src/lib/acpForm.js";
import { Session, settingsOf } from "../src/lib/acpSession.js";

const text = (words) => ({ type: "text", text: words });
const asked = (messageId, words) => ({ sessionUpdate: "user_message", messageId, content: [text(words)] });
const wrote = (messageId, ...content) => ({ sessionUpdate: "agent_message", messageId, content });
const call = (toolCallId, more) => ({ sessionUpdate: "tool_call_update", toolCallId, ...more });
const idle = (background, stopReason = "end_turn") => ({ sessionUpdate: "state_update", state: "idle", stopReason, ...(background ? { background } : {}) });
const running = { sessionUpdate: "state_update", state: "running" };
const base64 = (words) => Buffer.from(words).toString("base64");
const never = new AbortController().signal;

function session(replaying) {
  const events = [];
  const made = new Session("c1", (event) => events.push(event), replaying);
  return { made, events, say: (...updates) => updates.forEach((u) => made.update(u)), last: (type) => events.findLast((e) => e.type === type) };
}

/** The conversation as the chat draws it. */
const drawn = (made) => scaffoldConversation({ entries: made.entries() });
const answerOf = (made) => drawn(made).find((m) => m.role === "assistant");

// ---- forms ----

const SCHEMA = {
  type: "object", required: ["name", "region"],
  properties: {
    name: { type: "string", title: "Name", default: "staging", minLength: 2 },
    port: { type: "integer", minimum: 1024 },
    region: { type: "string", oneOf: [{ const: "fra", title: "Frankfurt", description: "Closest" }, { const: "par", title: "Paris" }] },
    day: { type: "string", format: "date" },
    parts: { type: "array", items: { type: "string", enum: ["web", "api"] }, minItems: 1 },
    data: { type: "boolean" },
  },
};

test("a form's schema is fields in its own order, and one of a kind nobody knows is left out unless it is needed", () => {
  assert.deepEqual(fieldsOf(SCHEMA).map((f) => [f.name, f.kind, !!f.optional]), [
    ["name", "text", false], ["port", "number", true], ["region", "one", false], ["day", "day", true], ["parts", "several", true], ["data", "yesno", true],
  ]);
  const [name, port, region] = fieldsOf(SCHEMA);
  assert.deepEqual([name.value, name.min, port.whole, port.label], ["staging", 2, true, "port"]);
  assert.deepEqual(region.options[0], { value: "fra", label: "Frankfurt", description: "Closest" });
  const odd = { properties: { shape: { type: "object" } } };
  assert.deepEqual(fieldsOf(odd), []);
  assert.equal(fieldsOf({ ...odd, required: ["shape"] }), null);
});

test("a form waits in its turn until it is answered, and history says how", async () => {
  const { made, say, last } = session();
  say(asked("m1", "deploy"), running);
  const answered = made.form({ mode: "form", message: "Set it up", requestedSchema: SCHEMA }, never);
  const { request } = last("form.asked");
  assert.equal(request.message, "Set it up");
  made.answerForm(request.requestId, { action: "accept", content: { name: "blue" } });
  assert.deepEqual(await answered, { action: "accept", content: { name: "blue" } });
  assert.throws(() => made.answerForm(request.requestId, { action: "decline" }), /no longer asked/);
  say(idle());
  assert.deepEqual(drawn(made).filter((m) => m.role === "form").map((f) => [f.state, f.given]), [["accept", { name: "blue" }]]);
});

test("a page is accepted as it is opened, and done when the agent says so", async () => {
  const { made, say, last } = session();
  say(asked("m1", "connect"), running);
  const answered = made.form({ mode: "url", message: "Connect", elicitationId: "e1", url: "https://example.com/a" }, never);
  assert.deepEqual(last("form.asked").request, { requestId: "e1", message: "Connect", url: "https://example.com/a" });
  made.answerForm("e1", { action: "accept" });
  assert.deepEqual(await answered, { action: "accept" });
  assert.equal(last("form.replied").action, "opened");
  made.formDone("e1");
  assert.equal(last("form.replied").action, "done");
});

test("a form that is withdrawn, or that its turn leaves behind, has ended", async () => {
  const { made, say } = session();
  say(asked("m1", "go"), running);
  const withdrawn = new AbortController();
  const answered = made.form({ mode: "form", message: "One", requestedSchema: SCHEMA }, withdrawn.signal);
  withdrawn.abort();
  assert.deepEqual(await answered, { action: "cancel" });
  made.form({ mode: "url", message: "Two", elicitationId: "e1", url: "https://example.com" }, never);
  say(idle());
  assert.deepEqual(drawn(made).filter((m) => m.role === "form").map((f) => f.state), ["ended", "ended"]);
});

// ---- commands ----

const terminal = (more) => ({ sessionUpdate: "terminal_update", terminalId: "x", ...more });
const runs = (toolCallId = "t1") => call(toolCallId, { kind: "execute", title: "npm test", status: "in_progress", content: [{ type: "terminal", terminalId: "x" }] });

test("a command is its call's, prints from where it was read, and ends as it ended", () => {
  const { made, say, last } = session();
  say(asked("m1", "test"), running, terminal({ command: "npm test", capabilities: { cancel: {} } }), runs());
  const [command] = last("shell.updated").commands;
  assert.deepEqual([command.command, command.callId, command.endedAt, command.stoppable], ["npm test", "t1", undefined, undefined]);
  say({ sessionUpdate: "terminal_output_chunk", terminalId: "x", data: base64("one\n") });
  assert.deepEqual(made.commands.output("x", 0), { text: "one\n", next: 4, running: true });
  say({ sessionUpdate: "terminal_output_chunk", terminalId: "x", data: base64("two\n") }, terminal({ exitStatus: { exitCode: 0 } }));
  assert.deepEqual(made.commands.output("x", 4), { text: "two\n", next: 8, running: false });
  // Its row says how it ended.
  assert.deepEqual(last("shell.updated").commands.map((c) => [c.end, c.exitCode, c.background]), [["exited", 0, undefined]]);
});

test("a command in the background is listed until its end is told, and how it ended after", () => {
  const { say, last } = session();
  say(asked("m1", "serve"), running, terminal({ command: "npm run dev" }), runs(), call("t1", { status: "completed" }), idle([{ type: "terminal", terminalId: "x" }]));
  assert.deepEqual(last("shell.updated").commands.map((c) => [c.background, c.stoppable]), [[true, false]]);
  say(terminal({ exitStatus: { exitCode: 1 } }));
  assert.deepEqual(last("shell.updated").commands.map((c) => [c.end, c.exitCode]), [["exited", 1]]);
});

test("a command whose call has ended and which is not in the background has ended, though nobody said so", () => {
  const { say, last } = session();
  say(asked("m1", "test"), running, terminal({ command: "npm test" }), runs(), call("t1", { status: "completed" }), idle([]));
  assert.deepEqual(last("shell.updated").commands.map((c) => [c.end, c.exitCode]), [["exited", undefined]]);
});

// ---- calls that last ----

test("a call that lasts is watched from its turn's end to its own", () => {
  const { made, say, last } = session();
  say(asked("m1", "watch the build"), running, call("t1", { title: "Build finished", status: "in_progress", capabilities: { cancel: {} } }),
    idle([{ type: "tool_call", toolCallId: "t1" }]));
  assert.deepEqual(last("monitors.updated").monitors.map((m) => [m.description, m.source, m.endedAt]), [["Build finished", "work", undefined]]);
  assert.deepEqual(answerOf(made).tools.map((t) => [t.state, t.outcome]), [["done", "Goes on"]]);
  say(call("t1", { status: "completed" }), { sessionUpdate: "state_update", state: "running", background: [] });
  assert.equal(last("monitors.updated").monitors[0].endedBecause, "over");
});

// ---- sub-agents ----

const child = (more) => ({ sessionUpdate: "subagent_update", sessionId: "k1", ...more });

test("a sub-agent is a card of its call, with its own turns, asks and end", async () => {
  const { made, say, last } = session();
  say(asked("m1", "look everywhere"), running, child({ title: "Look elsewhere", description: "Find the same mistake", capabilities: { cancel: {} }, state: { state: "running" } }),
    call("t1", { name: "Task", title: "Task", status: "in_progress", content: [{ type: "session", sessionId: "k1" }] }));
  const { session: own } = made.children.get("k1");
  own.update(asked("k-m1", "Find the same mistake"));
  own.update(wrote("k-a1", text("Two places.")));
  const working = last("subagents.updated").subagents[0];
  assert.deepEqual([working.state, working.turnId], ["working", "k-m1"]);

  const answer = own.ask({ title: "Read it?", options: [{ optionId: "y", kind: "allow_once" }] }, never);
  const waiting = last("subagents.updated").subagents[0];
  assert.deepEqual([waiting.state, waiting.ask.title], ["waiting", "Read it?"]);
  own.reply(waiting.ask.requestId, "once");
  assert.equal(await answer, "y");
  assert.equal(last("subagents.updated").subagents[0].state, "working");

  say(child({ state: { state: "idle", stopReason: "end_turn" } }), call("t1", { status: "completed" }), idle([]));
  assert.equal(last("subagents.updated").subagents[0].state, "reported");
  assert.equal(answerOf(own).content, "Two places.");
  assert.deepEqual(answerOf(made).subagents.map((c) => [c.id, c.description, c.state]), [["k1", "Look elsewhere", "reported"]]);
});

// ---- what is said and shown ----

test("a word of the agent's stands where it was said", () => {
  const { made, say, last } = session();
  say(asked("m1", "one"), idle(), { sessionUpdate: "notice", severity: "warning", title: "Nearly full" }, asked("m2", "two"), idle());
  assert.equal(last("agent.word").title, "Nearly full");
  assert.deepEqual(made.entries().map((e) => e.word?.title ?? e.turn.prompt), ["one", "Nearly full", "two"]);
});

test("a picture leaves the answer's words and is kept with where it stood", () => {
  const { made, say } = session();
  say(asked("m1", "draw"), running, wrote("a1", text("Here: "), { type: "image", mimeType: "image/png", data: "AQID", uri: "file:///w/after.png" }));
  say(wrote("a1", text("Here: "), { type: "image", mimeType: "image/png", data: "AQID", uri: "file:///w/after.png" }), idle());
  const { content, shown } = answerOf(made);
  assert.equal(content, "Here: ");
  assert.deepEqual(shown.map((p) => [p.name, p.data]), [["after.png", undefined]]);
  assert.equal(made.file(shown[0].id).data, "AQID");
});

test("a plan that is a text is a page of its turn, written again in its place and taken away", () => {
  const { made, say } = session();
  const plan = (content) => ({ sessionUpdate: "plan_update", plan: { type: "markdown", planId: "p", content } });
  say(asked("m1", "plan"), running, plan("# One"), plan("# Two"));
  say(idle());
  assert.equal(answerOf(made).plan.text, "# Two");
  say({ sessionUpdate: "plan_removed", planId: "p" });
  assert.equal(answerOf(made).plan ?? null, null);
});

test("what a session costs stays with its use", () => {
  const { made, say } = session();
  say(asked("m1", "go"), { sessionUpdate: "usage_update", used: 10, size: 100, cost: { amount: 0.4, currency: "USD" } }, { sessionUpdate: "usage_update", used: 20, size: 100 }, idle());
  assert.deepEqual(answerOf(made).usage, { usedTokens: 20, contextWindow: 100, cost: { amount: 0.4, currency: "USD" } });
});

test("settings are the agent's own, its groups named on their values and its rules left out", () => {
  const options = [
    { type: "select", configId: "model", name: "Model", category: "model", currentValue: "a", options: [{ groupId: "g", name: "Fast", options: [{ value: "a", name: "A" }] }] },
    { type: "boolean", configId: "allow:shell", name: "Allow", category: "_allow", currentValue: true },
    { type: "_dial", configId: "dial", name: "Dial" },
  ];
  assert.deepEqual(settingsOf(options).map((s) => [s.id, s.value, s.options[0].group]), [["model", "a", "Fast"]]);
});

// ---- the calls ----

const { session: calls, auth, terminal: terminals } = acp.methods.agent;
const signInNeeded = () => { throw new acp.RequestError(-32000, "Authentication required"); };

/** An agent made of `answers`, and the client that speaks to it. */
function pair(answers, { capabilities = {}, authMethods, status } = {}) {
  let app = acp.agent({ name: "played" }).onRequest(acp.methods.agent.initialize, () => ({
    protocolVersion: 2, info: { name: "played", version: "1" }, capabilities: { session: capabilities, ...(status ? { auth: { status: {} } } : {}) }, authMethods,
  }));
  for (const [method, answer] of Object.entries({ [calls.list]: () => ({ sessions: [] }), [calls.new]: () => ({ sessionId: "s1" }), ...answers })) app = app.onRequest(method, answer);
  return createAcpClient({
    folder: "/work", name: "Played", command: ["played", "--fast now"],
    openStream: () => {
      const [there, back] = [new TransformStream(), new TransformStream()];
      app.connect({ readable: there.readable, writable: back.writable });
      return { readable: back.readable, writable: there.writable };
    },
  });
}

test("a conversation is named where the agent names one, and has the name it kept", async () => {
  const heard = [];
  const client = pair({ [calls.setTitle]: ({ params }) => { heard.push(params); return { title: "Date parser" }; } }, { capabilities: { title: {} } });
  assert.equal(client.renameConversation, undefined);
  await client.health();
  assert.deepEqual(await client.renameConversation("s9", "Date parser, all of it"), { title: "Date parser" });
  assert.deepEqual(heard, [{ sessionId: "s9", title: "Date parser, all of it" }]);
});

test("a command is stopped alone, and says that the person did", async () => {
  const heard = [];
  let tell;
  const client = pair({
    [calls.prompt]: async ({ params, client: page }) => {
      tell = (update) => page.notify(acp.methods.client.session.update, { sessionId: params.sessionId, update });
      for (const update of [asked("m1", "serve"), terminal({ command: "npm run dev", capabilities: { cancel: {} } }), runs(), call("t1", { status: "completed" }), idle([{ type: "terminal", terminalId: "x" }])]) await tell(update);
      return { messageId: "m1" };
    },
    [terminals.cancel]: async ({ params }) => { heard.push(params); await tell(terminal({ exitStatus: { signal: "SIGTERM" } })); return {}; },
  });
  await client.turn({ conversationId: "c1", prompt: "serve" });
  await client.stopShell("c1", "x");
  assert.deepEqual(heard, [{ sessionId: "s1", terminalId: "x" }]);
  assert.deepEqual((await client.conversationShell("c1")).map((c) => c.end), ["stopped-by-person"]);
});

test("an agent that wants the person signed in is asked for its ways, and goes on once one worked", async () => {
  let signed = false;
  const client = pair({
    [calls.list]: () => (signed ? { sessions: [] } : signInNeeded()),
    [auth.login]: ({ params }) => { if (params.methodId !== "account") throw new acp.RequestError(-32603, "the code had run out"); signed = true; return {}; },
  }, { authMethods: [{ type: "agent", methodId: "account", name: "Account" }, { type: "agent", methodId: "code", name: "Code" }, { type: "terminal", methodId: "tty", name: "In a terminal", args: ["/login"] }] });
  let changes = 0;
  client.signIn.subscribe(() => changes++);
  await assert.rejects(client.conversations());
  const ask = client.signIn.asked();
  assert.equal(ask.name, "Played");
  assert.deepEqual(ask.methods.map((m) => m.command), [undefined, undefined, "played '--fast now' /login"]);
  await assert.rejects(client.signIn.start("code"), (e) => e.userMessage === "the code had run out");
  assert.ok(client.signIn.asked());
  await client.signIn.start("account");
  assert.equal(client.signIn.asked(), null);
  assert.equal(changes, 2);
  assert.deepEqual(await client.conversations(), []);
});

test("a way of signing in may have the person open a page", async () => {
  const answers = [];
  const client = pair({
    [calls.list]: signInNeeded,
    [auth.login]: async ({ client: page, requestId }) => {
      answers.push(await page.request(acp.methods.client.elicitation.create, { mode: "url", requestId: requestId ?? 1, elicitationId: "e1", message: "Sign in", url: "https://example.com/in" }));
      return {};
    },
  }, { authMethods: [{ type: "agent", methodId: "account", name: "Account" }] });
  await assert.rejects(client.conversations());
  const shown = new Promise((resolve) => client.signIn.subscribe(() => { if (client.signIn.asked()?.page) resolve(client.signIn.asked().page); }));
  const done = client.signIn.start("account");
  const { url, open } = await shown;
  assert.equal(url, "https://example.com/in");
  open();
  await done;
  assert.deepEqual(answers, [{ action: "accept" }]);
});

test("a way that is a terminal's is tried by an agent started anew", async () => {
  let state = "unauthenticated";
  const client = pair({ [auth.status]: () => ({ state }) }, { status: true, authMethods: [{ type: "terminal", methodId: "tty", name: "In a terminal" }] });
  const wanted = new Promise((resolve) => client.signIn.subscribe(resolve));
  await client.health();
  await wanted;
  await assert.rejects(client.signIn.start("tty"), (e) => e.userMessage === "the agent is not signed in yet");
  state = "authenticated";
  await client.signIn.start("tty");
  assert.equal(client.signIn.asked(), null);
});
