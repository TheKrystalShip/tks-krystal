// useChatKnowledge — the agent's knowledge as the chat holds it, beside the Memory page that shows it and the drawer that
// says drafts are waiting: the confirmed sections, the write-ups waiting to be confirmed, and whether the person manages
// the knowledge. The drafts are asked of the assistant, which refuses everyone who may not read them with a 403; that
// refusal is how the chat learns the person does not manage it. Anything else that fails (the assistant out of reach)
// leaves what was known standing.
//
// The state is read again when `refresh` is called, when the page comes back into view, and every two minutes while it
// stands in view, as the memory list is. A write, a delete, a confirm and a discard answer with what changed and the
// state follows without a read.

import React from "react";
import { withDraft, withSection } from "./knowledge.js";

/** How often the knowledge is read again while the page is in view: a write-up arrives in the middle of a conversation. */
const REREAD_MS = 120000;

/**
 * @typedef {object} ChatKnowledge
 * @property {boolean} loaded whether the confirmed knowledge has been read
 * @property {import("./types.js").KnowledgeSection[]} sections the confirmed sections, sorted by group, then heading
 * @property {number | undefined} maxWords the most words a section's text may hold
 * @property {import("./types.js").KnowledgeWriteUp[]} writeUps the write-ups waiting to be confirmed, newest first
 * @property {boolean} manages whether the person may write, edit and confirm the knowledge
 * @property {() => void} refresh
 * @property {(key: string, write: import("./types.js").KnowledgeWrite) => Promise<import("./types.js").KnowledgeSection>} write
 * @property {(key: string) => Promise<void>} remove
 * @property {(id: string) => Promise<void>} confirm
 * @property {(id: string) => Promise<void>} discard
 */

/**
 * @param {object} options
 * @param {import("./types.js").AssistantClient | null} options.client the assistant's client; one without the knowledge calls holds no knowledge
 * @returns {ChatKnowledge}
 */
function useChatKnowledge({ client }) {
  const [sections, setSections] = React.useState(/** @type {import("./types.js").KnowledgeSection[]} */ ([]));
  const [maxWords, setMaxWords] = React.useState(/** @type {number | undefined} */ (undefined));
  const [writeUps, setWriteUps] = React.useState(/** @type {import("./types.js").KnowledgeWriteUp[]} */ ([]));
  const [manages, setManages] = React.useState(false);
  const [loaded, setLoaded] = React.useState(false);
  const [reads, setReads] = React.useState(0);
  const usable = !!client && typeof client.knowledge === "function";

  const refresh = React.useCallback(() => setReads((n) => n + 1), []);

  React.useEffect(() => {
    if (!usable) { setSections([]); setWriteUps([]); setManages(false); setLoaded(false); return undefined; }
    let live = true;
    client.knowledge().then(
      (list) => { if (live) { setSections(list.sections || []); setMaxWords(list.maxWords); setLoaded(true); } },
      () => { if (live) setLoaded(true); },
    );
    if (typeof client.knowledgeDrafts === "function") {
      client.knowledgeDrafts().then(
        (drafts) => { if (live) { setManages(true); setWriteUps(drafts.writeUps || []); } },
        (e) => { if (live && e && e.status === 403) { setManages(false); setWriteUps([]); } },
      );
    }
    return () => { live = false; };
  }, [client, usable, reads]);

  React.useEffect(() => {
    if (!usable || typeof document === "undefined") return undefined;
    const seen = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", seen);
    const timer = setInterval(seen, REREAD_MS);
    return () => { document.removeEventListener("visibilitychange", seen); clearInterval(timer); };
  }, [usable, refresh]);

  const write = React.useCallback((key, body) => Promise.resolve(client.writeKnowledge(key, body)).then((section) => {
    if (section.draft) setWriteUps((prev) => withDraft(prev, section));
    else setSections((prev) => withSection(prev, section));
    return section;
  }), [client]);

  const remove = React.useCallback((key) => Promise.resolve(client.deleteKnowledge(key)).then(() => {
    setSections((prev) => prev.filter((s) => s.key !== key));
  }), [client]);

  const confirm = React.useCallback((id) => Promise.resolve(client.confirmWriteUp(id)).then((list) => {
    setSections(list.sections || []);
    setMaxWords(list.maxWords);
    setWriteUps((prev) => prev.filter((w) => w.id !== id));
  }), [client]);

  const discard = React.useCallback((id) => Promise.resolve(client.discardWriteUp(id)).then(() => {
    setWriteUps((prev) => prev.filter((w) => w.id !== id));
  }), [client]);

  return { loaded, sections, maxWords, writeUps, manages, refresh, write, remove, confirm, discard };
}

export { REREAD_MS, useChatKnowledge };
