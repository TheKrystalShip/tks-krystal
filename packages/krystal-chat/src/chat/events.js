// A conversation's event subscriptions (wire contract, "Events"): what wakes the conversation that made one when an
// occurrence arrives at the agent's server. The assistant makes, lists and removes its own conversation's with its tools
// (`event_subscribe`, `event_list`, `event_remove`), whose result is the subscription or `{ subscriptions }`; the person
// removes. A subscription names its event type by `eventTitle`, says what it follows in words (`filter`) and keeps its
// latest runs. This module reads the wire shape and names the words the chat draws it in; it holds no state.

import { momentWords } from "./schedules.js";

/** The assistant's tools that make, list and remove a conversation's event subscriptions. */
const EVENT_SUBSCRIBE = "event_subscribe";
const EVENT_LIST = "event_list";
const EVENT_REMOVE = "event_remove";
const EVENT_TOOLS = new Set([EVENT_SUBSCRIBE, EVENT_LIST, EVENT_REMOVE]);

/**
 * Whether a tool result is an event subscription.
 * @param {any} card
 * @returns {card is import("./types.js").EventSubscriptionInfo}
 */
function isEventSubscription(card) {
  return !!card && typeof card.id === "string" && typeof card.event === "string" && typeof card.eventTitle === "string";
}

/**
 * Whether a subscription still stands: not removed.
 * @param {import("./types.js").EventSubscriptionInfo} s
 */
function eventStanding(s) {
  return !s.removedAt;
}

/**
 * How a subscription ended, or null while it stands.
 * @param {import("./types.js").EventSubscriptionInfo} s
 * @returns {string | null}
 */
function eventEnd(s) {
  if (!s.removedAt) return null;
  return s.removedBy === "assistant" ? "Removed by the assistant" : s.removedBy === "server" ? "Ended by the server" : "Removed by you";
}

/**
 * The line a subscription's card carries under its title: the name the person gave it when it differs from the event
 * type's, then what it follows, or how it ended.
 * @param {import("./types.js").EventSubscriptionInfo} s
 */
function eventLine(s) {
  return [s.title && s.title !== s.eventTitle ? s.title : "", s.filter, eventEnd(s)].filter(Boolean).join(" · ");
}

const RUN_WORDS = {
  woke: "woke the conversation", opened: "opened a conversation", truncated: "skipped events", failed: "failed", suspended: "paused",
};

/**
 * A subscription's last run in words ("woke the conversation, 20:00"), or null when none has come.
 * @param {import("./types.js").EventSubscriptionInfo} s
 * @param {number} [now]
 * @returns {string | null}
 */
function eventLastRunWords(s, now = Date.now()) {
  const last = s.runs && s.runs.length ? s.runs[s.runs.length - 1] : null;
  if (!last) return null;
  const at = last.at ? momentWords(last.at, undefined, now) : "";
  return (RUN_WORDS[last.outcome] || last.outcome) + (last.detail && last.outcome !== "woke" ? ", " + last.detail : "") + (at ? " · " + at : "");
}

export {
  EVENT_SUBSCRIBE, EVENT_LIST, EVENT_REMOVE, EVENT_TOOLS, isEventSubscription, eventStanding, eventEnd, eventLine, eventLastRunWords,
};
