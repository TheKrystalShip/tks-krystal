// A change is an entry the person keeps or undoes, of one of two kinds. A `change` has already been
// made: Keep keeps it and Undo reverts it. An `edit` is written out but not applied: Keep applies it
// and Undo discards it. Both are `command` entries carrying the `edits` they make, drawn the same
// way; only the words of how one ended differ. Where one stands is its `state`: `proposed` while
// undecided, however long that is, `deciding` while the decision sent (`decision`, keep or undo) is
// being carried out, and `kept`, `undone` or `failed` (with the reason as its `outcome`) once
// decided. Pure functions, no React.

import { diffHunks, diffLines } from "./diffLines.js";

const KINDS = new Set(["change", "edit"]);
const ENDS = new Set(["kept", "undone", "failed"]);

/**
 * Whether a transcript entry is a change or an edit.
 * @param {import("./types.js").Message | null | undefined} msg
 * @returns {boolean}
 */
function isChange(msg) {
  return !!msg && msg.role === "command" && KINDS.has(msg.kind);
}

/**
 * Where a change stands.
 * @param {import("./types.js").Message} msg
 * @returns {import("./types.js").ChangeStanding}
 */
function changeStanding(msg) {
  if (msg.state === "deciding") return "deciding";
  if (ENDS.has(msg.state)) return /** @type {import("./types.js").ChangeStanding} */ (msg.state);
  return "undecided";
}

// How each kind says it ended, and what it is doing while a decision is carried out. A failure names
// the decision that failed; one reported by another surface names the kind's fallible decision.
const WORDS = {
  change: { kept: "Kept", undone: "Undone", failed: { keep: "Keep failed", undo: "Undo failed" }, busy: { keep: "Keeping", undo: "Undoing" }, failedBy: "undo" },
  edit: { kept: "Applied", undone: "Discarded", failed: { keep: "Apply failed", undo: "Discard failed" }, busy: { keep: "Applying", undo: "Discarding" }, failedBy: "keep" },
};

/**
 * How a change ended, or what is being done to it, in a word or two.
 * @param {import("./types.js").Message} msg
 * @param {import("./types.js").ChangeStanding} standing
 * @returns {string}
 */
function changeWords(msg, standing) {
  const w = WORDS[msg.kind === "edit" ? "edit" : "change"];
  if (standing === "kept" || standing === "undone") return w[standing];
  if (standing === "failed") return w.failed[msg.decision === "keep" || msg.decision === "undo" ? msg.decision : w.failedBy];
  if (standing === "deciding") return msg.decision === "keep" || msg.decision === "undo" ? w.busy[msg.decision] : "Working";
  return "";
}

/**
 * One edit as it is read: the line diff folded into hunks, each line row numbered as the file
 * numbers it. A removed line carries its number in `before`, an added or unchanged one its number in
 * `after`, both counted from `startLine`.
 * @param {import("./types.js").ChangeEdit} edit
 * @returns {import("./types.js").DiffOp[]}
 */
function numberedDiff(edit) {
  const start = Number.isInteger(edit.startLine) && edit.startLine > 0 ? edit.startLine : 1;
  let before = start;
  let after = start;
  const ops = diffLines(edit.before, edit.after).map((op) => {
    if (op.type === "del") return { ...op, line: before++ };
    if (op.type === "add") return { ...op, line: after++ };
    before++;
    return { ...op, line: after++ };
  });
  return diffHunks(ops);
}

// An edit's counts, by the edit: a transcript is drawn again on every keystroke in the composer.
/** @type {WeakMap<object, { added: number, removed: number }>} */
const counted = new WeakMap();

/**
 * @param {import("./types.js").ChangeEdit} edit
 * @returns {{ added: number, removed: number }}
 */
function countEdit(edit) {
  let c = counted.get(edit);
  if (!c) {
    c = { added: 0, removed: 0 };
    for (const op of diffLines(edit.before, edit.after)) {
      if (op.type === "add") c.added++;
      else if (op.type === "del") c.removed++;
    }
    counted.set(edit, c);
  }
  return c;
}

/**
 * How many lines a change's edits added and removed.
 * @param {import("./types.js").ChangeEdit[] | null | undefined} edits
 * @returns {{ added: number, removed: number }}
 */
function editTotals(edits) {
  let added = 0;
  let removed = 0;
  for (const edit of edits || []) {
    const c = countEdit(edit);
    added += c.added;
    removed += c.removed;
  }
  return { added, removed };
}

/**
 * @typedef {object} Holding
 * @property {"change" | "schedule" | "subscription" | "monitor" | "subagent"} kind What still holds.
 * @property {import("./types.js").Message} [msg] The `command` entry that acted, on a change, an edit or a proposal.
 * @property {import("./types.js").ScheduleInfo | import("./types.js").EventSubscriptionInfo | import("./types.js").MonitorInfo | import("./types.js").SubagentInfo} [item] The schedule, subscription, monitor or sub-agent, as the conversation's list holds it now.
 * @property {string} outcome How it stands, in a word.
 */

/**
 * What the conversation did after the message at `index` that still holds in the world, which taking the
 * conversation back to that message does not rewind: a change that is done and not undone, an edit that
 * was kept, a proposal that was confirmed and ran, a schedule, an event subscription or a monitor still standing, and a
 * sub-agent that is working, waiting or has reported. An edit nobody decided was never written and a declined,
 * expired or failed proposal never ran, so neither holds.
 * @param {import("./types.js").Message[]} messages The open transcript.
 * @param {number} index The message the conversation is taken back to.
 * @param {{ schedules?: import("./types.js").ScheduleHandle, events?: import("./types.js").EventHandle, monitors?: import("./types.js").MonitorHandle, subagents?: import("./types.js").SubagentHandle }} [standing] How each schedule, subscription, monitor and sub-agent stands now; an answer's own card is read when absent.
 * @returns {Holding[]}
 */
function holdsAfter(messages, index, standing = {}) {
  /** @type {Holding[]} */
  const held = [];
  const seen = new Set();
  const once = (kind, id) => {
    const key = kind + ":" + id;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  };
  for (let i = index + 1; i < messages.length; i++) {
    const m = messages[i];
    if (!m) continue;
    if (m.role === "assistant") {
      for (const made of m.schedules || []) {
        const s = standing.schedules ? standing.schedules.current(made) : made;
        if (s && !s.removedAt && s.nextAt && once("schedule", s.id)) held.push({ kind: "schedule", item: s, outcome: "stands" });
      }
      for (const made of m.subscriptions || []) {
        const s = standing.events ? standing.events.current(made) : made;
        if (s && !s.removedAt && once("subscription", s.id)) held.push({ kind: "subscription", item: s, outcome: "stands" });
      }
      for (const made of m.monitors || []) {
        const s = standing.monitors ? standing.monitors.current(made) : made;
        if (s && !s.endedAt && once("monitor", s.id)) held.push({ kind: "monitor", item: s, outcome: "watching" });
      }
      for (const made of m.subagents || []) {
        const s = standing.subagents ? standing.subagents.current(made) : made;
        if (s && (s.state === "working" || s.state === "waiting" || s.state === "reported") && once("subagent", s.id)) {
          held.push({ kind: "subagent", item: s, outcome: s.state });
        }
      }
      continue;
    }
    if (m.role !== "command") continue;
    if (m.kind === "edit") {
      if (m.state === "kept") held.push({ kind: "change", msg: m, outcome: "Kept" });
    } else if (m.kind === "change") {
      if (m.state !== "undone") held.push({ kind: "change", msg: m, outcome: m.state === "kept" ? "Kept" : "Done" });
    } else if (m.state === "confirmed") {
      const verdict = messages.find((v) => v.role === "verify" && v.cmdId != null && v.cmdId === m.cmdId);
      if (!(verdict && verdict.result && verdict.result.ok === false)) held.push({ kind: "change", msg: m, outcome: "Done" });
    }
  }
  return held;
}

export { isChange, changeStanding, changeWords, numberedDiff, editTotals, holdsAfter };
