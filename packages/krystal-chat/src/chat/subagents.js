// What the chat reads of a conversation's sub-agents (wire contract §4.2): a child conversation of the same agent that
// the assistant starts with its `subagent` tool. The call's card is the child as it stood then; its live state is the
// entry of the parent's `subagents` with the same id, kept by `subagents.updated`. A report is the parent's next input,
// whose text is the child's whole last answer in the harness's `<background-result>` envelope. Pure functions, no React.

import { fromSubagent, wakeWords } from "./wakes.js";
import { momentWords } from "./moments.js";

// The assistant's own tool for handing work to a sub-agent, by the name its turns record it under.
const SUBAGENT_TOOL = "subagent";

/**
 * Whether a value is a sub-agent as the wire states it: a tool result's `card`, a row of `subagents`.
 * @param {any} x
 * @returns {x is import("./types.js").SubagentInfo}
 */
function isSubagent(x) {
  return !!x && typeof x === "object" && typeof x.id === "string" && typeof x.parentId === "string"
    && typeof x.description === "string" && typeof x.state === "string";
}

/**
 * The sub-agent cards an answer's calls drew: one per child, from the call that started it. A follow-up (`asked`) goes to
 * the card of the call that started the child, which is read live, so it adds none.
 * @param {{ tool?: string, name?: string, result?: any }[]} calls
 * @returns {import("./types.js").SubagentInfo[]}
 */
function subagentsMade(calls) {
  /** @type {import("./types.js").SubagentInfo[]} */
  const out = [];
  for (const c of calls) {
    if ((c.tool || c.name) !== SUBAGENT_TOOL || !isSubagent(c.result) || c.result.asked) continue;
    if (!out.some(s => s.id === c.result.id)) out.push(c.result);
  }
  return out;
}

/**
 * What a `subagent` call's row says: the call's own words, kept beside the row so its title can read "Asked a sub-agent:
 * check the backups". A call with a `sessionID` is a follow-up and names the child by what its card says.
 * @param {any} args the call's arguments
 * @returns {import("./types.js").SubagentCall}
 */
function subagentCallOf(args) {
  const a = args && typeof args === "object" ? args : {};
  return {
    prompt: typeof a.prompt === "string" ? a.prompt.trim() : "",
    description: typeof a.description === "string" ? a.description.trim() : "",
    again: typeof a.sessionID === "string" && a.sessionID !== "",
  };
}

/**
 * A call row's title: "Asked a sub-agent: {prompt}", "Asked {description} again: {prompt}" for a follow-up, and "Could not
 * ask a sub-agent" when the call was refused (its reason stands after it).
 * @param {import("./types.js").ToolRow} row
 * @returns {string}
 */
function subagentRowWords(row) {
  const call = row.subagent;
  if (!call) return row.label;
  if (row.state === "failed" || row.state === "refused") return "Could not ask a sub-agent";
  const card = call.card;
  const asked = (card && card.asked) || call.prompt;
  if (call.again) return "Asked " + ((card && card.description) || call.description) + " again" + (asked ? ": " + asked : "");
  return "Asked a sub-agent" + (asked ? ": " + asked : "");
}

/**
 * How a sub-agent's card words its state. `icon` is `spinner` while it works.
 * @param {import("./types.js").SubagentInfo} s
 * @param {number} [now]
 * @returns {{ icon: string, tone: "accent" | "ok" | "warn" | "danger" | "neutral", words: string }}
 */
function subagentState(s, now = Date.now()) {
  const step = s.step != null ? "step " + s.step + (s.maxSteps != null ? " of up to " + s.maxSteps : "") : null;
  switch (s.state) {
    case "working":
      return {
        icon: "spinner", tone: "accent",
        words: [s.followUp ? "Working again · asked a follow-up" : "Working", step].filter(Boolean).join(" · "),
      };
    case "waiting":
      return { icon: "shield-question", tone: "warn", words: "Waiting on you" + (s.ask && s.ask.title ? ": " + s.ask.title : "") };
    case "reported":
      return { icon: "check", tone: "ok", words: ["Reported", s.reportedAt && momentWords(s.reportedAt, now), "idle"].filter(Boolean).join(" · ") };
    case "failed":
      return { icon: "circle-x", tone: "danger", words: "Failed" + (s.reason ? ": " + s.reason : "") };
    case "stopped":
      return { icon: "square", tone: "neutral", words: ["Stopped", s.stoppedAt && momentWords(s.stoppedAt, now)].filter(Boolean).join(" · ") };
    default:
      return { icon: "git-fork", tone: "neutral", words: s.state };
  }
}

/**
 * Whether a sub-agent's run is going, or waits on the person: the states Stop applies to.
 * @param {import("./types.js").SubagentInfo} s
 */
function subagentRuns(s) {
  return s.state === "working" || s.state === "waiting";
}

/**
 * The sub-agents of a conversation that wait on the person, with the ask each waits on.
 * @param {import("./types.js").SubagentInfo[] | null | undefined} list
 * @returns {import("./types.js").SubagentInfo[]}
 */
function subagentAsks(list) {
  return (list || []).filter(s => s.state === "waiting" && !!s.ask && !!s.turnId);
}

/**
 * What a sub-agent's report or task says, as its source states it: the child's whole last answer (or why it failed or was
 * stopped) on a report, the prompt its parent gave it on a task. Empty when the source carries none.
 * @param {import("./types.js").TurnSource} source
 * @returns {string}
 */
function sourceText(source) {
  return source.text || "";
}

/**
 * What a message held in the inbox says, for a place that lists it in a line: the person's words, or what a
 * wake reports in place of the harness's text for the model, which is never shown: a sub-agent's report's answer or task's
 * prompt, how followed work stands, what a monitor quotes. A wake that reports nothing a person reads is its title.
 * @param {{ text?: string, source?: import("./types.js").TurnSource | null }} input
 * @returns {string}
 */
function heldText(input) {
  const s = input.source;
  if (!s) return input.text || "";
  if (fromSubagent(s)) return sourceText(s);
  const said = wakeWords(s, input.text || "");
  return said.works ? said.works.map((w) => [w.title, w.line].filter(Boolean).join(" · ")).join("; ") : said.data || said.text || s.title || "";
}

/**
 * What a report is headed with: "Report from {description}".
 * @param {{ title?: string }} source
 * @returns {string}
 */
function reportHead(source) {
  return "Report from " + source.title;
}

/**
 * The quiet lines a sub-agent's own conversation carries for how it last ended: the report it sent its parent, or how it
 * was stopped. Each stands by its time among the turns.
 * @param {import("./types.js").SubagentInfo | null | undefined} s the sub-agent as its conversation states it
 * @param {string} parentTitle
 * @returns {import("./types.js").QuietNote[]}
 */
function subagentNotes(s, parentTitle) {
  if (!s) return [];
  if (s.state === "reported" && s.reportedAt) {
    const at = Date.parse(s.reportedAt);
    return Number.isFinite(at) ? [{ key: "subagent:reported", at, time: at, icon: "git-fork", text: "Reported to " + parentTitle }] : [];
  }
  if (s.state === "stopped" && s.stoppedAt) {
    const at = Date.parse(s.stoppedAt);
    if (!Number.isFinite(at)) return [];
    return [{
      key: "subagent:stopped", at, time: at, icon: "square",
      text: s.parentTold ? "Stopped by you; " + parentTitle + " is told" : "Stopped with " + parentTitle + "’s answer",
    }];
  }
  if (s.state === "failed" && s.reportedAt) {
    const at = Date.parse(s.reportedAt);
    return Number.isFinite(at)
      ? [{ key: "subagent:failed", at, time: at, icon: "triangle-alert", alert: true, text: "Failed" + (s.reason ? ": " + s.reason : "") + "; " + parentTitle + " is told" }]
      : [];
  }
  return [];
}

/**
 * What a conversation's row in a list says of its sub-agents: a sub-agent's own row says what its card says; a parent's
 * counts the sub-agents working or waiting on the person, and is marked while one has an ask waiting. Null when it is
 * neither.
 * @param {{ subagent?: import("./types.js").SubagentInfo | null, subagentsWorking?: number, subagentAsking?: boolean }} convo
 * @returns {import("./types.js").ConversationStatus | null}
 */
function subagentStatus(convo) {
  const s = convo.subagent;
  if (s) {
    switch (s.state) {
      case "working": return { kind: "working", words: "Working" };
      case "waiting": return { kind: "asks", words: "Waiting on you" };
      case "reported": return { kind: "done", words: "Reported" };
      case "failed": return { kind: "bad", words: "Failed" };
      case "stopped": return { kind: "done", words: "Stopped" };
      default: return null;
    }
  }
  const n = convo.subagentsWorking || 0;
  if (n > 0) return { kind: convo.subagentAsking ? "asks" : "working", words: "Working · " + n + (n === 1 ? " sub-agent" : " sub-agents") };
  if (convo.subagentAsking) return { kind: "asks", words: "A sub-agent waits on you" };
  return null;
}

export {
  SUBAGENT_TOOL, isSubagent, subagentsMade, subagentCallOf, subagentRowWords, subagentState, subagentRuns, subagentAsks,
  sourceText, heldText, reportHead, subagentNotes, subagentStatus,
};
