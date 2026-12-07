// What the chat says of the agent's knowledge: how the Knowledge tab groups and words its sections and write-ups, how a
// section's key is made, and how a list holds a section just written. Pure functions, no React.

import { momentDay } from "./memories.js";

const KEY_LENGTH = 40;

/**
 * A key for a new section, made from its heading: `kn-`, then lowercase letters, digits and single hyphens, with `-2`,
 * `-3` and on when `taken` already holds it.
 * @param {string} heading
 * @param {Iterable<string>} [taken] the keys the list and the drafts hold
 */
function knowledgeKeyFrom(heading, taken = []) {
  const used = new Set(taken);
  const slug = String(heading || "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+/, "")
    .slice(0, KEY_LENGTH).replace(/-+$/, "") || "section";
  const base = "kn-" + slug;
  if (!used.has(base)) return base;
  for (let n = 2; ; n++) {
    const key = base + "-" + n;
    if (!used.has(key)) return key;
  }
}

/** @param {string | null | undefined} text */
function wordCount(text) {
  return String(text || "").split(/\s+/).filter(Boolean).length;
}

/**
 * Whether a section's heading, subject, group or text holds the words typed, ignoring case; every word must be found.
 * @param {import("./types.js").KnowledgeSection} s
 * @param {string} query
 */
function knowledgeMatches(s, query) {
  const words = String(query || "").toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = [s.heading, s.subject, s.group, s.text].join("\n").toLowerCase();
  return words.every((w) => text.includes(w));
}

/**
 * Sections gathered into their groups, in the order the groups first appear.
 * @param {import("./types.js").KnowledgeSection[]} sections
 * @returns {{ group: string, sections: import("./types.js").KnowledgeSection[], source: import("./types.js").KnowledgeSource | undefined }[]}
 */
function groupKnowledge(sections) {
  /** @type {Map<string, { group: string, sections: import("./types.js").KnowledgeSection[], source: import("./types.js").KnowledgeSource | undefined }>} */
  const groups = new Map();
  for (const s of sections) {
    const g = groups.get(s.group) || { group: s.group, sections: [], source: undefined };
    g.sections.push(s);
    if (!g.source && s.source) g.source = s.source;
    groups.set(s.group, g);
  }
  return [...groups.values()];
}

/**
 * What a group's heading says after its title: how many sections, where their text came from when the title does not
 * say it (the source's own title, or its address), and its licence.
 * @param {number} count
 * @param {import("./types.js").KnowledgeSource | undefined} source
 * @param {string} [group] the group's title, which a source of the same title does not repeat
 */
function groupNote(count, source, group) {
  const parts = ["· " + count + (count === 1 ? " section" : " sections")];
  if (source && source.title && source.title !== group) parts.push(source.title);
  else if (source && source.address) parts.push("from " + addressWords(source.address));
  if (source && source.licence) parts.push(source.licence);
  return parts.join(" · ");
}

/**
 * When a section's text last became what the assistant reads: "Confirmed 7 Dec" for a write-up's section as the assistant
 * wrote it, "Edited by hand, 9 Dec" for one a person changed, "Written by hand, 9 Dec" for one a person wrote.
 * @param {import("./types.js").KnowledgeSection} s
 */
function sectionWhen(s) {
  const day = momentDay(s.confirmedAt || s.writtenAt);
  if (s.writtenBy === "person") return (s.writeUp ? "Edited by hand" : "Written by hand") + (day ? ", " + day : "");
  return "Confirmed" + (day ? " " + day : "");
}

/**
 * An address as the page shows it: no scheme, no trailing slash.
 * @param {string | null | undefined} address
 */
function addressWords(address) {
  return String(address || "").trim().replace(/^[a-z][a-z0-9+.-]*:\/\//i, "").replace(/\/+$/, "");
}

/**
 * Where a source is from, in the words of a details list: its address, or that it has none.
 * @param {import("./types.js").KnowledgeSource | undefined} source
 */
function sourceWhere(source) {
  return source && source.address ? addressWords(source.address) : "No address";
}

/**
 * A write-up's second line: who wrote it, from where, in which conversation, and when.
 * @param {import("./types.js").KnowledgeWriteUp} w
 * @param {string} [conversationTitle] the title of the conversation it was written in
 */
function writeUpWho(w, conversationTitle) {
  const host = w.source && w.source.address ? addressWords(w.source.address).split("/")[0] : "";
  const day = momentDay(w.writtenAt);
  return "Written by the assistant" + (host ? " from " + host : "")
    + (conversationTitle ? ", in \"" + conversationTitle + "\"" : "") + (day ? ", " + day : "");
}

/**
 * The sections of a write-up that confirming keeps.
 * @param {import("./types.js").KnowledgeWriteUp} w
 */
const keptDrafts = (w) => w.sections.filter((s) => !s.out);

/**
 * How many drafts confirming the write-ups keeps: a draft taken out is not counted.
 * @param {import("./types.js").KnowledgeWriteUp[]} writeUps
 */
function draftCount(writeUps) {
  return writeUps.reduce((n, w) => n + keptDrafts(w).length, 0);
}

const draftsWords = (n) => n + (n === 1 ? " draft" : " drafts");

/**
 * The short name the chat's header shows for an open section: its heading, cut at about 32 characters.
 * @param {import("./types.js").KnowledgeSection | null | undefined} s
 */
function knowledgeTitle(s) {
  if (!s) return "New section";
  const heading = String(s.heading || "").trim();
  if (heading.length <= 32) return heading || "Section";
  const room = heading.slice(0, 32);
  const space = room.lastIndexOf(" ");
  return (space > 12 ? room.slice(0, space) : room).trim() + "…";
}

/**
 * A section put into a confirmed list, which stays sorted by group and then heading.
 * @param {import("./types.js").KnowledgeSection[]} sections
 * @param {import("./types.js").KnowledgeSection} section
 */
function withSection(sections, section) {
  return [...sections.filter((s) => s.key !== section.key), section]
    .sort((a, b) => a.group.localeCompare(b.group) || a.heading.localeCompare(b.heading));
}

/**
 * A draft written back into the write-up that holds it.
 * @param {import("./types.js").KnowledgeWriteUp[]} writeUps
 * @param {import("./types.js").KnowledgeSection} section
 */
function withDraft(writeUps, section) {
  return writeUps.map((w) => (w.id === section.writeUp
    ? { ...w, sections: w.sections.map((s) => (s.key === section.key ? section : s)) } : w));
}

/**
 * The keys the confirmed sections and the drafts hold.
 * @param {import("./types.js").KnowledgeSection[]} sections
 * @param {import("./types.js").KnowledgeWriteUp[]} writeUps
 */
function knowledgeKeys(sections, writeUps) {
  return [...sections.map((s) => s.key), ...writeUps.flatMap((w) => w.sections.map((s) => s.key))];
}

/**
 * The distinct values one field holds across the sections, in alphabetical order: the subjects, kinds or groups an
 * editor offers.
 * @param {import("./types.js").KnowledgeSection[]} sections
 * @param {"subject" | "kind" | "group"} field
 * @returns {string[]}
 */
function knowledgeValues(sections, field) {
  return [...new Set(sections.map((s) => s[field]).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

export {
  addressWords, draftCount, draftsWords, groupKnowledge, groupNote, keptDrafts, knowledgeKeyFrom, knowledgeKeys,
  knowledgeMatches, knowledgeTitle, knowledgeValues, sectionWhen, sourceWhere, withDraft, withSection, wordCount, writeUpWho,
};
