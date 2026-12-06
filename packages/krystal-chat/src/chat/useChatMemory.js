// useChatMemory — what the chat itself does with the person's memory, beside the Memory page: it reads the entries,
// keeps a message, a picture or a few selected words with Remember, holds the short confirmation the drawer shows for
// six seconds (Remembered, with Edit and Undo; Already in your memory, with Open), and answers the days a reading
// proposed, which wait in the drawer as questions.
//
// Remember keeps at once, with no form first. What it keeps is filed under a key made from the conversation and what
// was kept, so the same message shows as kept on every reading of the conversation; the harness knows the same thing
// shared twice by its content and answers the entry that already holds it, whose key is another, which the chat then
// says. A kept message is read when a message needs it (`always: false`), as everything a person shares is.

import React from "react";

/** How long the drawer shows a confirmation before it gives the bar back. */
const NOTICE_MS = 6000;

/** How often the entries are read again while the page is in view: a reading's question arrives in the host's idle time. */
const REREAD_MS = 120000;

// The summary's bound when the assistant has not said its own.
const SUMMARY_FALLBACK = 120;

/**
 * A short stable name for a text, for a key: FNV-1a, in base 36.
 * @param {string} text
 * @returns {string}
 */
function hashOf(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

/**
 * An answer's Markdown as the words it reads as: no list marks, heading marks, quote marks, emphasis or code ticks.
 * @param {string} text
 * @returns {string}
 */
function plainOf(text) {
  return String(text || "")
    .split("\n").map((line) => line.replace(/^\s*(?:[-*+]|\d+[.)]|#{1,6}|>)\s+/, "")).join("\n")
    .replace(/(\*\*|__|`)/g, "");
}

/**
 * The text as one line within `max` characters, in plain words.
 * @param {string} text
 * @param {number} max
 * @returns {string}
 */
function lineOf(text, max) {
  const one = plainOf(text).replace(/\s+/g, " ").trim();
  return one.length <= max ? one : one.slice(0, Math.max(1, max - 1)).trimEnd() + "…";
}

/**
 * The record id of the turn a message belongs to: an answer's own, or for the person's message the answer that follows
 * it. Null while that turn runs.
 * @param {import("./types.js").Message[]} messages
 * @param {import("./types.js").Message} msg
 * @returns {number | null}
 */
function recordOf(messages, msg) {
  if (msg.role === "assistant") return msg.turnId != null ? Number(msg.turnId) : null;
  const at = messages.indexOf(msg);
  if (at < 0) return null;
  for (let i = at + 1; i < messages.length; i++) {
    const m = messages[i];
    if (m.role === "user") return null;
    if (m.role === "assistant" && m.turnId != null) return Number(m.turnId);
  }
  return null;
}

const timeOf = (ts) => (ts ? new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false }) : null);

/**
 * What Remember keeps of a message: its key and the write.
 * @param {string} conversationId
 * @param {import("./types.js").Message[]} messages
 * @param {import("./types.js").Message} msg
 * @param {{ attachment?: import("./types.js").AttachmentInfo, text?: string }} part
 * @param {number} max the summary's bound
 * @returns {{ key: string, write: import("./types.js").MemoryWrite, what: string }}
 */
function keptOf(conversationId, messages, msg, part, max) {
  const kind = msg.role === "user" ? "message" : "answer";
  const recordId = recordOf(messages, msg);
  /** @type {import("./types.js").MemoryShare} */
  const from = recordId != null ? { conversation: conversationId, recordId, kind } : { conversation: conversationId, kind };
  const scope = "kept-" + hashOf(conversationId) + "-";
  const at = timeOf(msg.ts);
  if (part.attachment) {
    const what = at ? "The picture you sent at " + at : "The picture you sent";
    return {
      key: scope + hashOf("picture:" + part.attachment.id),
      what,
      write: { summary: lineOf(what, max), always: false, attachments: [part.attachment.id], from },
    };
  }
  if (part.text) {
    const text = part.text.trim();
    return {
      key: scope + hashOf("words:" + text),
      what: lineOf(text, max),
      write: { summary: lineOf(text, max), body: text, always: false, from },
    };
  }
  const text = (msg.content || "").trim();
  const files = (msg.attachments || []).filter((a) => a.id).map((a) => a.id);
  const pictures = (msg.attachments || []).filter((a) => a.kind === "image").length;
  const what = text ? lineOf(text, max)
    : (pictures > 1 ? "The pictures you sent" : "The picture you sent") + (at ? " at " + at : "");
  return {
    key: scope + hashOf(kind + ":" + text + ":" + files.join(",")),
    what,
    write: { summary: lineOf(what, max), body: text || undefined, always: false, from, ...(files.length ? { attachments: files } : {}) },
  };
}

/**
 * The drawer's confirmation of a Remember.
 * @typedef {object} MemoryNotice
 * @property {"kept" | "held" | "failed"} kind kept now, already kept, or not kept
 * @property {string} label "Remembered", "Already in your memory" or "Couldn't remember that"
 * @property {string} text what it is, or why it was not kept
 * @property {{ label: string, onClick: () => void }[]} actions
 */

/**
 * @param {object} options
 * @param {import("./types.js").AssistantClient | null} options.client the assistant's client, with its memory calls; null reads nothing
 * @param {string | null} options.conversationId the open conversation
 * @param {import("./types.js").Message[]} options.messages its transcript
 * @param {(key: string) => void} options.onOpen opens an entry on the Memory page
 * @returns {{
 *   list: import("./types.js").Memory[] | null,
 *   asks: import("./types.js").Memory[],
 *   remember: import("./types.js").RememberHandle | undefined,
 *   notice: MemoryNotice | null,
 *   clearNotice: () => void,
 *   answer: (key: string, answer: { accept: boolean, day?: string }) => Promise<unknown>,
 *   refresh: () => void,
 * }}
 */
function useChatMemory({ client, conversationId, messages, onOpen }) {
  const [list, setList] = React.useState(/** @type {import("./types.js").Memory[] | null} */ (null));
  const [limits, setLimits] = React.useState(/** @type {import("./types.js").MemoryLimits | null} */ (null));
  const [reads, setReads] = React.useState(0);
  const [notice, setNotice] = React.useState(/** @type {MemoryNotice | null} */ (null));
  // What a key asked for turned out to be kept under: the entry that already held the same thing.
  const aliases = React.useRef(new Map());
  const usable = !!client && typeof client.memories === "function" && typeof client.writeMemory === "function";

  const refresh = React.useCallback(() => setReads((n) => n + 1), []);

  React.useEffect(() => {
    if (!usable) { setList(null); return undefined; }
    let live = true;
    client.memories().then((rows) => { if (live) setList((rows || []).filter((m) => !m.private)); }, () => {});
    return () => { live = false; };
  }, [client, usable, conversationId, reads]);

  React.useEffect(() => {
    if (!usable || typeof client.memoryLimits !== "function") return undefined;
    let live = true;
    client.memoryLimits().then((l) => { if (live) setLimits(l || null); }, () => {});
    return () => { live = false; };
  }, [client, usable]);

  // Read again when the page comes back into view, and now and then while it stands in view.
  React.useEffect(() => {
    if (!usable || typeof document === "undefined") return undefined;
    const seen = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", seen);
    const timer = setInterval(seen, REREAD_MS);
    return () => { document.removeEventListener("visibilitychange", seen); clearInterval(timer); };
  }, [usable, refresh]);

  React.useEffect(() => {
    if (!notice) return undefined;
    const t = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(t);
  }, [notice]);

  const keys = React.useMemo(() => new Set((list || []).map((m) => m.key)), [list]);
  const placed = (entry) => setList((prev) => [entry, ...(prev || []).filter((m) => m.key !== entry.key)]);

  const messagesRef = React.useRef(messages);
  messagesRef.current = messages;
  const max = (limits && limits.maxSummaryLength) || SUMMARY_FALLBACK;

  /** @type {import("./types.js").RememberHandle | undefined} */
  const remember = React.useMemo(() => {
    if (!usable || !conversationId) return undefined;
    const keyOf = (msg, part) => {
      const { key } = keptOf(conversationId, messagesRef.current, msg, part, max);
      return aliases.current.get(key) || key;
    };
    return {
      kept: (msg, attachment) => keys.has(keyOf(msg, attachment ? { attachment } : {})),
      onRemember: (msg, part = {}) => {
        const kept = keptOf(conversationId, messagesRef.current, msg, part, max);
        const held = aliases.current.get(kept.key) || kept.key;
        if (keys.has(held)) { onOpen(held); return; }
        Promise.resolve(client.writeMemory(kept.key, kept.write)).then(
          (entry) => {
            placed(entry);
            if (entry.key !== kept.key) {
              aliases.current.set(kept.key, entry.key);
              setNotice({
                kind: "held", label: "Already in your memory", text: entry.summary,
                actions: [{ label: "Open", onClick: () => { setNotice(null); onOpen(entry.key); } }],
              });
              return;
            }
            setNotice({
              kind: "kept", label: "Remembered", text: kept.what,
              actions: [
                { label: "Edit", onClick: () => { setNotice(null); onOpen(entry.key); } },
                {
                  label: "Undo",
                  onClick: () => {
                    setNotice(null);
                    Promise.resolve(client.deleteMemory(entry.key)).then(
                      () => setList((prev) => (prev || []).filter((m) => m.key !== entry.key)), () => refresh());
                  },
                },
              ],
            });
          },
          (e) => setNotice({
            kind: "failed", label: "Couldn’t remember that",
            text: (e && e.userMessage) || "The assistant didn’t keep it. Try again in a moment.", actions: [],
          }),
        );
      },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `placed` and the setters are stable in what they do
  }, [usable, client, conversationId, keys, max, onOpen, refresh]);

  const asks = React.useMemo(() => (list || []).filter((m) => m.proposedDay && !m.expired), [list]);

  const answer = React.useCallback((key, reply) => {
    if (!client || typeof client.answerMemoryProposal !== "function") return Promise.resolve(null);
    return Promise.resolve(client.answerMemoryProposal(key, reply)).then((entry) => { if (entry) placed(entry); return entry; });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `placed` only sets the list
  }, [client]);

  const clearNotice = React.useCallback(() => setNotice(null), []);

  return { list, asks, remember, notice, clearNotice, answer, refresh };
}

export { NOTICE_MS, hashOf, keptOf, lineOf, plainOf, recordOf, useChatMemory };
