// createAssistantClient — the browser client of one assistant. What happens in a conversation is on one connection, over the
// Agent Client Protocol: a message, its turn, what the turn asks, Stop, the conversation's settings and rules, its name and its end. The history, the
// lists, the pages, the voice and the pictures are the assistant's routes (`lib/assistantRoutes`). What a turn says is passed on in the
// protocol's own messages, which the chat reads (`chat/turn.js`). The protocol's library is loaded with the first connection, so a
// page whose chat is not opened does without it.
//
//   const client = createAssistantClient({ baseUrl: "https://assistant.example", session });
import { TurnLog } from "./acpLog.js";
import { beside, saying, soundOf } from "./acpRead.js";
import { rulesOf, settingsOf } from "./acpSession.js";
import { createAcpSocket } from "./acpSocket.js";
import { createAssistantRoutes } from "./assistantRoutes.js";

const VERSION = 2;
// How long a turn or an ask that the event stream told of may take to be told of here.
const TOLD_WITHIN_MS = 10000;
// How a message is to be taken, as `TurnRequest` names it.
const TERMS = ["resume", "continue", "answers", "delivery", "rewindThrough", "speak", "speechFormat", "style"];

/** @param {string} message @param {object} [more] */
const failure = (message, more) => Object.assign(new Error(message), { userMessage: message }, more);
const lost = () => new Error("The connection to the assistant was lost.");
const stopped = () => new DOMException("The turn was stopped.", "AbortError");
const over = () => failure("It is no longer asked.", { envCode: "permission-unknown" });

/** A promise, unless the signal comes first. */
const unless = (signal, promise) => (signal ? new Promise((resolve, reject) => {
  const stop = () => reject(stopped());
  if (signal.aborted) { stop(); return; }
  signal.addEventListener("abort", stop, { once: true });
  promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", stop));
}) : promise);

/** Things that are told of by an id, and those who wait for one. */
class Told {
  constructor() { this.known = new Map(); this.waiting = new Map(); }

  tell(id, it) {
    this.known.set(id, it);
    for (const { resolve } of this.waiting.get(id) ?? []) resolve(it);
    this.waiting.delete(id);
  }

  /** @returns {Promise<any>} */
  of(id, late) {
    if (this.known.has(id)) return Promise.resolve(this.known.get(id));
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(late()), TOLD_WITHIN_MS);
      const settle = (how) => (what) => { clearTimeout(timer); how(what); };
      this.waiting.set(id, [...(this.waiting.get(id) ?? []), { resolve: settle(resolve), reject: settle(reject) }]);
    });
  }

  lose(error) { for (const all of this.waiting.values()) for (const { reject } of all) reject(error); this.waiting.clear(); }
}

/** One conversation on the connection: its turns, each with what was said of it. */
class Conversation {
  constructor() {
    this.turns = new Told();
    this.asks = new Told();
    /** @type {TurnLog & { turnId?: string } | null} */
    this.turn = null;
  }

  lose(error) {
    this.turns.lose(error);
    this.asks.lose(error);
    for (const turn of this.turns.known.values()) turn.lose(error);
  }

  /** The turn by an id, begun when it is first told of. Of those that ended the last is kept, for one who comes late. */
  at(turnId) {
    if (this.turn?.turnId === turnId) return this.turn;
    for (const [id, turn] of this.turns.known) if (turn !== this.turn) this.turns.known.delete(id);
    this.turn = Object.assign(new TurnLog(), { turnId });
    this.turns.tell(turnId, this.turn);
    return this.turn;
  }

  /** Every message is of the turn that a state last named. @param {any} params of `session/update` */
  update(params) {
    const turnId = beside(params.update, "turnId");
    const turn = turnId ? this.at(turnId) : this.turn;
    const message = { method: "session/update", params };
    // What is read aloud is played as it comes, and by nobody who comes later.
    if (soundOf(message)) turn?.pass(message);
    else turn?.tell(message);
  }

  /** The assistant asks. It is answered here, or over without an answer when it was answered elsewhere. */
  ask(params, signal) {
    const { requestId } = beside(params, "ask").request;
    const turn = this.at(beside(params, "turnId"));
    return new Promise((resolve) => {
      const settle = (answer, message) => { if (this.asks.known.delete(requestId)) { turn.tell(message); resolve(answer); } };
      signal.addEventListener("abort", () => settle({ outcome: { outcome: "cancelled" } }, { method: "$/cancel_request", params: { requestId } }), { once: true });
      this.asks.tell(requestId, (reply, words) => {
        const result = { outcome: { outcome: "selected", optionId: reply }, ...(words ? saying({ words }) : {}) };
        settle(result, { id: requestId, result });
      });
      turn.tell({ id: requestId, method: "session/request_permission", params });
    });
  }
}

/**
 * @param {import("../chat/types.js").AssistantClientOptions} options
 * @returns {import("../chat/types.js").AssistantClient}
 */
export function createAssistantClient(options) {
  const routes = createAssistantRoutes(options);
  const origin = () => String(typeof options.baseUrl === "function" ? options.baseUrl() : options.baseUrl).replace(/\/$/, "");
  // The conversation of each turn that was told of, on whichever surface it began.
  const conversationOf = new Map();
  const keep = (turn) => conversationOf.set(turn.turnId, turn.conversationId);

  /** @type {Promise<{ agent: any, calls: any, open: Map<string, Conversation>, gone: boolean }> | null} */
  let connection = null;

  const connect = () => {
    if (connection) return connection;
    const link = { agent: null, calls: null, open: new Map(), gone: false };
    const made = begin(link, () => {
      link.gone = true;
      if (connection === made) connection = null;
      for (const conversation of link.open.values()) conversation.lose(lost());
    });
    connection = made;
    made.catch(() => { if (connection === made) connection = null; });
    return made;
  };

  const begin = async (link, end) => {
    const acp = await import("@agentclientprotocol/sdk/experimental/v2").catch(() => { throw failure("Can't reach the assistant.", { code: "ECONNREFUSED" }); });
    let refusal = null;
    const wire = acp.client({ name: "krystal-chat" })
      .onNotification(acp.methods.client.session.update, ({ params }) => link.open.get(params.sessionId)?.update(params))
      .onRequest(acp.methods.client.session.requestPermission, ({ params, signal }) =>
        link.open.get(params.sessionId)?.ask(params, signal) ?? { outcome: { outcome: "cancelled" } })
      .connect(createAcpSocket({
        ask: (body) => routes.request("POST", "/acp", body).catch((error) => { refusal = error; throw error; }),
        address: (ticket) => `${origin().replace(/^http/, "ws")}/acp?ticket=${encodeURIComponent(ticket)}`,
      }));
    link.agent = wire.agent;
    link.calls = { ...acp.methods.agent.session, stopCommand: acp.methods.agent.terminal.cancel };
    wire.closed.then(end, end);
    await wire.agent.request(acp.methods.agent.initialize, { protocolVersion: VERSION, info: { name: "krystal-chat", version: "2" }, capabilities: {} })
      .catch(() => { wire.close(); throw refusal ?? failure("Can't reach the assistant.", { code: "ECONNREFUSED" }); });
    return link;
  };

  // A refusal reads as one of the routes does.
  const asked = async (link, method, params) => {
    try {
      return await link.agent.request(method, params);
    } catch (error) {
      if (link.gone) throw lost();
      const { status, code } = error.data ?? {};
      throw failure(error.message, { code: status ?? 502, status: status ?? 502, envCode: code ?? null });
    }
  };

  const held = (link, id) => {
    if (!link.open.has(id)) link.open.set(id, new Conversation());
    return link.open.get(id);
  };

  /** The conversation of a turn, which is told of here whether it runs or has just ended. */
  const open = async (turnId) => {
    const id = conversationOf.get(turnId);
    if (id === undefined) throw failure("That work is not known any more.");
    const link = await connect();
    const conversation = held(link, id);
    if (!conversation.turns.known.has(turnId)) await asked(link, link.calls.resume, { sessionId: id, cwd: "/", ...saying({ turnId }) });
    return conversation;
  };

  const requested = async (call, params) => { const link = await connect(); return asked(link, link.calls[call], params); };
  const optionsOf = async (id) => (await requested("options", { cwd: "/", ...(id ? { sessionId: id } : {}) })).configOptions;
  const configured = async (id, configId, value) =>
    (await requested("setConfigOption", { sessionId: id, configId, type: typeof value === "boolean" ? "boolean" : "id", value })).configOptions;

  // Sent again on a new connection when the first is gone without an answer: by its id it is one message to the assistant.
  const say = async (message) => {
    for (let again = false; ; again = true) {
      const link = await connect();
      const conversation = held(link, message.sessionId);
      try {
        return { conversation, answer: await asked(link, link.calls.prompt, message) };
      } catch (error) {
        if (again || !link.gone) throw error;
      }
    }
  };

  return {
    ...routes,
    events: (opts) => routes.events({ ...opts, onEvent: (event) => { if (event.type === "turn.started") keep(event); opts?.onEvent?.(event); } }),
    turns: async (opts) => { const turns = await routes.turns(opts); turns.forEach(keep); return turns; },
    /** @type {import("../chat/types.js").AssistantClient["turn"]} */
    turn: async (request, { onTaken = () => {}, onMessage = () => {}, signal } = {}) => {
      const { conversationId = "default", prompt, attachments = [], messageId = crypto.randomUUID() } = request;
      const terms = TERMS.filter((name) => request[name] !== undefined);
      const { conversation, answer } = await unless(signal, say({
        sessionId: conversationId, idempotencyKey: messageId,
        // A message of the protocol holds at least one part, so one without words or files has an empty text.
        prompt: [...(prompt || !attachments.length ? [{ type: "text", text: prompt ?? "" }] : []), ...attachments.map((id) => ({ type: "resource_link", name: id, uri: `tks-file:${encodeURIComponent(id)}` }))],
        ...(terms.length ? saying({ message: Object.fromEntries(terms.map((name) => [name, request[name]])) }) : {}),
      }));
      if (beside(answer, "held")) { onTaken({ turnId: null }); return; }
      const turnId = beside(answer, "turnId");
      conversationOf.set(turnId, conversationId);
      onTaken({ turnId });
      const turn = await unless(signal, conversation.turns.of(turnId, lost));
      const end = await turn.watch(onMessage, { signal });
      if (end.stopReason === "cancelled") throw stopped();
    },
    /** @type {import("../chat/types.js").AssistantClient["follow"]} */
    follow: async (turnId, { onMessage = () => {}, signal, conversationId } = {}) => {
      if (conversationId !== undefined) keep({ turnId, conversationId });
      const conversation = await unless(signal, open(turnId));
      const turn = await unless(signal, conversation.turns.of(turnId, lost));
      await turn.watch(onMessage, { signal });
    },
    settings: async (id) => settingsOf(await optionsOf(id)),
    setSetting: async (id, configId, value) => settingsOf(await configured(id, configId, value)),
    conversationRules: async (id) => rulesOf(await optionsOf(id)),
    setConversationRule: async (id, permission, allowed) => rulesOf(await configured(id, `allow:${permission}`, allowed)),
    renameConversation: (id, title) => requested("setTitle", { sessionId: id, title }),
    deleteConversation: async (id) => { await requested("delete", { sessionId: id }); return null; },
    stopShell: async (id, commandId) => { await requested("stopCommand", { sessionId: id, terminalId: commandId }); return null; },
    stopTurn: async (turnId) => {
      const { agent, calls } = await connect();
      await agent.notify(calls.cancel, { sessionId: conversationOf.get(turnId) ?? "", ...saying({ turnId }) });
      return null;
    },
    /** @type {import("../chat/types.js").AssistantClient["reply"]} */
    reply: async (turnId, requestId, { reply, message }) => {
      const conversation = await open(turnId).catch((error) => { throw error.code ? error : over(); });
      (await conversation.asks.of(requestId, over))(reply, message);
      return null;
    },
  };
}
