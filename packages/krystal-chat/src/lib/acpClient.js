// The chat's client of an agent, in place of the assistant's: the calls of `AssistantClient` (krystal-chat's
// `chat/types.js`) answered over the Agent Client Protocol, version 2, on the protocol's own library. A call the protocol
// has nothing for is left out, and the chat offers nothing of it. A site of the assistant's uses `lib/acpAssistantClient`,
// which joins this one with the client of the assistant's pages.
import * as acp from "@agentclientprotocol/sdk/experimental/v2";

import { KEPT_FILE, Session, failure, settingsOf } from "./acpSession.js";
import { bytesOf, encoded } from "./acpBytes.js";

const VERSION = 2;
// The error of a request that was cancelled.
const CANCELLED = -32800;
// The error of a request that needs the person signed in.
const SIGN_IN = -32000;
const { auth, session: calls, terminal, toolCall } = acp.methods.agent;

/** A word as a shell reads it back. */
const quoted = (word) => (/^[\w@%+=:,./-]+$/.test(word) ? word : `'${word.replaceAll("'", "'\\''")}'`);

/**
 * @param {object} options
 * @param {string} options.folder where the agent works
 * @param {() => any} options.openStream a new connection to an agent of its own
 * @param {string} [options.name] what the person calls the agent
 * @param {string[]} [options.command] how the agent is started, for signing in to it in a terminal
 * @param {{ name: string, title?: string, version: string }} [options.info] the program that shows the chat, as the agent is told of it
 * @param {(id: string) => { name: string, mimeType: string } | undefined} [options.fileOf] on a page of our own assistant: a file
 *   the person gave it beside the connection, by its id. The two then share the names of conversations, turns, asks and files,
 *   and work goes on at the assistant whatever becomes of the connection.
 */
export function createAcpClient({ folder, openStream, name: agentName = "the agent", command: started = [], info = { name: "krystal-chat", version: "2" }, fileOf }) {
  const ours = !!fileOf;
  const listeners = new Set();
  const tell = (event) => {
    if (event.type === "commands.updated") commands = event.commands;
    for (const listen of [...listeners]) listen(event);
  };

  // What the chat calls a conversation it began, by the agent's name for it, and the folder each listed session has.
  const nameOf = new Map();
  const folderOf = new Map();
  // The files the person attached, by the id the chat was given, until a message carries them.
  const uploads = new Map();
  let commands = [];
  let begins = [];             // the settings a session begins with, where the agent says them before
  let can = {};                // what the agent offers of a session
  let connection = null;       // the connection that stands, or is being made
  let sessions = new Map();    // the open sessions of it, by the chat's name

  // Signing in, which the agent does itself: how it can be, what it asks for now, and who is told when that changes.
  let methods = [];
  let signingIn = null;
  let signIn = { status: false, underWay: null, link: null };
  const signInListeners = new Set();
  const askSignIn = (ask) => {
    if (ask === signingIn) return;
    signingIn = ask;
    for (const listen of [...signInListeners]) listen();
  };
  const needsSignIn = () => { if (!signingIn && methods.length) askSignIn({ name: agentName, methods: methods.map(methodOf) }); };
  const methodOf = (m) => ({
    id: m.methodId, name: m.name, description: m.description ?? undefined,
    ...(m.type === "terminal" ? { command: [...(m.env ?? []).map((e) => `${e.name}=${quoted(e.value)}`), ...[...started, ...(m.args ?? [])].map(quoted)].join(" ") } : {}),
  });
  const signedAs = (state) => {
    if (state === "unauthenticated") needsSignIn();
    else if (state === "authenticated" || state === "not_required") signedIn();
  };
  // What could not be read before is read now.
  const signedIn = () => {
    if (!signingIn) return;
    askSignIn(null);
    begun();
    tell({ type: "hello" });
  };

  const sessionIdOf = (id) => [...nameOf].find(([, name]) => name === id)?.[0] ?? id;
  const chatIdOf = (sessionId) => nameOf.get(sessionId) ?? sessionId;
  const opened = (sessionId) => sessions.get(chatIdOf(sessionId)) ?? childOf(sessionId)?.session;
  // A sub-agent is a session on another, at any depth, and goes by the agent's name for it.
  const childOf = (sessionId, under = [...sessions.values()]) => {
    for (const session of under) {
      const child = session.children.get(sessionId) ?? childOf(sessionId, [...session.children.values()].map((c) => c.session));
      if (child) return child;
    }
    return null;
  };
  const everySession = (under = [...sessions.values()]) => under.flatMap((s) => [s, ...everySession([...s.children.values()].map((c) => c.session))]);

  // An ask of a conversation this page let go of is for whoever has it open: no answer of this page's would be the person's.
  /** @type {(signal: AbortSignal) => Promise<null>} */
  const unanswered = (signal) => (ours ? new Promise((resolve) => signal.addEventListener("abort", () => resolve(null), { once: true })) : Promise.resolve(null));

  // A form belongs to a session, or to the request that needs it, which is a way of signing in under way: only a page is
  // opened for one of those.
  const elicit = ({ params, signal }) => {
    if (params.sessionId !== undefined) return opened(params.sessionId)?.form(params, signal) ?? unanswered(signal).then(() => ({ action: "cancel" }));
    if (params.mode !== "url" || !signingIn || !signIn.underWay) return { action: "cancel" };
    return new Promise((resolve) => {
      const over = () => { if (signingIn) askSignIn({ ...signingIn, page: undefined }); };
      const open = () => { over(); resolve({ action: "accept" }); };
      signal.addEventListener("abort", () => { over(); resolve({ action: "cancel" }); }, { once: true });
      signIn.underWay.signal.addEventListener("abort", () => resolve({ action: "cancel" }), { once: true });
      askSignIn({ ...signingIn, page: { url: params.url, open } });
    });
  };

  const connect = () => {
    if (connection) return connection;
    const link = acp.client({ name: info.name })
      .onNotification(acp.methods.client.session.update, ({ params }) => opened(params.sessionId)?.update(params.update))
      .onRequest(acp.methods.client.session.requestPermission, async ({ params, signal }) => {
        const optionId = await (opened(params.sessionId)?.ask(params, signal) ?? unanswered(signal));
        return { outcome: optionId ? { outcome: "selected", optionId } : { outcome: "cancelled" } };
      })
      .onRequest(acp.methods.client.elicitation.create, elicit)
      .onNotification(acp.methods.client.elicitation.complete, ({ params }) => { for (const s of everySession()) s.formDone(params.elicitationId); })
      .onNotification(acp.methods.client.auth.statusUpdate, ({ params }) => signedAs(params.state))
      .connect(openStream());
    const lost = () => {
      if (connection !== made) return;
      connection = null;
      const were = sessions;
      sessions = new Map();
      for (const session of were.values())
        if (ours) session.lose(new Error("The connection to the assistant was lost."));
        else session.finish("error", { message: "The agent stopped." });
      tell({ type: "closed" });
    };
    const made = link.agent.request(acp.methods.agent.initialize, {
      protocolVersion: VERSION, info,
      capabilities: { auth: { terminal: {} }, elicitation: { form: {}, url: {} } },
      ...(ours ? { _meta: { "thekrystalship.com/files": true } } : {}),
    }).then((hello) => {
      if (hello.protocolVersion !== VERSION) throw failure(`The agent speaks version ${hello.protocolVersion} of the protocol, and this page version ${VERSION}.`);
      can = hello.capabilities?.session ?? {};
      if (can.delete) client.deleteConversation = remove; else delete client.deleteConversation;
      if (can.title) client.renameConversation = rename; else delete client.renameConversation;
      methods = (hello.authMethods ?? []).filter((m) => m.type === "agent" || m.type === "terminal");
      signIn = { ...signIn, status: !!hello.capabilities?.auth?.status, link };
      return link.agent;
    });
    // Its commands and settings, before there is a session to have them. An agent that cannot say has none until then.
    made.then(async (agent) => {
      begun();
      if (signIn.status) signedAs((await agent.request(auth.status, {})).state);
    }).catch(() => {});
    connection = made;
    made.catch(() => { link.close(); lost(); });
    link.closed.then(lost, lost);
    return made;
  };

  const begun = async () => {
    if (!can.options) return;
    const { configOptions, availableCommands } = await request(calls.options, { cwd: folder }).catch(() => ({}));
    begins = configOptions ?? [];
    tell({ type: "commands.updated", commands: availableCommands ?? [] });
    tell({ type: "conversation.settings", conversationId: "", settings: settingsOf(begins) });
  };

  // A refusal of the agent's reads in its own words.
  const request = async (method, params, options) => {
    const agent = await connect();
    return agent.request(method, params, options)
      .catch((error) => {
        if (error.code === SIGN_IN) needsSignIn();
        throw failure(error.message || "The agent did not answer.", { code: error.code });
      });
  };

  const conversations = async () => {
    const listed = [];
    let cursor;
    do {
      const page = await request(calls.list, { cwd: folder, ...(cursor ? { cursor } : {}) });
      listed.push(...page.sessions);
      cursor = page.nextCursor;
    } while (cursor);
    for (const { sessionId, cwd } of listed) folderOf.set(sessionId, cwd);
    return listed.map((s) => ({ id: chatIdOf(s.sessionId), title: s.title || "", createdAt: s.updatedAt, lastActivityAt: s.updatedAt }));
  };

  // A conversation as an open session, its history read; null for one the agent has not heard of, which the chat has only
  // just begun.
  const open = async (id) => {
    const child = childOf(id);
    if (child) return child.session;
    if (!sessions.has(id)) {
      const sessionId = sessionIdOf(id);
      await connect();
      if (!folderOf.has(sessionId)) await conversations();
      if (!folderOf.has(sessionId)) return null;
      if (!sessions.has(id)) {
        const session = new Session(id, tell, true);
        sessions.set(id, session);
        session.ready = request(calls.resume, { sessionId, cwd: folderOf.get(sessionId), replayFrom: { type: "start" } })
          .then((resumed) => { session.configured(resumed?.configOptions); return session.replayed; });
        session.ready.catch(() => { if (sessions.get(id) === session) sessions.delete(id); });
      }
    }
    const session = sessions.get(id);
    await session.ready;
    return session;
  };

  const begin = async (id) => {
    const { sessionId, configOptions } = await request(calls.new, { cwd: folder, ...(ours ? { _meta: { "thekrystalship.com/sessionId": id } } : {}) });
    nameOf.set(sessionId, id);
    folderOf.set(sessionId, folder);
    const session = new Session(id, tell);
    sessions.set(id, session);
    session.configured(configOptions);
    return session;
  };

  // A message as the protocol's parts: its words, then its files, which are let go of once they are in it.
  const partsOf = async (text, attachments = []) => {
    const files = await Promise.all(attachments.map(async (id) => {
      const kept = fileOf?.(id);
      if (kept) return { type: "resource_link", name: kept.name, mimeType: kept.mimeType, uri: KEPT_FILE + encodeURIComponent(id) };
      const { blob, name, mimeType, kind } = uploads.get(id) ?? {};
      if (!blob) throw failure("A file of this message is no longer here. Attach it again.");
      const uri = `attachment:${encodeURIComponent(name)}`;
      if (kind === "text") return { type: "resource", resource: { uri, mimeType, text: await blob.text() } };
      const data = encoded(new Uint8Array(await blob.arrayBuffer()));
      return kind === "image" ? { type: "image", uri, mimeType, data } : { type: "resource", resource: { uri, mimeType, blob: data } };
    }));
    for (const id of attachments) uploads.delete(id);
    return [...(text ? [{ type: "text", text }] : []), ...files];
  };

  const say = (session, prompt, cancellationSignal) => request(calls.prompt, {
    sessionId: sessionIdOf(session.conversationId), prompt, idempotencyKey: crypto.randomUUID(),
  }, { cancellationSignal });

  /** @type {(session: Session, text: string, parts?: any[]) => void} */
  // A message sent while the agent works waits at the agent, which takes it when it will.
  const hold = (session, text, parts = [{ type: "text", text }]) => {
    const inputId = crypto.randomUUID();
    const taken = new AbortController();
    const input = { inputId, messageId: inputId, delivery: "queue", text, attachments: parts.filter((p) => p.type !== "text").length, createdAt: new Date().toISOString(), cancel: () => taken.abort() };
    session.hold(input);
    say(session, parts, taken.signal).then(
      () => session.release(input),
      (error) => {
        session.release(input);
        // At our own assistant a message that waits is taken back by the person alone, here or on another surface.
        if (!taken.signal.aborted && !(ours && (error.code === CANCELLED || !connection))) session.failed(text, error.code === CANCELLED ? "Stopped before the agent took this message." : error.message);
      });
  };

  // `signal` lets go of the turn and stops nothing: Stop is `stopTurn`.
  /** @type {(request: import("../chat/types.js").TurnRequest, opts?: any) => Promise<void>} */
  const turn = async ({ conversationId, prompt = "", attachments }, { onEvent = () => {}, signal } = {}) => {
    const session = await open(conversationId) ?? await begin(conversationId);
    const parts = await partsOf(prompt, attachments);
    if (session.open || session.sending) {
      hold(session, prompt, parts);
      onEvent({ type: "input.held" });
      return;
    }
    session.sending = true;
    let asked;
    try {
      const { messageId } = await say(session, parts);
      asked = await session.turnOf(messageId);
    } finally {
      session.sending = false;
    }
    await asked.watch((frame) => { if (frame.code !== "cancelled") onEvent(frame); }, { signal });
    if (asked.outcome === "cancelled") throw new DOMException("Stopped.", "AbortError");
  };

  const turns = () => everySession().flatMap((session) => (session.open && !session.replaying ? [{ session, turn: session.open }] : []));

  /** @type {(opts?: any) => Promise<void>} */
  const events = async ({ onEvent, signal } = {}) => {
    await connect();
    await new Promise((resolve) => {
      const listen = (event) => { if (event.type === "closed") { listeners.delete(listen); resolve(); } else onEvent(event); };
      listeners.add(listen);
      signal?.addEventListener("abort", () => { listeners.delete(listen); resolve(); }, { once: true });
      onEvent({ type: "hello" });
    });
  };

  const remove = async (id) => {
    await request(calls.delete, { sessionId: sessionIdOf(id) });
    sessions.delete(id);
    folderOf.delete(sessionIdOf(id));
    return null;
  };

  const rename = async (id, title) => {
    const kept = await request(calls.setTitle, { sessionId: sessionIdOf(id), title });
    return { title: kept.title };
  };

  const configure = async (session, configId, value) => {
    const { configOptions } = await request(calls.setConfigOption, {
      sessionId: sessionIdOf(session.conversationId), configId, type: typeof value === "boolean" ? "boolean" : "id", value,
    });
    session.options = configOptions;
  };

  // A command is a message, answered by the turn it begins.
  /** @type {(name: string, opts?: { conversationId?: string, argument?: string }) => Promise<any>} */
  const runCommand = async (name, { conversationId, argument } = {}) => {
    const session = await open(conversationId) ?? await begin(conversationId);
    hold(session, `/${name}${argument ? ` ${argument}` : ""}`);
    return { command: name, message: "" };
  };

  const client = {
    health: async () => { await connect(); return { status: "ok", registered: true }; },
    agentInfo: async () => ({ id: "agent", name: "agent", memory: false, pastConversations: false }),
    speech: async () => ({ hear: false, speak: false }),
    commands: async () => commands.map(({ name, description, input }) => ({ name, description, hint: input?.type === "text" ? input.hint : undefined })),
    runCommand,
    conversationRules: async (id) => (await open(id))?.rules ?? [],
    setConversationRule: async (id, permission, allowed) => {
      const session = await open(id);
      if (!session) throw failure("The conversation has not begun.");
      await configure(session, `allow:${permission}`, allowed);
      return session.rules;
    },
    attachmentLimits: async () => {
      await connect();
      if (!can.prompt?.image && !can.prompt?.embeddedContext) return null;
      return {
        images: !!can.prompt.image, imageTypes: ["image/png", "image/jpeg"], maxImageBytes: 8 * 1024 * 1024, maxTextBytes: 1024 * 1024,
        documentTypes: can.prompt.embeddedContext ? ["application/pdf"] : [],
      };
    },
    uploadAttachment: async (blob, name) => {
      const mimeType = blob.type || "text/plain";
      const kind = mimeType.startsWith("image/") ? "image" : mimeType === "application/pdf" ? "document" : "text";
      const id = crypto.randomUUID();
      uploads.set(id, { blob, name, mimeType, kind });
      return { id, kind, name, mimeType, size: blob.size };
    },
    attachment: async (id, fileId) => {
      const file = (await open(id))?.file(fileId);
      if (!file) throw failure("The agent gave only the name of this file.");
      return new Blob([bytesOf(file.data)], { type: file.mimeType });
    },
    conversations,
    conversation: async (id) => {
      const session = await open(id);
      const child = session?.parent?.subagent(id);
      return { id, think: !!session?.options.find((o) => o.configId === "think")?.currentValue, entries: session?.entries() ?? [], subagents: session?.subagents ?? [], ...(child ? { title: child.description, subagent: child } : {}) };
    },
    settings: async (id) => settingsOf(id ? (await open(id))?.options ?? begins : begins),
    setSetting: async (id, settingId, value) => {
      const session = await open(id) ?? await begin(id);
      await configure(session, settingId, value);
      return settingsOf(session.options);
    },
    answerForm: async (id, requestId, answer) => { (await open(id))?.answerForm(requestId, answer); return null; },
    conversationShell: async (id) => (await open(id))?.commands.list() ?? [],
    shellOutput: async (id, commandId, after) => (await open(id)).commands.output(commandId, after),
    stopShell: async (id, commandId) => {
      const { commands: run } = await open(id);
      run.terminal(commandId).stopped = true;
      await request(terminal.cancel, { sessionId: sessionIdOf(id), terminalId: commandId });
      return null;
    },
    conversationMonitors: async (id) => (await open(id))?.monitors ?? [],
    stopMonitor: async (callId) => {
      const session = everySession().find((s) => s.lasting.has(callId));
      if (!session) throw failure("It has ended.", { status: 404 });
      session.lasting.calls.get(callId).stopped = true;
      await request(toolCall.cancel, { sessionId: sessionIdOf(session.conversationId), toolCallId: callId });
      return null;
    },
    signIn: {
      asked: () => signingIn,
      subscribe: (listen) => { signInListeners.add(listen); return () => signInListeners.delete(listen); },
      start: async (methodId) => {
        const method = methods.find((m) => m.methodId === methodId);
        if (method.type === "terminal") {
          // The person signed in to another of the same agent, which this one hears of when it starts again.
          signIn.link.close();
          await connect();
          if (signIn.status && (await request(auth.status, {})).state === "unauthenticated") throw failure("the agent is not signed in yet");
        } else {
          signIn.underWay = new AbortController();
          try {
            await request(auth.login, { methodId }, { cancellationSignal: signIn.underWay.signal });
          } finally {
            signIn.underWay = null;
          }
        }
        signedIn();
      },
      cancel: () => signIn.underWay?.abort(),
    },
    turn,
    turns: async () => turns().map(({ session, turn: { turnId, prompt, startedAt, unattended } }) => (
      { turnId, conversationId: session.conversationId, prompt, startedAt, state: "running", ...(unattended ? { unattended } : {}) })),
    /** @type {(turnId: string, opts?: any) => Promise<void>} */
    follow: async (turnId, { onEvent = () => {}, signal, after } = {}) => {
      const found = everySession().flatMap((s) => s.turns).find((t) => t.turnId === turnId);
      if (!found) throw failure("That work is not known any more.");
      await found.watch((frame) => { if (frame.code !== "cancelled") onEvent(frame); }, { signal, after });
    },
    stopTurn: async (turnId) => {
      const found = turns().find(({ turn: t }) => t.turnId === turnId);
      if (found) await (await connect()).notify(calls.cancel, { sessionId: sessionIdOf(found.session.conversationId) });
      return null;
    },
    inbox: async (id) => [...(sessions.get(id)?.held ?? [])],
    cancelInput: async (id, inputId) => { sessions.get(id)?.held.find((i) => i.inputId === inputId)?.cancel(); return null; },
    // The protocol's rejection carries no words, so what the person wrote with it follows as their message.
    /** @type {(turnId: string, requestId: string, answer: { reply: "once" | "always" | "reject", message?: string | null }) => Promise<null>} */
    reply: async (turnId, requestId, { reply, message }) => {
      const session = everySession().find((s) => s.turns.some((t) => t.turnId === turnId));
      if (!session) throw failure("It is no longer asked.", { envCode: "permission-unknown" });
      session.reply(requestId, reply);
      if (reply === "reject" && message && !session.parent) hold(session, message);
      return null;
    },
    events,
    /** Whether the conversation is open on the connection, and what is told of it comes from here. */
    holds: (id) => !!(sessions.get(id) ?? childOf(id)),
    /** Whether a turn that has not ended is one of those. */
    follows: (turnId) => turns().some(({ turn: t }) => t.turnId === turnId),
    /** Forgets what is held of a conversation, which is read anew when it is next opened. Its work goes on. */
    forget: (id) => { sessions.delete(id); },
    /** Opens a conversation that the agent has; false when it has none of that name. */
    openConversation: async (id) => !!(await open(id)),
  };
  return client;
}
