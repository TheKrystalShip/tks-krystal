// What the chat says of the person's memory: where an entry came from, what the Memory page groups, tags and filters, and
// what a memory review did (wire contract §5). A memory line the assistant saved names the message of the person or the
// result of a call that showed it, and a review of a conversation leaves one entry that counts the lines it remembered
// and forgot. Pure functions, no React.

import { parseDate } from "@thekrystalship/krystal/lib/datetime";
import { momentWords } from "./schedules.js";

/**
 * Where a line came from, in words: "From your message at 8:04 PM", "From the result of List servers at 8:12 PM". Null
 * when the line records no source (one written by hand, or saved before lines named one).
 * @param {import("./types.js").MemorySource | null | undefined} from
 * @param {number} [now]
 * @returns {string | null}
 */
function memorySourceWords(from, now = Date.now()) {
  if (!from || (from.kind !== "message" && from.kind !== "result" && from.kind !== "answer")) return null;
  const at = from.at ? " at " + momentWords(from.at, undefined, now) : "";
  if (from.kind === "answer") return "From part of the assistant's answer" + at;
  return from.kind === "message" ? "From your message" + at : (from.title ? "From the result of " + from.title : "From a result") + at;
}

/**
 * What one review did, as its event line says it: "Remembered 3 things and forgot 1 from this conversation".
 * @param {{ remembered?: unknown[], forgotten?: unknown[] }} review
 * @returns {string}
 */
function reviewWords(review) {
  const kept = (review.remembered || []).length;
  const gone = (review.forgotten || []).length;
  const things = (n) => n + (n === 1 ? " thing" : " things");
  if (kept && gone) return "Remembered " + things(kept) + " and forgot " + gone + " from this conversation";
  if (kept) return "Remembered " + things(kept) + " from this conversation";
  return "Forgot " + things(gone) + " from this conversation";
}

/**
 * Whether the person wrote or kept an entry, as opposed to the assistant saving it. `you` is what an assistant that
 * predates the wire contract's `person` says.
 * @param {import("./types.js").Memory} m
 */
function memoryByPerson(m) {
  return m.source === "person" || m.source === "you";
}

/**
 * A day key as the page words it: "Mon 14 Dec", or "14 Dec" without the weekday. The key is read as a local day.
 * Empty for anything that is not a day.
 * @param {string | null | undefined} key `yyyy-MM-dd`
 * @param {boolean} [weekday]
 */
function dayWords(key, weekday = true) {
  const d = parseDate(key);
  if (!d) return "";
  return new Intl.DateTimeFormat(undefined, { ...(weekday ? { weekday: "short" } : {}), day: "numeric", month: "short" }).format(d);
}

/**
 * A moment (an ISO string, or a stamp with a space) as a day: "5 Dec", or "Sat 5 Dec" with the weekday. Empty when it
 * is none.
 * @param {string | null | undefined} at
 * @param {boolean} [weekday]
 */
function momentDay(at, weekday = false) {
  const d = at ? new Date(String(at).replace(" ", "T")) : null;
  if (!d || isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat(undefined, { ...(weekday ? { weekday: "short" } : {}), day: "numeric", month: "short" }).format(d);
}

/** @param {string | null | undefined} at */
function momentClock(at) {
  const d = at ? new Date(String(at).replace(" ", "T")) : null;
  if (!d || isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
}

/** @param {import("./types.js").Memory} m */
const filesOf = (m) => m.files || [];

/** What a kept file is called: pictures when every file is one, files otherwise. */
const picturesOnly = (/** @type {import("./types.js").Memory} */ m) => filesOf(m).length > 0 && filesOf(m).every((f) => f.kind === "image");

/** @param {import("./types.js").Memory} m */
const keptWhen = (m) => (m.from && m.from.at) || m.writtenAt;

/**
 * Who put an entry there, in the words the row's second line says: "You wrote this", "Picture you shared, 5 Dec",
 * "Saved by the assistant from the result of Watchlist, 2 Dec".
 * @param {import("./types.js").Memory} m
 * @returns {string}
 */
function memoryWho(m) {
  const day = momentDay(keptWhen(m));
  const at = day ? ", " + day : "";
  const files = filesOf(m);
  const from = m.from;
  if (memoryByPerson(m)) {
    if (files.length) {
      const many = files.length > 1;
      return (picturesOnly(m) ? (many ? "Pictures" : "Picture") : many ? "Files" : "File") + " you shared" + at;
    }
    if (from && from.kind === "answer") return "Part of the assistant's answer you kept" + at;
    if (from && from.kind === "message") return "Your message you kept" + at;
    return "You wrote this" + at;
  }
  const what = from && from.kind === "result" ? "the result of " + (from.title || "a call") : "your message";
  return "Saved by the assistant from " + what + at;
}

/**
 * Which group of the Memory page an entry stands in: `now` (read every turn until its last day), `notes` (read every
 * turn) or `shared` (read when a message needs it).
 * @param {import("./types.js").Memory} m
 * @returns {"now" | "notes" | "shared"}
 */
function memoryGroup(m) {
  if (m.always === false) return "shared";
  return m.until ? "now" : "notes";
}

/**
 * Entries sorted into the page's groups, each keeping the order it was given in with the ended ones after the rest.
 * Private entries are the phone's and are left out.
 * @param {import("./types.js").Memory[]} list
 * @returns {{ now: import("./types.js").Memory[], notes: import("./types.js").Memory[], shared: import("./types.js").Memory[] }}
 */
function groupMemories(list) {
  const groups = { now: [], notes: [], shared: [] };
  for (const m of list) if (!m.private) groups[memoryGroup(m)].push(m);
  for (const k of Object.keys(groups)) groups[k] = [...groups[k].filter((m) => !m.expired), ...groups[k].filter((m) => m.expired)];
  return groups;
}

/**
 * The page's filters: `all`, `shared` (the person's own), `saved` (the assistant's) and `waiting` (a day proposed).
 * @param {import("./types.js").Memory} m
 * @param {"all" | "shared" | "saved" | "waiting"} filter
 */
function memoryInFilter(m, filter) {
  if (filter === "shared") return memoryByPerson(m);
  if (filter === "saved") return !memoryByPerson(m);
  if (filter === "waiting") return !!m.proposedDay;
  return true;
}

/**
 * Whether an entry's summary or body holds the words typed, ignoring case; every word must be found.
 * @param {{ summary?: string, body?: string }} m
 * @param {string} query
 */
function memoryMatches(m, query) {
  const words = String(query || "").toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = ((m.summary || "") + "\n" + (m.body || "")).toLowerCase();
  return words.every((w) => text.includes(w));
}

/**
 * What changes things about an entry, as the tags on its row: a last day, a question waiting on the person, pictures
 * waiting to be read, a reading in progress, and the day it ended. Ordinary entries have none.
 * @param {import("./types.js").Memory} m
 * @param {boolean} [reading] whether a read of it is in flight
 * @returns {{ id: string, tone: "accent" | "warn" | "muted", text: string, dot?: boolean, busy?: boolean }[]}
 */
function memoryTags(m, reading = false) {
  /** @type {{ id: string, tone: "accent" | "warn" | "muted", text: string, dot?: boolean, busy?: boolean }[]} */
  const tags = [];
  if (m.expired) tags.push({ id: "ended", tone: "muted", text: "Ended " + dayWords(m.until) });
  else if (m.until) tags.push({ id: "until", tone: "accent", text: "Until " + dayWords(m.until) });
  if (m.proposedDay) tags.push({ id: "proposed", tone: "warn", dot: true, text: "Keep until " + dayWords(m.proposedDay) + "?" });
  if (reading) tags.push({ id: "reading", tone: "muted", busy: true, text: "Reading" });
  else if (m.read === false) tags.push({ id: "unread", tone: "muted", text: "Waiting to be read" });
  return tags;
}

/**
 * The short name the chat's header shows for an open entry: the summary up to its first ":", ",", "." or " - ", cut at
 * about 32 characters. "Note" names a line the assistant saved and "New memory" an entry not yet written.
 * @param {import("./types.js").Memory | null | undefined} m
 */
function memoryTitle(m) {
  if (!m) return "New memory";
  if (!memoryByPerson(m)) return "Note";
  const summary = String(m.summary || "").trim();
  const cut = summary.search(/[:,.]|\s-\s/);
  const head = (cut > 0 ? summary.slice(0, cut) : summary).trim();
  if (!head) return "Note";
  if (head.length <= 32) return head;
  const room = head.slice(0, 32);
  const space = room.lastIndexOf(" ");
  return (space > 12 ? room.slice(0, space) : room).trim() + "…";
}

const KEY_LENGTH = 40;

/**
 * A key for a new entry, made from its summary: lowercase letters, digits and single hyphens, at most 40 characters,
 * and `-2`, `-3` and on when `taken` already holds it.
 * @param {string} summary
 * @param {Iterable<string>} [taken] the keys the list holds
 */
function memoryKeyFrom(summary, taken = []) {
  const used = new Set(taken);
  const base = String(summary || "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+/, "")
    .slice(0, KEY_LENGTH).replace(/-+$/, "") || "memory";
  if (!used.has(base)) return base;
  for (let n = 2; ; n++) {
    const suffix = "-" + n;
    const key = base.slice(0, KEY_LENGTH - suffix.length).replace(/-+$/, "") + suffix;
    if (!used.has(key)) return key;
  }
}

/**
 * What a profile fact holds, as the "About you" rows word it: a field of one value is the value, a list is its entries
 * by name ("Marta (sister), Joan"). Empty when it holds nothing.
 * @param {import("./types.js").PersonFact | null | undefined} fact
 */
function factWords(fact) {
  if (!fact) return "";
  if (fact.entries && fact.entries.length) {
    return fact.entries.map((e) => {
      const kind = e.relation || e.kind;
      return e.name + (kind ? " (" + kind + ")" : "") + (e.address ? ", " + e.address : "");
    }).join("; ");
  }
  return String(fact.value || "").trim();
}

/**
 * What the profile holds that the page shows: one row per field the person can edit that holds something, in the
 * profile's order.
 * @param {import("./types.js").PersonProfile | null | undefined} profile
 * @returns {{ key: string, label: string, text: string }[]}
 */
function profileRows(profile) {
  if (!profile) return [];
  const facts = new Map((profile.facts || []).map((f) => [f.key, f]));
  const rows = [];
  for (const f of profile.fields || []) {
    if (f.deviceOnly) continue;
    const text = factWords(facts.get(f.key));
    if (text) rows.push({ key: f.key, label: f.label, text });
  }
  return rows;
}

/**
 * Where an entry came from, as the editor's provenance line says it: the words before the conversation's link and after
 * it. `linked` is whether a conversation stands between them; without one the line is `before` alone.
 * @param {import("./types.js").Memory} m
 * @returns {{ before: string, after: string, linked: boolean }}
 */
function memoryOrigin(m) {
  const linked = !!m.conversation;
  const files = filesOf(m);
  const from = m.from;
  const at = keptWhen(m);
  const day = momentDay(at, true);
  const clock = momentClock(at);
  const when = day ? ", " + day + (clock && files.length ? " at " + clock : "") : "";
  if (memoryByPerson(m)) {
    if (files.length) {
      const what = files.length > 1 ? (picturesOnly(m) ? "these pictures" : "these files") : picturesOnly(m) ? "this picture" : "this file";
      return linked
        ? { before: "You shared " + what + " in ", after: when + ", with Remember.", linked }
        : { before: "You shared " + what + when + ".", after: "", linked };
    }
    if (from && from.kind === "answer") return linked
      ? { before: "You kept part of the assistant's answer in ", after: when + ".", linked }
      : { before: "You kept part of the assistant's answer" + when + ".", after: "", linked };
    if (from && from.kind === "message") return linked
      ? { before: "You kept your message in ", after: when + ".", linked }
      : { before: "You kept your message" + when + ".", after: "", linked };
    return { before: "You wrote this.", after: "", linked: false };
  }
  const what = from && from.kind === "result" ? "the result of " + (from.title || "a call") : "your message";
  return linked
    ? { before: "Saved by the assistant from " + what + " in ", after: when, linked }
    : { before: "Saved by the assistant from " + what + when, after: "", linked };
}

export {
  dayWords, factWords, groupMemories, memoryByPerson, memoryGroup, memoryInFilter, memoryKeyFrom, memoryMatches,
  memoryOrigin, momentDay, memorySourceWords, memoryTags, memoryTitle, memoryWho, profileRows, reviewWords,
};
