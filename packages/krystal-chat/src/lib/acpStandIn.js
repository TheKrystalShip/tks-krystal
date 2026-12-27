// The assistant's end of a site's connection, for a site's own tests: `createAssistantClient` speaks to it as to the
// assistant. What a test has it say of a turn is what the page is sent (`lib/acpSays`).
//
//   const standIn = createAcpStandIn({ onMessage: (message) => "t1" });      // the turn it begins, or null for one that waits
//   POST /acp          → answer `standIn.ticket()`
//   GET /acp?ticket=…  → const receive = standIn.connect({ send, close });   // then `receive` each text frame of the page's
//   const turn = standIn.turn("c1", "t1");
//   turn.wrote("Hello"); turn.ended();
//   standIn.happened({ type: "conversation.started", conversationId: "c2" });      // told to every page that follows the person

import { beside, endOf, saying } from "./acpRead.js";
import { OURS } from "./acpPerson.js";
import { assistantSays } from "./acpSays.js";

/**
 * @param {object} options
 * @param {(message: import("../chat/types.js").TurnRequest) => string | null} options.onMessage what a message begins: a turn, by its id, or nothing yet for one that waits
 * @param {(turnId: string) => void} [options.onStop]
 * @param {(requestId: string, answer: { reply: string, message?: string }) => void} [options.onReply]
 * @param {(conversationId: string, title: string) => void} [options.onRename]
 * @param {(conversationId: string) => void} [options.onDelete]
 * @param {(conversationId: string, commandId: string) => void} [options.onStopCommand]
 * @param {(decision: { conversationId: string, handle: string, decision: "keep" | "undo" }) => any} [options.onDecide] what comes of keeping a change or taking it back
 * @param {{ open: (body: any) => any, hear: (said: any) => any, close?: () => void }} [options.voice] the hands-free session; without it the stand-in has none
 * @param {() => { turns?: any[], asks?: any[], voice?: any }} [options.standing] how things stand with the person when a page asks
 */
export function createAcpStandIn({ onMessage, onStop, onReply, onRename, onDelete, onStopCommand, onDecide, voice, standing }) {
  // The turns, each with all it told, and the pages with the conversations they have open.
  const turns = new Map();
  const pages = new Set();
  let links = 0;
  let settings = [
    { type: "boolean", configId: "think", name: "Thinking", category: "thought_level", currentValue: false },
    { type: "select", configId: "model", name: "Model", category: "model", currentValue: "stand-in", options: [{ value: "stand-in", name: "Stand-in" }] },
  ];
  const tell = (conversationId, turnId, message) => {
    if (!turns.has(turnId)) {
      turns.set(turnId, { conversationId, told: [], over: false });
      // The assistant names a turn before it says anything of it, whether or not the test has it do so.
      if (!beside(message.params?.update, "turnId")) tell(conversationId, turnId, assistantSays(turnId, conversationId).began());
    }
    const turn = turns.get(turnId);
    turn.told.push(message);
    turn.over ||= !!endOf(message);
    for (const page of pages) if (page.open.has(conversationId)) page.send(message);
  };

  // What a test gives the stand-in, it answers; the rest it has not.
  /** @type {Record<string, ((params: any) => any) | undefined>} */
  const own = {
    [OURS.openVoice]: voice?.open, [OURS.hear]: voice?.hear, [OURS.closeVoice]: voice && (() => voice.close?.()), [OURS.decide]: onDecide,
  };

  return {
    /** The answer to `POST /acp`. */
    ticket: () => ({ link: `stand-in-${++links}`, ticket: `ticket-${links}`, resumed: false, received: 0 }),
    /**
     * A page's socket. What it answers takes each text frame of the page's.
     * @param {{ send: (text: string) => void, close?: () => void }} socket
     */
    connect: (socket) => {
      const page = { open: new Set(), follows: false, close: socket.close, send: (message) => socket.send(JSON.stringify({ jsonrpc: "2.0", ...message })) };
      pages.add(page);
      const show = (turnId) => { for (const message of turns.get(turnId)?.told ?? []) page.send(message); };
      return (/** @type {string} */ received) => {
        const { id, method, params, result } = JSON.parse(received);
        const answer = (value) => page.send({ id, result: value });
        const mine = method && own[method];
        if (mine) { answer(mine(params) ?? {}); return; }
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
          case OURS.follow: answer(standing?.() ?? { turns: [], asks: [] }); page.follows = true; break;
          case "session/cancel": onStop?.(beside(params, "turnId")); break;
          case undefined:
            if (result?.outcome?.outcome === "selected") onReply?.(String(id), { reply: result.outcome.optionId, message: beside(result, "words") });
            break;
          default: page.send({ id, error: { code: -32601, message: `The stand-in has no ${method}` } });
        }
      };
    },
    /**
     * A turn of a conversation: what it says is told to every page that has the conversation open, and to those that open it later.
     * @param {string} conversationId
     * @param {string} turnId
     * @returns {ReturnType<typeof assistantSays>}
     */
    turn: (conversationId, turnId) => {
      const says = assistantSays(turnId, conversationId);
      return /** @type {any} */ (Object.fromEntries(Object.entries(says).map(([name, say]) => [name, typeof say === "function"
        ? (...of) => { const message = /** @type {any} */ (say)(...of); tell(conversationId, turnId, message); return message; } : say])));
    },
    /** Something happens to the person. @param {any} event */
    happened: (event) => { for (const page of pages) if (page.follows) page.send({ method: OURS.happened, params: { event } }); },
    /** Ends every page's connection, as an assistant that stops does. */
    drop: () => { for (const page of pages) page.close?.(); pages.clear(); },
  };
}
