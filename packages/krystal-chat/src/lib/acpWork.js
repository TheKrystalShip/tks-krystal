// What goes on in a session beside its turns: the commands that run in its terminals, and the calls that last.

import { bytesOf } from "./acpBytes.js";

const ENDED = new Set(["completed", "failed", "cancelled"]);

/** The commands of a session, each a terminal of the agent's that a call holds. */
export class Commands {
  /** @param {{ now: () => string | undefined, changed: () => void, callOf: (terminalId: string) => any }} session */
  constructor({ now, changed, callOf }) {
    this.now = now;
    this.changed = changed;
    this.callOf = callOf;
    this.terminals = new Map();
  }

  terminal(id) {
    if (!this.terminals.has(id)) this.terminals.set(id, { id, output: [], startedAt: this.now() });
    return this.terminals.get(id);
  }

  /** A `terminal_update`: a field left out stays as it was. */
  update({ terminalId, command, output, exitStatus, capabilities }) {
    const terminal = this.terminal(terminalId);
    if (command !== undefined) terminal.command = command;
    if (capabilities !== undefined) terminal.capabilities = capabilities;
    if (output !== undefined) terminal.output = output ? [bytesOf(output.data)] : [];
    if (exitStatus !== undefined) {
      terminal.exit = exitStatus;
      terminal.endedAt = exitStatus ? this.now() : undefined;
    }
    if (command !== undefined || exitStatus !== undefined || capabilities !== undefined) this.changed();
  }

  printed({ terminalId, data }) { this.terminal(terminalId).output.push(bytesOf(data)); }

  /**
   * The commands the agent says go on in the background, all of them. One that is not among them, and whose call has ended,
   * has ended too, whether or not the agent said how.
   */
  background(ids) {
    for (const terminal of this.terminals.values()) {
      const goesOn = ids.has(terminal.id);
      if (goesOn) terminal.background = true;
      else if (!terminal.exit && ENDED.has(this.callOf(terminal.id)?.status)) {
        terminal.exit = {};
        terminal.endedAt = this.now();
      }
    }
    this.changed();
  }

  /** Those that run, and those that ended while this page watched. */
  list() {
    return [...this.terminals.values()].flatMap((t) => {
      const call = this.callOf(t.id);
      const command = t.command || call?.rawInput?.command || call?.title;
      if (typeof command !== "string" || (t.exit && !t.endedAt)) return [];
      return [{
        id: t.id, command, callId: call?.toolCallId, background: t.background || undefined, startedAt: t.startedAt,
        stoppable: t.capabilities?.cancel ? undefined : false,
        ...(t.exit ? { endedAt: t.endedAt, end: t.stopped ? "stopped-by-person" : t.exit.signal ? "stopped" : "exited", exitCode: t.exit.exitCode ?? undefined } : {}),
      }];
    });
  }

  textOf(id) {
    const decoder = new TextDecoder();
    return (this.terminals.get(id)?.output ?? []).map((bytes) => decoder.decode(bytes, { stream: true })).join("") + decoder.decode();
  }

  /** What one printed after the first `after` characters. */
  output(id, after) {
    const text = this.textOf(id);
    return { text: text.slice(after), next: text.length, running: this.terminals.has(id) && !this.terminals.get(id).exit };
  }
}

/** Calls that go on after the turn that made them, as the chat draws what an assistant watches. */
export class Lasting {
  constructor() { this.calls = new Map(); }

  /** The calls the agent says go on in the background, all of them. */
  background(ids, callOf, now) {
    for (const id of ids) if (!this.calls.has(id) && callOf(id)) this.calls.set(id, { createdAt: now });
    for (const [id, call] of this.calls) if (!ids.has(id) && !call.endedAt) Object.assign(call, { endedAt: now, endedBecause: call.stopped ? "stopped by the person" : "over" });
  }

  has(id) { return this.calls.has(id) && !this.calls.get(id).endedAt; }

  list(conversationId, callOf, wordsOf) {
    return [...this.calls].flatMap(([id, call]) => {
      const tool = callOf(id);
      if (!tool) return [];
      const saw = wordsOf(tool).trim().split("\n").at(-1);
      return [{
        id, conversationId, description: tool.title || tool.name || "Background work", prompt: "", source: "work", watches: "", once: false,
        createdAt: call.createdAt, endedAt: call.endedAt, endedBecause: call.endedBecause, checks: 0, runs: [],
        lastCheck: saw && call.createdAt ? { at: call.createdAt, saw } : undefined, stoppable: tool.capabilities?.cancel ? undefined : false,
      }];
    });
  }
}
