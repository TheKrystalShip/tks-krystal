// The chat's client, with an agent of the test's own at the other end of the protocol's library.
import assert from "node:assert/strict";
import { test } from "vitest";

import * as acp from "@agentclientprotocol/sdk/experimental/v2";

import { scaffoldConversation } from "../src/chat/conversation.js";
import { createAcpClient } from "../src/lib/acpClient.js";

const { session } = acp.methods.agent;
const allow = (currentValue) => ({ type: "boolean", configId: "allow:shell", name: "Allow here: Run commands", description: "Run commands", category: "_allow", currentValue });
const think = (currentValue) => [{ type: "boolean", configId: "deep", name: "Think", category: "thought_level", currentValue }];

/** An agent that keeps what it was sent and answers each message with `reply`, and the client that speaks to it. */
function pair({ capabilities, reply = () => [] } = {}) {
  const heard = [];
  let count = 0;
  const update = (client, sessionId, told) => client.notify(acp.methods.client.session.update, { sessionId, update: told });
  const app = acp.agent({ name: "played" })
    .onRequest(acp.methods.agent.initialize, () => ({ protocolVersion: 2, info: { name: "played", version: "1" }, capabilities: { session: capabilities ?? {} } }))
    .onRequest(session.options, () => ({ configOptions: think(true), availableCommands: [{ type: "command", name: "compact", description: "Makes room" }] }))
    .onRequest(session.list, () => ({ sessions: [] }))
    .onRequest(session.new, () => ({ sessionId: "s1", configOptions: think(false) }))
    .onRequest(session.setConfigOption, ({ params }) => { heard.push(params); return { configOptions: params.configId === "deep" ? think(params.value) : [allow(params.value)] }; })
    .onRequest(session.prompt, async ({ params, client }) => {
      heard.push(params.prompt);
      const messageId = `m${++count}`;
      await update(client, params.sessionId, { sessionUpdate: "user_message", messageId, content: params.prompt });
      for (const told of reply()) await update(client, params.sessionId, told);
      await update(client, params.sessionId, { sessionUpdate: "state_update", state: "idle", stopReason: "end_turn" });
      return { messageId };
    });
  const client = createAcpClient({
    folder: "/work",
    openStream: () => {
      const [there, back] = [new TransformStream(), new TransformStream()];
      app.connect({ readable: there.readable, writable: back.writable });
      return { readable: back.readable, writable: there.writable };
    },
  });
  return { client, heard };
}

const entries = async (client) => (await client.conversation("c1")).entries.map((e) => e.turn);

test("a message carries its files, which are read back from the conversation", async () => {
  const { client, heard } = pair({ capabilities: { prompt: { image: {}, embeddedContext: {} } } });
  assert.equal((await client.attachmentLimits()).images, true);
  const picture = await client.uploadAttachment(new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" }), "a b.png");
  const notes = await client.uploadAttachment(new Blob(["heron"], { type: "text/plain" }), "notes.txt");

  await client.turn({ conversationId: "c1", prompt: "What is this?", attachments: [picture.id, notes.id] });

  assert.deepEqual(heard[0], [
    { type: "text", text: "What is this?" },
    { type: "image", uri: "attachment:a%20b.png", mimeType: "image/png", data: "AQID" },
    { type: "resource", resource: { uri: "attachment:notes.txt", mimeType: "text/plain", text: "heron" } },
  ]);
  const [turn] = await entries(client);
  assert.equal(turn.prompt, "What is this?");
  assert.deepEqual(turn.attachments.map(({ kind, name }) => [kind, name]), [["image", "a b.png"], ["text", "notes.txt"]]);
  assert.deepEqual([...new Uint8Array(await (await client.attachment("c1", turn.attachments[0].id)).arrayBuffer())], [1, 2, 3]);
  await assert.rejects(client.attachment("c1", turn.attachments[1].id), /only the name/);
});

test("a message says which turn it began, and what is said of that comes as the protocol has it", async () => {
  const { client } = pair({ reply: () => [{ sessionUpdate: "agent_message_chunk", messageId: "a", content: { type: "text", text: "Hi" } }] });
  const heard = [];
  await client.turn({ conversationId: "c1", prompt: "Hello" }, { onTaken: (taken) => heard.push(taken), onMessage: ({ params }) => heard.push(params.update.sessionUpdate) });
  assert.deepEqual(heard, [{ turnId: "m1" }, "agent_message_chunk", "state_update"]);
});

test("an agent that takes no files offers none", async () => {
  assert.equal(await pair().client.attachmentLimits(), null);
});

test("the agent's settings are known before a conversation, and changed in it", async () => {
  const { client, heard } = pair({ capabilities: { options: {} } });
  const told = [];
  const named = new Promise((resolve) => client.events({ onEvent: (event) => { told.push(event); if (event.type === "commands.updated") resolve(); } }));
  await named;
  assert.deepEqual(await client.commands(), [{ name: "compact", description: "Makes room", hint: undefined }]);
  assert.deepEqual((await client.settings("")).map((s) => [s.id, s.value]), [["deep", true]]);

  assert.deepEqual((await client.setSetting("c1", "deep", true)).map((s) => s.value), [true]);
  assert.deepEqual(heard[0], { sessionId: "s1", configId: "deep", type: "boolean", value: true });
  assert.deepEqual((await client.settings("c1")).map((s) => s.value), [true]);
});

test("a command is a message, and the list the agent keeps is the turn's", async () => {
  const plan = (status) => ({ sessionUpdate: "plan_update", plan: { type: "items", planId: "p", entries: [{ content: "Paint", status, priority: "medium" }] } });
  const { client, heard } = pair({ reply: () => [plan("pending"), plan("completed")] });
  const ended = new Promise((resolve) => client.events({ onEvent: (event) => { if (event.type === "turn.ended") resolve(); } }));

  assert.deepEqual(await client.runCommand("review", { conversationId: "c1", argument: "the last change" }), { command: "review", message: "" });
  await ended;

  assert.deepEqual(heard[0], [{ type: "text", text: "/review the last change" }]);
  const [, answer] = scaffoldConversation(await client.conversation("c1"));
  assert.deepEqual(answer.todos, [{ content: "Paint", status: "completed" }]);
});

test("what the agent may do without asking is the conversation's rules", async () => {
  const { client } = pair();
  assert.deepEqual(await client.conversationRules("c1"), []);
  await client.turn({ conversationId: "c1", prompt: "Hello" });
  assert.deepEqual(await client.setConversationRule("c1", "shell", true), [{ permission: "shell", title: "Run commands", allowed: true }]);
  assert.deepEqual((await client.conversationRules("c1")).map((r) => r.allowed), [true]);
});
