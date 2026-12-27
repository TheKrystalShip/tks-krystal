// A turn, as the transcript takes it: what each message of the Agent Client Protocol does to the entries the chat draws. It is
// the one reading of the protocol for the chat, whether a message comes as it is said or from the history an agent tells, and
// whether the agent is a site's assistant, which says more in `_meta` (`kgsm-docs/systems/assistant/acp.md`), or any other.
// Pure functions, no React.
//
// The last entry is the answer being written. While its turn runs it keeps under `told` what later messages are read against:
// each message's words, each call as it was last told of, the sub-agents, and what is counted of the context.

import { bytesOf } from "../lib/acpBytes.js";
import {
  argumentsOf, askOf, bare, beside, formOf, isOver, isPrinted, messageOf, picturesOf, resultOf, subagentOf, withUpdate,
} from "../lib/acpRead.js";
import {
  ASK_QUESTION, NO_PROFILE, askMessage, changeMessage, formMessage, isProductResult, markRun, memoryNote, memoryUses,
  promotePendingCards, questionMessage, settleAsk, settleForm, settleRow, toolRow, withMonitor, withPlanPage, withSubagent,
} from "./entries.js";
import { MONITOR, isMonitor } from "./monitors.js";
import { pastTurns } from "./past.js";
import { GENERATE_IMAGE, advancePictures, jobOfArguments, pendingPicture, settlePictures } from "./pictures.js";
import { SUBAGENT_TOOL, isSubagent } from "./subagents.js";
import { todosOf } from "./todos.js";

/** @typedef {import("./types.js").Message} Message */
/** @typedef {import("./types.js").Profile} Profile */

const CLASSES = { read: "read", search: "search", fetch: "fetch", edit: "write", delete: "write", move: "write", execute: "write" };
const FORM_STATES = { accept: "accept", decline: "decline", cancel: "ended" };
/** What stands beside an answer, ahead of it while it is written and after it once it is done. */
const BESIDE = ["command", "question", "ask", "form"];

/**
 * What one message of a turn does to the transcript. `now` is the moment it is said, null for one of the history, whose moments
 * the protocol does not tell.
 * @param {Message[]} messages
 * @param {import("./types.js").AcpMessage} message
 * @param {Profile} [profile]
 * @param {number | null} [now]
 * @returns {Message[]}
 */
export function applyMessage(messages, message, profile = NO_PROFILE, now = Date.now()) {
  const { id, method, params, result } = message;
  switch (method) {
    case "session/update": return updated(messages, params.update, profile, now);
    case "session/request_permission": return asked(messages, params, String(id), profile, now);
    case "elicitation/create": {
      const form = formOf(params, String(id));
      return form ? withEntry(messages, formMessage(form)) : messages;
    }
    case "elicitation/complete": return settleForm(messages, params.elicitationId, "done", undefined, now);
    case "$/cancel_request": return settleForm(settleAsk(messages, params.requestId, "elsewhere"), params.requestId, "ended", undefined, now);
    default: return result ? answered(messages, String(id), result, now) : messages;
  }
}

/** An entry that waits on the person, ahead of the answer being written, once. @param {Message[]} messages @param {Message} entry @returns {Message[]} */
export function withEntry(messages, entry) {
  const last = messages.at(-1);
  if (last?.role !== "assistant" || (entry.requestId && messages.some((m) => m.role === entry.role && m.requestId === entry.requestId))) return messages;
  return [...messages.slice(0, -1), entry, last];
}

function asked(messages, params, requestId, profile, now) {
  const call = params.subject?.type === "tool_call" ? params.subject.toolCall : null;
  // The assistant's ask says all of it; another agent's names a call that may not have been told of before.
  const known = call && !beside(params, "ask") ? updated(messages, { sessionUpdate: "tool_call_update", ...call }, profile, now) : messages;
  return withEntry(known, askMessage({ ...askOf(params, requestId, known.at(-1)?.told?.calls?.[call?.toolCallId]), turnId: beside(params, "turnId") }));
}

/** What the person answered on this page. */
function answered(messages, requestId, { outcome, action, content, ...more }, now) {
  if (outcome) {
    const ask = messages.find((m) => m.role === "ask" && m.requestId === requestId);
    const reply = Object.entries(ask?.offered ?? {}).find(([, optionId]) => optionId === outcome.optionId)?.[0] ?? "reject";
    return settleAsk(messages, requestId, reply, beside(more, "words"));
  }
  const page = messages.some((m) => m.role === "form" && m.requestId === requestId && m.url);
  return settleForm(messages, requestId, page && action === "accept" ? "opened" : FORM_STATES[action], content, now);
}

function updated(messages, update, profile, now) {
  if (update.sessionUpdate === "tool_call_update") return called(messages, update, profile, now);
  if (update.sessionUpdate === "plan_update" && update.plan.type === "markdown") return withPlanPage(messages, { planId: update.plan.planId, text: update.plan.content });
  const answer = messages.at(-1);
  if (answer?.role !== "assistant") return messages;
  const told = answer.told ?? {};
  const put = (/** @type {any} */ next) => [...messages.slice(0, -1), next];
  switch (update.sessionUpdate) {
    case "agent_message_chunk": return put(written(answer, update, true));
    case "agent_message": {
      const hook = beside(update, "hook");
      const next = written(answer, update, false);
      return put(hook?.title ? { ...next, rewrites: [...(answer.rewrites ?? []), { title: hook.title, after: calls(answer) }] } : next);
    }
    case "agent_thought_chunk": return put(thought(answer, update, true));
    case "agent_thought": return put(thought(answer, update, false));
    case "user_message": {
      // One the person sent while the turn ran has reached it: drawn as theirs, after what was written by then.
      const inputId = beside(update, "inputId");
      if (inputId === undefined) return messages;
      const steer = { text: messageOf(update.content, update.messageId).words, inputId, messageId: update.messageId };
      return put({ ...answer, steers: [...(answer.steers ?? []), length(answer) > 0 ? { ...steer, replyAt: length(answer) } : steer] });
    }
    case "compaction_update":
      return put((update.status ?? "in_progress") === "in_progress"
        ? { ...answer, compacting: beside(update, "stage") === "clearing" ? "clearing" : "summarizing" } : rested(answer));
    case "usage_update": {
      const { usage } = told;
      return put({ ...answer, told: { ...told, usage: { ...usage, usedTokens: update.used ?? undefined, contextWindow: update.size ?? undefined, cost: update.cost ?? usage?.cost } } });
    }
    case "plan_update":
      return update.plan.type === "items" ? put({ ...answer, todos: todosOf({ todos: update.plan.entries }), told: { ...told, planId: update.plan.planId } }) : messages;
    case "plan_removed":
      return told.planId === update.planId ? put({ ...answer, todos: [] }) : withPlanPage(messages, { planId: update.planId, text: null });
    // What a command printed by now, whole: its call's result.
    case "terminal_update":
      return update.output ? put({ ...answer, told: { ...told, printed: { ...told.printed, [update.terminalId]: new TextDecoder().decode(bytesOf(update.output.data)) } } }) : messages;
    case "subagent_update": return put(withChild(answer, update));
    case "state_update": return stated(messages, update, profile, now);
    default: return messages;
  }
}

/** A list with the item at a place changed. @template T @param {T[]} list @param {number} at @param {T} item @returns {T[]} */
const having = (list, at, item) => list.map((was, i) => (i === at ? item : was));
const calls = (answer) => (answer.tools ?? []).length;
const length = (answer) => (answer.content ?? "").trimEnd().length;

/** An answer whose context is no longer being made smaller. */
function rested(answer) {
  if (!answer.compacting) return answer;
  const { compacting: _, ...rest } = answer;
  return rest;
}

/** The parts of an answer, or of its reasoning, with one of its messages as it now reads. */
function withWords(parts = [], { messageId }, words, more) {
  const at = parts.findIndex(([id]) => id === messageId);
  if (at < 0) return [...parts, [messageId, words]];
  return having(parts, at, [messageId, more ? parts[at][1] + words : words]);
}
const joined = (parts) => parts.map(([, words]) => words).filter(Boolean).join("\n\n");

function written(answer, update, more) {
  // What is read aloud is played and not drawn.
  if (update.content?.type === "audio") return answer;
  const { words, files } = messageOf(update.content, update.messageId);
  const names = files.filter((f) => f.kind !== "image").map((f) => f.name).join(" ");
  const said = withWords(answer.told?.said, update, words + names, more);
  return { ...rested(withPictures(answer, files.filter((f) => f.kind === "image"))), content: joined(said), told: { ...answer.told, said } };
}

function thought(answer, update, more) {
  const reasoned = withWords(answer.told?.reasoned, update, messageOf(update.content, update.messageId).words, more);
  return { ...rested(answer), thinking: joined(reasoned), told: { ...answer.told, reasoned } };
}

/** A picture the agent shows stands after what was written by then. */
function withPictures(answer, pictures) {
  const fresh = pictures.filter((p) => !(answer.shown ?? []).some((s) => s.id === p.id));
  return fresh.length ? { ...answer, shown: [...(answer.shown ?? []), ...fresh.map((p) => ({ ...bare(p), replyAt: length(answer) }))] } : answer;
}

// ---- its calls ----

/** What a sub-agent is by now, in the calls and the card that name it. */
function withChild(answer, { sessionUpdate: _, ...update }) {
  const known = answer.told?.children?.[update.sessionId];
  const child = { ...known, ...Object.fromEntries(Object.entries(update).filter(([, value]) => value !== undefined)) };
  const card = subagentOf("", child);
  const anew = (was) => (was?.id === card.id ? { ...was, ...card, parentId: was.parentId } : was);
  return {
    ...answer, told: { ...answer.told, children: { ...answer.told?.children, [child.sessionId]: child } },
    ...(answer.subagents ? { subagents: answer.subagents.map(anew) } : {}),
    ...(answer.tools ? { tools: answer.tools.map((row) => (row.subagent?.card?.id === card.id ? { ...row, subagent: { ...row.subagent, card: anew(row.subagent.card) } } : row)) } : {}),
  };
}

/** The sub-agent a call gave work to. */
function childOf(call, told) {
  const part = (call.content ?? []).find((p) => p.type === "session" && told.children?.[p.sessionId]);
  return part ? subagentOf("", told.children[part.sessionId]) : null;
}

/** A call as its row shows it; work given to a sub-agent goes by the chat's own name for that. */
function shownAs(call, told) {
  const child = childOf(call, told);
  return {
    tool: child ? SUBAGENT_TOOL : call.name || call.kind || "tool", title: call.title || undefined, class: call.class ?? CLASSES[call.kind],
    arguments: child ? { description: child.description, prompt: child.prompt || child.description } : argumentsOf(call), printed: isPrinted(call) || undefined,
  };
}

function called(messages, update, profile, now) {
  const facts = beside(update, "call") ?? {};
  // Our assistant's own id of the call is the one its changes, its asks and its history name.
  const id = facts.callId ?? update.toolCallId;
  // An answer settles its ask wherever that stands.
  const settled = facts.reply ? settleAsk(messages, facts.reply.requestId, facts.reply.reply, facts.reply.message, facts.reply) : messages;
  let answer = settled.at(-1);
  if (answer?.role !== "assistant") return settled;
  const was = answer.told?.calls?.[update.toolCallId];
  const call = { ...withUpdate(was, update), row: id, ...(facts.class ? { class: facts.class } : {}) };
  // An update that says nothing of the call itself, and of none that was told of, is about what stands beside it.
  const known = was || call.status || call.name || call.title || call.kind || call.content || call.rawInput;
  if (known) answer = { ...answer, told: { ...answer.told, calls: { ...answer.told?.calls, [update.toolCallId]: call } } };
  answer = withPictures(answer, picturesOf(update.content, update.toolCallId));
  if (known && !isOver(was)) answer = withRow(answer, id, call, facts, profile, now);
  if (facts.progress !== undefined) answer = { ...answer, steps: stepped(answer.steps, id, facts.progress) };
  return [
    ...settled.slice(0, -1),
    ...(facts.confirmation ? [changeMessage(facts.confirmation, id)].filter(Boolean) : []),
    ...(facts.questions ? [questionMessage({ callId: id, questions: facts.questions })] : []),
    answer,
  ];
}

/** The answer with a call's row as the call now stands. */
function withRow(answer, id, call, facts, profile, now) {
  const { told = {}, tools = [] } = answer;
  const shown = shownAs(call, told);
  // A question is drawn as a question, not as a row.
  if (shown.tool === ASK_QUESTION) return answer;
  const at = tools.map((row) => row.id === id && row.state === "pending").lastIndexOf(true);
  const started = at < 0 ? undefined : tools[at].startedAt;
  const row = toolRow(id, shown);
  if (!isOver(call)) {
    const running = { ...row, startedAt: started ?? now ?? undefined };
    if (at >= 0) return { ...answer, tools: having(tools, at, running) };
    const next = { ...rested(answer), tools: [...tools, running] };
    // A call that draws a picture is a picture from the moment it begins, with the job it asked for.
    return shown.tool === GENERATE_IMAGE ? { ...next, pictures: [...(answer.pictures ?? []), pendingPicture({ callId: id, job: jobOfArguments(shown.arguments) })] } : next;
  }
  const result = {
    id, tool: shown.tool, summary: resultOf(call, (terminalId) => told.printed?.[terminalId] ?? ""), outcome: facts.outcome, result: facts.card ?? childOf(call, told) ?? undefined,
    durationMs: facts.durationMs, isError: call.status !== "completed", refused: facts.refused === true, allowedHere: facts.allowedHere === true, hook: facts.hook,
  };
  const over = settleRow(row, result);
  const steps = answer.steps?.map((s) => (s.call === id && s.status === "active" ? { ...s, status: "done" } : s));
  return withResult({ ...rested(answer), tools: at < 0 ? [...tools, over] : having(tools, at, over), ...(steps ? { steps } : {}) }, result, profile);
}

/** What a call came to, where the chat or the product draws it as more than a row. */
function withResult(answer, call, profile) {
  const { tool, result } = call;
  if (tool === GENERATE_IMAGE) return { ...answer, pictures: settlePictures(answer.pictures, call) };
  // A monitor or a sub-agent the assistant made is a card, read live; stopping one, or a word more to one, adds none.
  if (tool === MONITOR) return isMonitor(result) && !result.endedAt ? { ...answer, monitors: withMonitor(answer.monitors, result) } : answer;
  if (tool === SUBAGENT_TOOL) return isSubagent(result) && !result.asked ? { ...answer, subagents: withSubagent(answer.subagents, result) } : answer;
  const note = memoryNote(result);
  if (note) return { ...answer, memories: [...(answer.memories ?? []), note] };
  const card = isProductResult(tool, result) ? profile.adaptCard(result) : null;
  // It is held back until the answer is written.
  return card ? { ...answer, pendingCards: [...(answer.pendingCards ?? []), card] } : answer;
}

/** The steps a call tells of itself, the last one being what it does now. */
function stepped(steps = [], call, label) {
  const key = `${call}:${label}`;
  const before = steps.map((s) => (s.status === "active" ? { ...s, status: "done" } : s));
  const entry = { key, call, label, status: "active" };
  const at = before.findIndex((s) => s.key === key);
  return at < 0 ? [...before, entry] : having(before, at, entry);
}

// ---- the turn itself ----

function stated(messages, update, profile, now) {
  const facts = beside(update, "turn") ?? {};
  let answer = messages.at(-1);
  if (update.background) answer = { ...answer, told: { ...answer.told, background: update.background } };
  if (facts.memories) answer = { ...answer, memoryUses: memoryUses(facts.memories) };
  if (facts.pastFound) answer = { ...answer, pastFound: pastTurns(facts.pastFound) };
  // The gate sent the reply back and the turn goes on. One of any other name is none this chat draws.
  if (facts.gate?.gate === "todo") answer = { ...answer, gates: [...(answer.gates ?? []), { gate: "todo", open: facts.gate.open ?? [], after: calls(answer) }] };
  if (facts.resumed !== undefined) answer = { ...answer, resumes: [...(answer.resumes ?? []), { after: calls(answer) }] };
  if (facts.picture) answer = { ...rested(answer), pictures: advancePictures(answer.pictures, facts.picture) };
  const next = markRun([...messages.slice(0, -1), answer], { unattended: !!facts.unattended, source: facts.source });
  return update.state === "idle" ? ended(next, update, facts, profile, now) : next;
}

function ended(messages, { stopReason, error }, facts, profile, now) {
  const over = cutOff(rested(messages.at(-1)), profile, now);
  const { told, ...answer } = promotePendingCards(over);
  const usage = facts.usage ?? told?.usage;
  const at = now ?? undefined;
  const drewOn = pastTurns(facts.past);
  const done = {
    ...answer, endedAt: at,
    ...(usage ? { usage } : {}),
    ...(answer.steps ? { steps: answer.steps.map((s) => ({ ...s, status: "done" })) } : {}),
    ...endedAs(facts.code ?? stopReason, error, facts),
    ...(facts.code || error || stopReason === "cancelled" ? {} : {
      // The assistant says the reply again only where it is not what was written.
      ...(facts.text ? { content: facts.text } : {}),
      ...(facts.recordId ? { turnId: facts.recordId } : {}),
      ...(drewOn.length ? { past: drewOn } : {}),
      ts: at,
    }),
  };
  // What stood ahead of the answer while it was written follows it now. What nobody answered is over with the turn.
  let from = messages.length - 1;
  while (from > 0 && BESIDE.includes(messages[from - 1].role)) from -= 1;
  const waited = (m) => ((m.role === "ask" || m.role === "form") && (m.state === "open" || m.state === "opened") ? { ...m, state: "ended" } : m);
  return [...messages.slice(0, from).map(waited), done, ...messages.slice(from, -1).map(waited)];
}

/** How a turn ended, where it did not simply end. */
function endedAs(why, error, facts) {
  switch (why) {
    case "cancelled": return { ended: "stopped" };
    case "interrupted": return { ended: "cutoff", errorText: error?.message ?? "", ...(facts.hook ? { brokenBy: facts.hook } : {}) };
    case "refusal": return { error: true, errorText: error?.message || "The agent refused to go on." };
    // The loop guard or a limit ended it: the reply says why, and the answer closes on that.
    case "max_tokens": case "max_turn_requests": return { ended: "capHit" };
    default: return facts.code || why === "error" ? { error: true, errorText: error?.message || "The assistant failed." } : facts.outcome === "capHit" ? { ended: "capHit" } : {};
  }
}

/** The calls that had not ended when their turn did: one that goes on in the background is no longer waited for. */
function cutOff(answer, profile, now) {
  const background = new Set((answer.told?.background ?? []).filter((w) => w.type === "tool_call").map((w) => w.toolCallId));
  return Object.values(answer.told?.calls ?? {}).filter((call) => !isOver(call)).reduce((next, call) => {
    const goesOn = background.has(call.toolCallId);
    return withRow(next, call.row, { ...call, status: goesOn ? "completed" : "failed" }, { outcome: goesOn ? "Goes on" : "It did not say how it ended." }, profile, now);
  }, answer);
}
