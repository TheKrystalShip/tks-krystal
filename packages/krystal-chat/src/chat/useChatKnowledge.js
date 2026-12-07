// useChatKnowledge — the agent's knowledge as the chat holds it, beside the Memory page that shows it and the drawer that
// says drafts are waiting: the confirmed sections, the write-ups waiting to be confirmed, and whether the person manages
// the knowledge.
//
// Each of the two is unknown until its read answers. The confirmed list is known once `GET /knowledge` answers; a read
// that fails before then leaves it unknown and gives `error`, the sentence to show. Whether the person manages the
// knowledge is known once the drafts answer: with the write-ups for a person who manages it, with a 403 for everyone
// else. An assistant without the routes (a 404) holds no knowledge and nobody manages it. Any other failure leaves what
// was known standing, and a read that has left something unknown is asked again after `RETRY_MS`.
//
// What is held belongs to one client: with another, both start unknown.
//
// The state is read again when `refresh` is called, when the page comes back into view, and every two minutes while it
// stands in view, as the memory list is. A write, a delete, a confirm and a discard answer with what changed and the
// state follows without a read; a read that began before one of them answers with what it replaced, so it is dropped
// and asked again.

import React from "react";
import { knowledgeKeyFrom, knowledgeKeys, withDraft, withSection } from "./knowledge.js";

/** How often the knowledge is read again while the page is in view: a write-up arrives in the middle of a conversation. */
const REREAD_MS = 120000;

/** How long after a read failed, leaving the list or who manages it unknown, it is asked again. */
const RETRY_MS = 5000;

const sentence = (e, fallback) => (e && (e.userMessage || e.message)) || fallback;

const statusOf = (e) => (e ? e.status : undefined);

/**
 * @typedef {object} ChatKnowledge
 * @property {boolean} loaded whether the confirmed knowledge has been read
 * @property {string} error why the confirmed knowledge could not be read, while it is unknown; empty otherwise
 * @property {import("./types.js").KnowledgeSection[]} sections the confirmed sections, sorted by group, then heading
 * @property {number | undefined} maxWords the most words a section's text may hold
 * @property {import("./types.js").KnowledgeWriteUp[]} writeUps the write-ups waiting to be confirmed, newest first
 * @property {boolean | null} manages whether the person may write, edit and confirm the knowledge; null while unknown
 * @property {() => void} refresh
 * @property {(key: string, write: import("./types.js").KnowledgeWrite) => Promise<import("./types.js").KnowledgeSection>} write writes the section under a key it holds
 * @property {(write: import("./types.js").KnowledgeWrite) => Promise<import("./types.js").KnowledgeSection>} add writes a new section under a key made from its heading, the next free one when the assistant holds that key already
 * @property {(key: string) => Promise<void>} remove deletes a section; one the assistant no longer holds is deleted
 * @property {(id: string) => Promise<void>} confirm
 * @property {(id: string) => Promise<void>} discard
 */

/**
 * @typedef {object} Held
 * @property {import("./types.js").AssistantClient | null} client whose knowledge this is
 * @property {import("./types.js").KnowledgeSection[]} sections
 * @property {number | undefined} maxWords
 * @property {import("./types.js").KnowledgeWriteUp[]} writeUps
 * @property {boolean | null} manages
 * @property {boolean} loaded
 * @property {string} error
 */

/**
 * @param {import("./types.js").AssistantClient | null} client
 * @returns {Held}
 */
function unknown(client) {
  return { client, sections: [], maxWords: undefined, writeUps: [], manages: null, loaded: false, error: "" };
}

/**
 * @param {object} options
 * @param {import("./types.js").AssistantClient | null} options.client the assistant's client; one without the knowledge calls holds no knowledge
 * @returns {ChatKnowledge}
 */
function useChatKnowledge({ client }) {
  const [held, setHeld] = React.useState(() => unknown(client));
  if (held.client !== client) setHeld(unknown(client));
  const state = held.client === client ? held : unknown(client);
  const latest = React.useRef(state);
  latest.current = state;
  const [reads, setReads] = React.useState(0);
  const usable = !!client && typeof client.knowledge === "function";
  // How many writes, deletes, confirms and discards have begun or ended: a read that spans one is out of date.
  const changes = React.useRef(0);

  const refresh = React.useCallback(() => setReads((n) => n + 1), []);

  /** @type {(patch: (prev: Held) => Partial<Held> | null) => void} */
  const change = React.useCallback((patch) => setHeld((prev) => {
    const next = prev.client === client ? patch(prev) : null;
    return next ? { ...prev, ...next } : prev;
  }), [client]);

  React.useEffect(() => {
    if (!usable) return undefined;
    let live = true;
    let retry = null;
    const began = changes.current;
    const current = () => {
      if (!live) return false;
      if (changes.current === began) return true;
      refresh();
      return false;
    };
    const again = () => {
      if (!live || retry !== null) return;
      retry = setTimeout(() => {
        if (typeof document === "undefined" || document.visibilityState === "visible") refresh();
      }, RETRY_MS);
    };

    client.knowledge().then(
      (list) => {
        if (current()) change(() => ({ sections: list.sections || [], maxWords: list.maxWords, loaded: true, error: "" }));
      },
      (e) => {
        if (!live) return;
        if (statusOf(e) === 404) { change(() => ({ sections: [], loaded: true, error: "" })); return; }
        if (latest.current.loaded) return;
        change(() => ({ error: sentence(e, "Couldn't read the knowledge.") }));
        again();
      },
    );
    if (typeof client.knowledgeDrafts === "function") {
      client.knowledgeDrafts().then(
        (drafts) => { if (current()) change(() => ({ manages: true, writeUps: drafts.writeUps || [] })); },
        (e) => {
          if (!live) return;
          if (statusOf(e) === 403 || statusOf(e) === 404) change(() => ({ manages: false, writeUps: [] }));
          else if (latest.current.manages === null) again();
        },
      );
    } else {
      change((prev) => (prev.manages === false ? null : { manages: false, writeUps: [] }));
    }
    return () => { live = false; clearTimeout(retry); };
  }, [client, usable, reads, change, refresh]);

  React.useEffect(() => {
    if (!usable || typeof document === "undefined") return undefined;
    const seen = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", seen);
    const timer = setInterval(seen, REREAD_MS);
    return () => { document.removeEventListener("visibilitychange", seen); clearInterval(timer); };
  }, [usable, refresh]);

  /** @type {<T>(call: () => T | Promise<T>) => Promise<T>} */
  const changing = React.useCallback((call) => {
    changes.current += 1;
    return new Promise((resolve) => { resolve(call()); }).finally(() => { changes.current += 1; });
  }, []);

  /** @type {(section: import("./types.js").KnowledgeSection) => import("./types.js").KnowledgeSection} */
  const stored = React.useCallback((section) => {
    change((prev) => (section.draft
      ? { writeUps: withDraft(prev.writeUps, section) }
      : { sections: withSection(prev.sections, section) }));
    return section;
  }, [change]);

  const write = React.useCallback((key, body) => changing(() => client.writeKnowledge(key, body)).then((section) => {
    stored(section);
    // A write-up has one source: a draft's new source is every draft's of it, which the answer does not carry.
    if (section.draft && body.source) refresh();
    return section;
  }), [client, changing, stored, refresh]);

  const add = React.useCallback((body) => changing(async () => {
    const taken = new Set(knowledgeKeys(latest.current.sections, latest.current.writeUps));
    const key = knowledgeKeyFrom(body.heading, taken);
    try {
      return await client.writeKnowledge(key, { ...body, create: true });
    } catch (e) {
      if (statusOf(e) !== 409) throw e;
      // The assistant holds the key under a section or a draft this page has not read: both lists are read again and the
      // next free key is taken.
      taken.add(key);
      const [list, drafts] = await Promise.allSettled([client.knowledge(), client.knowledgeDrafts()]);
      if (list.status === "fulfilled") {
        const { sections = [], maxWords } = list.value;
        change(() => ({ sections, maxWords, loaded: true, error: "" }));
        sections.forEach((s) => taken.add(s.key));
      }
      if (drafts.status === "fulfilled") {
        const writeUps = drafts.value.writeUps || [];
        change(() => ({ manages: true, writeUps }));
        knowledgeKeys([], writeUps).forEach((k) => taken.add(k));
      }
      return client.writeKnowledge(knowledgeKeyFrom(body.heading, taken), { ...body, create: true });
    }
  }).then(stored), [client, changing, change, stored]);

  const remove = React.useCallback((key) => {
    const gone = () => change((prev) => ({ sections: prev.sections.filter((s) => s.key !== key) }));
    return changing(() => client.deleteKnowledge(key)).then(gone, (e) => {
      if (statusOf(e) !== 404) throw e;
      gone();
      refresh();
    });
  }, [client, changing, change, refresh]);

  const confirm = React.useCallback((id) => changing(() => client.confirmWriteUp(id)).then(
    (list) => change((prev) => ({
      sections: list.sections || [], maxWords: list.maxWords, loaded: true, error: "",
      writeUps: prev.writeUps.filter((w) => w.id !== id),
    })),
    (e) => {
      if (statusOf(e) === 404) refresh();
      throw e;
    },
  ), [client, changing, change, refresh]);

  const discard = React.useCallback((id) => {
    const gone = () => change((prev) => ({ writeUps: prev.writeUps.filter((w) => w.id !== id) }));
    return changing(() => client.discardWriteUp(id)).then(gone, (e) => {
      if (statusOf(e) !== 404) throw e;
      gone();
      refresh();
    });
  }, [client, changing, change, refresh]);

  return {
    loaded: state.loaded, error: state.error, sections: state.sections, maxWords: state.maxWords,
    writeUps: state.writeUps, manages: state.manages, refresh, write, add, remove, confirm, discard,
  };
}

export { REREAD_MS, RETRY_MS, useChatKnowledge };
