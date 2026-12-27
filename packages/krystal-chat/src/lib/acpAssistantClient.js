// createAcpAssistantClient — the client of a site's assistant whose conversations are held over the Agent Client Protocol.
// It is `createAssistantClient` with the conversation's own calls answered by `createAcpClient`: a message and its turn,
// what waits on the person in it, its history, and stopping it. The pages, the voice, the pictures and the lists stay
// with the assistant's routes, and both speak of one conversation, turn, ask and file by one name.
import { createAcpClient } from "./acpClient.js";
import { createAcpSocket } from "./acpSocket.js";
import { createAssistantClient } from "./assistantClient.js";

// What the event stream tells of a conversation that is open on the connection, which tells it itself.
const TOLD_BY_BOTH = new Set(["turn.started", "turn.ended", "permission.asked", "permission.replied", "conversation.activity"]);
// What the connection tells of beside that, which the event stream has no word for.
const TOLD_HERE = new Set([...TOLD_BY_BOTH, "form.asked", "form.replied"]);

/** What the protocol has no word for yet goes to the assistant's own turn: the two name the turn alike, so it is one turn here. */
const beyond = (request) => request.resume || request.continue || request.answers || request.speak || request.rewindThrough !== undefined;

/**
 * @param {import("../chat/types.js").AssistantClientOptions} options
 * @returns {import("../chat/types.js").AssistantClient}
 */
export function createAcpAssistantClient(options) {
  const pages = createAssistantClient(options);
  const origin = () => String(typeof options.baseUrl === "function" ? options.baseUrl() : options.baseUrl).replace(/\/$/, "");
  // The files this page gave the assistant, by their ids, and where each turn told of is.
  const given = new Map();
  const conversationOf = new Map();
  // Whether this page talks with the assistant by voice, whose answers carry their sound on the assistant's own stream.
  let voice = false;

  const agent = createAcpClient({
    folder: "/", name: "the assistant", fileOf: (id) => given.get(id),
    openStream: () => createAcpSocket({
      ask: (body) => pages.request("POST", "/acp", body),
      address: (ticket) => `${origin().replace(/^http/, "ws")}/acp?ticket=${encodeURIComponent(ticket)}`,
    }),
  });

  const keep = (turn) => conversationOf.set(turn.turnId, turn.conversationId);

  /** @type {import("../chat/types.js").AssistantClient["events"]} */
  const events = async (opts) => {
    const { onEvent = (_event) => {}, signal } = opts ?? {};
    const both = new AbortController();
    const stop = () => both.abort();
    signal?.addEventListener("abort", stop, { once: true });
    let greeted = false;
    const greet = (event) => { if (!greeted) { greeted = true; onEvent(event); } };
    try {
      // The first that ends has the chat open both again, and read what it may have missed.
      await Promise.race([
        pages.events({ signal: both.signal, onEvent: (/** @type {any} */ event) => {
          if (event.type === "hello") { greet(event); return; }
          if (event.type === "turn.started") keep(event);
          if (!(TOLD_BY_BOTH.has(event.type) && agent.holds(event.conversationId))) onEvent(event);
        } }),
        agent.events({ signal: both.signal, onEvent: (event) => { if (TOLD_HERE.has(event.type)) onEvent(event); } }),
      ]);
    } finally {
      signal?.removeEventListener("abort", stop);
      both.abort();
    }
  };

  return {
    ...pages,
    events,
    uploadAttachment: async (...args) => {
      const file = await pages.uploadAttachment(...args);
      given.set(file.id, file);
      return file;
    },
    openVoice: async (...args) => { const session = await pages.openVoice(...args); voice = true; return session; },
    closeVoice: async (...args) => { voice = false; return pages.closeVoice(...args); },
    turn: (request, opts) => {
      // Taken back to an earlier turn, the conversation is no longer the one that was read.
      if (request.rewindThrough !== undefined) agent.forget(request.conversationId);
      return (beyond(request) ? pages : agent).turn(request, opts);
    },
    turns: async (opts) => { const turns = await pages.turns(opts); turns.forEach(keep); return turns; },
    follow: async (turnId, opts) => {
      if (!voice && !agent.follows(turnId) && conversationOf.has(turnId)) await agent.openConversation(conversationOf.get(turnId));
      return (!voice && agent.follows(turnId) ? agent : pages).follow(turnId, opts);
    },
    stopTurn: (turnId) => (agent.follows(turnId) ? agent : pages).stopTurn(turnId),
    // A sub-agent's conversation is open while its parent's is; one that is not is read as it was kept.
    conversation: async (id, opts) => (await agent.openConversation(id) ? agent.conversation(id) : pages.conversation(id, opts)),
    reply: (turnId, requestId, answer) => (agent.follows(turnId) ? agent : pages).reply(turnId, requestId, answer),
    answerForm: agent.answerForm,
    deleteConversation: async (id) => { const gone = await pages.deleteConversation(id); agent.forget(id); return gone; },
  };
}
