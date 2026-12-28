// What the assistant says of a turn, as the protocol's messages, for tests: each function answers one message, the way the
// assistant itself writes it (`kgsm-docs/systems/assistant/acp.md`, "A site's page").
//
//   const says = assistantSays("t1");
//   says.wrote("Hello");      // → { method: "session/update", params: { sessionId, update } }
//   says.ended({ recordId: 7 });

import { saying } from "./acpRead.js";

/** @typedef {import("../chat/types.js").AcpMessage} AcpMessage */

const text = (words) => ({ type: "text", text: words });
const OPTIONS = [
  { optionId: "once", name: "Allow once", kind: "allow_once" },
  { optionId: "always", name: "Always allow", kind: "allow_always" },
  { optionId: "reject", name: "Reject", kind: "reject_once" },
];

/**
 * @param {string} turnId
 * @param {string} [sessionId] the conversation
 */
export function assistantSays(turnId, sessionId = "c1") {
  const say = (update) => ({ method: "session/update", params: { sessionId, update } });
  const state = (is, turn, more = {}) => say({ sessionUpdate: "state_update", state: is, ...more, ...saying({ turnId, turn }) });
  const call = (/** @type {string} */ callId, /** @type {any} */ facts, /** @type {any} */ more = {}) =>
    say({ sessionUpdate: "tool_call_update", toolCallId: `${turnId}/${callId}`, ...more, ...saying({ call: { callId, ...facts } }) });
  const over = (status) => (/** @type {string} */ callId, /** @type {string} */ name, /** @type {string} */ words, /** @type {any} */ facts = {}) =>
    call(callId, facts, { name, status, content: [{ type: "content", content: text(words) }] });
  return {
    turnId, sessionId,
    /** The turn has begun. @param {{ unattended?: boolean, source?: object }} [facts] */
    began: (facts = {}) => state("running", facts),
    recalled: (/** @type {any[]} */ memories) => state("running", { memories }),
    found: (/** @type {any[]} */ pastFound) => state("running", { pastFound }),
    gated: (/** @type {string} */ gate, /** @type {string[]} */ open = []) => state("running", { gate: { gate, open } }),
    resumed: (/** @type {number} */ after) => state("running", { resumed: after }),
    drew: (/** @type {import("../chat/types.js").PictureCourse} */ picture) => state("running", { picture }),
    wrote: (/** @type {string} */ words) => say({ sessionUpdate: "agent_message_chunk", messageId: `${turnId}/reply`, content: text(words) }),
    spoke: (/** @type {string} */ data, /** @type {string | undefined} */ sentence = undefined, mimeType = "audio/wav") => say({ sessionUpdate: "agent_message_chunk", messageId: `${turnId}/reply`, content: { type: "audio", data, mimeType }, ...saying({ sentence }) }),
    /** What it wrote is taken back, by a hook where one did it. @param {object} [hook] */
    tookBack: (hook) => say({ sessionUpdate: "agent_message", messageId: `${turnId}/reply`, content: [], ...(hook ? saying({ hook }) : {}) }),
    thought: (/** @type {string} */ words) => say({ sessionUpdate: "agent_thought_chunk", messageId: `${turnId}/thought`, content: text(words) }),
    /** A message that waited has reached the turn. @param {string} inputId @param {string} words @param {string} [messageId] */
    received: (inputId, words, messageId = inputId) => say({ sessionUpdate: "user_message", messageId, content: [text(words)], ...saying({ inputId }) }),
    compacting: (/** @type {"clearing" | "summarizing"} */ stage) => say({ sessionUpdate: "compaction_update", compactionId: `${turnId}/compaction`, status: "in_progress", ...saying({ stage }) }),
    compacted: () => say({ sessionUpdate: "compaction_update", compactionId: `${turnId}/compaction`, status: "completed" }),
    /** @param {string} callId @param {string} name @param {{ title?: string, class?: string, arguments?: any }} [given] */
    called: (callId, name, { title, class: kind, arguments: rawInput } = {}) => call(callId, { class: kind }, { name, title, status: "in_progress", rawInput }),
    progressed: (/** @type {string} */ callId, /** @type {string} */ progress) => call(callId, { progress }),
    /** The call ended well, with its words, and its card, outcome and the like. */
    did: over("completed"),
    failed: over("failed"),
    changed: (/** @type {string} */ callId, /** @type {object} */ confirmation) => call(callId, { confirmation }),
    questioned: (/** @type {string} */ callId, /** @type {any[]} */ questions) => call(callId, { questions }),
    /** @param {any} request the harness's ask @param {{ notifyAfter?: string }} [more] @returns {AcpMessage} */
    asked: (request, { notifyAfter } = {}) => ({
      id: request.requestId, method: "session/request_permission", params: {
        sessionId, title: request.title, description: request.summary, subject: { type: "tool_call", toolCall: { toolCallId: `${turnId}/${request.callId}` } },
        options: OPTIONS.filter((o) => o.kind !== "allow_always" || request.always?.length !== 0), ...saying({ turnId, ask: { request, notifyAfter } }),
      },
    }),
    /** How an ask was answered, on whichever surface. @param {string} callId @param {{ requestId: string, reply: string, message?: string, source?: string, repliedAt?: string }} reply */
    answered: (callId, reply) => call(callId, { reply }),
    /** @param {{ text?: string, outcome?: string, recordId?: number, usage?: object, past?: any[] }} [facts] `text` only where it is not what was written */
    ended: (facts = {}) => state("idle", facts, { stopReason: facts.outcome === "capHit" ? "max_turn_requests" : "end_turn" }),
    stopped: () => state("idle", { code: "cancelled" }, { stopReason: "cancelled" }),
    /** It failed. @param {string} code @param {string} message @param {object} [hook] */
    broke: (code, message, hook) => state("idle", { code, hook }, { stopReason: "error", error: { code: -32603, message } }),
  };
}
