// What the chat reads of a conversation's sub-agents (wire contract §4.2): a child conversation of the same agent that
// the assistant starts with its `subagent` tool. The call's card is the child as it stood then; its live state is the
// entry of the parent's `subagents` with the same id, kept by `subagents.updated`. Reports are the parent's next input
// (`reports` on its source, wakes.js), one turn for all that came in while other sub-agents worked; until then each is a row
// of the parent's inbox, and the sub-agent's card says whom it waits for. A sub-agent a limit ended before its work was done
// (`partial`) is said to have stopped itself. Pure functions, no React.

import { fromSubagent, reportsOf, wakeWords } from "./wakes.js";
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
 * How a run that a limit ended is said: "Stopped itself after 20 steps", "Stopped itself, repeating one call", or
 * "Stopped itself" where how many steps it took is not known.
 * @param {{ limit?: string, steps?: number }} run
 * @returns {string}
 */
function stoppedItself(run) {
  if (run.limit === "loop-guard") return "Stopped itself, repeating one call";
  return "Stopped itself" + (typeof run.steps === "number" ? " after " + run.steps + (run.steps === 1 ? " step" : " steps") : "");
}

/**
 * How a report's run ended, for a person; null for one that ended with its answer, and where how it ended is not known.
 * @param {import("./types.js").SourceReport} report
 * @returns {string | null}
 */
function reportEnd(report) {
  switch (report.state) {
    case "partial": return stoppedItself(report);
    case "failed": return "Failed";
    case "stopped": return "Stopped";
    default: return null;
  }
}

/**
 * How a sub-agent's card words its state. `icon` is `spinner` while it works. A sub-agent that is done and whose report
 * waits for others says for whom in the place of when it ended.
 * @param {import("./types.js").SubagentInfo} s
 * @param {number} [now]
 * @param {string | null} [waitsFor] whom its report waits for (`reportWaitsFor`)
 * @returns {{ icon: string, tone: "accent" | "ok" | "warn" | "danger" | "neutral", words: string }}
 */
function subagentState(s, now = Date.now(), waitsFor = null) {
  const waits = waitsFor ? "waits for " + waitsFor : null;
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
      return {
        icon: "check", tone: "ok",
        words: waits ? "Finished · " + waits : ["Reported", s.reportedAt && momentWords(s.reportedAt, now), "idle"].filter(Boolean).join(" · "),
      };
    case "partial":
      return { icon: "octagon-alert", tone: "neutral", words: [stoppedItself(s), waits || (s.reportedAt && momentWords(s.reportedAt, now))].filter(Boolean).join(" · ") };
    case "failed":
      return { icon: "circle-x", tone: "danger", words: ["Failed" + (s.reason ? ": " + s.reason : ""), waits].filter(Boolean).join(" · ") };
    case "stopped":
      return { icon: "square", tone: "neutral", words: ["Stopped", waits || (s.stoppedAt && momentWords(s.stoppedAt, now))].filter(Boolean).join(" · ") };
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
 * Whether a message the inbox holds is a sub-agent's report that waits until no sub-agent of the conversation works.
 * @param {import("./types.js").PendingInput} input
 * @param {boolean} working whether a sub-agent of the conversation works or waits on the person
 */
function reportHeld(input, working) {
  return working && !!input.source && input.source.kind === "subagent-report";
}

/**
 * What a conversation's inbox holds that a list of its messages shows: every one but the reports that wait for other
 * sub-agents, which the sub-agents' cards tell of.
 * @param {import("./types.js").PendingInput[]} inputs
 * @param {boolean} working whether a sub-agent of the conversation works or waits on the person
 */
function inputsListed(inputs, working) {
  return inputs.filter((input) => !reportHeld(input, working));
}

/**
 * Whom the report of a sub-agent that is done waits for, while the parent's inbox holds it and others work: the one by
 * its description, or "2 others". Null when it waits for none.
 * @param {import("./types.js").SubagentInfo} s
 * @param {import("./types.js").PendingInput[]} inputs what the parent's inbox holds
 * @param {import("./types.js").SubagentInfo[]} subagents the parent's sub-agents
 * @returns {string | null}
 */
function reportWaitsFor(s, inputs, subagents) {
  const others = subagents.filter((o) => o.id !== s.id && subagentRuns(o));
  if (!others.length || !inputs.some((i) => reportHeld(i, true) && reportsOf(i.source).some((r) => r.id === s.id))) return null;
  return others.length === 1 ? others[0].description : others.length + " others";
}

/**
 * What a source says to a person: the prompt its parent gave a sub-agent on a task, and on reports what each sub-agent
 * wrote, or why it failed where it wrote nothing, an empty line between them. Empty when the source carries none.
 * @param {import("./types.js").TurnSource} source
 * @returns {string}
 */
function sourceText(source) {
  const reports = reportsOf(source);
  return reports.length ? reports.map((r) => r.text || r.reason).filter(Boolean).join("\n\n") : source.text || "";
}

/**
 * What a message held in the inbox says, for a place that lists it in a line: the person's words, or what a
 * wake reports in place of the harness's text for the model, which is never shown: how a sub-agent's run ended and its
 * answer, its task's prompt, how followed work stands, what a monitor quotes and how many more there were. A wake that
 * reports nothing a person reads is its title.
 * @param {{ text?: string, source?: import("./types.js").TurnSource | null }} input
 * @returns {string}
 */
function heldText(input) {
  const s = input.source;
  if (!s) return input.text || "";
  if (s.kind === "subagent-report") return reportsOf(s).map((r) => [reportEnd(r), r.reason, r.text].filter(Boolean).join(" · ") || r.title).join("; ");
  if (fromSubagent(s)) return sourceText(s);
  const said = wakeWords(s, input.text || "");
  if (said.occurrences) return said.occurrences[0] + " · " + (s.times - 1) + " more";
  return said.works ? said.works.map((w) => [w.title, w.line].filter(Boolean).join(" · ")).join("; ") : said.data || said.text || s.title || "";
}

/**
 * The quiet lines a sub-agent's own conversation carries for how it last ended: the report it sent its parent, or how it
 * was stopped or stopped itself. Each stands by its time among the turns.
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
  if (s.state === "partial" && s.reportedAt) {
    const at = Date.parse(s.reportedAt);
    return Number.isFinite(at) ? [{ key: "subagent:partial", at, time: at, icon: "octagon-alert", text: stoppedItself(s) + "; " + parentTitle + " is told" }] : [];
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
      case "partial": return { kind: "partial", words: "Stopped itself" };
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
  sourceText, heldText, stoppedItself, reportEnd, inputsListed, reportWaitsFor, subagentNotes, subagentStatus,
};
