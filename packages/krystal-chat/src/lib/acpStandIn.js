// The assistant's end of a site's connection, for a site's own tests: `createAssistantClient` speaks to it as to the
// assistant. A test tells a turn in the chat's own frames, and what the page is sent is what the assistant would send.
//
//   const standIn = createAcpStandIn({ onMessage: (message) => "t1" });      // the turn it begins, or null for one that waits
//   POST /acp          → answer `standIn.ticket()`
//   GET /acp?ticket=…  → const receive = standIn.connect({ send, close });   // then `receive` each text frame of the page's
//   standIn.tell("c1", "t1", { type: "text.delta", text: "Hello" });

const OURS = "thekrystalship.com/";
const beside = (message, name) => message?._meta?.[OURS + name];
const saying = (values) => ({ _meta: Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined).map(([name, value]) => [OURS + name, value])) });
const text = (words) => ({ type: "text", text: words });

/** What a frame of a turn is on the connection. */
function updateOf(turnId, { type, seq: _, conversationId: __, ...frame }) {
  const state = (state, turn, more) => ({ sessionUpdate: "state_update", state, ...more, ...saying({ turnId, turn }) });
  const call = (/** @type {any} */ { callId, ...facts }, /** @type {any} */ more = {}) => ({ sessionUpdate: "tool_call_update", toolCallId: `${turnId}/${callId}`, ...more, ...saying({ call: { callId, ...facts } }) });
  switch (type) {
    case "turn.admitted": return state("running", { unattended: frame.unattended, source: frame.source });
    case "memory.used": return state("running", { memories: frame.entries });
    case "past.found": return state("running", { pastFound: frame.turns });
    case "turn.gated": return state("running", { gate: frame });
    case "turn.resumed": return state("running", { resumed: frame.after });
    case "image.queued": case "image.progress": case "image.ready": case "image.failed": return state("running", { picture: { state: type.slice(6), ...frame } });
    case "text.delta": return { sessionUpdate: "agent_message_chunk", messageId: `${turnId}/reply`, content: text(frame.text) };
    case "text.reset": return { sessionUpdate: "agent_message", messageId: `${turnId}/reply`, content: [], ...saying({ hook: frame.hook }) };
    case "thinking.delta": return { sessionUpdate: "agent_thought_chunk", messageId: `${turnId}/thought`, content: text(frame.text) };
    case "input.delivered": return { sessionUpdate: "user_message", messageId: frame.messageId, content: [text(frame.text)], ...saying({ inputId: frame.inputId }) };
    case "context.compacting": return { sessionUpdate: "compaction_update", compactionId: `${turnId}/compaction`, status: "in_progress", ...saying({ stage: frame.stage }) };
    case "tool.started": return call({ callId: frame.callId, class: frame.class }, { name: frame.tool, title: frame.title, status: "in_progress", rawInput: frame.arguments });
    case "tool.progress": return call({ callId: frame.callId, progress: frame.text });
    case "tool.success": case "tool.failed": {
      const { tool, text: words, ...facts } = frame;
      return call(facts, { name: tool, status: type === "tool.success" ? "completed" : "failed", content: [{ type: "content", content: text(words) }] });
    }
    case "tool.confirmation": case "question": return call(frame);
    case "permission.replied": { const { callId, turnId: _turn, ...reply } = frame; return call({ callId, reply }); }
    case "turn.final": return state("idle", frame, { stopReason: "end_turn" });
    case "turn.error": return state("idle", { code: frame.code, hook: frame.hook }, frame.code === "cancelled" ? { stopReason: "cancelled" } : { stopReason: "error", error: { code: -32603, message: frame.message } });
    default: throw new Error(`The stand-in has no message for ${type}`);
  }
}

/**
 * @param {object} options
 * @param {(message: import("../chat/types.js").TurnRequest) => string | null} options.onMessage what a message begins: a turn, by its id, or nothing yet for one that waits
 * @param {(turnId: string) => void} [options.onStop]
 * @param {(requestId: string, answer: { reply: string, message?: string }) => void} [options.onReply]
 * @param {(conversationId: string, title: string) => void} [options.onRename]
 * @param {(conversationId: string) => void} [options.onDelete]
 * @param {(conversationId: string, commandId: string) => void} [options.onStopCommand]
 */
export function createAcpStandIn({ onMessage, onStop, onReply, onRename, onDelete, onStopCommand }) {
  // The turns, each with all it told, and the pages with the conversations they have open.
  const turns = new Map();
  const pages = new Set();
  let links = 0;
  let settings = [
    { type: "boolean", configId: "think", name: "Thinking", category: "thought_level", currentValue: false },
    { type: "select", configId: "model", name: "Model", category: "model", currentValue: "stand-in", options: [{ value: "stand-in", name: "Stand-in" }] },
  ];
  const messageOf = (conversationId, turnId, frame) => (frame.type === "permission.asked"
    ? {
      id: `ask-${frame.request.requestId}`, method: "session/request_permission", params: {
        sessionId: conversationId, title: frame.request.title, subject: { type: "tool_call", toolCall: { toolCallId: `${turnId}/${frame.request.callId}` } },
        options: [{ optionId: "once", name: "Allow once", kind: "allow_once" }, { optionId: "always", name: "Always allow", kind: "allow_always" }, { optionId: "reject", name: "Reject", kind: "reject_once" }],
        ...saying({ turnId, ask: { request: frame.request, notifyAfter: frame.notifyAfter } }),
      },
    }
    : { method: "session/update", params: { sessionId: conversationId, update: updateOf(turnId, frame) } });

  return {
    /** The answer to `POST /acp`. */
    ticket: () => ({ link: `stand-in-${++links}`, ticket: `ticket-${links}`, resumed: false, received: 0 }),
    /**
     * A page's socket. What it answers takes each text frame of the page's.
     * @param {{ send: (text: string) => void, close?: () => void }} socket
     */
    connect: (socket) => {
      const page = { open: new Set(), close: socket.close, send: (message) => socket.send(JSON.stringify({ jsonrpc: "2.0", ...message })) };
      pages.add(page);
      const show = (turnId) => { for (const { conversationId, frame } of turns.get(turnId)?.told ?? []) page.send(messageOf(conversationId, turnId, frame)); };
      return (/** @type {string} */ received) => {
        const { id, method, params, result } = JSON.parse(received);
        const answer = (value) => page.send({ id, result: value });
        switch (method) {
          case "initialize": answer({ protocolVersion: 2, info: { name: "stand-in", version: "1" }, capabilities: { session: {} } }); break;
          case "session/options": answer({ configOptions: settings }); break;
          case "session/set_config_option":
            settings = settings.map((setting) => (setting.configId === params.configId ? { ...setting, currentValue: params.value } : setting));
            answer({ configOptions: settings });
            break;
          case "session/resume": {
            const named = beside(params, "turnId");
            const first = !page.open.has(params.sessionId);
            page.open.add(params.sessionId);
            for (const [turnId, turn] of turns) if (turn.conversationId === params.sessionId && (turnId === named || (first && !turn.over))) show(turnId);
            answer({ configOptions: settings });
            break;
          }
          case "session/prompt": {
            page.open.add(params.sessionId);
            const words = params.prompt.filter((part) => part.type === "text").map((part) => part.text).join("");
            const files = params.prompt.filter((part) => part.type === "resource_link").map((part) => decodeURIComponent(part.uri.slice("tks-file:".length)));
            const turnId = onMessage({ conversationId: params.sessionId, prompt: words, messageId: params.idempotencyKey, ...(files.length ? { attachments: files } : {}), ...beside(params, "message") });
            answer({ messageId: params.idempotencyKey, ...saying(turnId === null ? { held: true } : { turnId }) });
            break;
          }
          case "session/set_title": onRename?.(params.sessionId, params.title); answer({ title: params.title }); break;
          case "session/delete": onDelete?.(params.sessionId); answer({}); break;
          case "terminal/cancel": onStopCommand?.(params.sessionId, params.terminalId); answer({}); break;
          case "session/cancel": onStop?.(beside(params, "turnId")); break;
          case undefined:
            if (String(id).startsWith("ask-") && result?.outcome.outcome === "selected") onReply?.(id.slice("ask-".length), { reply: result.outcome.optionId, message: beside(result, "words") });
            break;
          default: page.send({ id, error: { code: -32601, message: `The stand-in has no ${method}` } });
        }
      };
    },
    /**
     * Tells every page that has the conversation open what happens in a turn, and those that open it later.
     * @param {string} conversationId
     * @param {string} turnId
     * @param {any} frame one of the chat's
     */
    tell: (conversationId, turnId, frame) => {
      if (!turns.has(turnId)) turns.set(turnId, { conversationId, told: [], over: false });
      const turn = turns.get(turnId);
      turn.told.push({ conversationId, frame });
      turn.over ||= frame.type === "turn.final" || frame.type === "turn.error";
      for (const page of pages) if (page.open.has(conversationId)) page.send(messageOf(conversationId, turnId, frame));
    },
    /** Ends every page's connection, as an assistant that stops does. */
    drop: () => { for (const page of pages) page.close?.(); pages.clear(); },
  };
}
