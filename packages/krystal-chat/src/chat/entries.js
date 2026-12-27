// The entries of a transcript, one by one: what each kind is made of, and how it is settled. The turn that runs (`turn.js`) and
// the history (`conversation.js`) make them here, so an entry reads the same live and read back. Pure functions, no React.
//
// What a product shows for a tool's result, and what it calls a change, is the product's, passed in as a `profile`:
//
//   adaptCard(result)    → a card to show under the answer, or null.
//   change(msg)          → `{ title?, names? }`, what a change is called and which parts of that are names.

import { MONITOR, isMonitor } from "./monitors.js";
import { SEARCH_CONVERSATIONS } from "./past.js";
import { GENERATE_IMAGE } from "./pictures.js";
import { SUBAGENT_TOOL, isSubagent, subagentCallOf } from "./subagents.js";
import { TODOWRITE, todosOf } from "./todos.js";

/** @type {import("./types.js").Profile} */
const NO_PROFILE = { adaptCard: () => null };

/**
 * A short id for a message or card minted in this browser.
 * @returns {string}
 */
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

/**
 * The words a tool shows while it runs: its call's own title, else the tool's name made readable.
 * @param {string | undefined} tool
 * @param {string} [label]
 * @returns {string}
 */
function toolLabel(tool, label) {
  if (label) return label;
  if (!tool) return "Working";
  return tool.charAt(0).toUpperCase() + tool.slice(1).replace(/_/g, " ");
}

/**
 * A skill's name as a person reads it: "find-a-forgotten-film" is "Find a forgotten film".
 * @param {string | undefined} name
 * @returns {string}
 */
function skillTitle(name) {
  const words = String(name || "").replace(/-/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "";
}

// The assistant's own change to the person's memory, from the card its `remember` or `forget` carries
// (wire contract §5): `{ action, key, summary }`, or null for any other card. It is the chat's, not a
// product's, so it never reaches `profile.adaptCard`.
/**
 * @param {any} card
 * @returns {import("./types.js").MemoryNote | null}
 */
function memoryNote(card) {
  if (!card || card.kind !== "memory" || typeof card.key !== "string") return null;
  if (card.action !== "remembered" && card.action !== "forgotten") return null;
  return { action: card.action, key: card.key, summary: typeof card.summary === "string" ? card.summary : card.key };
}

// Whether a call's structured result is the product's to draw. The chat draws its own tools' results (a picture,
// the todo list, a monitor, a sub-agent, a change to the memory) and hands
// every other one to the product's `adaptCard`.
/**
 * @param {string | undefined} tool
 * @param {any} result
 * @returns {boolean}
 */
function isProductResult(tool, result) {
  if (result == null) return false;
  if (tool === GENERATE_IMAGE || tool === TODOWRITE || tool === MONITOR || tool === SUBAGENT_TOOL) return false;
  return !memoryNote(result);
}

// Cards gathered from calls that ended ride on `bubble.pendingCards` while the assistant is still
// streaming its answer, then move to `bubble.cards` when the turn ends (done/error/dropped). The card
// stays hidden until the streamed text is complete, so the thread reads top-to-bottom (answer, then
// evidence) instead of the card popping in above the growing text.
/**
 * Moves a bubble's held-back cards to `cards` once its turn has ended.
 * @param {import("./types.js").Message | undefined | null} bubble
 * @returns {import("./types.js").Message | undefined | null}
 */
function promotePendingCards(bubble) {
  if (!bubble || !bubble.pendingCards || !bubble.pendingCards.length) return bubble;
  const { pendingCards, ...rest } = bubble;
  return { ...rest, cards: (bubble.cards || []).concat(pendingCards) };
}

// ---------- changes ----------
// What a call changed, which the person keeps or undoes: the `confirmation` of a live call or of a stored one. A `change` is made
// already, and an `edit` is written out and not applied; see changes.js. It is held by its `handle` as `token`, and by the call that
// made it as `toolId`, which is its row's id in the turn's activity list.

const CHANGE_KINDS = new Set(["change", "edit"]);
const CHANGE_ENDS = new Set(["kept", "undone", "failed"]);

/**
 * A change as the transcript holds it; null for a record of any other kind, which nothing can be done about.
 * @param {import("./types.js").Confirmation | import("./types.js").StoredConfirmation} ev
 * @param {string | number | null} [toolId] the id of the call that made it, which is its row's id
 * @returns {import("./types.js").Message | null}
 */
function changeMessage(ev, toolId = null) {
  if (!CHANGE_KINDS.has(ev.kind)) return null;
  return {
    role: "command",
    cmdId: uid(),
    verb: ev.verb,
    subject: ev.subject || "",
    target: ev.target || "",
    summary: ev.summary || "",
    token: ev.handle || null,
    kind: ev.kind,
    edits: Array.isArray(ev.edits) ? ev.edits : [],
    ...(toolId != null && toolId !== "" ? { toolId } : {}),
    ...(ev.conversationId ? { conversationId: ev.conversationId } : {}),
    state: "proposed",
  };
}

/**
 * The messages with a change decided: kept, undone or failed, with the resolution's words as its `outcome`.
 * @param {import("./types.js").Message[]} messages
 * @param {string} handle
 * @param {import("./types.js").Resolution | null | undefined} resolution
 * @returns {import("./types.js").Message[]}
 */
function settleChange(messages, handle, resolution) {
  if (!resolution || !CHANGE_ENDS.has(resolution.status)) return messages;
  return messages.map(m => (m.role === "command" && m.token === handle
    ? { ...m, state: resolution.status, outcome: resolution.result || null, progress: null, error: null, at: resolution.at ?? m.at } : m));
}

// ---------- questions ----------
// The assistant's own tool for asking, by the name its turns record it under.
const ASK_QUESTION = "ask_question";
const USE_SKILL = "use_skill";

/**
 * The questions a stored call put to the person: the `questions` its entry carries, which a tool of the agent's server
 * puts, else the arguments of the assistant's own `ask_question`; null when it asked none.
 * @param {import("./types.js").StoredToolCall | null | undefined} call
 * @returns {import("./types.js").Question[] | null}
 */
function questionsOf(call) {
  if (!call) return null;
  if (Array.isArray(call.questions) && call.questions.length) return call.questions;
  const args = call.tool === ASK_QUESTION ? call.arguments : null;
  return args && Array.isArray(args.questions) && args.questions.length ? args.questions : null;
}

// ---------- tool rows ----------
// A row is one call as the Activity list draws it. What it is called comes from the call itself: the
// title the assistant filled from the call's arguments, else the tool's name
// made readable. The argument values are kept beside it so the parts of the title that came from them
// can be told apart. A loaded skill is a row of its own kind, named by the skill.

/**
 * The values of a call's arguments as a title shows them: each string or number, and each array of them
 * joined with commas.
 * @param {any} args
 * @returns {string[]}
 */
function argumentValues(args) {
  if (!args || typeof args !== "object" || Array.isArray(args)) return [];
  const one = (v) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ") : typeof v === "number" ? String(v) : "");
  return Object.values(args)
    .map((v) => (Array.isArray(v) ? v.map(one).filter(Boolean).join(", ") : one(v)))
    .filter(Boolean);
}

/**
 * A pending row for one call, from its start or its record.
 * @param {string | number} id
 * @param {{ tool?: string, title?: string, arguments?: any, class?: string, callId?: string | number, printed?: boolean }} call
 * @returns {import("./types.js").ToolRow}
 */
function toolRow(id, { tool, title, arguments: args, class: cls, callId, printed }) {
  /** @type {import("./types.js").ToolRow} */
  const row = { id, tool: tool || "", label: toolLabel(tool, title), values: argumentValues(args), state: "pending" };
  if (cls) row.cls = cls;
  // A stored call's own id, by which the command it started is found, and whether its result is what a command printed.
  if (callId != null && callId !== id) row.callId = String(callId);
  if (printed) row.printed = true;
  if (tool === USE_SKILL && args && typeof args.name === "string" && args.name) {
    row.skill = { name: args.name, file: typeof args.file === "string" && args.file ? args.file : null };
  }
  if (tool === SUBAGENT_TOOL) row.subagent = subagentCallOf(args);
  if (tool === SEARCH_CONVERSATIONS) row.past = args && args.around == null && typeof args.query === "string" ? args.query : "";
  return row;
}

/**
 * A row settled by its call's result: done, failed, or refused before it ran. `allowedHere` marks a call the
 * conversation's own rules let run without asking.
 * @param {import("./types.js").ToolRow} row
 * @param {{ summary?: string, outcome?: string, isError?: boolean, refused?: boolean, durationMs?: number, result?: any, allowedHere?: boolean, hook?: import("./types.js").HookAnswer }} result
 * @returns {import("./types.js").ToolRow}
 */
function settleRow(row, { summary, outcome, isError, refused, durationMs, result, allowedHere, hook }) {
  /** @type {import("./types.js").ToolRow} */
  const settled = { ...row, state: refused || hook ? "refused" : isError ? "failed" : "done", summary: summary || "" };
  // The structured result as the tool returned it: a product's card is drawn from it, and the row shows it raw.
  if (result != null) settled.card = result;
  if (allowedHere) settled.allowedHere = true;
  if (hook) settled.hook = { title: hook.title };
  if (outcome) settled.outcome = outcome;
  if (durationMs > 0) settled.durationMs = durationMs;
  // The todo tool's result is the whole list as the call left it; a call that failed left none.
  const todos = row.tool === TODOWRITE && settled.state === "done" ? todosOf(result) : null;
  if (todos) settled.todos = todos;
  // A call that handed work to a sub-agent keeps the sub-agent as it stood then, which its row names.
  if (row.subagent && isSubagent(result)) settled.subagent = { ...row.subagent, card: result };
  return settled;
}

/**
 * An answer's sub-agents with `sub` among them: a follow-up goes to the card of the call that started the child.
 * @param {import("./types.js").SubagentInfo[] | undefined} list
 * @param {import("./types.js").SubagentInfo} sub
 */
function withSubagent(list, sub) {
  return (list || []).some(x => x.id === sub.id) ? list : [...(list || []), sub];
}

/**
 * An answer's monitors with `monitor` among them, in place of an earlier copy of the same one.
 * @param {import("./types.js").MonitorInfo[] | undefined} list
 * @param {import("./types.js").MonitorInfo} monitor
 */
function withMonitor(list, monitor) {
  return [...(list || []).filter(m => m.id !== monitor.id), monitor];
}

/**
 * The monitors the calls made, from their results: a `monitor` result that still watches is the monitor it made, and
 * one that has ended is the monitor it stopped.
 * @param {{ tool?: string, name?: string, result?: any }[]} calls
 * @returns {import("./types.js").MonitorInfo[]}
 */
function monitorsMade(calls) {
  return calls.filter(c => (c.tool || c.name) === MONITOR && isMonitor(c.result) && !c.result.endedAt).map(c => c.result);
}

/**
 * The messages with the newest answer marked silent: the unattended run it belongs to had nothing to tell the person.
 * Unchanged when the newest answer is not an unattended one.
 * @param {import("./types.js").Message[]} messages
 * @returns {import("./types.js").Message[]}
 */
function markSilent(messages) {
  let at = messages.length - 1;
  while (at >= 0 && messages[at].role !== "assistant") at--;
  if (at < 0 || !messages[at].unattended || messages[at].silent) return messages;
  const out = messages.slice();
  out[at] = { ...out[at], silent: true };
  return out;
}

/**
 * The messages with the newest answer marked as held: its notification waits until `notifyAfter`, the end of the person's
 * quiet hours. Unchanged when the newest answer is not an unattended one, or when `notifyAfter` is no moment.
 * @param {import("./types.js").Message[]} messages
 * @param {string | null | undefined} notifyAfter
 * @returns {import("./types.js").Message[]}
 */
function markHeld(messages, notifyAfter) {
  const until = notifyAfter ? Date.parse(notifyAfter) : NaN;
  let at = messages.length - 1;
  while (at >= 0 && messages[at].role !== "assistant") at--;
  if (!Number.isFinite(until) || at < 0 || !messages[at].unattended || messages[at].silent || messages[at].heldUntil === until) return messages;
  const out = messages.slice();
  out[at] = { ...out[at], heldUntil: until };
  return out;
}

/**
 * The messages with the running turn marked as one nobody started: its answer carries `unattended` and the source, and
 * its message the source, which draws it as the source's card. Unchanged when `run` marks nothing or nothing runs.
 * @param {import("./types.js").Message[]} messages
 * @param {{ unattended?: boolean, source?: import("./types.js").TurnSource | null } | null} run
 * @returns {import("./types.js").Message[]}
 */
function markRun(messages, run) {
  if (!run || (!run.unattended && !run.source)) return messages;
  const at = messages.findIndex(m => m.live && m.role === "assistant");
  if (at < 0) return messages;
  const out = messages.slice();
  out[at] = { ...out[at], ...(run.unattended ? { unattended: true } : {}), ...(run.source ? { source: run.source } : {}) };
  const asked = at - 1;
  if (run.source && asked >= 0 && out[asked].role === "user" && out[asked].live) out[asked] = { ...out[asked], source: run.source };
  return out;
}

/**
 * An ask a running call put to the person, with the turn it waits in when that is told, or one a stored call carries
 * (`permission`), with how it was answered.
 * @param {object} ev The ask, or the stored call's `permission.request`.
 * @param {"open" | "once" | "always" | "reject" | "ended" | "elsewhere"} [state]
 * @returns {import("./types.js").Message}
 */
function askMessage(ev, state = "open") {
  return {
    role: "ask",
    id: ev.id || ev.callId || uid(),
    requestId: ev.requestId || "",
    waitsIn: ev.turnId || null,
    tool: ev.tool || "",
    title: ev.title || ev.tool || "",
    summary: ev.summary || null,
    edits: Array.isArray(ev.edits) && ev.edits.length ? ev.edits : null,
    state,
    message: ev.message || null,
    // Which of the agent's options each reply is, on an ask of a turn this page follows.
    ...(ev.offered ? { offered: ev.offered } : {}),
    ...answeredBy(ev),
    // Put every time, whatever the rules say: there is nothing an Always allow would save.
    ...(Array.isArray(ev.always) && ev.always.length === 0 ? { everyTime: true } : {}),
    // One of the few commands that ask whatever was allowed, by the rule it met.
    ...(ev.rule ? { rule: ev.rule, permission: ev.permission } : {}),
    // Put again because what the person was shown changed since they answered.
    ...(ev.reasked === true ? { reasked: true } : {}),
    // The ask of a turn nobody started, in the person's quiet hours: its notification waits until then.
    ...(ev.notifyAfter ? { heldUntil: Date.parse(ev.notifyAfter) || undefined } : {}),
  };
}

/**
 * Where an answer came from and when, as the wire states them: `source` is the surface's name as a person reads it,
 * `repliedAt` an ISO moment. Only what the wire carries is returned.
 * @param {{ source?: string | null, repliedAt?: string | null }} ev
 * @returns {{ answeredFrom?: string, repliedAt?: number }}
 */
function answeredBy(ev) {
  const at = ev.repliedAt ? Date.parse(ev.repliedAt) : NaN;
  return {
    ...(typeof ev.source === "string" && ev.source.trim() ? { answeredFrom: ev.source.trim() } : {}),
    ...(Number.isFinite(at) ? { repliedAt: at } : {}),
  };
}

/**
 * The messages with the ask `requestId` settled as `reply`; unchanged when no open ask has that id. An ask this
 * surface settled before it was told of the answer takes the source and time it is told of.
 * @param {import("./types.js").Message[]} messages
 * @param {string} requestId
 * @param {string} reply `once`, `always` or `reject`; `elsewhere` when it was answered on another surface
 * @param {string | null} [message]
 * @param {{ source?: string | null, repliedAt?: string | null }} [answer] where and when it was answered
 * @returns {import("./types.js").Message[]}
 */
function settleAsk(messages, requestId, reply, message = null, answer = {}) {
  const at = messages.findIndex(m => m.role === "ask" && m.requestId === requestId);
  if (at < 0) return messages;
  const was = messages[at];
  const by = answeredBy(answer);
  if (was.state !== "open") {
    if (!by.answeredFrom || was.answeredFrom || was.state === "elsewhere" || was.state === "ended") return messages;
    const out = messages.slice();
    out[at] = { ...was, ...by };
    return out;
  }
  const out = messages.slice();
  out[at] = { ...was, ...by, state: reply === "once" || reply === "always" || reply === "elsewhere" ? reply : "reject", message: message || was.message };
  return out;
}

/**
 * A form an agent asks for: fields to fill in, or a page to open.
 * @param {import("./types.js").FormRequest} ev
 * @returns {import("./types.js").Message}
 */
function formMessage(ev) {
  return { role: "form", id: ev.requestId, requestId: ev.requestId, title: ev.message || "", state: "open", ...(ev.url ? { url: ev.url } : { fields: ev.fields || [] }) };
}

/**
 * The messages with the form `requestId` moved on: `opened` while the agent waits for what the person does on a page, else
 * how it ended. One that has ended stays as it did.
 * @param {import("./types.js").Message[]} messages
 * @param {string} requestId
 * @param {string} state `opened`, `accept`, `decline`, `done` or `ended`
 * @param {Record<string, any>} [content]
 * @param {number | null} [now] null when the moment is not known
 * @returns {import("./types.js").Message[]}
 */
function settleForm(messages, requestId, state, content, now = Date.now()) {
  const at = messages.findIndex(m => m.role === "form" && m.requestId === requestId);
  if (at < 0 || (messages[at].state !== "open" && messages[at].state !== "opened")) return messages;
  const out = messages.slice();
  out[at] = { ...out[at], state, ...(content ? { given: content } : {}), ...(state === "opened" || now === null ? {} : { repliedAt: now }) };
  return out;
}

/**
 * What an agent says beside its answer, as an entry of the transcript.
 * @param {{ severity?: string, title?: string, description?: string | null }} ev
 * @param {number | string} [at]
 * @returns {import("./types.js").Message}
 */
function wordMessage(ev, at) {
  const severity = ev.severity === "warning" || ev.severity === "error" ? ev.severity : "info";
  return { role: "word", severity, title: ev.title || "", ...(ev.description ? { description: ev.description } : {}), at };
}

/**
 * The messages with a plan written as a page: changed where it stands, else under the answer in hand; without text it goes.
 * @param {import("./types.js").Message[]} messages
 * @param {{ planId: string, text?: string | null }} ev
 */
function withPlanPage(messages, ev) {
  let at = messages.findIndex(m => m.plan && m.plan.planId === ev.planId);
  if (at < 0) {
    if (!ev.text) return messages;
    at = messages.length - 1;
    while (at >= 0 && messages[at].role !== "assistant") at--;
    if (at < 0) return messages;
  }
  const out = messages.slice();
  const { plan: _, ...rest } = out[at];
  out[at] = ev.text ? { ...rest, plan: { planId: ev.planId, text: ev.text } } : rest;
  return out;
}

/**
 * Questions the assistant put to the person. `state` is `open` while they may still answer, and `answered` once they have; the
 * thread draws one that is no longer the last word as plain text.
 * @param {{ callId?: string | number, questions?: import("./types.js").Question[] }} ev
 * @param {"open" | "answered" | "asked"} [state]
 * @returns {import("./types.js").Message}
 */
function questionMessage(ev, state = "open") {
  return {
    role: "question",
    id: ev.callId != null ? ev.callId : uid(),
    state,
    questions: (Array.isArray(ev.questions) ? ev.questions : []).map(q => ({
      question: q.question || "",
      header: q.header || null,
      options: (Array.isArray(q.options) ? q.options : []).map(o => ({
        label: o.label || "", description: o.description || null,
      })),
      multiple: q.multiple === true,
      custom: q.custom !== false,
    })),
  };
}

// The answers as the assistant reads them in the person's message: one line, the question's header
// (else its text), then what was picked and what was written.
/**
 * The answers as the assistant reads them in the person's message, on one line.
 * @param {import("./types.js").Answer[] | undefined} answers
 * @returns {string}
 */
function answersText(answers) {
  const parts = (answers || []).map(a => {
    const said = [...(a.labels || []), a.text].filter(s => s && String(s).trim()).map(s => String(s).replace(/\s+/g, " ").trim());
    return (a.header || a.question) + ": " + said.join(", ");
  });
  return parts.length ? "Answers: " + parts.join("; ") : "";
}

/**
 * The entries a turn's message was answered beside, as the turn and its record carry them.
 * @param {unknown} entries
 * @returns {import("./types.js").MemoryUse[]}
 */
function memoryUses(entries) {
  return (Array.isArray(entries) ? entries : [])
    .filter(e => e && typeof e.key === "string" && e.key)
    .map(e => ({
      key: e.key, summary: e.summary || e.key, match: e.match === "meaning" || e.match === "both" || e.match === "link" ? e.match : "words",
      ...(e.knowledge === true ? { knowledge: true } : {}),
    }));
}

export {
  NO_PROFILE, ASK_QUESTION, uid, toolLabel, skillTitle, memoryNote, isProductResult, promotePendingCards,
  changeMessage, settleChange, questionsOf, questionMessage, answersText, toolRow, settleRow, withSubagent, withMonitor, monitorsMade,
  markSilent, markHeld, markRun, askMessage, settleAsk, formMessage, settleForm, wordMessage, withPlanPage, memoryUses,
};
