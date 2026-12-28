// What the protocol's messages say, read out of them: words, files, edits, asks, sounds and ends. A message is the protocol's
// own, as JSON-RPC carries it: `{ method, params }` with an `id` on one that asks, `{ id, result }` for what it was answered.
// What our assistant says where the protocol has no word stands in `_meta` (`kgsm-docs/systems/assistant/acp.md`).

import { fieldsOf } from "./acpForm.js";

const OURS = "thekrystalship.com/";

/** What stands beside the protocol on a message, by its name. @param {any} message @param {string} name */
export const beside = (message, name) => message?._meta?.[OURS + name];

/** `_meta` with these, those that are undefined left out. @param {Record<string, any>} values */
export const saying = (values) => ({ _meta: Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined).map(([name, value]) => [OURS + name, value])) });

/** @type {(message: import("../chat/types.js").AcpMessage) => any} What an agent says of a session, or null for any other message. */
export const updateOf = (message) => (message.method === "session/update" ? message.params.update : null);

/** @type {(message: import("../chat/types.js").AcpMessage) => any} The state that ends a turn, or null. */
export const endOf = (message) => { const update = updateOf(message); return update?.sessionUpdate === "state_update" && update.state === "idle" ? update : null; };

/** @type {(message: import("../chat/types.js").AcpMessage) => { mime: string, data: string, sentence?: string } | null} A part of the answer read aloud with the words said in it, or null. */
export const soundOf = (message) => {
  const update = updateOf(message);
  return update?.sessionUpdate === "agent_message_chunk" && update.content.type === "audio" ? { mime: update.content.mimeType, data: update.content.data, sentence: beside(update, "sentence") } : null;
};

/** @type {(message: import("../chat/types.js").AcpMessage) => import("../chat/types.js").PictureCourse | null} How far a picture is that a call draws, or null. */
export const pictureOf = (message) => beside(updateOf(message), "turn")?.picture ?? null;

/** The words of a message's content: its text, and the kind of whatever else it holds. */
export const wordsOf = (content) => [content ?? []].flat()
  .map((part) => part.text ?? (part.type === "resource_link" ? part.name || part.uri : `[${part.type}]`)).join("");

const nameIn = (uri) => { try { return decodeURIComponent((uri ?? "").split(/[?#]/)[0].split(/[/:]/).pop() ?? ""); } catch { return ""; } };

/** A picture of the agent's, by an id that is the same whenever it is read. @returns {import("../chat/types.js").AttachmentInfo & { data: string }} */
const pictureIn = (part, id) => ({ id, kind: "image", name: nameIn(part.uri) || "picture", mimeType: part.mimeType, data: part.data });

/**
 * A message's content apart: its words, and its files as the chat holds them.
 * @param {any} content
 * @param {string} messageId
 * @returns {{ words: string, files: any[] }}
 */
export function messageOf(content, messageId) {
  const parts = [content ?? []].flat();
  /** @type {(part: any, at: number) => any[]} */
  const fileIn = (part, at) => {
    if (part.type === "image") return [pictureIn(part, `${messageId}/${nameIn(part.uri)}/${part.data.length}`)];
    if (part.type === "resource_link") return [{ id: `${messageId}/${at}`, kind: "text", name: part.name || nameIn(part.uri) || part.uri, mimeType: part.mimeType ?? undefined }];
    if (part.type === "resource") return [{ id: `${messageId}/${at}`, kind: "text", name: nameIn(part.resource.uri) || "file", mimeType: part.resource.mimeType ?? undefined }];
    return [];
  };
  const files = parts.flatMap(fileIn);
  return { words: wordsOf(parts.filter((part) => !["image", "resource_link", "resource"].includes(part.type))), files };
}

/** The pictures a call's content holds. */
export const picturesOf = (content, callId) => (content ?? []).flatMap((part, at) => (part.type === "content" && part.content.type === "image" ? [pictureIn(part.content, `${callId}/${at}`)] : []));

/** A file without what it holds. */
export const bare = (/** @type {any} */ { id, kind, name, mimeType, size }) => ({ id, kind, name, mimeType, ...(size === undefined ? {} : { size }) });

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

// ---- calls ----

const OVER = new Set(["completed", "failed", "cancelled"]);

/** Whether a call has ended. */
export const isOver = (call) => OVER.has(call?.status);

/** A call with what an update says of it: a field left out stays as it was. */
export const withUpdate = (was, { sessionUpdate: _, _meta: __, ...change }) => ({ ...was, ...change });

/** What a call was given, where that is a record. */
export const argumentsOf = (call) => (call.rawInput && typeof call.rawInput === "object" ? call.rawInput : undefined);

/** Whether what a call came to is what a command printed. */
export const isPrinted = (call) => call.kind === "execute" || (call.content ?? []).some((part) => part.type === "terminal");

/** What a call came to, in words: its content, what its terminal wrote, its patch, or else its raw output. */
export function resultOf(call, printed) {
  const words = (call.content ?? []).map((part) => {
    if (part.type === "content") return part.content.type === "image" ? "" : wordsOf(part.content);
    if (part.type === "diff") return part.patch?.text ?? part.changes.map((c) => c.path).join("\n");
    if (part.type === "terminal") return printed(part.terminalId);
    if (part.type === "session") return "";
    return `[${part.type}]`;
  }).join("");
  return words || (typeof call.rawOutput === "string" ? call.rawOutput : "");
}

/**
 * A sub-agent as the chat draws one, from what the agent says of its session.
 * @param {string} parentId
 * @param {any} told its `subagent_update`s, joined
 * @param {{ asks?: boolean }} [now]
 */
export function subagentOf(parentId, { sessionId, title, description, state }, { asks = false } = {}) {
  const { state: is, stopReason, error } = state ?? {};
  const ended = { cancelled: "stopped", error: "failed", refusal: "failed" }[stopReason] ?? (stopReason?.startsWith("max_") ? "partial" : "reported");
  return {
    id: sessionId, parentId, description: title || description || "Sub-agent", prompt: (title && description) || undefined,
    state: is !== "idle" ? (asks || is === "requires_action" ? "waiting" : "working") : ended, reason: error?.message ?? undefined,
  };
}

// ---- what waits on the person ----

const REPLIES = { allow_once: "once", allow_always: "always", reject_once: "reject" };

/**
 * An ask as the chat draws it. `offered` names the option each reply is.
 * @param {any} params of `session/request_permission`
 * @param {string} requestId
 * @param {any} [known] what is known of the call it is for
 */
export function askOf(params, requestId, known) {
  const offered = Object.fromEntries((params.options ?? []).filter((o) => REPLIES[o.kind]).map((o) => [REPLIES[o.kind], o.optionId]));
  const ours = beside(params, "ask");
  if (ours) return { ...ours.request, requestId, notifyAfter: ours.notifyAfter, offered };
  const call = params.subject?.type === "tool_call" ? { ...known, ...params.subject.toolCall } : {};
  return {
    requestId, callId: call.toolCallId ?? requestId, tool: call.name ?? call.kind ?? "", title: params.title, patterns: [],
    permission: call.kind ?? "other", always: offered.always ? ["*"] : [],
    summary: params.description || params.subject?.command || (call.kind === "execute" && argumentsOf(call)?.command) || undefined,
    edits: editsOf(call.content), offered,
  };
}

/**
 * A form as the chat draws it, or null for one it cannot: a page by its address, or fields.
 * @param {any} params of `elicitation/create`
 * @param {string} requestId
 * @returns {import("../chat/types.js").FormRequest | null}
 */
export function formOf({ mode, message, requestedSchema, url }, requestId) {
  if (mode === "url") return { requestId, message, url };
  const fields = mode === "form" ? /** @type {any} */ (fieldsOf(requestedSchema)) : null;
  return fields ? { requestId, message, fields } : null;
}
