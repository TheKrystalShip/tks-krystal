// The chat's one reading of a turn: what each message of the Agent Client Protocol does to the transcript.
import { describe, expect, it } from "vitest";

import { applyMessage } from "../src/chat/turn.js";
import { assistantSays } from "../src/lib/acpSays.js";
import { asking, play, running } from "./play.js";

const says = assistantSays("t1");
const CARDS = { adaptCard: (result) => (result.kind === "status" ? { kind: "status", name: result.name } : null) };
const answer = (messages) => messages.find((m) => m.role === "assistant");
const last = (said, messages, profile) => play(said, messages, profile).at(-1);
const update = (told) => ({ method: "session/update", params: { sessionId: "c1", update: told } });
const text = (words) => ({ type: "text", text: words });

describe("what is written", () => {
  it("grows the answer and its reasoning as they come", () => {
    const m = last([says.thought("Hm"), says.thought("m"), says.wrote("Two "), says.wrote("servers.")]);
    expect([m.thinking, m.content]).toEqual(["Hmm", "Two servers."]);
  });

  it("starts the reply over when it is taken back, and says so when a hook did it", () => {
    expect(last([says.wrote("No"), says.tookBack(), says.wrote("Yes")])).toMatchObject({ content: "Yes" });
    expect(last([says.wrote("No"), says.tookBack()]).rewrites).toBeUndefined();
    expect(last([says.wrote("No"), says.tookBack({ title: "Check" })]).rewrites).toEqual([{ title: "Check", after: 0 }]);
  });

  it("keeps two messages of an agent's apart, and puts one written anew in its own place", () => {
    const said = (messageId, words, whole) => update({ sessionUpdate: whole ? "agent_message" : "agent_message_chunk", messageId, content: whole ? [text(words)] : text(words) });
    expect(last([said("a", "First."), said("b", "Second."), said("a", "Better.", true)]).content).toBe("Better.\n\nSecond.");
  });

  it("draws nothing of what is read aloud", () => {
    const messages = play([says.wrote("Hi")]);
    expect(play([says.spoke("AAA=")], messages).at(-1).content).toBe("Hi");
  });

  it("puts what the person sent meanwhile within the answer, where it had got to", () => {
    const m = last([says.received("i1", "and factorio"), says.wrote("Terraria: 3."), says.received("i2", "and valheim", "m2")]);
    expect(m.steers).toEqual([{ text: "and factorio", inputId: "i1", messageId: "i1" }, { text: "and valheim", inputId: "i2", messageId: "m2", replyAt: 12 }]);
  });

  it("shows a picture once, after what was written by then, and names a file", () => {
    const image = { type: "image", mimeType: "image/png", data: "AQID", uri: "file:///w/after.png" };
    const wrote = update({ sessionUpdate: "agent_message", messageId: "a", content: [text("Here: "), image, { type: "resource_link", uri: "file:///w/n.txt", name: "n.txt" }] });
    const m = last([wrote, wrote]);
    expect(m.content).toBe("Here: n.txt");
    expect(m.shown).toMatchObject([{ kind: "image", name: "after.png" }]);
    expect(m.shown[0].data).toBeUndefined();
  });

  it("changes nothing where no answer is being written, or of what it does not know", () => {
    const messages = [{ role: "user", content: "hi" }];
    expect(play([says.wrote("x"), says.ended(), says.asked({ requestId: "r" })], messages)).toBe(messages);
    const open = asking();
    expect(play([update({ sessionUpdate: "something_new" }), { method: "other/thing", params: {} }], open)).toBe(open);
  });
});

describe("its calls", () => {
  it("runs one from its start to its result, named by its title, else by its tool", () => {
    const called = play([says.called("a", "server_status", { class: "read", arguments: { name: "Ketchup" } })]);
    expect(called.at(-1).tools).toMatchObject([{ id: "a", tool: "server_status", label: "Server status", cls: "read", state: "pending", values: ["Ketchup"] }]);
    const [row] = play([says.called("a", "server_status", { title: "Status of Ketchup" }), says.did("a", "server_status", "up", { outcome: "Running", durationMs: 40 })], called).at(-1).tools;
    expect(row).toMatchObject({ label: "Status of Ketchup", state: "done", summary: "up", outcome: "Running", durationMs: 40 });
  });

  it("tells one that failed from one that never ran", () => {
    const { tools } = last([says.called("a", "x"), says.failed("a", "x", "bad"), says.failed("b", "y", "No", { refused: true })]);
    expect(tools.map((t) => [t.id, t.state, t.summary])).toEqual([["a", "failed", "bad"], ["b", "refused", "No"]]);
  });

  it("checks off the steps a call tells of itself, the last when it ends", () => {
    const working = play([says.called("a", "x"), says.progressed("a", "Downloading"), says.progressed("a", "Installing")]);
    expect(working.at(-1).steps.map((s) => [s.label, s.status])).toEqual([["Downloading", "done"], ["Installing", "active"]]);
    expect(play([says.did("a", "x", "ok")], working).at(-1).steps.map((s) => s.status)).toEqual(["done", "done"]);
  });

  it("shows what a command printed, as another agent tells it", () => {
    const call = (more) => update({ sessionUpdate: "tool_call_update", toolCallId: "k", ...more });
    const m = last([
      call({ name: "Bash", kind: "execute", title: "Terminal", status: "pending", content: [{ type: "terminal", terminalId: "x" }] }),
      call({ title: "wc -l n.txt", rawInput: { command: "wc -l n.txt" } }),
      update({ sessionUpdate: "terminal_update", terminalId: "x", output: { data: btoa("3 n.txt") } }), call({ status: "completed" }),
    ]);
    expect(m.tools).toMatchObject([{ tool: "Bash", label: "wc -l n.txt", cls: "write", printed: true, state: "done", summary: "3 n.txt" }]);
  });

  it("holds the product's card back until the answer is written, and keeps what was remembered apart from it", () => {
    const status = says.did("a", "server_status", "up", { card: { kind: "status", name: "Ketchup" } });
    const open = play([says.called("a", "server_status"), status], asking(), CARDS);
    expect(answer(open)).toMatchObject({ pendingCards: [{ kind: "status", name: "Ketchup" }] });
    expect(answer(open).cards).toBeUndefined();
    const done = answer(play([says.ended()], open, CARDS));
    expect([done.cards, done.pendingCards]).toMatchObject([[{ kind: "status" }], undefined]);
  });

  it("puts what it changed and what it asks ahead of the answer, and after it once the turn is over", () => {
    const open = play([says.called("a", "set"), says.changed("a", { handle: "h", kind: "change", verb: "set", summary: "Set it" }), says.questioned("b", [{ question: "Which?", options: [] }])]);
    expect(open.map((m) => m.role)).toEqual(["user", "command", "question", "assistant"]);
    expect(play([says.ended()], open).map((m) => m.role)).toEqual(["user", "assistant", "command", "question"]);
    expect(play([says.stopped()], open).map((m) => m.role)).toEqual(["user", "assistant", "command", "question"]);
  });

  it("draws no row for a question, and none for a change of a kind it does not know", () => {
    const m = play([says.called("q", "ask_question"), says.did("q", "ask_question", "asked"), says.changed("q", { handle: "h", verb: "restart" })]);
    expect(m.map((e) => e.role)).toEqual(["user", "assistant"]);
    expect(m.at(-1).tools ?? []).toEqual([]);
  });

  it("closes a call that never said how it ended with its turn, and says of one in the background that it goes on", () => {
    const call = (id) => update({ sessionUpdate: "tool_call_update", toolCallId: id, title: id, status: "in_progress" });
    const m = last([call("one"), call("two"), update({ sessionUpdate: "state_update", state: "idle", stopReason: "end_turn", background: [{ type: "tool_call", toolCallId: "two" }] })]);
    expect(m.tools.map((t) => [t.state, t.outcome])).toEqual([["failed", "It did not say how it ended."], ["done", "Goes on"]]);
  });

  it("draws work given to a sub-agent as its card, by its own name and state", () => {
    const child = (more) => update({ sessionUpdate: "subagent_update", sessionId: "k1", ...more });
    const call = (more) => update({ sessionUpdate: "tool_call_update", toolCallId: "t", ...more });
    const open = play([
      child({ title: "Look elsewhere", description: "Find the same", state: { state: "running" } }),
      call({ name: "Task", title: "Task", status: "in_progress", content: [{ type: "session", sessionId: "k1" }] }), call({ status: "completed" }),
    ]);
    expect(open.at(-1).tools[0]).toMatchObject({ tool: "subagent", subagent: { description: "Look elsewhere", prompt: "Find the same" } });
    expect(open.at(-1).subagents).toMatchObject([{ id: "k1", state: "working" }]);
    expect(play([child({ state: { state: "idle", stopReason: "end_turn" } })], open).at(-1).subagents).toMatchObject([{ id: "k1", state: "reported" }]);
  });
});

describe("what waits on the person", () => {
  const ASK = { requestId: "r1", callId: "a", tool: "stop_server", title: "Stop Ketchup" };

  it("draws an ask once, and settles it by the assistant's word or by what was pressed here", () => {
    const open = play([says.called("a", "stop_server"), says.asked(ASK), says.asked(ASK)]);
    expect(open.filter((m) => m.role === "ask")).toMatchObject([{ requestId: "r1", title: "Stop Ketchup", state: "open", waitsIn: "t1" }]);
    expect(play([says.answered("a", { requestId: "r1", reply: "once", source: "Cinema" })], open).find((m) => m.role === "ask")).toMatchObject({ state: "once", answeredFrom: "Cinema" });
    const pressed = { id: "r1", result: { outcome: { outcome: "selected", optionId: "reject" }, _meta: { "thekrystalship.com/words": "Not now" } } };
    expect(play([pressed], open).find((m) => m.role === "ask")).toMatchObject({ state: "reject", message: "Not now" });
  });

  it("says that one withdrawn was answered elsewhere, and that one nobody answered is over", () => {
    const open = play([says.asked(ASK)]);
    expect(play([{ method: "$/cancel_request", params: { requestId: "r1" } }], open).find((m) => m.role === "ask").state).toBe("elsewhere");
    expect(play([says.ended()], open).find((m) => m.role === "ask").state).toBe("ended");
  });

  it("reads another agent's ask from its call and its options", () => {
    const patch = "diff --git a/n.txt b/n.txt\n--- a/n.txt\n+++ b/n.txt\n@@ -4,2 +4,2 @@\n one\n-two\n+2\n";
    const params = {
      sessionId: "c1", title: "Edit n.txt", options: [{ optionId: "yes", kind: "allow_once" }, { optionId: "no", kind: "reject_once" }],
      subject: { type: "tool_call", toolCall: { toolCallId: "k", kind: "edit", content: [{ type: "diff", changes: [], patch: { text: patch } }] } },
    };
    const open = play([{ id: 4, method: "session/request_permission", params }]);
    expect(open.find((m) => m.role === "ask")).toMatchObject({ requestId: "4", title: "Edit n.txt", edits: [{ path: "n.txt", before: "one\ntwo\n", after: "one\n2\n", startLine: 4 }] });
    expect(play([{ id: 4, result: { outcome: { outcome: "selected", optionId: "yes" } } }], open).find((m) => m.role === "ask").state).toBe("once");
  });

  it("fills in a form, and keeps a page open until the agent says it is done", () => {
    const form = { id: "f1", method: "elicitation/create", params: { mode: "form", message: "Set it up", requestedSchema: { properties: { name: { type: "string" } } } } };
    const page = { id: "e1", method: "elicitation/create", params: { mode: "url", message: "Connect", elicitationId: "e1", url: "https://example.com" } };
    const open = play([form, page]);
    const states = (messages) => messages.filter((m) => m.role === "form").map((m) => m.state);
    expect(states(open)).toEqual(["open", "open"]);
    const answered = play([{ id: "f1", result: { action: "accept", content: { name: "blue" } } }, { id: "e1", result: { action: "accept" } }], open);
    expect(states(answered)).toEqual(["accept", "opened"]);
    expect(answered.find((m) => m.requestId === "f1").given).toEqual({ name: "blue" });
    expect(states(play([{ method: "elicitation/complete", params: { elicitationId: "e1" } }], answered))).toEqual(["accept", "done"]);
    expect(states(play([says.ended()], answered))).toEqual(["accept", "ended"]);
  });
});

describe("beside the answer", () => {
  it("keeps the agent's list and its page, whole each time", () => {
    const list = (status) => update({ sessionUpdate: "plan_update", plan: { type: "items", planId: "p", entries: [{ content: "Paint", status, priority: "medium" }] } });
    const page = (content) => update({ sessionUpdate: "plan_update", plan: { type: "markdown", planId: "q", content } });
    const m = play([list("pending"), list("completed"), page("# One"), page("# Two")]);
    expect(m.at(-1)).toMatchObject({ todos: [{ content: "Paint", status: "completed" }], plan: { planId: "q", text: "# Two" } });
    const gone = last([update({ sessionUpdate: "plan_removed", planId: "p" }), update({ sessionUpdate: "plan_removed", planId: "q" })], m);
    expect([gone.todos, gone.plan ?? null]).toEqual([[], null]);
  });

  it("shows the context being made smaller until something else is said", () => {
    const open = play([says.compacting("clearing")]);
    expect(open.at(-1).compacting).toBe("clearing");
    expect(play([says.compacted()], open).at(-1).compacting).toBeUndefined();
    expect(play([says.wrote("x")], open).at(-1).compacting).toBeUndefined();
  });

  it("says what was remembered, what sent the reply back and where the turn picked up", () => {
    const m = last([says.began({ unattended: true, source: { kind: "monitor" } }), says.recalled([{ key: "k", summary: "Dune", match: "words" }]), says.called("a", "x"), says.gated("todo", ["one"]), says.gated("verify"), says.resumed(1)], running());
    expect(m).toMatchObject({ unattended: true, source: { kind: "monitor" }, memoryUses: [{ key: "k" }], gates: [{ gate: "todo", open: ["one"], after: 1 }], resumes: [{ after: 1 }] });
    expect(m.gates).toHaveLength(1);
  });

  it("keeps what the conversation costs with what it holds", () => {
    const used = (used, cost) => update({ sessionUpdate: "usage_update", used, size: 100, cost });
    expect(last([used(10, { amount: 0.4, currency: "USD" }), used(20), says.ended()]).usage).toEqual({ usedTokens: 20, contextWindow: 100, cost: { amount: 0.4, currency: "USD" } });
  });
});

describe("how it ends", () => {
  it("closes the answer with its record, its use and what it drew on, and lets go of what it was read against", () => {
    const m = last([says.wrote("Marek."), says.ended({ recordId: 7, usage: { usedTokens: 3 }, past: [{ conversationId: "c0", recordId: 1, title: "Leak" }] })]);
    expect(m).toMatchObject({ content: "Marek.", turnId: 7, usage: { usedTokens: 3 }, past: [{ conversationId: "c0" }] });
    expect(m.endedAt).toEqual(expect.any(Number));
    expect(m.told).toBeUndefined();
    expect(m.ended).toBeUndefined();
  });

  it("takes the reply said again only where it is another", () => {
    expect(last([says.wrote("One"), says.ended({ text: "One." })]).content).toBe("One.");
  });

  it("says which way a turn ended that did not simply end", () => {
    expect(last([says.wrote("Half"), says.stopped()])).toMatchObject({ content: "Half", ended: "stopped" });
    expect(last([says.ended({ outcome: "capHit" })]).ended).toBe("capHit");
    expect(last([says.broke("interrupted", "The hook broke", { hook: "h" })])).toMatchObject({ ended: "cutoff", errorText: "The hook broke", brokenBy: { hook: "h" } });
    expect(last([says.broke("assistant_failed", "")])).toMatchObject({ error: true, errorText: "The assistant failed." });
    const idle = (stopReason, more) => update({ sessionUpdate: "state_update", state: "idle", stopReason, ...more });
    expect(last([idle("refusal")]).error).toBe(true);
    expect(last([idle("max_tokens")]).ended).toBe("capHit");
    expect(last([idle("error", { error: { code: 1, message: "No credit." } })]).errorText).toBe("No credit.");
  });

  it("gives what comes out of the history no time of its own", () => {
    const m = [says.called("a", "x"), says.did("a", "x", "ok"), says.ended()].reduce((all, message) => applyMessage(all, message, undefined, null), asking()).at(-1);
    expect([m.endedAt, m.tools[0].startedAt]).toEqual([undefined, undefined]);
  });
});
