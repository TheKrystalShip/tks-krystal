// useChatKnowledge — the write-ups the assistant wrote and no one has confirmed yet, as the chat holds them for the drawer
// that says drafts are waiting: the site's agent's write-ups, and whether the person manages the knowledge.
//
// Whether the person manages the knowledge is known once the drafts answer: with the write-ups for an operator, with a
// 403 for everyone else. An assistant without the routes (a 404) holds none and nobody manages it. Any other failure
// leaves what was known standing, and a read that has left it unknown is asked again after `RETRY_MS`.
//
// What is held belongs to one client: with another, it starts unknown. The drafts are read again when `refresh` is
// called, when the page comes back into view, and every two minutes while it stands in view.

import React from "react";

/** How often the drafts are read again while the page is in view: a write-up arrives in the middle of a conversation. */
const REREAD_MS = 120000;

/** How long after a read failed, leaving who manages the knowledge unknown, it is asked again. */
const RETRY_MS = 5000;

const statusOf = (e) => (e ? e.status : undefined);

/**
 * @typedef {object} ChatKnowledge
 * @property {import("./types.js").KnowledgeWriteUp[]} writeUps the write-ups waiting to be confirmed, newest first
 * @property {boolean | null} manages whether the person manages the knowledge; null while unknown
 * @property {() => void} refresh reads the drafts again
 */

/**
 * @typedef {object} Held
 * @property {import("./types.js").AssistantClient | null} client whose drafts these are
 * @property {import("./types.js").KnowledgeWriteUp[]} writeUps
 * @property {boolean | null} manages
 */

/**
 * @param {import("./types.js").AssistantClient | null} client
 * @returns {Held}
 */
function unknown(client) {
  return { client, writeUps: [], manages: null };
}

/**
 * @param {object} options
 * @param {import("./types.js").AssistantClient | null} options.client the assistant's client; one without the knowledge calls holds no drafts
 * @returns {ChatKnowledge}
 */
function useChatKnowledge({ client }) {
  const [held, setHeld] = React.useState(() => unknown(client));
  if (held.client !== client) setHeld(unknown(client));
  const state = held.client === client ? held : unknown(client);
  const latest = React.useRef(state);
  latest.current = state;
  const [reads, setReads] = React.useState(0);
  const usable = !!client && typeof client.knowledgeDrafts === "function";

  const refresh = React.useCallback(() => setReads((n) => n + 1), []);

  React.useEffect(() => {
    if (!usable) {
      setHeld((prev) => (prev.client === client && prev.manages === false ? prev : { client, writeUps: [], manages: false }));
      return undefined;
    }
    let live = true;
    let retry = null;
    const change = (patch) => setHeld((prev) => (prev.client === client ? { ...prev, ...patch } : prev));
    client.knowledgeDrafts().then(
      (drafts) => { if (live) change({ manages: true, writeUps: drafts.writeUps || [] }); },
      (e) => {
        if (!live) return;
        if (statusOf(e) === 403 || statusOf(e) === 404) { change({ manages: false, writeUps: [] }); return; }
        if (latest.current.manages === null) {
          retry = setTimeout(() => {
            if (typeof document === "undefined" || document.visibilityState === "visible") refresh();
          }, RETRY_MS);
        }
      },
    );
    return () => { live = false; clearTimeout(retry); };
  }, [client, usable, reads, refresh]);

  React.useEffect(() => {
    if (!usable || typeof document === "undefined") return undefined;
    const seen = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", seen);
    const timer = setInterval(seen, REREAD_MS);
    return () => { document.removeEventListener("visibilitychange", seen); clearInterval(timer); };
  }, [usable, refresh]);

  return { writeUps: state.writeUps, manages: state.manages, refresh };
}

export { REREAD_MS, RETRY_MS, useChatKnowledge };
