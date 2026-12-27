// One session of an agent: which turn each of its messages is of, and what is kept of it. The updates are those an agent sends.
import { Buffer } from "node:buffer";
import assert from "node:assert/strict";
import { test } from "vitest";

import { scaffoldConversation } from "../src/chat/conversation.js";
import { editsOf } from "../src/lib/acpRead.js";
import { Session } from "../src/lib/acpSession.js";

const text = (words) => ({ type: "text", text: words });
const asked = (messageId, words) => ({ sessionUpdate: "user_message", messageId, content: [text(words)] });
const chunk = (messageId, words) => ({ sessionUpdate: "agent_message_chunk", messageId, content: text(words) });
const idle = (stopReason, more) => ({ sessionUpdate: "state_update", state: "idle", stopReason, ...more });
const running = { sessionUpdate: "state_update", state: "running" };
const call = (more) => ({ sessionUpdate: "tool_call_update", toolCallId: "t1", ...more });

function session(replaying) {
  const events = [];
  const made = new Session("c1", (event) => events.push(event), replaying);
  const say = (...updates) => { for (const update of updates) made.update(update); };
  return { made, events, say, types: () => events.map((e) => e.type) };
}
/** What was said of a turn, each by its kind. */
const kinds = (messages) => messages.map((m) => m.method === "session/update" ? m.params.update.sessionUpdate : m.method ?? "answer");
/** The conversation as the chat draws it, by who says what. */
const drawn = (made) => scaffoldConversation({ entries: made.entries() }).filter((m) => m.role === "user" || m.role === "assistant").map((m) => [m.role, m.content]);

test("a message opens a turn, and the agent's rest ends it", () => {
  const { made, say, types } = session();
  say(asked("m1", "hello"), running, chunk("a1", "Hi"), chunk("a1", " there"), idle("end_turn"));
  assert.deepEqual(made.turns[0].messages.map((m) => m.params.update), [running, chunk("a1", "Hi"), chunk("a1", " there"), idle("end_turn")]);
  assert.deepEqual(types(), ["turn.started", "turn.ended", "conversation.activity"]);
  assert.equal(made.open, null);
  assert.deepEqual(drawn(made), [["user", "hello"], ["assistant", "Hi there"]]);
});

test("a message that arrives while the agent works begins the next turn", () => {
  const { made, say } = session();
  say(asked("m1", "one"), running, chunk("a1", "1"), asked("m2", "two"), chunk("a2", "2"), idle("end_turn"));
  assert.deepEqual(drawn(made), [["user", "one"], ["assistant", "1"], ["user", "two"], ["assistant", "2"]]);
});

test("what is said of a turn that ended stays with that turn, ahead of its end", () => {
  const { made, say } = session();
  say(asked("m1", "one"), chunk("a1", "1"), call({ status: "in_progress" }), idle("end_turn"), asked("m2", "two"), call({ status: "completed" }), idle("end_turn"));
  assert.deepEqual(kinds(made.turns[0].messages), ["agent_message_chunk", "tool_call_update", "tool_call_update", "state_update"]);
  assert.deepEqual(kinds(made.turns[1].messages), ["state_update"]);
});

test("work nobody asked for is a turn of its own", () => {
  const { made, say, events } = session();
  say(running, chunk("a1", "The build is done."), idle("end_turn"));
  assert.equal(events[0].unattended, true);
  assert.equal(made.entries()[0].turn.unattended, true);
});

test("each way to end is said as what it is", () => {
  for (const [reason, outcome] of [["cancelled", "cancelled"], ["refusal", "error"], ["error", "error"], ["max_tokens", "capHit"], [undefined, "ok"]]) {
    const { say, events } = session();
    say(asked("m1", "go"), idle(reason));
    assert.equal(events.find((e) => e.type === "turn.ended").outcome, outcome);
  }
});

test("a call that ends keeps all its terminal wrote, whole", () => {
  const { made, say } = session();
  const bytes = Buffer.from("3 numbers.txt \u2014 ok");
  say(
    asked("m1", "count"), call({ name: "Bash", kind: "execute", status: "pending", content: [{ type: "terminal", terminalId: "x" }] }),
    // A character cut in two by the pieces is whole again.
    { sessionUpdate: "terminal_update", terminalId: "x", output: { data: bytes.subarray(0, 15).toString("base64") } },
    { sessionUpdate: "terminal_output_chunk", terminalId: "x", data: bytes.subarray(15).toString("base64") },
    call({ status: "completed" }), idle("end_turn"),
  );
  const [, answer] = scaffoldConversation({ entries: made.entries() });
  assert.equal(answer.tools[0].summary, "3 numbers.txt \u2014 ok");
});

test("history is read without a word to the chat, and what is told after it is news", async () => {
  const { made, say, events } = session(true);
  say(asked("m1", ""), { sessionUpdate: "user_message_chunk", messageId: "m1", content: text("hello") }, chunk("a1", "Hi"));
  assert.equal(made.turns[0].startedAt, undefined);
  assert.deepEqual(events, []);
  say({ sessionUpdate: "replay_complete" });
  await made.replayed;
  assert.deepEqual(drawn(made), [["user", "hello"], ["assistant", "Hi"]]);
  say(asked("m2", "more"));
  assert.equal(events[0].type, "turn.started");
});

test("a turn is watched from its first message, by whoever comes when", async () => {
  const { made, say } = session();
  const waiting = made.turnOf("m1");
  say(asked("m1", "go"), chunk("a1", "One"));
  const turn = await waiting;
  const seen = [];
  const watched = turn.watch((m) => seen.push(m));
  say(idle("end_turn"));
  assert.equal((await watched).stopReason, "end_turn");
  assert.deepEqual(kinds(seen), ["agent_message_chunk", "state_update"]);
  const later = [];
  await turn.watch((m) => later.push(m));
  assert.deepEqual(later, seen);
});

test("the end of a stopped turn is told by the promise alone", async () => {
  const { made, say } = session();
  say(asked("m1", "go"));
  const seen = [];
  const watched = made.turns[0].watch((m) => seen.push(m));
  say(idle("cancelled"));
  assert.equal((await watched).stopReason, "cancelled");
  assert.deepEqual(seen, []);
});

test("letting go of a turn stops watching it and nothing else", async () => {
  const { made, say } = session();
  say(asked("m1", "go"));
  const gone = new AbortController();
  const watched = made.turns[0].watch(() => {}, { signal: gone.signal });
  gone.abort();
  await assert.rejects(watched, { name: "AbortError" });
  assert.equal(made.open.turnId, "m1");
});

test("a message the agent never took is told after the turn it waited for", async () => {
  const { made, say } = session();
  say(asked("m1", "go"));
  made.failed("and then", "Stopped first.");
  made.failed("and last", "Stopped too.");
  assert.equal(made.turns.length, 1);
  say(idle("cancelled"));
  await made.turns[1].watch(() => {});
  await made.turns[2].watch(() => {});
  const messages = scaffoldConversation({ entries: made.entries() });
  assert.deepEqual(messages.filter((m) => m.role === "user").map((m) => m.content), ["go", "and then", "and last"]);
  assert.deepEqual(messages.filter((m) => m.error).map((m) => m.errorText), ["Stopped first.", "Stopped too."]);
});

const OPTIONS = [{ optionId: "yes", kind: "allow_once" }, { optionId: "no", kind: "reject_once" }];

test("an ask takes the option its kind names, and is kept with its answer", async () => {
  const { made, say, events } = session();
  say(asked("m1", "go"));
  const answer = made.ask({ title: "Edit n.txt", options: OPTIONS, subject: { type: "tool_call", toolCall: { toolCallId: "t1", kind: "edit" } } }, new AbortController().signal);
  const { request } = events.at(-1);
  assert.deepEqual(request.always, []);
  // What was not offered is never taken for something else.
  assert.throws(() => made.reply(request.requestId, "always"), /does not offer/);
  made.reply(request.requestId, "once");
  assert.equal(await answer, "yes");
  assert.deepEqual(made.turns[0].messages.at(-1), { id: request.requestId, result: { outcome: { outcome: "selected", optionId: "yes" } } });
  assert.throws(() => made.reply(request.requestId, "once"), { envCode: "permission-unknown" });
  say(idle("end_turn"));
  assert.equal(scaffoldConversation({ entries: made.entries() }).find((m) => m.role === "ask").state, "once");
});

test("an ask that is withdrawn is answered elsewhere", async () => {
  const { made, say, events } = session();
  say(asked("m1", "go"));
  const over = new AbortController();
  const answer = made.ask({ title: "Stop it", options: OPTIONS }, over.signal);
  over.abort();
  assert.equal(await answer, null);
  assert.equal(events.at(-1).reply, "elsewhere");
  assert.equal(made.turns[0].messages.at(-1).method, "$/cancel_request");
});

test("a new file's patch and a patch of two files keep their paths", () => {
  const two = "diff --git a/new b/new\n--- /dev/null\n+++ b/new\n@@ -0,0 +1 @@\n+hello\ndiff --git a/old b/old\n--- a/old\n+++ b/old\n@@ -1 +1 @@\n---- x\n+--- y\n";
  assert.deepEqual(editsOf([{ type: "diff", patch: { text: two } }]).map((e) => [e.path, e.before, e.after]), [["new", "", "hello\n"], ["old", "--- x\n", "--- y\n"]]);
});
