// One session of an agent: whose turn each of its messages is of, and what goes on beside the turns. The protocol has no turns,
// only messages and work, so a turn here is a message of the person's with everything that follows it until the next one, or
// until the agent rests. What a turn was told is kept in the protocol's own messages, which the chat reads (`chat/turn.js`).
// Replayed history goes the same way in.

import { encoded } from "./acpBytes.js";
import { TurnLog } from "./acpLog.js";
import { askOf, bare, formOf, isOver, messageOf, picturesOf, resultOf, subagentOf, withUpdate, wordsOf } from "./acpRead.js";
import { Commands, Lasting } from "./acpWork.js";

/** An error whose message the chat shows as it is. */
export const failure = (message, more) => Object.assign(new Error(message), { userMessage: message }, more);

/** A turn: what was asked, and what the agent said of it. */
class Turn extends TurnLog {
  /**
   * @param {string} turnId
   * @param {string} prompt
   * @param {string | undefined} startedAt
   * @param {boolean} unattended
   */
  constructor(turnId, prompt, startedAt, unattended) {
    super();
    Object.assign(this, { turnId, prompt, startedAt, unattended, endedAt: undefined, ended: false, files: [] });
    /** @type {{ message: string } | null} why the agent never took it */
    this.failure = null;
    // The messages, calls, plans and sub-agents that are of this turn, by their ids.
    this.holds = new Set();
    this.asks = new Map();
    this.forms = new Map();
  }
}

export class Session {
  /**
   * @param {string} conversationId what the chat calls it
   * @param {(event: object) => void} tell hears what changes in the conversation, whichever is on the screen
   * @param {boolean} replaying whether its history comes first, which `replayed` waits for
   * @param {Session | null} parent the session it is a sub-agent of
   */
  constructor(conversationId, tell, replaying = false, parent = null) {
    this.conversationId = conversationId;
    /** @type {Promise<unknown> | undefined} read whole, on one that began with its history */
    this.ready = undefined;
    this.turns = [];
    this.calls = new Map();
    this.files = new Map();
    this.held = [];
    this.missed = [];
    this.words = [];
    this.children = new Map();
    this.commands = new Commands({
      now: () => this.now(), callOf: (id) => [...this.calls.values()].filter((call) => holdsTerminal(call, id)).at(-1) ?? null,
      changed: () => this.tell({ type: "shell.updated", commands: this.commands.list() }),
    });
    this.lasting = new Lasting();
    this.parent = parent;
    this.options = [];
    this.running = false;
    this.replaying = replaying;
    this.tellOf = tell;
    this.replayed = new Promise((resolve) => { this.replayDone = resolve; });
    this.awaited = new Map();
  }

  tell(event) { if (!this.replaying) this.tellOf({ conversationId: this.conversationId, ...event }); }

  /** The moment, for what happens now: the protocol does not say when something in the history did. */
  now() { return this.replaying ? undefined : new Date().toISOString(); }

  // ---- the turns ----

  /** The turn that has not ended. */
  get open() { const last = this.turns.at(-1); return last && !last.ended ? last : null; }

  /** The turn that a message opened, once the agent has told of it. */
  turnOf(messageId) {
    const turn = this.turns.find((t) => t.turnId === messageId);
    return turn ? Promise.resolve(turn) : new Promise((resolve) => this.awaited.set(messageId, resolve));
  }

  begin(turnId, prompt, unattended = false) {
    this.finish();
    const turn = new Turn(turnId, prompt, this.now(), unattended);
    this.turns.push(turn);
    this.announce(turn);
    this.parent?.childChanged();
    this.awaited.get(turnId)?.(turn);
    this.awaited.delete(turnId);
    return turn;
  }

  /** @param {any} turn */
  announce({ turnId, prompt, startedAt, unattended }) {
    this.tell({ type: "turn.started", turnId, prompt, startedAt, ...(unattended ? { unattended } : {}) });
  }

  /** Where new work belongs: the open turn, or one nobody asked for. */
  working() { return this.open ?? this.begin(crypto.randomUUID(), "", true); }

  /** The turn that a message, a call, a plan or a sub-agent is of, which may have ended; else the one given. */
  turnWith(id, other = () => this.working()) {
    const turn = this.turns.findLast((t) => t.holds.has(id)) ?? other();
    turn?.holds.add(id);
    return turn;
  }

  /** Keeps what the agent said of a turn, for the chat to read. */
  put(turn, update) {
    if (!turn) return;
    const message = { method: "session/update", params: { sessionId: this.conversationId, update } };
    if (!turn.ended) { turn.tell(message); return; }
    turn.amend(message);
    this.tell({ type: "conversation.activity" });
  }

  /** Ends the open turn, as the agent says it ended or else as one that simply did. */
  finish(end = { stopReason: "end_turn" }) {
    const turn = this.open;
    if (!turn) return;
    const { stopReason, ...said } = turn.failure ? { stopReason: "error", error: turn.failure } : end;
    turn.asks.clear();
    for (const form of turn.forms.values()) form.over = true;
    this.put(turn, { ...said, sessionUpdate: "state_update", state: "idle", stopReason });
    turn.ended = true;
    turn.endedAt = this.now();
    const outcome = { cancelled: "cancelled", error: "error", refusal: "error" }[stopReason] ?? (stopReason?.startsWith("max_") ? "capHit" : "ok");
    this.tell({ type: "turn.ended", turnId: turn.turnId, outcome });
    this.parent?.childChanged();
    this.tell({ type: "conversation.activity" });
    for (const [prompt, message] of this.missed.splice(0)) this.failed(prompt, message);
  }

  /** A message that the agent never took, with why: a turn of its own after the one that works. */
  failed(prompt, message) {
    if (this.open) { this.missed.push([prompt, message]); return; }
    const turn = this.begin(crypto.randomUUID(), prompt);
    turn.failure = { message };
    // It stands open for a moment, since the chat draws a turn by finding it open.
    setTimeout(() => { if (this.open === turn) this.finish(); }, 0);
  }

  hold(input) { this.held.push(input); this.tell({ type: "inbox.updated", inputs: [...this.held] }); }

  release(input) { this.held = this.held.filter((i) => i !== input); this.tell({ type: "inbox.updated", inputs: [...this.held] }); }

  asked(messageId, prompt, files) {
    const turn = this.turns.find((t) => t.turnId === messageId) ?? this.begin(messageId, prompt);
    turn.prompt = prompt;
    if (files) { turn.files = files; this.keep(files); }
  }

  /** @param {any} update what the agent says of the session */
  update(update) {
    switch (update.sessionUpdate) {
      case "user_message": {
        const { words, files } = messageOf(update.content, update.messageId);
        this.asked(update.messageId, words, files);
        break;
      }
      case "user_message_chunk": {
        const turn = this.turns.find((t) => t.turnId === update.messageId);
        this.asked(update.messageId, (turn?.prompt ?? "") + wordsOf(update.content));
        break;
      }
      case "agent_message": case "agent_message_chunk":
        this.keep(messageOf(update.content, update.messageId).files);
        this.put(this.turnWith(update.messageId), update);
        break;
      case "agent_thought": case "agent_thought_chunk": this.put(this.turnWith(update.messageId), update); break;
      case "tool_call_update": this.called(update); break;
      case "tool_call_content_chunk":
        this.called({ sessionUpdate: "tool_call_update", toolCallId: update.toolCallId, content: [...(this.calls.get(update.toolCallId)?.content ?? []), update.content] });
        break;
      case "terminal_update": this.commands.update(update); break;
      case "terminal_output_chunk": this.commands.printed(update); break;
      case "subagent_update": this.child(update); break;
      case "usage_update": this.put(this.open ?? this.turns.at(-1), update); break;
      case "plan_update": this.put(this.turnWith(update.plan.planId, () => this.open ?? this.turns.at(-1)), update); break;
      case "plan_removed": this.put(this.turns.findLast((t) => t.holds.has(update.planId)), update); break;
      case "notice": this.word(update); break;
      case "compaction_update": this.put(this.working(), update); break;
      case "config_option_update": this.configured(update.configOptions); break;
      case "available_commands_update": this.tellOf({ type: "commands.updated", commands: update.availableCommands }); break;
      case "session_info_update": this.tell({ type: "conversation.updated" }); break;
      case "state_update":
        this.running = update.state === "running" || update.state === "requires_action";
        this.state = update;
        if (update.background) this.background(update.background);
        if (update.state === "idle") this.finish(update);
        else if (this.open) this.put(this.open, update);
        break;
      case "replay_complete": this.shown(); break;
      default: break;
    }
  }

  /** The history it stands in has been read: what comes from here on happens now. */
  shown() {
    if (!this.running) this.finish();
    this.replaying = false;
    for (const child of this.children.values()) child.session.shown();
    if (this.open && !this.parent) this.announce(this.open);
    this.replayDone();
  }

  called(update) {
    const turn = this.turnWith(update.toolCallId);
    const call = withUpdate(this.calls.get(update.toolCallId), update);
    this.calls.set(update.toolCallId, call);
    this.keep(picturesOf(update.content, update.toolCallId));
    // What its commands printed goes with a call that has ended, whole.
    if (isOver(call)) {
      for (const { terminalId } of (call.content ?? []).filter((part) => part.type === "terminal")) {
        this.put(turn, { sessionUpdate: "terminal_update", terminalId, output: { data: encoded(new TextEncoder().encode(this.commands.textOf(terminalId))) } });
      }
    }
    this.put(turn, update);
    if ((update.content ?? []).some((part) => part.type === "terminal")) this.commands.changed();
    if (this.lasting.calls.has(update.toolCallId)) this.watchingChanged();
  }

  /** What the agent says beside its answers, which stands where it was said. */
  word({ severity, title, description }) {
    const word = { severity, title, description };
    this.words.push({ word, at: this.now(), after: this.turns.length - (this.open ? 1 : 0) });
    this.tell({ type: "agent.word", ...word });
  }

  keep(files) { for (const file of files) if (file.data) this.files.set(file.id, file); }

  /** What a file of a message holds; null when only its name is known. */
  file(id) { return this.files.get(id) ?? null; }

  /** The turns that ended, as the chat reads a conversation's history: each in the protocol's own messages. */
  entries() {
    const said = (at) => this.words.filter((w) => w.after === at).map(({ word, at: createdAt }) => ({ kind: "notice", word, createdAt }));
    const last = this.turns.length - (this.open ? 1 : 0);
    return [...this.turns.slice(0, last).flatMap((t, at) => [...said(at), {
      kind: "turn", startedAt: t.startedAt, createdAt: t.endedAt,
      turn: { prompt: t.prompt, attachments: t.files.map(bare), unattended: t.unattended || undefined, messages: t.messages },
    }]), ...said(last)];
  }

  // ---- what goes on beside the turns ----

  /** Everything the agent says goes on in the background: what is not in it does not. */
  background(works) {
    const of = (type, id) => new Set(works.filter((w) => w.type === type).map((w) => w[id]));
    this.commands.background(of("terminal", "terminalId"));
    const had = this.lasting.calls.size;
    this.lasting.background(of("tool_call", "toolCallId"), (id) => this.calls.get(id), this.now());
    if (had || this.lasting.calls.size) this.watchingChanged();
  }

  get monitors() {
    return this.lasting.list(this.conversationId, (id) => this.calls.get(id), (call) => resultOf(call, (id) => this.commands.textOf(id)));
  }

  watchingChanged() { this.tell({ type: "monitors.updated", monitors: this.monitors }); }

  /** A sub-agent: a session of the agent's own on this one, whose updates come unasked. */
  child(update) {
    const { sessionUpdate: _, sessionId, state, ...said } = update;
    let child = this.children.get(sessionId);
    if (!child) {
      child = { session: new Session(sessionId, this.tellOf, this.replaying, this), createdAt: this.now() };
      this.children.set(sessionId, child);
    }
    for (const [name, value] of Object.entries(said)) if (value !== undefined) child[name] = value;
    if (state) child.session.update({ sessionUpdate: "state_update", ...state });
    this.put(this.turnWith(sessionId, () => this.open ?? this.turns.at(-1)), update);
    this.childChanged();
  }

  childChanged() { this.tell({ type: "subagents.updated", subagents: this.subagents }); }

  get subagents() { return [...this.children.keys()].map((id) => this.subagent(id)); }

  /** A sub-agent as the chat draws one. */
  subagent(id) {
    const { session, createdAt, ...said } = this.children.get(id);
    const turn = session.open;
    const ask = turn && [...turn.asks.values()][0]?.request;
    const shown = subagentOf(this.conversationId, { sessionId: id, ...said, state: session.state }, { asks: !!ask });
    return {
      ...shown, createdAt, turnId: turn && (ask || said.capabilities?.cancel) ? turn.turnId : undefined, ask,
      ...(session.state?.state === "idle" ? { [shown.state === "stopped" ? "stoppedAt" : "reportedAt"]: session.turns.at(-1)?.endedAt } : {}),
    };
  }

  /** What the agent may do here without asking, where it says so: settings of the category `_allow`, as `tks-acp` names them. */
  get rules() { return rulesOf(this.options); }

  configured(options) {
    this.options = options ?? [];
    this.tell({ type: "conversation.settings", settings: settingsOf(this.options) });
    if (this.rules.length) this.tell({ type: "conversation.rules", rules: this.rules });
  }

  // ---- what waits on the person ----

  /**
   * The agent asks the person. The answer is an option's id, or null when the ask is over without one.
   * @param {any} params of `session/request_permission`
   * @param {AbortSignal} signal withdraws the ask
   * @returns {Promise<string | null>}
   */
  ask(params, signal) {
    const turn = this.working();
    const requestId = crypto.randomUUID();
    const call = params.subject?.type === "tool_call" ? params.subject.toolCall : null;
    if (call) {
      this.turnWith(call.toolCallId);
      this.calls.set(call.toolCallId, withUpdate(this.calls.get(call.toolCallId), call));
    }
    const request = askOf(params, requestId, this.calls.get(call?.toolCallId));
    return new Promise((resolve) => {
      const answer = (reply, optionId, message) => {
        if (!turn.asks.delete(requestId)) return;
        turn.tell(message);
        this.tell({ type: "permission.replied", turnId: turn.turnId, requestId, reply });
        this.parent?.childChanged();
        resolve(optionId);
      };
      turn.asks.set(requestId, { request, answer });
      signal.addEventListener("abort", () => { answer("elsewhere", null, withdrawn(requestId)); resolve(null); }, { once: true });
      turn.tell({ id: requestId, method: "session/request_permission", params });
      this.tell({ type: "permission.asked", turnId: turn.turnId, request });
      this.parent?.childChanged();
    });
  }

  /** The person's answer to an ask. */
  reply(requestId, reply) {
    const ask = this.turns.map((t) => t.asks.get(requestId)).find(Boolean);
    if (!ask) throw failure("It is no longer asked.", { envCode: "permission-unknown" });
    const optionId = ask.request.offered[reply] ?? null;
    if (!optionId && reply !== "reject") throw failure("The agent does not offer that here.");
    ask.answer(reply, optionId, { id: requestId, result: { outcome: optionId ? { outcome: "selected", optionId } : { outcome: "cancelled" } } });
  }

  /**
   * The agent asks the person to fill in a form or to open a page. A page is accepted as it is opened, and `complete` says
   * later that the person is done with it.
   * @param {any} params of `elicitation/create`
   * @param {AbortSignal} signal withdraws it
   * @returns {Promise<{ action: string, content?: any }>}
   */
  form(params, signal) {
    const requestId = params.elicitationId ?? crypto.randomUUID();
    const request = formOf(params, requestId);
    if (!request) return Promise.resolve({ action: "cancel" });
    const turn = this.working();
    return new Promise((resolve) => {
      /** @type {any} */
      const form = { over: false, opened: false };
      // It moves until it is over, and a page that was opened is over once the person is done with it.
      form.move = (action, message, content) => {
        if (form.over) return false;
        form.opened = action === "opened";
        form.over = !form.opened;
        if (!turn.ended) turn.tell(message);
        this.tell({ type: "form.replied", turnId: turn.turnId, requestId, action, content });
        return true;
      };
      form.answer = ({ action, content }) => {
        const result = request.url || action !== "accept" ? { action } : { action, content };
        form.move(request.url && action === "accept" ? "opened" : action, { id: requestId, result }, content);
        resolve(result);
      };
      signal.addEventListener("abort", () => { if (!form.opened) form.move("cancel", withdrawn(requestId)); resolve({ action: "cancel" }); }, { once: true });
      turn.forms.set(requestId, form);
      turn.tell({ id: requestId, method: "elicitation/create", params });
      this.tell({ type: "form.asked", turnId: turn.turnId, request });
    });
  }

  /** The person's answer to a form. */
  answerForm(requestId, answer) {
    const form = this.turns.map((t) => t.forms.get(requestId)).find(Boolean);
    if (!form || form.over || form.opened) throw failure("It is no longer asked.");
    form.answer(answer);
  }

  /** The person is done with a page. */
  formDone(requestId) {
    const form = this.turns.map((t) => t.forms.get(requestId)).find(Boolean);
    if (form?.opened) form.move("done", { method: "elicitation/complete", params: { elicitationId: requestId } });
  }
}

const holdsTerminal = (call, id) => (call.content ?? []).some((part) => part.type === "terminal" && part.terminalId === id);

/** What the agent asked is over without an answer. */
const withdrawn = (requestId) => ({ method: "$/cancel_request", params: { requestId } });

const choicesOf = (options) => options.flatMap((o) => (o.groupId === undefined ? [{ value: o.value, name: o.name, description: o.description ?? undefined }]
  : o.options.map((of) => ({ value: of.value, name: of.name, description: of.description ?? undefined, group: o.name }))));

/** The agent's settings as the chat draws them; what it may do without asking is the conversation's rules. */
export const settingsOf = (options) => options.filter((o) => o.category !== "_allow" && (o.type === "select" || o.type === "boolean")).map((o) => ({
  id: o.configId, name: o.name, description: o.description ?? undefined, category: o.category ?? undefined, type: o.type, value: o.currentValue,
  ...(o.type === "select" ? { options: choicesOf(o.options) } : {}),
}));

/** What may be done in the conversation without asking, as the chat's rules. */
export const rulesOf = (options) => options.filter((o) => o.type === "boolean" && o.category === "_allow")
  .map((o) => ({ permission: o.configId.replace(/^allow:/, ""), title: o.description ?? "", allowed: o.currentValue }));
