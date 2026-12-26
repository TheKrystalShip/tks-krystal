// The conversation, as data: what each frame of the assistant's turn stream does to the transcript,
// how a stored conversation is rebuilt into one, and how this browser's list of conversations is
// reconciled with the assistant's. Pure functions, no React.
//
// The vocabulary is the harness's (`tks-assistant/docs/harness-protocol.md`, relayed as it is by the assistant wire
// contract, `tks-assistant/docs/wire-contract.md`): `text.delta`, `text.reset`, `tool.started`, `tool.success`,
// `tool.failed`, `tool.confirmation`, `question`, `turn.final` and the rest. An assistant that
// proposes through `command.proposed` is read as well. What a product shows for a tool's result or
// names a proposed action is the product's, passed in as a `profile`:
//
//   adaptCard(result)    → a card to show under the answer, or null. `tool.success` frames and stored
//                          turns carry a structured `result`; a product that renders none returns null.
//   proposalLabel(verb)  → the words a proposed action is offered with, when the frame carries no
//                          `confirm` sentence of its own.

const NO_PROFILE = {
  adaptCard: () => null,
  proposalLabel: (verb) => (verb || "Run").replace(/_/g, " "),
  proposal: (msg) => ({
    meta: { label: (msg.verb || "Run").replace(/_/g, " ") },
    targetName: msg.target || msg.subject || msg.subjectId || "",
  }),
  verdict: (msg, targetName, resp) => ({
    ok: !!(resp && resp.success), headline: (resp && resp.text) || "", lines: [],
  }),
};

import {
  GENERATE_IMAGE, jobOfArguments, pendingPicture, advancePictures, settlePictures,
  pictureOfStoredCall, isFormJob,
} from "./pictures.js";
import { TODOWRITE, todosOf } from "./todos.js";
import { MONITOR, isMonitor } from "./monitors.js";
import { SUBAGENT_TOOL, isSubagent, subagentCallOf, subagentsMade } from "./subagents.js";
import { SEARCH_CONVERSATIONS, pastTurns } from "./past.js";

// What a conversation with nothing said in it is called.
//
// The assistant names every conversation it holds, including this one — `title` on a listing row is
// never null. This covers the one conversation the assistant has no opinion on yet: the row this
// browser mints between going back to the empty conversation and the assistant answering. It has to
// be the assistant's word, which is why the wire contract states the string rather than leaving each side to pick one.
const NEW_CHAT_TITLE = "New chat";

// What to put on a conversation row. One helper rather than a fallback repeated at each render, so
// there is one answer to "what is this chat called".
/**
 * @typedef {object} Titled
 * @property {string} [title] the conversation's own title; an empty or absent one reads as a new chat
 */
/**
 * What to put on a conversation row.
 * @param {Titled | null | undefined} convo
 * @returns {string}
 */
function conversationTitle(convo) {
  return (convo && convo.title) || NEW_CHAT_TITLE;
}

// ---------- persistence ----------
// This browser's copy of one person's conversation list with one assistant. It is a cache of what the
// assistant holds, which is the record, and it is personal data: it is kept only under a key that
// names the person and the assistant, so a person who signs in after another on the same browser never
// meets the other's conversations, and with no person nothing is kept.
const KEPT_PREFIX = "krystal:chat:kept:";

/**
 * The storage key of a person's conversations with an assistant; null when either is unknown, and
 * nothing is then read or kept.
 * @param {string | null | undefined} person The signed-in person's id (the token's `sub`).
 * @param {string | null | undefined} hostId The assistant's id.
 * @returns {string | null}
 */
function conversationsKey(person, hostId) {
  if (!person || !hostId) return null;
  return KEPT_PREFIX + encodeURIComponent(String(person)) + ":" + encodeURIComponent(String(hostId));
}

/** @returns {string[]} */
function storedKeys() {
  const keys = [];
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (key) keys.push(key);
  }
  return keys;
}

/**
 * Removes every conversation this browser keeps, whoever's. A site calls it when the person signs out.
 */
function forgetConversations() {
  try {
    for (const key of storedKeys()) if (key.startsWith(KEPT_PREFIX)) localStorage.removeItem(key);
  } catch { /* storage refused */ }
  removeStrays();
}

// A copy under a key that names no person (`krystal:chat:conversations`, `<site>:chat:<id or
// anonymous>`) is one any person who signs in next could read, so none is left standing.
/** Removes every stored conversation list that is not under a person's key. */
function removeStrays() {
  try {
    for (const key of storedKeys()) {
      if (!key.startsWith(KEPT_PREFIX) && /^[A-Za-z0-9_-]+:chat:/.test(key)) localStorage.removeItem(key);
    }
  } catch { /* storage refused */ }
}

/**
 * Whether a kept transcript holds a `subagent` call from before the chat kept what a call asked and the sub-agent it
 * started: such a transcript is read again from the assistant when it is opened, which draws the call's line and card.
 * @param {import("./types.js").Conversation} c
 * @returns {boolean}
 */
function keptBeforeSubagents(c) {
  return (c.messages || []).some(m => m && m.role === "assistant" && (m.tools || []).some(t => t.tool === SUBAGENT_TOOL && !t.subagent));
}

/**
 * Whether a kept transcript holds an answer with cards from before its calls' rows kept their results: such a
 * transcript is read again from the assistant when it is opened, which puts each card in its call's row.
 * @param {import("./types.js").Conversation} c
 * @returns {boolean}
 */
function keptBeforeCallResults(c) {
  return (c.messages || []).some(m => m && m.role === "assistant" && (m.cards || []).length > 0
    && !(m.tools || []).some(t => t.card != null));
}

/**
 * This browser's copy of the conversation list under `key`; empty when there is no key, storage has none
 * or it refuses.
 * @param {string | null} key
 * @returns {import("./types.js").Conversation[]}
 */
function loadConversations(key) {
  if (!key) return [];
  try {
    const raw = localStorage.getItem(key);
    if (raw) return withoutConnectionNotes(JSON.parse(raw)).map(c => (c && c.loaded && (keptBeforeSubagents(c) || keptBeforeCallResults(c)) ? { ...c, stale: true } : c));
  } catch { /* storage refused or unreadable */ }
  return [];
}

/**
 * Whether an entry is the chat's own line about the connection to the assistant: something said about
 * this moment, which no stored copy keeps.
 * @param {import("./types.js").Message} msg
 * @returns {boolean}
 */
function isConnectionNote(msg) {
  return !!msg && msg.role === "system";
}

/**
 * The conversations without the lines about the connection.
 * @param {import("./types.js").Conversation[]} convos
 * @returns {import("./types.js").Conversation[]}
 */
function withoutConnectionNotes(convos) {
  return Array.isArray(convos)
    ? convos.map(c => (c && Array.isArray(c.messages) && c.messages.some(isConnectionNote)
      ? { ...c, messages: c.messages.filter(m => !isConnectionNote(m)) } : c))
    : [];
}
// An attachment's `localUrl` is this page's copy of what it sent, which a reload does not keep: what
// is stored reads the attachment back from the assistant instead.
/**
 * @param {string | null} key
 * @param {import("./types.js").Conversation[]} convos
 */
function saveConversations(key, convos) {
  if (!key) return;
  try {
    localStorage.setItem(key, JSON.stringify(withoutConnectionNotes(convos), (k, v) => (k === "localUrl" ? undefined : v)));
  } catch { /* storage refused */ }
}

/**
 * A short id for a message or card minted in this browser.
 * @returns {string}
 */
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

// The label a tool shows while it runs arrives ON the frame, from the tool's own catalog entry — the
// assistant owns its tools, so it owns what they are called. A frame with no label gets the raw name
// made readable.
/**
 * The words a tool shows while it runs: the frame's own label, else the tool's name made readable.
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

// Cards gathered from tool.success and tool.failed frames ride on `bubble.pendingCards` while the assistant is still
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

// The waits an answer can be in — behind another turn on its conversation (`waiting`, the count of
// turns ahead), or while the context is compacted — end with the next frame of any other kind.
function withoutCompacting(bubble) {
  if (!bubble.compacting && !bubble.waiting) return bubble;
  const { compacting, waiting, ...rest } = bubble;
  return rest;
}

// ---------- proposals ----------
// An action a tool proposed and left waiting on the person: the `confirmation` of a live turn's
// `tool.confirmation` frame, and the `confirmation` a stored turn's tool carries. Both name the action the same way — `verb`,
// `subject`, `target`, `summary`, `expiresAt` — and the `handle` that redeems it, held as `token`.
// Their `kind` says whether it waits to run (`proposal`), or waits to be kept or undone (`change`,
// already made, or `edit`, written out and not applied, with the `edits` either makes); see changes.js.
// A change or an edit keeps the id of the call that made it, `toolId`, which is its row's id in the
// turn's activity list.
/**
 * A proposal a tool left waiting on the person, as the transcript holds it: from a live frame's `confirmation` or a stored tool's `confirmation`.
 * @param {import("./types.js").Confirmation | import("./types.js").StoredConfirmation} ev
 * @param {string | number | null} [toolId] the id of the call that left it, which is its row's id
 * @returns {import("./types.js").Message}
 */
function waitingProposal(ev, toolId = null) {
  return {
    role: "command",
    cmdId: uid(),
    verb: ev.verb,
    subject: ev.subject || "",
    target: ev.target || "",
    summary: ev.summary || "",
    confirm: ev.summary || null,
    token: ev.handle || null,
    expiresAt: ev.expiresAt || null,
    kind: CHANGE_KINDS.has(ev.kind) ? ev.kind : "proposal",
    ...(CHANGE_KINDS.has(ev.kind) ? { edits: Array.isArray(ev.edits) ? ev.edits : [] } : {}),
    ...(CHANGE_KINDS.has(ev.kind) && toolId != null && toolId !== "" ? { toolId } : {}),
    ...(ev.conversationId ? { conversationId: ev.conversationId } : {}),
    state: "proposed",
  };
}

// The kinds a person keeps or undoes, and the ends their resolutions name.
const CHANGE_KINDS = new Set(["change", "edit"]);
const CHANGE_ENDS = new Set(["kept", "undone", "failed"]);

// Where a proposal stands once it has ended, as the transcript shows it: declined and expired are
// states of the card itself, and an action that ran (or tried to) is the card plus its outcome. The
// outcome is the product's `verdict` over `{ success, status, text }`. A change's end is its own
// state, kept, undone or failed, with the resolution's words as its `outcome`.
/**
 * Where a proposal stands once it has ended: declined and expired are states of the card, and an action that ran is the card plus its outcome.
 * @param {import("./types.js").Message[]} messages
 * @param {string} handle the proposal's handle
 * @param {import("./types.js").Resolution | null | undefined} resolution
 * @param {import("./types.js").Profile} [profile]
 * @returns {import("./types.js").Message[]}
 */
function settleProposal(messages, handle, resolution, profile = NO_PROFILE) {
  const at = messages.findIndex(m => m.role === "command" && m.token === handle);
  if (at < 0 || !resolution) return messages;
  const card = messages[at];
  const status = resolution.status;
  const out = messages.slice();
  if (CHANGE_KINDS.has(card.kind)) {
    if (!CHANGE_ENDS.has(status)) return messages;
    out[at] = { ...card, state: status, outcome: resolution.result || null, progress: null, error: null, at: resolution.at ?? card.at };
    return out;
  }
  if (status === "declined" || status === "expired") {
    out[at] = { ...card, state: status };
    return out;
  }
  out[at] = { ...card, state: "confirmed" };
  if (messages.some(m => m.role === "verify" && m.cmdId === card.cmdId)) return out;
  const p = profile.proposal(card);
  out.splice(at + 1, 0, {
    role: "verify",
    id: uid(),
    cmdId: card.cmdId,
    action: { label: p.meta.label, verb: card.verb, serverName: p.targetName },
    state: "done",
    result: profile.verdict(card, p.targetName, {
      success: status === "confirmed", status, text: resolution.result || "",
    }),
    at: resolution.at,
  });
  return out;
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
// title the assistant filled from the call's arguments, else the frame's own label, else the tool's name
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
 * A pending row for one call, from its start frame or its record.
 * @param {string | number} id
 * @param {{ tool?: string, title?: string, label?: string, arguments?: any, class?: string, callId?: string | number, printed?: boolean }} call
 * @returns {import("./types.js").ToolRow}
 */
function toolRow(id, { tool, title, label, arguments: args, class: cls, callId, printed }) {
  /** @type {import("./types.js").ToolRow} */
  const row = { id, tool: tool || "", label: toolLabel(tool, title || label), values: argumentValues(args), state: "pending" };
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
 * What a `tool.success` or `tool.failed` frame settles a row with: the words the model read, the card, how it ended.
 * @param {import("./types.js").ToolResultFrame} ev
 * @returns {{ id: string | number, tool: string, summary: string, outcome?: string, result?: any, durationMs?: number, isError: boolean, refused: boolean, allowedHere: boolean, hook?: import("./types.js").HookAnswer }}
 */
function settledBy(ev) {
  return {
    id: ev.callId, tool: ev.tool, summary: ev.text || "", outcome: ev.outcome, result: ev.card, durationMs: ev.durationMs,
    isError: ev.type === "tool.failed", refused: ev.refused === true, allowedHere: ev.allowedHere === true, hook: ev.hook,
  };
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

// Questions the assistant put to the person. `state` is `open` while the person may still answer, and
// `answered` once they have; the thread draws one that is no longer the last word as plain text.
/**
 * Questions the assistant put to the person; `state` is `open` while they may still answer.
 * @param {{ id?: string | number, questions?: import("./types.js").Question[] }} ev
 * @param {"open" | "answered" | "asked"} [state]
 * @returns {import("./types.js").Message}
 */
/**
 * An ask a running call put to the person (the `request` of a `permission.asked` frame, with the frame's `turnId`
 * when it names one), or one a stored call carries (`permission`), with how it was answered.
 * @param {object} ev The frame's request, or the stored call's `permission.request`.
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
 * surface settled before the answer's frame arrived takes the frame's source and time.
 * @param {import("./types.js").Message[]} messages
 * @param {string} requestId
 * @param {string} reply `once`, `always` or `reject`; `elsewhere` when it was answered on another surface
 * @param {string | null} [message]
 * @param {{ source?: string | null, repliedAt?: string | null }} [answer] where and when it was answered, from the frame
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
 * A form an agent asks for (the `request` of a `form.asked` frame): fields to fill in, or a page to open.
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
 * @returns {import("./types.js").Message[]}
 */
function settleForm(messages, requestId, state, content) {
  const at = messages.findIndex(m => m.role === "form" && m.requestId === requestId);
  if (at < 0 || (messages[at].state !== "open" && messages[at].state !== "opened")) return messages;
  const out = messages.slice();
  out[at] = { ...out[at], state, ...(content ? { given: content } : {}), ...(state === "opened" ? {} : { repliedAt: Date.now() }) };
  return out;
}

/** The state a `form.replied` frame leaves its form in. @param {{ action: string }} ev */
const formStateOf = (ev) => (ev.action === "cancel" ? "ended" : ev.action);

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
 * The entries a turn's message was answered beside, as the `memory.used` frame and the history's turn carry them.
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

/** A form still open when its turn ends was never answered. @param {import("./types.js").Message[]} messages */
const formsEnded = (messages) => messages.map(m => (m.role === "form" && (m.state === "open" || m.state === "opened") ? { ...m, state: "ended" } : m));

// ---------- the turn stream ----------
/**
 * What one frame of a turn stream does to the transcript: applied to the last entry, the live assistant bubble.
 * @param {import("./types.js").Message[]} messages
 * @param {import("./types.js").Frame} ev
 * @param {import("./types.js").Profile} [profile]
 * @returns {import("./types.js").Message[]}
 */
function reduceTurnFrame(messages, ev, profile = NO_PROFILE) {
  // An answer settles its ask wherever it stands, the turn it waited in over or not.
  if (ev.type === "permission.replied") return settleAsk(messages, ev.requestId, ev.reply, ev.message, ev);
  if (ev.type === "form.replied") return settleForm(messages, ev.requestId, formStateOf(ev), ev.content);
  if (ev.type === "plan.page") return withPlanPage(messages, ev);
  const msgs = messages.slice();
  const lastIdx = msgs.length - 1;
  const bubble = msgs[lastIdx];
  if (!bubble || bubble.role !== "assistant") return messages;
  switch (ev.type) {
    case "text.delta":
      msgs[lastIdx] = { ...withoutCompacting(bubble), content: (bubble.content || "") + (ev.text || "") };
      break;
    case "text.reset":
      // The reply failed its review and is being written again: what it said so far is taken back.
      msgs[lastIdx] = {
        ...withoutCompacting(bubble), content: "",
        ...(ev.hook && ev.hook.title ? { rewrites: (bubble.rewrites || []).concat({ title: ev.hook.title, after: (bubble.tools || []).length }) } : {}),
      };
      break;
    case "thinking.delta":
      msgs[lastIdx] = { ...withoutCompacting(bubble), thinking: (bubble.thinking || "") + (ev.text || "") };
      break;
    case "turn.admitted":
      // The turn waits behind another on its conversation, and begins when that one ends. A turn nobody started says
      // so on its answer, and a wake's message is drawn as its source.
      if (ev.queuedBehind) msgs[lastIdx] = { ...msgs[lastIdx], waiting: ev.ahead || 1 };
      if (ev.unattended || ev.source) return markRun(msgs, { unattended: !!ev.unattended, source: ev.source });
      break;
    case "input.delivered": {
      // A message the person sent while the turn ran reached it: drawn as theirs, within the answer it reached, after the
      // part of the reply already written when it did.
      const written = (bubble.content || "").trimEnd().length;
      const steer = { text: ev.text || "", inputId: ev.inputId, messageId: ev.messageId };
      msgs[lastIdx] = { ...bubble, steers: (bubble.steers || []).concat(written > 0 ? { ...steer, replyAt: written } : steer) };
      break;
    }
    case "turn.gated":
      // The todo gate sent the reply back and the turn goes on: a step of the answer's work, after the calls so far.
      // A gate of any other name is none this chat draws.
      if (ev.gate !== "todo") break;
      msgs[lastIdx] = { ...bubble, gates: (bubble.gates || []).concat({ gate: ev.gate, open: ev.open || [], after: (bubble.tools || []).length }) };
      break;
    case "turn.resumed":
      // The turn picks up where a restart of the assistant left it.
      msgs[lastIdx] = { ...bubble, resumes: (bubble.resumes || []).concat({ after: (bubble.tools || []).length }) };
      break;
    case "memory.used":
      // The saved entries the harness put beside the person's message, before the answer: a step of the answer's work.
      msgs[lastIdx] = { ...bubble, memoryUses: memoryUses(ev.entries) };
      break;
    case "past.found":
      // What the harness found in other conversations for the person's message, before the answer.
      msgs[lastIdx] = { ...bubble, pastFound: pastTurns(ev.turns) };
      break;
    case "context.compacting":
      // The context is being reduced to fit the window; `summarizing` is the stage that can take
      // seconds. The next frame of any other kind ends the wait.
      msgs[lastIdx] = { ...bubble, compacting: ev.stage === "summarizing" ? "summarizing" : "clearing" };
      break;
    case "tool.started": {
      // A question is drawn as a question, not as a tool row.
      if (ev.tool === ASK_QUESTION) break;
      // A call told of again while it runs is the same row: its name or its arguments were not whole before.
      const told = (bubble.tools || []).find(t => t.id === ev.callId && t.state === "pending");
      if (told) {
        msgs[lastIdx] = { ...bubble, tools: bubble.tools.map(t => (t === told ? { ...toolRow(ev.callId, ev), startedAt: told.startedAt } : t)) };
        break;
      }
      const startTools = (bubble.tools || []).concat({ ...toolRow(ev.callId, ev), startedAt: Date.now() });
      msgs[lastIdx] = { ...withoutCompacting(bubble), tools: startTools };
      // A call that draws a picture is a picture from the moment it begins, with the job it asked for.
      if (ev.tool === GENERATE_IMAGE) {
        msgs[lastIdx].pictures = (bubble.pictures || []).concat(
          pendingPicture({ callId: ev.callId, job: jobOfArguments(ev.arguments) }));
      }
      break;
    }
    case "plan.updated":
      msgs[lastIdx] = { ...bubble, todos: todosOf(ev) || [] };
      break;
    case "picture.shown": {
      // A picture the agent put in its answer stands after what it had written by then.
      const shown = { ...ev.picture, replyAt: (bubble.content || "").trimEnd().length };
      msgs[lastIdx] = { ...withoutCompacting(bubble), shown: (bubble.shown || []).concat(shown) };
      break;
    }
    case "tool.progress": {
      // A long-running tool narrates its own sub-steps before its result lands. A step is keyed by
      // `key` when the frame carries one, else by the call and the words, since a frame names no step
      // otherwise. A fresh key is appended as "active" after every OTHER active step is checked off
      // "done", which is what gives the live check-them-off effect. A repeat of the same key (a repair
      // loop re-entering a step) re-activates it in place rather than duplicating the row.
      const key = ev.key != null ? ev.key : (ev.callId != null ? ev.callId + ":" : "") + (ev.text || "");
      const prevSteps = bubble.steps || [];
      /** @type {import("./types.js").StepRow[]} */
      const steps = prevSteps.map(s => s.status === "active" ? { ...s, status: "done" } : s);
      const idx = steps.findIndex(s => s.key === key);
      /** @type {import("./types.js").StepRow} */
      const entry = { key, label: ev.text || "", status: "active" };
      if (idx >= 0) steps[idx] = entry; else steps.push(entry);
      msgs[lastIdx] = { ...bubble, steps };
      break;
    }
    case "tool.success":
    case "tool.failed": {
      const res = settledBy(ev);
      const resTools = (bubble.tools || []).slice();
      let k = resTools.length - 1;
      while (k >= 0 && !(resTools[k].id === res.id && resTools[k].state === "pending")) k--;
      if (k >= 0) {
        const { startedAt, ...started } = resTools[k];
        resTools[k] = settleRow(started, res);
      } else if (res.tool !== ASK_QUESTION) {
        // A result whose start this surface never saw is drawn from the result alone.
        resTools.push(settleRow(toolRow(res.id, res), res));
      }
      let next = { ...bubble, tools: resTools };
      // Progress steps carry no id to match against the call's, so the stepping tool's own result is what
      // checks off whatever is still active (normally just the last step).
      if (bubble.steps && bubble.steps.length && res.result && res.result.tool === "create_blueprint") {
        next = { ...next, steps: bubble.steps.map(s => s.status === "active" ? { ...s, status: "done" } : s) };
      }
      // The picture tool's result is the picture, which the chat draws itself: it is no product's card.
      if (res.tool === GENERATE_IMAGE) {
        next = { ...next, pictures: settlePictures(bubble.pictures, res) };
        msgs[lastIdx] = next;
        break;
      }
      // A monitor the assistant made is a card of the chat's own, read live; stopping one draws none.
      if (res.tool === MONITOR) {
        if (isMonitor(res.result) && !res.result.endedAt) next = { ...next, monitors: withMonitor(bubble.monitors, res.result) };
        msgs[lastIdx] = next;
        break;
      }
      // A sub-agent the assistant started is a card of the chat's own, read live; a follow-up adds none.
      if (res.tool === SUBAGENT_TOOL) {
        if (isSubagent(res.result) && !res.result.asked) next = { ...next, subagents: withSubagent(bubble.subagents, res.result) };
        msgs[lastIdx] = next;
        break;
      }
      const note = memoryNote(res.result);
      if (note) {
        next = { ...next, memories: (bubble.memories || []).concat(note) };
      } else if (res.result && res.tool !== TODOWRITE) {
        // The todo list is the chat's own: drawn above the composer, never as a product's card.
        const card = profile.adaptCard(res.result);
        // Hold the card back until the turn finishes streaming (see promotePendingCards).
        if (card) next = { ...next, pendingCards: (bubble.pendingCards || []).concat(card) };
      }
      msgs[lastIdx] = next;
      break;
    }
    case "image.queued":
    case "image.progress":
    case "image.ready":
    case "image.failed":
      msgs[lastIdx] = { ...withoutCompacting(bubble), pictures: advancePictures(bubble.pictures, ev) };
      break;
    case "turn.error": {
      // A turn-ending error strands any still-active progress steps — check them off so the stepper
      // doesn't sit spinning forever. Whatever the answer had already said stays; the reason is
      // carried beside it, for the answer to state under that text.
      let base = withoutCompacting(bubble);
      if (bubble.steps && bubble.steps.some(s => s.status === "active")) {
        base = { ...base, steps: bubble.steps.map(s => s.status === "active" ? { ...s, status: "done" } : s) };
      }
      // A stop is the person's act, not a failure; a turn cut off by a call nobody answered is said so beside its text.
      const ended = ev.code === "cancelled"
        ? { ...base, ended: "stopped", endedAt: Date.now() }
        : ev.code === "interrupted"
          ? { ...base, ended: "cutoff", errorText: ev.message || "", endedAt: Date.now(), ...(ev.hook ? { brokenBy: ev.hook } : {}) }
          : { ...base, error: true, errorText: ev.message || "The assistant failed.", endedAt: Date.now() };
      msgs[lastIdx] = promotePendingCards(ended);
      return formsEnded(msgs);
    }
    case "command.proposed":
      // A new draft (an initial one or a refinement) supersedes any earlier draft still open for
      // review — that older card's token and content are stale, so it is retired to a read-only
      // "superseded" state rather than left as a second live editor that could also be saved. Only
      // editable ("proposed") drafts are retired; one mid-finalize ("verifying") is left alone.
      if (ev.verb === "blueprint") {
        for (let k = 0; k < msgs.length; k++) {
          if (msgs[k].role === "command" && msgs[k].verb === "blueprint" && msgs[k].bpState === "proposed")
            msgs[k] = { ...msgs[k], bpState: "superseded" };
        }
      }
      msgs.splice(lastIdx, 0, proposalMessage(ev, profile));
      break;
    case "tool.confirmation":
      // An action a tool proposed and left waiting on the person. Held with the same shape a stored
      // conversation restates it in, so the card reads the same live and after a reload.
      msgs.splice(lastIdx, 0, waitingProposal(ev.confirmation, ev.callId));
      break;
    case "question":
      msgs.splice(lastIdx, 0, questionMessage(ev));
      break;
    case "permission.asked":
      // A call waits on the person: drawn beside the turn, answerable until it is answered or the turn ends.
      if (!msgs.some(m => m.role === "ask" && m.requestId === ev.request.requestId)) {
        msgs.splice(lastIdx, 0, askMessage({ ...ev.request, turnId: ev.turnId, notifyAfter: ev.notifyAfter }));
      }
      break;
    case "form.asked":
      if (!msgs.some(m => m.role === "form" && m.requestId === ev.request.requestId)) msgs.splice(lastIdx, 0, formMessage(ev.request));
      break;
    case "turn.final": {
      let done = { ...withoutCompacting(bubble), endedAt: Date.now() };
      // The turn ended without every progress step's owning result arriving in band (a dropped
      // frame) — check off whatever is still active.
      if (bubble.steps && bubble.steps.some(s => s.status === "active")) {
        done = { ...done, steps: bubble.steps.map(s => s.status === "active" ? { ...s, status: "done" } : s) };
      }
      if (ev.text) done = { ...done, content: ev.text };
      if (ev.usage) done = { ...done, usage: ev.usage };
      // The id the assistant recorded this turn under, so the answer can be rated the moment it lands
      // rather than only after a reload. 0/absent means the turn was not persisted and is not
      // addressable.
      if (ev.recordId) done = { ...done, turnId: ev.recordId };
      // The turns of other conversations the answer drew on, which are cards under it.
      const drewOn = pastTurns(ev.past);
      if (drewOn.length) done = { ...done, past: drewOn };
      // The loop guard or the step limit ended it: the reply says why, and the answer closes on that.
      if (ev.outcome === "capHit") done = { ...done, ended: "capHit" };
      done = { ...done, ts: Date.now() };
      // Streaming is over — reveal the cards below the finished answer.
      msgs[lastIdx] = promotePendingCards(done);
      let start = lastIdx;
      while (start > 0 && ["command", "question", "ask", "form"].includes(msgs[start - 1].role)) start--;
      // An ask still open when its turn ends was rejected with it.
      for (let k = 0; k < msgs.length; k++) if (msgs[k].role === "ask" && msgs[k].state === "open") msgs[k] = { ...msgs[k], state: "ended" };
      if (start < lastIdx) {
        const bub = msgs[lastIdx];
        const cards = msgs.slice(start, lastIdx);
        msgs.splice(start, lastIdx - start + 1, bub, ...cards);
      }
      return formsEnded(msgs);
    }
    default:
      break;
  }
  return msgs;
}

// ---------- conversation history rebuild ----------
// One proposal card, built the same way whether the frame arrived live on the turn that staged it or
// was restated by a conversation load while it was still waiting.
//
// Built in ONE place on purpose. A restated proposal that rendered even slightly differently from a
// live one would be a second answer to "what is this action", and the surface most likely to see the
// restated form is the one arriving via a notification — the surface with the least context.
/**
 * One proposal card from a product's `command.proposed` frame or a conversation's restated pending proposal.
 * @param {import("./types.js").CommandProposedFrame} ev
 * @param {import("./types.js").Profile} [profile]
 * @returns {import("./types.js").Message}
 */
function proposalMessage(ev, profile = NO_PROFILE) {
  return {
    role: "command",
    // A conversation-unique correlation handle minted here rather than the frame's id: the
    // assistant's command.proposed id is a per-turn counter that restarts each turn, so two drafts in
    // one conversation collide on it. The id is only ever used here, to correlate proposed with its
    // outcome (redeeming authorizes with the token, never the id), so a fresh uid keeps each card's
    // patches scoped to that card.
    cmdId: uid(),
    verb: ev.verb,
    subjectId: ev.subject ? ev.subject.id : null,
    subjectResource: (ev.subject && ev.subject.resource) || "server",
    // A name the person asked the result to be given, when the action makes something new.
    instanceName: ev.instanceName || null,
    confirm: ev.confirm || (profile.proposalLabel(ev.verb) + "?"),
    reason: ev.reason || null,
    // A file the action writes carries a { path, proposedContent } preview, so the card can show the
    // exact change before it is accepted; null for every other verb.
    file: ev.file || null,
    // The confirmation token that redeems the action, and a draft's starting content.
    token: ev.token || null,
    draftYaml: ev.configValue ?? null,
    // A draft card is a small state machine (proposed → verifying → verified|failed, looping back to
    // proposed when a repair runs out); the surface patches bpState onto this message as its save
    // round-trip resolves. It starts at the review checkpoint.
    bpState: ev.verb === "blueprint" ? "proposed" : undefined,
    state: "proposed",
  };
}

// ---------- branches ----------
// A fork is a conversation that holds everything before a message of another, or everything through one of its
// answers, and continues from there. The cut is the record id of the last turn it keeps; absent, it keeps nothing.
// An edit or a retry rewinds a conversation in place with the same cut, `0` keeping nothing.

/** @param {import("./types.js").HistoryEntry | null | undefined} e */
const recordOf = (e) => (e ? (e.recordId || e.turnId) : undefined);

/**
 * The index of the entry that is the last one a cut keeps, or -1 when the cut keeps nothing or names
 * an entry the history does not hold.
 * @param {import("./types.js").HistoryEntry[]} entries
 * @param {number | undefined} through
 * @returns {number}
 */
function cutIndex(entries, through) {
  if (through == null) return -1;
  return entries.findIndex((e) => recordOf(e) != null && String(recordOf(e)) === String(through));
}

/**
 * Where a branch's marker stands among the history's entries: before the first entry the branch wrote
 * itself, which is the one after the cut.
 * @param {import("./types.js").HistoryEntry[]} entries
 * @param {import("./types.js").BranchedFrom} from
 * @returns {number}
 */
function markerSlot(entries, from) {
  if (from.throughRecordId == null) return 0;
  const cut = cutIndex(entries, from.throughRecordId);
  if (cut >= 0) return cut + 1;
  const own = entries.findIndex((e) => e && !e.conversationId);
  return own >= 0 ? own : entries.length;
}

/**
 * The entry whose message follows each branch's cut, with the branches that part there.
 * @param {import("./types.js").HistoryEntry[]} entries
 * @param {import("./types.js").BranchTo[] | undefined} branches
 * @returns {Map<number, import("./types.js").BranchTo[]>}
 */
function branchSlots(entries, branches) {
  const slots = new Map();
  for (const b of branches || []) {
    if (!b) continue;
    const cut = b.throughRecordId == null ? -1 : cutIndex(entries, b.throughRecordId);
    if (b.throughRecordId != null && cut < 0) continue;
    const at = entries.findIndex((e, i) => i > cut && e && e.kind !== "checkpoint" && e.turn);
    if (at < 0) continue;
    slots.set(at, (slots.get(at) || []).concat(b));
  }
  return slots;
}

/**
 * The record id of the last turn a fork from the message at `index` keeps: the nearest recorded
 * answer before it, or undefined when nothing recorded comes first.
 * @param {import("./types.js").Message[]} messages
 * @param {number} index
 * @returns {number | undefined}
 */
function branchCut(messages, index) {
  for (let i = index - 1; i >= 0; i--) {
    const m = messages[i];
    if (m && m.role === "assistant" && m.turnId != null) return m.turnId;
  }
  return undefined;
}

/**
 * The last turn a rewind to the message at `index` keeps, as `rewindThrough` sends it: the nearest recorded
 * answer before the message, or `0` when nothing recorded comes first and so nothing is kept.
 * @param {import("./types.js").Message[]} messages
 * @param {number} index
 * @returns {number}
 */
function rewindCut(messages, index) {
  const cut = branchCut(messages, index);
  return cut === undefined ? 0 : cut;
}

/**
 * The message an answer replies to: the nearest person's message before it, or -1.
 * @param {import("./types.js").Message[]} messages
 * @param {number} index The answer's place in the transcript.
 * @returns {number}
 */
function askedBy(messages, index) {
  for (let i = index - 1; i >= 0; i--) if (messages[i] && messages[i].role === "user") return i;
  return -1;
}

/**
 * A stored conversation's entries rebuilt into transcript messages. A fork's `branchedFrom` puts its
 * marker where the two chats part, and an original's `branches` put theirs under the message each was
 * sent from.
 * @param {import("./types.js").HistoryEntry[] | undefined} entries
 * @param {import("./types.js").Profile} [profile]
 * @param {{ branchedFrom?: import("./types.js").BranchedFrom | null, branches?: import("./types.js").BranchTo[] }} [branching]
 * @returns {import("./types.js").Message[]}
 */
function scaffoldHistory(entries, profile = NO_PROFILE, branching = {}) {
  const out = [];
  if (!Array.isArray(entries)) return out;
  const from = branching.branchedFrom || null;
  const fromSlot = from ? markerSlot(entries, from) : -1;
  const toSlots = branchSlots(entries, branching.branches);
  const fromMarker = () => out.push({ role: "branchFrom", from });
  entries.forEach((e, ei) => {
    if (from && ei === fromSlot) fromMarker();
    if (!e) return;
    if (e.kind === "checkpoint") {
      out.push({ role: "checkpoint", label: "Conversation compacted to save context", at: e.createdAt });
      return;
    }
    // A line the harness tells the person in the conversation, such as work that waits until they sign in again.
    if (e.kind === "notice" && e.word) { out.push(wordMessage(e.word, e.createdAt)); return; }
    if (e.kind === "notice") {
      if (e.notice) out.push({ role: "notice", label: e.notice, at: e.createdAt });
      return;
    }
    // A permission the person allowed in this conversation or took back, as a quiet line among the turns.
    if (e.kind === "rule") {
      const r = e.rule;
      if (r && typeof r.permission === "string") {
        out.push({ role: "rule", permission: r.permission, title: r.title || "", allowed: r.allowed === true, at: e.createdAt });
      }
      return;
    }
    // What a memory review of the conversation remembered and forgot, as one line that opens the lines with their sources.
    if (e.kind === "review") {
      const review = e.review || { remembered: [], forgotten: [] };
      const lines = (list) => (Array.isArray(list) ? list : []).map(l => (l.from ? { key: l.key, text: l.text || "", from: l.from } : { key: l.key, text: l.text || "" }));
      const remembered = lines(review.remembered);
      const forgotten = lines(review.forgotten);
      if (remembered.length || forgotten.length) out.push({ role: "review", id: "review:" + ei, remembered, forgotten, at: e.createdAt });
      return;
    }
    const t = e.turn;
    if (!t) return;
    const userMsg = { role: "user", content: t.prompt || "" };
    // A picture the person's form drew is their message and the picture, and has no answer.
    if (isFormJob(t)) {
      userMsg.picture = pictureOfStoredCall(t.tools[0], "h" + ei + "_0");
      if (e.startedAt) userMsg.ts = Date.parse(e.startedAt) || undefined;
      out.push(userMsg);
      return;
    }
    if (Array.isArray(t.attachments) && t.attachments.length > 0) userMsg.attachments = t.attachments;
    if (e.edited) userMsg.edited = true;
    if (e.startedAt) userMsg.ts = Date.parse(e.startedAt) || undefined;
    // A continuation has no prompt: the person asked nothing, so there is no message of theirs to draw.
    const continuation = t.continues != null && !t.prompt;
    if (!continuation) out.push(userMsg);
    const parted = toSlots.get(ei);
    if (parted) out.push({ role: "branchTo", branches: parted });
    /** @type {import("./types.js").Message} */
    const bubble = { role: "assistant", content: t.final || "", ts: Date.parse(e.createdAt) || undefined };
    // How long the answer took, as the assistant recorded it: from the prompt arriving to the entry
    // being written.
    const started = Date.parse(e.startedAt);
    if (started && bubble.ts) { bubble.startedAt = started; bubble.endedAt = bubble.ts; }
    // A turn of the history has ended, also where nothing says when.
    else bubble.recorded = true;
    // The turn's durable id and the verdict already on it. History is the bulk of any corpus, so
    // without these a replayed answer could never be rated — only the newest one could.
    const recorded = e.recordId || e.turnId;
    if (recorded) bubble.turnId = recorded;
    if (e.feedback && e.feedback.rating) {
      bubble.feedback = { rating: e.feedback.rating, note: e.feedback.note || null };
    }
    if (t.thinking) bubble.thinking = t.thinking;
    if (t.usage) bubble.usage = t.usage;
    if (t.unattended) bubble.unattended = true;
    // An unattended run that replied `[SILENT]` had nothing to tell the person; the transcript folds it into a quiet line.
    if (t.silent) bubble.silent = true;
    // A wake's message is drawn as its source rather than as the person's.
    if (t.source) { bubble.source = t.source; userMsg.source = t.source; }
    if (continuation) bubble.continues = true;
    if (Array.isArray(t.steers) && t.steers.length) {
      bubble.steers = t.steers.map(s => (typeof s.replyAt === "number"
        ? { text: s.text || "", messageId: s.messageId, replyAt: s.replyAt }
        : { text: s.text || "", messageId: s.messageId }));
    }
    const gates = Array.isArray(t.gates) ? t.gates.filter(g => g.gate === "todo") : [];
    if (gates.length) bubble.gates = gates.map(g => ({ gate: g.gate, open: g.open || [], after: g.after || 0 }));
    const answered = Array.isArray(t.hooks) ? t.hooks : [];
    const again = answered.filter(h => h.answer === "taken-back");
    if (again.length) bubble.rewrites = again.map(h => ({ title: h.title, after: h.after || 0 }));
    const broke = t.outcome === "interrupted" ? answered.find(h => h.answer === "broke") : undefined;
    if (broke) bubble.brokenBy = broke;
    if (Array.isArray(t.resumes) && t.resumes.length) bubble.resumes = t.resumes.map(r => ({ after: r.after || 0 }));
    const beside = memoryUses(t.memories);
    if (beside.length) bubble.memoryUses = beside;
    const found = pastTurns(t.pastFound);
    if (found.length) bubble.pastFound = found;
    const drewOn = pastTurns(t.past);
    if (drewOn.length) bubble.past = drewOn;
    if (t.outcome === "capHit") bubble.ended = "capHit";
    else if (t.outcome === "cancelled") bubble.ended = "stopped";
    else if (t.outcome === "interrupted") bubble.ended = "cutoff";
    else if (t.outcome === "unfinished") bubble.ended = "unfinished";
    // A question is drawn as a question: one the assistant asked is not a tool it used, and the questions a tool of
    // its server put to the person stand beside that tool's row. The call that asked is the turn's last word when
    // nothing follows it.
    const calls = Array.isArray(t.tools) ? t.tools : [];
    const used = calls.filter(tl => tl && tl.tool !== ASK_QUESTION);
    /** @type {import("./types.js").ToolRow[]} */
    const tools = used.map((tl, ti) => settleRow(toolRow("h" + ei + "_" + ti, tl),
      { ...tl, result: tl.card || tl.result, allowedHere: !!(tl.permission && tl.permission.reply === "here"),
        hook: tl.hook }));
    if (tools.length) bubble.tools = tools;
    if (t.todos) bubble.todos = todosOf(t) || [];
    if (Array.isArray(t.shown) && t.shown.length) bubble.shown = t.shown;
    if (t.plan && t.plan.text) bubble.plan = t.plan;
    const pictures = used
      .map((tl, ti) => (tl.tool === GENERATE_IMAGE ? pictureOfStoredCall(tl, "h" + ei + "_" + ti) : null))
      .filter(Boolean);
    if (pictures.length) bubble.pictures = pictures;
    const memories = used.map(tl => memoryNote(tl.card || tl.result)).filter(Boolean);
    if (memories.length) bubble.memories = memories;
    const watching = monitorsMade(used.map(tl => ({ tool: tl.tool, result: tl.card || tl.result })));
    if (watching.length) bubble.monitors = watching;
    const handed = subagentsMade(used.map(tl => ({ tool: tl.tool, result: tl.card || tl.result })));
    if (handed.length) bubble.subagents = handed;
    const cards = used
      .filter(tl => isProductResult(tl.tool, tl.card || tl.result))
      .map(tl => profile.adaptCard(tl.card || tl.result))
      .filter(Boolean);
    if (cards.length) bubble.cards = cards;
    if (!t.final && t.outcome && !["ok", "cancelled", "interrupted", "capHit", "unfinished"].includes(t.outcome)) {
      bubble.error = true; bubble.errorText = "This turn didn’t complete.";
    }
    const asked = calls.map(c => ({ questions: questionsOf(c) })).filter(a => a.questions);
    // An answerless turn that only asked has nothing of its own to draw.
    const blank = !bubble.content && !bubble.thinking && !tools.length && !cards.length && !pictures.length && !handed.length && !bubble.error
      && !bubble.steers && !bubble.shown && !bubble.plan && !bubble.ended;
    if (!(asked.length && blank)) out.push(bubble);
    asked.forEach(a => out.push(questionMessage(
      { id: "h" + ei, questions: a.questions }, ei === entries.length - 1 ? "open" : "asked")));
    // What a call asked the person stands beside the turn, answered as it was. A call the conversation's own rules let
    // run asked nobody: its row says so.
    used.forEach(tl => {
      const p = tl.permission;
      if (p && p.request && p.reply !== "here") out.push(askMessage({ ...p.request, message: p.message, source: p.source, repliedAt: p.repliedAt }, p.reply || "ended"));
    });
    (t.forms || []).forEach(f => out.push(f.state === "open" ? formMessage(f) : { ...formMessage(f), state: f.state, given: f.content, repliedAt: f.repliedAt }));
    used.forEach((tl, ti) => {
      const c = tl.confirmation;
      if (!c) return;
      out.push(waitingProposal(c, tools[ti].id));
      const waiting = out[out.length - 1];
      // A decision on a record the conversation inherits is taken against the conversation that made it.
      if (e.conversationId) waiting.conversationId = e.conversationId;
      // What became of it rides on the confirmation, or beside it on the tool.
      const resolution = c.resolution || tl.resolution;
      if (resolution) {
        const settled = settleProposal(out, c.handle, resolution, profile);
        out.length = 0;
        out.push(...settled);
      } else if (waiting.kind === "proposal" && c.expiresAt && Date.parse(c.expiresAt) <= Date.now()) {
        // A proposal left past its window lapses; a change or an edit waits on the person for as long as it takes.
        waiting.state = "expired";
      }
    });
  });
  if (from && fromSlot >= entries.length) fromMarker();
  return out;
}

// The transcript, plus whatever is still awaiting approval in it.
//
// The proposals go at the END rather than beside the turn that staged them: the assistant reports them
// as the conversation's outstanding set, not as part of any turn's record, and a conversation runs one
// turn at a time — so the last thing said is the thing they belong to. Placing them anywhere else
// would mean inventing an association the assistant never stated.
/**
 * The transcript of a conversation read from the assistant, plus the proposals still waiting in it.
 * @param {import("./types.js").ConversationDetail | null | undefined} data
 * @param {import("./types.js").Profile} [profile]
 * @returns {import("./types.js").Message[]}
 */
function scaffoldConversation(data, profile = NO_PROFILE) {
  const out = scaffoldHistory(data && data.entries, profile, data || {});
  const pending = (data && data.pending) || [];
  for (const ev of pending) out.push(proposalMessage(ev, profile));
  return out;
}

/**
 * The usage of the newest assistant answer that carries one.
 * @param {import("./types.js").Message[] | null | undefined} messages
 * @returns {import("./types.js").Usage | null}
 */
function latestUsage(messages) {
  if (!Array.isArray(messages)) return null;
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m && m.role === "assistant" && m.usage) return m.usage;
  }
  return null;
}

// One conversation as the ASSISTANT states it, turned into a row this surface holds. The listing path
// and the create path (`/new` answers with the row it made) both come through here, so a chat adopted
// the moment it is started and the same chat read back later are the same object — including its
// name, which is the assistant's either way.
//
// `loaded: false` marks the transcript as not yet fetched, which is true of both: a fresh chat has no
// transcript and a listed one has not been read.
/**
 * One conversation as the assistant states it, turned into a row this surface holds.
 * @param {import("./types.js").ConversationInfo} s
 * @param {string} [hostId] the assistant that holds it
 * @returns {import("./types.js").Conversation}
 */
function adoptServerConversation(s, hostId) {
  return {
    id: s.id,
    title: s.title || NEW_CHAT_TITLE,
    messages: [],
    created: Date.parse(s.createdAt) || 0,
    lastActivity: Date.parse(s.lastActivityAt) || 0,
    turns: typeof s.turnCount === "number" ? s.turnCount : undefined,
    think: typeof s.think === "boolean" ? s.think : undefined,
    branchedFrom: s.branchedFrom || undefined,
    ...(s.subagent ? { subagent: s.subagent } : {}),
    subagentsWorking: s.subagentsWorking || 0,
    subagentAsking: s.subagentAsking === true,
    hostId,
    remote: true,
    loaded: false,
  };
}

// ---------- the list, with branches under their originals ----------
/**
 * One row of the conversation list.
 * @typedef {object} ConversationRow
 * @property {import("./types.js").Conversation} convo
 * @property {number} depth 0 for a chat on its own or an original, 1 for a branch of it, and so on
 */

/**
 * The conversation list as it is drawn: each branch directly under the chat it came from and each sub-agent under the
 * conversation that started it, indented by how far it is from the original. The list arrives newest activity first, and a family (an original
 * with everything branched from it) takes the place of its newest member, so a busy branch brings its
 * original up with it. A branch whose original is deleted or not in the list stands at the top level.
 * @param {import("./types.js").Conversation[]} convos
 * @returns {ConversationRow[]}
 */
function groupConversations(convos) {
  const byId = new Map(convos.map((c) => [c.id, c]));
  const order = new Map(convos.map((c, i) => [c.id, i]));
  /** @type {Map<string, import("./types.js").Conversation[]>} */
  const children = new Map();
  const roots = [];
  for (const c of convos) {
    // A sub-agent stands under the conversation that started it, a branch under the chat it came from.
    const parent = c.subagent ? byId.get(c.subagent.parentId)
      : c.branchedFrom && !c.branchedFrom.deleted ? byId.get(c.branchedFrom.conversationId) : undefined;
    if (parent && parent !== c) children.set(parent.id, (children.get(parent.id) || []).concat(c));
    else roots.push(c);
  }
  /** @type {Map<string, number>} */
  const first = new Map();
  const reach = (c, seen) => {
    if (first.has(c.id)) return first.get(c.id);
    if (seen.has(c.id)) return order.get(c.id);
    seen.add(c.id);
    const at = Math.min(order.get(c.id), ...(children.get(c.id) || []).map((k) => reach(k, seen)));
    first.set(c.id, at);
    return at;
  };
  const byPlace = (a, b) => reach(a, new Set()) - reach(b, new Set());
  /** @type {ConversationRow[]} */
  const rows = [];
  const placed = new Set();
  const place = (c, depth) => {
    if (placed.has(c.id)) return;
    placed.add(c.id);
    rows.push({ convo: c, depth });
    (children.get(c.id) || []).slice().sort(byPlace).forEach((k) => place(k, depth + 1));
  };
  roots.sort(byPlace).forEach((c) => place(c, 0));
  // A ring of branches has no original to start from: each stands on its own.
  convos.forEach((c) => place(c, 0));
  return rows;
}

/**
 * The style that indents a list row by how far it is from its original (`--k-branch-depth`, read by
 * the list sheets), or none for a chat that is not a branch. Depth stops growing at three levels.
 * @param {number} depth
 * @returns {import("react").CSSProperties | undefined}
 */
function branchIndent(depth) {
  return depth > 0 ? /** @type {any} */ ({ "--k-branch-depth": Math.min(depth, 3) }) : undefined;
}

/**
 * Reconciles this browser's list with the assistant's: the assistant's names, times, switches and turn counts overwrite; unknown conversations are adopted. Newest activity first.
 * @param {import("./types.js").Conversation[]} local
 * @param {import("./types.js").ConversationInfo[]} serverList
 * @param {string} [hostId]
 * @returns {import("./types.js").Conversation[]}
 */
function mergeServerConversations(local, serverList, hostId) {
  if (!Array.isArray(serverList) || serverList.length === 0) return local;
  const byId = new Map(local.map(c => [c.id, c]));
  const merged = local.slice();
  for (const s of serverList) {
    if (!s || !s.id) continue;
    const existing = byId.get(s.id);
    if (existing) {
      const patch = {};
      // The NAME overwrites, like the switches below and for the same reason: the assistant is what
      // names a conversation, and what is held here is only ever a record of what it last said.
      if (s.title) patch.title = s.title;
      if (s.branchedFrom) patch.branchedFrom = s.branchedFrom;
      // A sub-agent's state and what a parent counts of its sub-agents are the assistant's, so they overwrite; the
      // task and the parent's title, which only a conversation's own history carries, are kept.
      if (s.subagent) patch.subagent = { ...existing.subagent, ...s.subagent };
      patch.subagentsWorking = s.subagentsWorking || 0;
      patch.subagentAsking = s.subagentAsking === true;
      if (!existing.hostId) patch.hostId = hostId;
      // When it was last spoken in OVERWRITES: the assistant holds every surface's turns, and this
      // browser only ever saw its own. A conversation carried on from a phone is stale here by
      // exactly the amount that matters to anything ordering by it.
      const touched = Date.parse(s.lastActivityAt);
      if (touched) patch.lastActivity = touched;
      // The switch OVERWRITES, where everything else above only fills a gap: it is the
      // assistant's, any surface may have moved it since this browser last looked, and what is
      // cached here is only ever a record of where it stood.
      if (typeof s.think === "boolean") patch.think = s.think;
      // The turn count is how a re-read of the listing notices that a conversation grew while this
      // surface was not watching — a stream that was down, or a device only just opened. A transcript
      // is refetched because it demonstrably has more turns in it, never merely because a stream
      // reconnected.
      if (typeof s.turnCount === "number") {
        patch.turns = s.turnCount;
        if (typeof existing.turns === "number" && s.turnCount > existing.turns) patch.stale = true;
      }
      if (Object.keys(patch).length) merged[merged.indexOf(existing)] = { ...existing, ...patch };
    } else {
      merged.push(adoptServerConversation(s, hostId));
    }
  }
  merged.sort((a, b) => (b.lastActivity || b.created || 0) - (a.lastActivity || a.created || 0));
  return merged;
}

export {
  NEW_CHAT_TITLE, conversationTitle,
  conversationsKey, forgetConversations, removeStrays, loadConversations, saveConversations,
  uid, toolLabel, skillTitle, isProductResult, promotePendingCards, reduceTurnFrame, proposalMessage, waitingProposal, settleProposal, askMessage, settleAsk,
  questionMessage, formMessage, settleForm, wordMessage, withPlanPage, answersText,
  scaffoldHistory, scaffoldConversation, latestUsage,
  adoptServerConversation, mergeServerConversations,
  groupConversations, branchIndent, branchCut, rewindCut, askedBy, isConnectionNote, markRun, markSilent, markHeld,
};
