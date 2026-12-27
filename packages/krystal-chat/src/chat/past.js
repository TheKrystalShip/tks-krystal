// What was said in the person's other conversations with the assistant, as the chat names it: the turns an answer drew on, and the
// search that found them. A turn is the assistant's `PastTurn`: the conversation, its title, the day, and the start of what was said.

/** The assistant's tool that searches past conversations. */
const SEARCH_CONVERSATIONS = "search_conversations";

/**
 * The past turns a turn that runs or a stored one carries, those that name a conversation. One the conversation shows no more names no turn in it.
 * @param {unknown} turns
 * @returns {import("./types.js").PastTurn[]}
 */
function pastTurns(turns) {
  return (Array.isArray(turns) ? turns : [])
    .filter((t) => t && typeof t.conversationId === "string" && t.conversationId)
    .map((t) => ({
      conversationId: t.conversationId, title: t.title || "", at: t.at,
      ...(t.recordId > 0 ? { recordId: t.recordId } : {}),
      ...(t.said ? { said: t.said } : {}),
      ...(t.deleted === true ? { deleted: true } : {}),
    }));
}

/**
 * The day something was said, in the person's own zone: "14 Oct", with its year when that is not this one.
 * @param {string | number} at
 * @param {{ month?: "short" | "long", now?: number }} [options]
 * @returns {string} empty for a time that does not read
 */
function pastDay(at, { month = "short", now = Date.now() } = {}) {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return "";
  const year = d.getFullYear() === new Date(now).getFullYear() ? {} : { year: /** @type {const} */ ("numeric") };
  return new Intl.DateTimeFormat(undefined, { day: "numeric", month, ...year }).format(d);
}

/**
 * The line under a card's title: the day, and what was said there; that the conversation is gone when it is.
 * @param {import("./types.js").PastTurn} turn
 * @param {number} [now]
 * @returns {string}
 */
function pastLine(turn, now = Date.now()) {
  const day = pastDay(turn.at, { now });
  return [day, turn.deleted ? "Deleted since" : turn.said ? "“" + turn.said + "”" : ""].filter(Boolean).join(" · ");
}

/**
 * How the search of past conversations stands, as the Memory page's row says it.
 * @param {import("./types.js").PastConversations} past
 * @param {number} [now]
 * @returns {string}
 */
function pastStanding(past, now = Date.now()) {
  if (!past.on) return "Off";
  if (past.reading) return "Reading · " + past.reading.read + " of " + past.reading.of;
  if (!past.conversations) return "No conversations yet";
  return past.conversations + (past.conversations === 1 ? " conversation" : " conversations")
    + (past.since ? " since " + pastDay(past.since, { month: "long", now }) : "");
}

/**
 * A transcript whose cards of a conversation that was deleted say so. The same messages when none names it.
 * @param {import("./types.js").Message[]} messages
 * @param {string} conversationId
 * @returns {import("./types.js").Message[]}
 */
function withPastDeleted(messages, conversationId) {
  const names = (/** @type {import("./types.js").Message} */ m) => (m.past || []).some((t) => t.conversationId === conversationId && !t.deleted);
  if (!messages.some(names)) return messages;
  return messages.map((m) => (names(m)
    ? { ...m, past: m.past.map((t) => (t.conversationId === conversationId ? { ...t, said: undefined, deleted: true } : t)) }
    : m));
}

/**
 * The conversations with every card of a deleted one marked. The same list when none names it.
 * @template {{ messages: import("./types.js").Message[] }} T
 * @param {T[]} convos
 * @param {string} conversationId
 * @returns {T[]}
 */
function pastDeletedIn(convos, conversationId) {
  const next = convos.map((c) => {
    const messages = c.messages && withPastDeleted(c.messages, conversationId);
    return messages === c.messages ? c : { ...c, messages };
  });
  return next.some((c, i) => c !== convos[i]) ? next : convos;
}

export { SEARCH_CONVERSATIONS, pastDay, pastDeletedIn, pastLine, pastStanding, pastTurns, withPastDeleted };
