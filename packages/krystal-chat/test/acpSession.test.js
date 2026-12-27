// What the agent says of a session, as the chat draws it. The updates are those an agent sends, cut to what is read.
import { Buffer } from "node:buffer";
import assert from "node:assert/strict";
import { test } from "vitest";

import { Session, editsOf } from "../src/lib/acpSession.js";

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
// A frame as the chat reads it: a field that is undefined is one that is not there.
const plain = (frames) => frames.map(({ seq: _, ...frame }) => Object.fromEntries(Object.entries(frame).filter(([, value]) => value !== undefined)));
const said = (turn) => turn.frames.filter((f) => f.type.startsWith("text.")).map((f) => f.text ?? "(reset)");

test("a message opens a turn, and the agent's rest ends it", () => {
  const { made, say, types } = session();
  say(asked("m1", "hello"), running, chunk("a1", "Hi"), chunk("a1", " there"), idle("end_turn"));
  assert.deepEqual(plain(made.turns[0].frames), [
    { type: "turn.admitted", turnId: "m1", conversationId: "c1" },
    { type: "text.delta", text: "Hi" }, { type: "text.delta", text: " there" },
    { type: "turn.final", outcome: "ok", usage: null },
  ]);
  assert.deepEqual(types(), ["turn.started", "turn.ended", "conversation.activity"]);
  assert.equal(made.open, null);
});

test("two messages of the agent's are two paragraphs, and one written anew takes the old one's place", () => {
  const { made, say } = session();
  say(asked("m1", "go"), chunk("a1", "First."), chunk("a2", "Second."), { sessionUpdate: "agent_message", messageId: "a1", content: [text("Better.")] });
  assert.deepEqual(said(made.turns[0]), ["First.", "\n\nSecond.", "(reset)", "Better.\n\nSecond."]);
});

test("a message that arrives while the agent works begins the next turn", () => {
  const { made, say } = session();
  say(asked("m1", "one"), running, chunk("a1", "1"), asked("m2", "two"), chunk("a2", "2"), idle("end_turn"));
  assert.deepEqual(made.entries().map((e) => [e.turn.prompt, e.turn.final]), [["one", "1"], ["two", "2"]]);
});

test("work nobody asked for is a turn of its own", () => {
  const { made, say, events } = session();
  say(running, chunk("a1", "The build is done."), idle("end_turn"));
  assert.equal(events[0].unattended, true);
  assert.equal(made.entries()[0].turn.unattended, true);
});

test("each way to end is told as what it is", () => {
  const ends = [["cancelled", "turn.error", "cancelled"], ["refusal", "turn.error", "error"], ["max_tokens", "turn.final", "capHit"], [undefined, "turn.final", "ok"]];
  for (const [reason, type, outcome] of ends) {
    const { made, say } = session();
    say(asked("m1", "go"), idle(reason));
    assert.equal(made.turns[0].frames.at(-1).type, type);
    assert.equal(made.turns[0].outcome, outcome);
  }
  const { made, say } = session();
  say(asked("m1", "go"), idle("error", { error: { code: 1, message: "No credit." } }));
  assert.equal(made.turns[0].frames.at(-1).message, "No credit.");
  assert.equal(made.entries()[1].notice, "No credit.");
});

test("a call is named as it becomes whole, and shows what its terminal wrote", () => {
  const { made, say } = session();
  const bytes = Buffer.from("3 numbers.txt — ok");
  say(
    asked("m1", "count"),
    call({ name: "Bash", title: "Terminal", kind: "execute", status: "pending", rawInput: {}, content: [{ type: "terminal", terminalId: "x" }] }),
    call({ title: "wc -l numbers.txt", rawInput: { command: "wc -l numbers.txt" } }),
    // A character cut in two by the pieces is whole again.
    { sessionUpdate: "terminal_update", terminalId: "x", output: { data: bytes.subarray(0, 15).toString("base64") } },
    { sessionUpdate: "terminal_output_chunk", terminalId: "x", data: bytes.subarray(15).toString("base64") },
    call({ status: "completed" }),
  );
  const [first, whole, done] = plain(made.turns[0].frames).slice(1);
  assert.equal(first.title, "Terminal");
  assert.deepEqual(whole, { type: "tool.started", callId: "t1", tool: "Bash", title: "wc -l numbers.txt", arguments: { command: "wc -l numbers.txt" }, class: "write", printed: true });
  assert.equal(done.type, "tool.success");
  assert.equal(done.text, "3 numbers.txt — ok");
});

test("a call that never said how it ended is told so when the turn ends", () => {
  const { made, say } = session();
  say(asked("m1", "go"), call({ title: "Look", status: "in_progress" }), idle("end_turn"));
  assert.deepEqual(plain(made.turns[0].frames).at(-2), { type: "tool.failed", callId: "t1", tool: "tool", text: "", outcome: "It did not say how it ended." });
});

test("history is read without a word to the chat, and what is told after it is news", async () => {
  const { made, say, events } = session(true);
  say(asked("m1", ""), { sessionUpdate: "user_message_chunk", messageId: "m1", content: text("hello") }, chunk("a1", "Hi"));
  assert.equal(made.turns[0].startedAt, undefined);
  assert.deepEqual(events, []);
  say({ sessionUpdate: "replay_complete" });
  await made.replayed;
  assert.deepEqual(made.entries().map((e) => [e.turn.prompt, e.turn.final]), [["hello", "Hi"]]);
  say(asked("m2", "more"));
  assert.equal(events[0].type, "turn.started");
});

test("a turn is watched from its first frame, by whoever comes when", async () => {
  const { made, say } = session();
  const waiting = made.turnOf("m1");
  say(asked("m1", "go"), chunk("a1", "One"));
  const turn = await waiting;
  const seen = [];
  const watched = turn.watch((f) => seen.push(f.type));
  const later = [];
  const rest = turn.watch((f) => later.push(f.type), { after: 2 });
  say(idle("end_turn"));
  await Promise.all([watched, rest]);
  assert.deepEqual(seen, ["turn.admitted", "text.delta", "turn.final"]);
  assert.deepEqual(later, ["turn.final"]);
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
  assert.deepEqual(made.entries().filter((e) => e.turn).map((e) => [e.turn.prompt, e.turn.outcome]), [["go", "cancelled"], ["and then", "error"], ["and last", "error"]]);
  assert.deepEqual(made.entries().filter((e) => e.notice).map((e) => e.notice), ["Stopped first.", "Stopped too."]);
});

const OPTIONS = [{ optionId: "yes", kind: "allow_once" }, { optionId: "no", kind: "reject_once" }];
const PATCH = "diff --git a/n.txt b/n.txt\n--- a/n.txt\n+++ b/n.txt\n@@ -4,2 +4,3 @@\n one\n-two\n+2\n+three\n";

test("an ask shows what it would change, and takes the option its kind names", async () => {
  const { made, say, events } = session();
  say(asked("m1", "go"));
  const answer = made.ask({
    title: "Edit n.txt", options: OPTIONS,
    subject: { type: "tool_call", toolCall: { toolCallId: "t1", kind: "edit", content: [{ type: "diff", changes: [], patch: { format: "git_patch", text: PATCH } }] } },
  }, new AbortController().signal);
  const { request } = events.at(-1);
  assert.deepEqual(request.edits, [{ path: "n.txt", before: "one\ntwo\n", after: "one\n2\nthree\n", startLine: 4 }]);
  assert.deepEqual(request.always, []);
  // What was not offered is never taken for something else.
  assert.throws(() => made.reply(request.requestId, "always"), /does not offer/);
  made.reply(request.requestId, "once");
  assert.equal(await answer, "yes");
  say(idle("end_turn"));
  assert.equal(made.entries()[0].turn.tools[0].permission.reply, "once");
  assert.throws(() => made.reply(request.requestId, "once"), { envCode: "permission-unknown" });
});

test("an ask that is withdrawn is answered elsewhere", async () => {
  const { made, say, events } = session();
  say(asked("m1", "go"));
  const over = new AbortController();
  const answer = made.ask({ title: "Stop it", options: OPTIONS }, over.signal);
  over.abort();
  assert.equal(await answer, null);
  assert.equal(events.at(-1).reply, "elsewhere");
});

test("a new file's patch and a patch of two files keep their paths", () => {
  const two = "diff --git a/new b/new\n--- /dev/null\n+++ b/new\n@@ -0,0 +1 @@\n+hello\ndiff --git a/old b/old\n--- a/old\n+++ b/old\n@@ -1 +1 @@\n---- x\n+--- y\n";
  assert.deepEqual(editsOf([{ type: "diff", patch: { text: two } }]).map((e) => [e.path, e.before, e.after]), [["new", "", "hello\n"], ["old", "--- x\n", "--- y\n"]]);
});
