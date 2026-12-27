// One session of the agent, told as the chat draws it: the protocol's updates go in, and the turns come out, each a list
// of the chat's own frames. The protocol has no turns, only messages and work, so a turn here is a message of the
// person's with everything that follows it until the next one, or until the agent rests. Replayed history goes the same way in.

import { fieldsOf } from "./acpForm.js";
import { Commands, Lasting } from "./acpWork.js";

/** The words of a message's content: its text, and the kind of whatever else it holds. */
export const wordsOf = (content) => [content ?? []].flat()
  .map((part) => part.text ?? (part.type === "resource_link" ? part.name || part.uri : `[${part.type}]`)).join("");

/** What our own agent says of a message, a turn or an ask beside the protocol, under the names `tks-acp` gives them. */
const aside = (meta, name) => meta?.[`thekrystalship.com/${name}`] ?? undefined;

/** The address of a file by what our harness calls it. */
export const KEPT_FILE = "tks-file:";

/** A file that is held elsewhere, by its address. */
const linked = ({ uri, name, mimeType }) => {
  const kept = uri?.startsWith(KEPT_FILE) ? decodeURIComponent(uri.slice(KEPT_FILE.length)) : undefined;
  const kind = kept && mimeType?.startsWith("image/") ? "image" : kept && mimeType === "application/pdf" ? "document" : "text";
  return { ...(kept ? { id: kept } : {}), kind, name: name || nameIn(uri) || uri, mimeType: mimeType ?? undefined };
};

const nameIn = (uri) => { try { return decodeURIComponent((uri ?? "").split(/[?#]/)[0].split(/[/:]/).pop() ?? ""); } catch { return ""; } };

/**
 * A message's content apart: its words, and its files as the chat holds them.
 * @returns {{ words: string, files: { id: string, kind: string, name: string, mimeType?: string, data?: string }[] }}
 */
export function messageOf(content) {
  const parts = [content ?? []].flat();
  const files = parts.flatMap((part) => {
    if (part.type === "image") return [{ kind: "image", name: nameIn(part.uri) || "picture", mimeType: part.mimeType, data: part.data }];
    if (part.type === "resource_link") return [linked(part)];
    if (part.type === "resource") return [{ kind: "text", name: nameIn(part.resource.uri) || "file", mimeType: part.resource.mimeType ?? undefined }];
    return [];
  }).map((file) => ({ id: crypto.randomUUID(), ...file }));
  return { words: wordsOf(parts.filter((part) => !["image", "resource_link", "resource"].includes(part.type))), files };
}

/** An error whose message the chat shows as it is. */
export const failure = (message, more) => Object.assign(new Error(message), { userMessage: message }, more);

const ENDED = new Set(["completed", "failed", "cancelled"]);

const CLASSES = { read: "read", search: "search", fetch: "fetch", edit: "write", delete: "write", move: "write", execute: "write" };

/** A git patch as edits with a before and an after, one for each hunk. */
export function editsOf(content) {
  const edits = [];
  for (const { patch } of (content ?? []).filter((part) => part.type === "diff" && part.patch?.text)) {
    let path = "";
    let hunk = null;
    for (const line of patch.text.split("\n")) {
      const from = /^@@ -\d+(?:,\d+)? \+(\d+)/.exec(line);
      const named = /^(?:---|\+\+\+) (?:[ab]\/)?(.+)$/.exec(line);
      if (line.startsWith("diff --git ")) hunk = null;
      else if (from) edits.push(hunk = { path, before: "", after: "", startLine: Number(from[1]) || 1 });
      else if (!hunk) { if (named && named[1] !== "/dev/null") path = named[1]; }
      else if (" -".includes(line[0] ?? "x")) {
        hunk.before += line.slice(1) + "\n";
        if (line[0] === " ") hunk.after += line.slice(1) + "\n";
      } else if (line[0] === "+") hunk.after += line.slice(1) + "\n";
    }
  }
  return edits;
}

/** A turn: what was asked, what came of it, and the frames that say so. */
class Turn {
  /**
   * @param {string} turnId
   * @param {string} prompt
   * @param {string | undefined} startedAt
   */
  constructor(turnId, prompt, startedAt) {
    this.unattended = false;
    /** @type {{ message: string } | null} */
    this.failure = null;
    /** @type {string} */
    this.messageId = turnId;
    Object.assign(this, { turnId, prompt, startedAt, endedAt: undefined, ended: false, outcome: "ok", error: null, usage: null, files: [], todos: null, plan: null, shown: [], steers: [] });
    this.texts = new Map();
    this.thoughts = new Map();
    this.tools = new Map();
    this.asks = new Map();
    this.answers = new Map();
    this.forms = new Map();
    this.frames = [];
    this.watchers = new Set();
    this.leave = new AbortController();
  }

  /** Lets go of whoever watches: the turn goes on where this page cannot see it. */
  lose(error) { this.leave.abort(error); }

  emit(frame) {
    const numbered = { ...frame, seq: this.frames.length + 1 };
    this.frames.push(numbered);
    for (const watcher of [...this.watchers]) watcher(numbered);
  }

  written(parts) { return [...parts.values()].filter(Boolean).join("\n\n"); }

  /**
   * Every frame after `after`, those that stand and those to come, until the turn ends.
   * @param {(frame: any) => void} onFrame
   * @param {{ after?: number, signal?: AbortSignal }} [opts]
   * @returns {Promise<Turn>}
   */
  watch(onFrame, { after = 0, signal } = {}) {
    return new Promise((resolve, reject) => {
      const over = (why) => { this.watchers.delete(take); reject(why); };
      const stop = () => over(new DOMException("No longer watched.", "AbortError"));
      this.leave.signal.addEventListener("abort", () => over(this.leave.signal.reason), { once: true });
      const take = (frame) => {
        if (frame.seq > after) onFrame(frame);
        if (frame.type !== "turn.final" && frame.type !== "turn.error") return;
        this.watchers.delete(take);
        signal?.removeEventListener("abort", stop);
        resolve(this);
      };
      if (signal?.aborted) { stop(); return; }
      signal?.addEventListener("abort", stop, { once: true });
      this.watchers.add(take);
      for (const frame of this.frames.slice()) take(frame);
    });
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
    /** @type {string | undefined} what the harness calls the turn it works on */
    this.workId = undefined;
    this.turns = [];
    this.held = [];
    this.missed = [];
    this.words = [];
    this.children = new Map();
    this.commands = new Commands({
      now: () => this.now(), callOf: (id) => this.callWith("terminal", (part) => part.terminalId === id),
      changed: () => this.tell({ type: "shell.updated", commands: this.commands.list() }),
    });
    this.lasting = new Lasting();
    this.parent = parent;
    this.options = [];
    this.usage = null;
    this.running = false;
    this.replaying = replaying;
    this.tellOf = tell;
    this.replayed = new Promise((resolve) => { this.replayDone = resolve; });
    this.awaited = new Map();
  }

  tell(event) { if (!this.replaying) this.tellOf({ conversationId: this.conversationId, ...event }); }

  /** The moment, for what happens now: the protocol does not say when something in the history did. */
  now() { return this.replaying ? undefined : new Date().toISOString(); }

  /** The latest call by an id, or by a part of its content. */
  call(id) { return this.turns.findLast((t) => t.tools.has(id))?.tools.get(id) ?? null; }

  callWith(type, is) {
    return this.turns.flatMap((t) => [...t.tools.values()]).findLast((tool) => (tool.content ?? []).some((part) => part.type === type && is(part))) ?? null;
  }

  /** The turn that has not ended. */
  get open() { const last = this.turns.at(-1); return last && !last.ended ? last : null; }

  /** The turn that a message opened, once the agent has told of it. */
  turnOf(messageId) {
    const turn = this.turns.find((t) => t.messageId === messageId || t.steers.some((s) => s.messageId === messageId));
    return turn ? Promise.resolve(turn) : new Promise((resolve, reject) => this.awaited.set(messageId, { resolve, reject }));
  }

  found(messageId, turn) {
    this.awaited.get(messageId)?.resolve(turn);
    this.awaited.delete(messageId);
  }

  /** The connection is gone, and the work goes on without it: what waited on the session is told so. */
  lose(error) {
    for (const child of this.children.values()) child.session.lose(error);
    for (const turn of this.turns) if (!turn.ended) turn.lose(error);
    for (const { reject } of this.awaited.values()) reject(error);
    this.awaited.clear();
  }

  begin(turnId, prompt, unattended = false, messageId = turnId) {
    this.finish();
    const turn = new Turn(turnId, prompt, this.now());
    turn.unattended = unattended;
    turn.messageId = messageId;
    this.turns.push(turn);
    const more = unattended ? { unattended } : {};
    turn.emit({ type: "turn.admitted", turnId, conversationId: this.conversationId, ...more });
    this.announce(turn);
    this.parent?.childChanged();
    this.found(messageId, turn);
    return turn;
  }

  /** @param {any} turn */
  announce({ turnId, prompt, startedAt, unattended }) {
    this.tell({ type: "turn.started", turnId, prompt, startedAt, ...(unattended ? { unattended } : {}) });
  }

  /** Where new work belongs: the open turn, or one nobody asked for. */
  working() { return this.open ?? this.begin(this.workId ?? crypto.randomUUID(), "", true); }

  finish(stopReason, error) {
    const turn = this.open;
    if (!turn) return;
    if (turn.failure) { stopReason = "error"; error = turn.failure; }
    for (const tool of turn.tools.values()) {
      if (ENDED.has(tool.status)) continue;
      // A call that lasts is no longer waited for: its row is done, and the drawer has it from here.
      if (this.lasting.has(tool.toolCallId)) turn.emit({ type: "tool.success", ...this.shownCall(tool), text: this.resultOf(tool), outcome: "Goes on" });
      else this.toolUpdate(turn, { toolCallId: tool.toolCallId, status: "failed" }, "It did not say how it ended.");
    }
    turn.asks.clear();
    for (const form of turn.forms.values()) if (form.state === "open" || form.state === "opened") form.state = "ended";
    turn.ended = true;
    turn.endedAt = this.now();
    turn.usage = this.usage;
    if (stopReason === "cancelled") {
      turn.outcome = "cancelled";
      turn.emit({ type: "turn.error", code: "cancelled", message: "Stopped." });
    } else if (stopReason === "error" || stopReason === "refusal") {
      turn.outcome = "error";
      turn.error = error?.message || (stopReason === "refusal" ? "The agent refused to go on." : "The agent failed.");
      turn.emit({ type: "turn.error", code: "failed", message: turn.error });
    } else {
      if (stopReason?.startsWith("max_")) turn.outcome = "capHit";
      turn.emit({ type: "turn.final", outcome: turn.outcome, usage: turn.usage });
    }
    this.tell({ type: "turn.ended", turnId: turn.turnId, outcome: turn.outcome });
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

  /** @param {any} update what the agent says of the session */
  update(update) {
    switch (update.sessionUpdate) {
      case "user_message": {
        const { words, files } = messageOf(update.content);
        const steered = aside(update._meta, "steers");
        if (steered) this.steered(steered, update.messageId, words);
        else this.asked(update.messageId, words, files, aside(update._meta, "turnId"));
        break;
      }
      case "user_message_chunk": {
        const turn = this.turns.find((t) => t.messageId === update.messageId);
        this.asked(update.messageId, (turn?.prompt ?? "") + wordsOf(update.content));
        break;
      }
      case "agent_message": this.said("texts", update.messageId, this.without(update)); break;
      case "agent_message_chunk": this.said("texts", update.messageId, this.without(update), true); break;
      case "agent_thought": this.said("thoughts", update.messageId, wordsOf(update.content)); break;
      case "agent_thought_chunk": this.said("thoughts", update.messageId, wordsOf(update.content), true); break;
      case "tool_call_update": this.toolUpdate(this.turnWith("tools", update.toolCallId), update); break;
      case "tool_call_content_chunk": {
        const turn = this.turnWith("tools", update.toolCallId);
        this.toolUpdate(turn, { toolCallId: update.toolCallId, content: [...(turn.tools.get(update.toolCallId)?.content ?? []), update.content] });
        break;
      }
      case "terminal_update": this.commands.update(update); break;
      case "terminal_output_chunk": this.commands.printed(update); break;
      case "subagent_update": this.child(update); break;
      case "usage_update":
        this.usage = { ...this.usage, usedTokens: update.used ?? undefined, contextWindow: update.size ?? undefined, cost: update.cost ?? this.usage?.cost };
        break;
      // The chat holds one list; of several it shows the one told last. A plan that is a text is a page under its answer.
      case "plan_update":
        if (update.plan.type === "items") this.planned(update.plan.planId, update.plan.entries.map(({ content, status }) => ({ content, status })));
        else if (update.plan.type === "markdown") this.planPage(update.plan.planId, update.plan.content);
        break;
      case "plan_removed":
        if (this.planId === update.planId) this.planned(null, []);
        else if (this.turns.some((t) => t.plan?.planId === update.planId)) this.planPage(update.planId, null);
        break;
      case "notice": this.word(update); break;
      case "compaction_update":
        if ((update.status ?? "in_progress") === "in_progress") this.working().emit({ type: "context.compacting", stage: "summarizing" });
        break;
      case "config_option_update": this.configured(update.configOptions); break;
      case "available_commands_update": this.tellOf({ type: "commands.updated", commands: update.availableCommands }); break;
      case "session_info_update": this.tell({ type: "conversation.updated" }); break;
      case "state_update":
        this.running = update.state === "running" || update.state === "requires_action";
        this.state = update;
        this.workId = aside(update._meta, "turnId");
        if (update.background) this.background(update.background);
        if (update.state === "idle") this.finish(update.stopReason, update.error);
        break;
      case "replay_complete":
        if (!this.running) this.finish();
        this.replaying = false;
        for (const child of this.children.values()) child.session.shown();
        if (this.open) this.announce(this.open);
        this.replayDone();
        break;
      default: break;
    }
  }

  asked(messageId, prompt, files, turnId = messageId) {
    const known = this.turns.find((t) => t.messageId === messageId);
    const turn = known ?? this.begin(turnId, prompt, false, messageId);
    turn.prompt = prompt;
    if (files) turn.files = files;
  }

  /** A message that reached the turn at work, which stands within its answer. */
  steered(opened, messageId, text) {
    const turn = this.turns.findLast((t) => t.messageId === opened) ?? this.working();
    if (turn.steers.some((s) => s.messageId === messageId)) return;
    const replyAt = turn.written(turn.texts).trimEnd().length;
    turn.steers.push({ text, messageId, ...(replyAt ? { replyAt } : {}) });
    if (!turn.ended) turn.emit({ type: "input.delivered", text, messageId });
    this.found(messageId, turn);
  }

  planned(planId, todos) {
    this.planId = planId;
    const turn = this.open ?? this.turns.at(-1);
    if (!turn) return;
    turn.todos = todos;
    if (!turn.ended) turn.emit({ type: "plan.updated", todos });
    else this.tell({ type: "conversation.activity" });
  }

  planPage(planId, text) {
    const turn = this.turns.findLast((t) => t.plan?.planId === planId) ?? this.open ?? this.turns.at(-1);
    if (!turn) return;
    turn.plan = text === null ? null : { planId, text };
    if (!turn.ended) turn.emit({ type: "plan.page", planId, text });
    else this.tell({ type: "conversation.activity" });
  }

  /** What the agent says beside its answers, which stands where it was said. */
  word({ severity, title, description }) {
    const word = { severity, title, description };
    this.words.push({ word, at: this.now(), after: this.turns.length - (this.open ? 1 : 0) });
    this.tell({ type: "agent.word", ...word });
  }

  /** A message's words, its pictures taken out and shown after what the answer had got to. */
  without({ messageId, content }) {
    const { words, files } = messageOf(content);
    const pictures = files.filter((f) => f.kind === "image");
    const turn = pictures.length ? this.turnWith("texts", messageId) : null;
    for (const picture of pictures) this.show(turn, `${messageId}/${picture.name}/${picture.data.length}`, picture);
    return words + files.filter((f) => f.kind !== "image").map((f) => f.name).join(" ");
  }

  show(turn, key, picture) {
    if (turn.shown.some((s) => s.key === key)) return;
    turn.shown.push({ key, ...picture, replyAt: turn.written(turn.texts).trimEnd().length });
    if (turn.ended) this.tell({ type: "conversation.activity" });
    else turn.emit({ type: "picture.shown", picture: bare(picture) });
  }

  // ---- what goes on beside the turns ----

  /** Everything the agent says goes on in the background: what is not in it does not. */
  background(works) {
    const of = (type, id) => new Set(works.filter((w) => w.type === type).map((w) => w[id]));
    this.commands.background(of("terminal", "terminalId"));
    const had = this.lasting.calls.size;
    this.lasting.background(of("tool_call", "toolCallId"), (id) => this.call(id), this.now());
    if (had || this.lasting.calls.size) this.watchingChanged();
  }

  get monitors() { return this.lasting.list(this.conversationId, (id) => this.call(id), (tool) => this.resultOf(tool)); }

  watchingChanged() { this.tell({ type: "monitors.updated", monitors: this.monitors }); }

  /** A sub-agent: a session of the agent's own on this one, whose updates come unasked. */
  child({ sessionId, title, description, capabilities, state }) {
    let child = this.children.get(sessionId);
    if (!child) {
      child = { session: new Session(sessionId, this.tellOf, this.replaying, this), createdAt: this.now() };
      this.children.set(sessionId, child);
    }
    for (const [name, value] of Object.entries({ title, description, capabilities })) if (value !== undefined) child[name] = value;
    if (state) child.session.update({ sessionUpdate: "state_update", ...state });
    this.childChanged();
  }

  childChanged() { this.tell({ type: "subagents.updated", subagents: this.subagents }); }

  get subagents() { return [...this.children.keys()].map((id) => this.subagent(id)); }

  /** A sub-agent as the chat draws one. */
  subagent(id) {
    const { session, title, description, capabilities, createdAt } = this.children.get(id);
    const { state, stopReason, error } = session.state ?? {};
    const turn = session.open;
    const ask = turn && [...turn.asks.values()][0]?.request;
    const ended = { cancelled: "stopped", error: "failed", refusal: "failed" }[stopReason] ?? (stopReason?.startsWith("max_") ? "partial" : "reported");
    const now = state !== "idle" ? (ask || state === "requires_action" ? "waiting" : "working") : ended;
    return {
      id, parentId: this.conversationId, description: title || description || "Sub-agent", prompt: (title && description) || undefined, createdAt,
      state: now, turnId: turn && (ask || capabilities?.cancel) ? turn.turnId : undefined, ask, reason: error?.message ?? undefined,
      ...(state === "idle" ? { [now === "stopped" ? "stoppedAt" : "reportedAt"]: session.turns.at(-1)?.endedAt } : {}),
    };
  }

  /** The history it stands in has been read: what comes from here on happens now. */
  shown() {
    if (!this.running) this.finish();
    this.replaying = false;
    this.replayDone();
  }

  /** What the agent may do here without asking, where it says so: settings of the category `_allow`, as `tks-acp` names them. */
  get rules() {
    return this.options.filter((o) => o.type === "boolean" && o.category === "_allow")
      .map((o) => ({ permission: o.configId.replace(/^allow:/, ""), title: o.description ?? "", allowed: o.currentValue }));
  }

  configured(options) {
    this.options = options ?? [];
    this.tell({ type: "conversation.settings", settings: settingsOf(this.options) });
    if (this.rules.length) this.tell({ type: "conversation.rules", rules: this.rules });
  }

  /** What a file of a message holds; null when only its name is known. */
  file(id) { return this.turns.flatMap((t) => [...t.files, ...t.shown]).find((f) => f.id === id && f.data) ?? null; }

  /** The turn that holds a message or a call, which may have ended; else the one that works now. */
  turnWith(kind, id) { return this.turns.findLast((t) => t[kind].has(id)) ?? this.working(); }

  said(kind, id, words, more = false) {
    const turn = this.turnWith(kind, id);
    const parts = turn[kind];
    const before = turn.written(parts);
    parts.set(id, more ? (parts.get(id) ?? "") + words : words);
    const after = turn.written(parts);
    if (turn.ended) { this.tell({ type: "conversation.activity" }); return; }
    const type = kind === "texts" ? "text.delta" : "thinking.delta";
    if (after.startsWith(before)) {
      if (after.length > before.length) turn.emit({ type, text: after.slice(before.length) });
    } else if (kind === "texts") {
      turn.emit({ type: "text.reset" });
      if (after) turn.emit({ type, text: after });
    }
  }

  /** @type {(turn: any, update: any, outcome?: string) => void} */
  toolUpdate(turn, { sessionUpdate: _, ...change }, outcome) {
    const was = turn.tools.get(change.toolCallId);
    const tool = { ...was, ...change };
    turn.tools.set(change.toolCallId, tool);
    for (const [at, part] of (change.content ?? []).entries()) {
      if (part.type !== "content" || part.content.type !== "image") continue;
      this.show(turn, `${change.toolCallId}/${at}`, { id: crypto.randomUUID(), kind: "image", name: nameIn(part.content.uri) || "picture", mimeType: part.content.mimeType, data: part.content.data });
    }
    if ((change.content ?? []).some((part) => part.type === "terminal")) this.commands.changed();
    if (this.lasting.calls.has(change.toolCallId)) this.watchingChanged();
    if (turn.ended) return;
    const shown = this.shownCall(tool);
    if (!was || change.title || change.rawInput || shown.tool !== this.shownCall(was).tool) {
      turn.emit({ type: "tool.started", ...shown, title: tool.title || undefined, arguments: this.argumentsOf(tool), class: CLASSES[tool.kind], printed: isPrinted(tool) || undefined });
    }
    if (ENDED.has(tool.status) && !ENDED.has(was?.status)) {
      turn.emit({ type: tool.status === "completed" ? "tool.success" : "tool.failed", ...shown, text: this.resultOf(tool), card: this.childOf(tool), outcome });
    }
  }

  /** The sub-agent a call gave work to. */
  childOf(tool) {
    const id = (tool.content ?? []).find((part) => part.type === "session" && this.children.has(part.sessionId))?.sessionId;
    return id === undefined ? undefined : this.subagent(id);
  }

  /** A call by its name, which for work given to a sub-agent is the chat's own. */
  shownCall(tool) { return { callId: tool.toolCallId, tool: this.childOf(tool) ? SUBAGENT : tool.name || tool.kind || "tool" }; }

  argumentsOf(tool) {
    const child = this.childOf(tool);
    return child ? { description: child.description, prompt: child.prompt || child.description } : argumentsOf(tool);
  }

  /** What a call came to, in words: its content, what its terminal wrote, its patch, or else its raw output. */
  resultOf(tool) {
    const words = (tool.content ?? []).map((part) => {
      if (part.type === "content") return part.content.type === "image" ? "" : wordsOf(part.content);
      if (part.type === "diff") return part.patch?.text ?? part.changes.map((c) => c.path).join("\n");
      if (part.type === "terminal") return this.commands.textOf(part.terminalId);
      if (part.type === "session") return "";
      return `[${part.type}]`;
    }).join("");
    return words || (typeof tool.rawOutput === "string" ? tool.rawOutput : "");
  }

  /**
   * The agent asks the person. The answer is an option's id, or null when the ask is over without one.
   * @param {{ title: string, description?: string, subject?: any, options: { optionId: string, kind: string }[], _meta?: any }} request
   * @param {AbortSignal} signal withdraws the ask
   * @returns {Promise<string | null>}
   */
  ask({ title, description, subject, options, _meta }, signal) {
    const turn = this.working();
    const call = subject?.type === "tool_call" ? subject.toolCall : null;
    if (call) this.toolUpdate(turn, call);
    const tool = (call && turn.tools.get(call.toolCallId)) || {};
    const requestId = aside(_meta, "requestId") ?? crypto.randomUUID();
    const offered = (kind) => options.find((o) => o.kind === kind)?.optionId;
    const request = {
      requestId, callId: tool.toolCallId ?? requestId, tool: tool.name ?? tool.kind ?? "", title, patterns: [],
      permission: tool.kind ?? "other", always: offered("allow_always") ? ["*"] : [],
      summary: description || subject?.command || (tool.kind === "execute" && argumentsOf(tool)?.command) || undefined,
      edits: editsOf(tool.content),
    };
    return new Promise((resolve) => {
      const answer = (reply, optionId) => {
        if (!turn.asks.delete(requestId)) return;
        const frame = { type: "permission.replied", turnId: turn.turnId, requestId, reply };
        if (reply !== "elsewhere") turn.answers.set(request.callId, { request, reply });
        turn.emit(frame);
        this.tell(frame);
        this.parent?.childChanged();
        resolve(optionId);
      };
      turn.asks.set(requestId, { offered, answer, request });
      signal.addEventListener("abort", () => { answer("elsewhere", null); resolve(null); }, { once: true });
      const frame = { type: "permission.asked", turnId: turn.turnId, request };
      turn.emit(frame);
      this.tell(frame);
      this.parent?.childChanged();
    });
  }

  /**
   * The agent asks the person to fill in a form or to open a page. A page is accepted as it is opened, and `complete` says
   * later that the person is done with it.
   * @param {any} params of `elicitation/create`
   * @param {AbortSignal} signal withdraws it
   * @returns {Promise<{ action: string, content?: any }>}
   */
  form({ mode, message, requestedSchema, elicitationId, url }, signal) {
    const fields = mode === "form" ? fieldsOf(requestedSchema) : undefined;
    if (mode === "form" ? !fields : mode !== "url") return Promise.resolve({ action: "cancel" });
    const turn = this.working();
    const requestId = elicitationId ?? crypto.randomUUID();
    const request = { requestId, message, ...(url ? { url } : { fields }) };
    return new Promise((resolve) => {
      /** @type {any} */
      const form = { ...request, state: "open" };
      form.move = (action, content) => {
        if (form.state !== "open" && !(form.state === "opened" && action === "done")) return;
        Object.assign(form, { state: action === "cancel" ? "ended" : action, content, repliedAt: this.now() });
        const frame = { type: "form.replied", turnId: turn.turnId, requestId, action, content };
        if (!turn.ended) turn.emit(frame);
        this.tell(frame);
      };
      form.answer = ({ action, content }) => {
        form.move(url && action === "accept" ? "opened" : action, content);
        resolve(url || action !== "accept" ? { action } : { action, content });
      };
      signal.addEventListener("abort", () => { form.move("cancel"); resolve({ action: "cancel" }); }, { once: true });
      turn.forms.set(requestId, form);
      const frame = { type: "form.asked", turnId: turn.turnId, request };
      turn.emit(frame);
      this.tell(frame);
    });
  }

  /** The person's answer to a form. */
  answerForm(requestId, answer) {
    const form = this.turns.map((t) => t.forms.get(requestId)).find(Boolean);
    if (form?.state !== "open") throw failure("It is no longer asked.");
    form.answer(answer);
  }

  /** The person is done with a page. */
  formDone(requestId) { this.turns.map((t) => t.forms.get(requestId)).find(Boolean)?.move("done"); }

  /** The person's answer to an ask. */
  reply(requestId, reply) {
    const ask = this.turns.map((t) => t.asks.get(requestId)).find(Boolean);
    if (!ask) throw failure("It is no longer asked.", { envCode: "permission-unknown" });
    const optionId = ask.offered(reply === "reject" ? "reject_once" : `allow_${reply}`);
    if (!optionId && reply !== "reject") throw failure("The agent does not offer that here.");
    ask.answer(reply, optionId ?? null);
  }

  /** The turns that ended, as the chat reads a conversation's history. */
  entries() {
    const said = (at) => this.words.filter((w) => w.after === at).map(({ word, at: createdAt }) => ({ kind: "notice", word, createdAt }));
    const last = this.turns.length - (this.open ? 1 : 0);
    return [...this.turns.slice(0, last).flatMap((t, at) => [...said(at), ...this.entry(t)]), ...said(last)];
  }

  entry(t) {
    return [{
      kind: "turn", startedAt: t.startedAt, createdAt: t.endedAt,
      turn: {
        prompt: t.prompt, final: t.written(t.texts), thinking: t.written(t.thoughts), outcome: t.outcome, usage: t.usage ?? undefined,
        unattended: t.unattended || undefined, todos: t.todos ?? undefined,
        plan: t.plan ?? undefined, shown: t.shown.length ? t.shown.map(({ replyAt, ...picture }) => ({ ...bare(picture), replyAt })) : undefined,
        forms: t.forms.size ? [...t.forms.values()].map(({ move: _, answer: __, ...form }) => form) : undefined,
        attachments: t.files.map(bare), steers: t.steers.length ? t.steers : undefined,
        tools: [...t.tools.values()].map((tool) => ({
          ...this.shownCall(tool), title: tool.title || undefined, class: CLASSES[tool.kind], arguments: this.argumentsOf(tool), card: this.childOf(tool),
          printed: isPrinted(tool) || undefined,
          summary: this.resultOf(tool), isError: tool.status === "failed" || tool.status === "cancelled",
          permission: t.answers.get(tool.toolCallId),
        })),
      },
    }, ...(t.error ? [{ kind: "notice", notice: t.error, createdAt: t.endedAt }] : [])];
  }
}

/** What the chat draws a call that gave work to a sub-agent by. */
const SUBAGENT = "subagent";

/** Whether what a call came to is what a command printed. */
const isPrinted = (tool) => tool.kind === "execute" || (tool.content ?? []).some((part) => part.type === "terminal");

/** A file without what it holds. */
const bare = (/** @type {any} */ { id, kind, name, mimeType }) => ({ id, kind, name, mimeType });

const choicesOf = (options) => options.flatMap((o) => (o.groupId === undefined ? [{ value: o.value, name: o.name, description: o.description ?? undefined }]
  : o.options.map((of) => ({ value: of.value, name: of.name, description: of.description ?? undefined, group: o.name }))));

/** The agent's settings as the chat draws them; what it may do without asking is the conversation's rules. */
export const settingsOf = (options) => options.filter((o) => o.category !== "_allow" && (o.type === "select" || o.type === "boolean")).map((o) => ({
  id: o.configId, name: o.name, description: o.description ?? undefined, category: o.category ?? undefined, type: o.type, value: o.currentValue,
  ...(o.type === "select" ? { options: choicesOf(o.options) } : {}),
}));

const argumentsOf = (tool) => (tool.rawInput && typeof tool.rawInput === "object" ? tool.rawInput : undefined);
