// A conversation's own rules: what the assistant may do in it without asking.

/** The permission of the rule that allows every ask in the conversation. */
const EVERY_ASK = "*";

/**
 * Whether a conversation's own rules let a permission through without asking.
 * @param {import("./types.js").ConversationRule[] | null | undefined} rules
 * @param {string} permission
 * @returns {boolean}
 */
function allowsHere(rules, permission) {
  return (rules || []).some((r) => r.allowed && (r.permission === EVERY_ASK || r.permission === permission));
}

export { EVERY_ASK, allowsHere };
