// The conversation, as data: how one read from the assistant is rebuilt into a transcript, what this browser keeps of it, and
// how its list of conversations is reconciled with the assistant's. Pure functions, no React.

import { isChange } from "./changes.js";
import {
  ASK_QUESTION, NO_PROFILE, askMessage, changeMessage, isProductResult, memoryNote, memoryUses, monitorsMade, questionMessage,
  questionsOf, settleChange, settleRow, toolRow, wordMessage,
} from "./entries.js";
import { pastTurns } from "./past.js";
import { GENERATE_IMAGE, isFormJob, pictureOfStoredCall } from "./pictures.js";
import { SUBAGENT_TOOL, subagentsMade } from "./subagents.js";
import { applyMessage } from "./turn.js";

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
// anonymous>`) is one any person who signs in next could read, so none is left standing. A copy is a JSON
// array; anything else under such a key, such as the choice of who talks, is no copy and stays.
/** Removes every stored conversation list that is not under a person's key. */
function removeStrays() {
  try {
    for (const key of storedKeys()) {
      if (key.startsWith(KEPT_PREFIX) || !/^[A-Za-z0-9_-]+:chat:/.test(key)) continue;
      if ((localStorage.getItem(key) || "").startsWith("[")) localStorage.removeItem(key);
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

/** A kept conversation without the entries this chat has no drawing for. @param {import("./types.js").Conversation} c */
const drawable = (c) => (c && Array.isArray(c.messages)
  ? { ...c, messages: c.messages.filter(m => m && m.role !== "verify" && (m.role !== "command" || isChange(m))) } : c);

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
    if (raw) return withoutConnectionNotes(JSON.parse(raw)).map(drawable).map(c => (c && c.loaded && (keptBeforeSubagents(c) || keptBeforeCallResults(c)) ? { ...c, stale: true } : c));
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
// is stored reads the attachment back from the assistant instead. What a running answer was `told` is read again with its turn.
const PASSING = new Set(["localUrl", "told"]);
/**
 * @param {string | null} key
 * @param {import("./types.js").Conversation[]} convos
 */
function saveConversations(key, convos) {
  if (!key) return;
  try {
    localStorage.setItem(key, JSON.stringify(withoutConnectionNotes(convos), (k, v) => (PASSING.has(k) ? undefined : v)));
  } catch { /* storage refused */ }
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
    // An agent that tells its history tells it in the protocol's messages, which are read as those of a turn that runs.
    if (t.messages) { out.push(...toldTurn(e, t.messages, profile)); return; }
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
      && !bubble.steers && !bubble.ended;
    if (!(asked.length && blank)) out.push(bubble);
    asked.forEach(a => out.push(questionMessage(
      { callId: "h" + ei, questions: a.questions }, ei === entries.length - 1 ? "open" : "asked")));
    // What a call asked the person stands beside the turn, answered as it was. A call the conversation's own rules let
    // run asked nobody: its row says so.
    used.forEach(tl => {
      const p = tl.permission;
      if (p && p.request && p.reply !== "here") out.push(askMessage({ ...p.request, message: p.message, source: p.source, repliedAt: p.repliedAt }, p.reply || "ended"));
    });
    used.forEach((tl, ti) => {
      const change = tl.confirmation && changeMessage(tl.confirmation, tools[ti].id);
      if (!change) return;
      // A decision on a record the conversation inherits is taken against the conversation that made it.
      if (e.conversationId) change.conversationId = e.conversationId;
      // What became of it rides on the confirmation, or beside it on the tool.
      out.push(...settleChange([change], change.token, tl.confirmation.resolution || tl.resolution));
    });
  });
  if (from && fromSlot >= entries.length) fromMarker();
  return out;
}

/**
 * A turn of the history an agent told, as the chat drew it while it ran.
 * @param {import("./types.js").HistoryEntry} entry
 * @param {import("./types.js").AcpMessage[]} messages
 * @param {import("./types.js").Profile} profile
 * @returns {import("./types.js").Message[]}
 */
function toldTurn({ turn, startedAt, createdAt }, messages, profile) {
  const [began, over] = [Date.parse(startedAt) || undefined, Date.parse(createdAt) || undefined];
  const user = { role: "user", content: turn.prompt || "", ts: began, ...(turn.attachments?.length ? { attachments: turn.attachments } : {}) };
  /** @type {import("./types.js").Message} */
  const answer = { role: "assistant", content: "", ...(turn.unattended ? { unattended: true } : {}) };
  const said = messages.reduce((so, message) => applyMessage(so, message, profile, null), [answer]);
  // A turn of the history has ended, also where nothing says when.
  const when = began && over ? { startedAt: began, endedAt: over, ts: over } : { recorded: true, ts: over };
  return [...(user.content || user.attachments ? [user] : []), ...said.map((m) => (m.role === "assistant" ? { ...m, ...when } : m))];
}

/**
 * The transcript of a conversation read from the assistant.
 * @param {import("./types.js").ConversationDetail | null | undefined} data
 * @param {import("./types.js").Profile} [profile]
 * @returns {import("./types.js").Message[]}
 */
function scaffoldConversation(data, profile = NO_PROFILE) {
  return scaffoldHistory(data && data.entries, profile, data || {});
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
      // The NAME overwrites: the assistant is what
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
  scaffoldHistory, scaffoldConversation, latestUsage,
  adoptServerConversation, mergeServerConversations,
  groupConversations, branchIndent, branchCut, rewindCut, askedBy, isConnectionNote,
};
