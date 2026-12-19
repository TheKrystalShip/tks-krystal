// What the chat says of the agent's knowledge: how the pages word a source, a folder and a document, how a path is cut
// into its parent and its name, where Back leads from each page, and what the write-up review and the drawer count.
// Pure functions, no React.

import { momentDay } from "./memories.js";
import { sizeLabel } from "./attachments.js";

/** The id of the agent's own folder among its sources. */
const FOLDER = "folder";

/**
 * @param {number} n
 * @param {string} one
 * @param {string} [many]
 */
const plural = (n, one, many = one + "s") => n + " " + (n === 1 ? one : many);

/**
 * An address as the page shows it: no scheme, no trailing slash.
 * @param {string | null | undefined} address
 */
function addressWords(address) {
  return String(address || "").trim().replace(/^[a-z][a-z0-9+.-]*:\/\//i, "").replace(/\/+$/, "");
}

/**
 * Where a write-up is from, in the words of a details list: its address, or that it has none.
 * @param {import("./types.js").KnowledgeWriteUpSource | undefined} source
 */
function sourceWhere(source) {
  return source && source.address ? addressWords(source.address) : "No address";
}

/**
 * A write-up's second line: who wrote it, from where, and when.
 * @param {import("./types.js").KnowledgeWriteUp} w
 */
function writeUpWho(w) {
  const host = w.source && w.source.address ? addressWords(w.source.address).split("/")[0] : "";
  const day = momentDay(w.writtenAt);
  return "By the assistant" + (host ? " · " + host : "") + (day ? " · " + day : "");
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

const draftsWords = (n) => plural(n, "draft");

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
 * The folder a path sits in: "a/b/c.md" is in "a/b", and "c.md" in "".
 * @param {string} path
 */
function parentPath(path) {
  const i = String(path).lastIndexOf("/");
  return i < 0 ? "" : path.slice(0, i);
}

/**
 * The last segment of a path.
 * @param {string} path
 */
function pathName(path) {
  const i = String(path).lastIndexOf("/");
  return i < 0 ? path : path.slice(i + 1);
}

/**
 * A path under a folder: "a" and "b.md" make "a/b.md", and the root "" makes "b.md".
 * @param {string} folder
 * @param {string} name
 */
const pathIn = (folder, name) => (folder ? folder + "/" + name : name);

/**
 * What a source is called: the agent's folder by the agent's name, an added directory by its path.
 * @param {import("./types.js").KnowledgeSource} source
 * @param {string} [agentTitle]
 */
const sourceName = (source, agentTitle) => (source.kind === "folder"
  ? (agentTitle ? agentTitle + "'s folder" : "The agent's folder") : source.root || source.id);

/**
 * Whether a typed source name breaks the harness's rule: 1 to 48 of `a-z`, `0-9`, `.`, `-` and `_`, starting with a
 * letter or digit, and neither `folder` nor a name starting `dir-`. An empty name is none given, which is allowed.
 * @param {string} name
 * @returns {boolean}
 */
const sourceNameBreaks = (name) => name !== "" && (!/^[a-z0-9][a-z0-9._-]{0,47}$/.test(name) || name === FOLDER || name.startsWith("dir-"));

/**
 * What a source holds: its folders and documents.
 * @param {import("./types.js").KnowledgeSource} source
 */
function sourceHolds(source) {
  return source.kind === "folder"
    ? plural(source.folders, "folder") + " · " + plural(source.documents, "document")
    : plural(source.documents, "document");
}

/**
 * A file's kind as the rows name it.
 * @type {Record<string, string>}
 */
const FILE_KINDS = { text: "Text", document: "Document", picture: "Picture", video: "Video", other: "File" };

/** @param {string} name */
const extensionOf = (name) => {
  const m = /\.([a-z0-9]+)$/i.exec(name);
  return m ? m[1].toUpperCase() : "";
};

/**
 * A document row's second line: a picture by its description; a file read by its passages, its labels and the day it
 * was read; one that could not be read by its kind, size and day.
 * @param {import("./types.js").KnowledgeDocumentRow} row
 */
function rowLine(row) {
  if (row.state === "failed") {
    return [extensionOf(row.name) || FILE_KINDS[row.fileKind], row.size != null ? sizeLabel(row.size) : "", momentDay(row.day || row.readAt)]
      .filter(Boolean).join(" · ");
  }
  if (row.fileKind === "picture" && row.description) return row.description;
  const parts = [];
  if (row.fileKind === "text" || row.fileKind === "document") {
    parts.push(row.pages ? plural(row.pages, "page") + ", " + plural(row.passages, "passage") : plural(row.passages, "passage"));
  } else if (row.state === "waiting") {
    parts.push("Waiting to be read");
  } else if (row.fileKind !== "picture") {
    parts.push(FILE_KINDS[row.fileKind] || "File");
  }
  if (row.subject) parts.push(row.subject);
  if (row.kind) parts.push(row.kind);
  if (row.editedBy) parts.push("edited by " + row.editedBy + (row.editedAt ? ", " + momentDay(row.editedAt) : ""));
  else if (row.readAt) parts.push("read " + momentDay(row.readAt));
  return parts.join(" · ");
}

/**
 * A folder row's second line: how many documents, and the labels it sets.
 * @param {import("./types.js").KnowledgeFolder} f
 */
function folderLine(f) {
  return [plural(f.documents, "document"), f.subject, f.kind].filter(Boolean).join(" · ");
}

/**
 * A removed file's second line: who took it out, and when.
 * @param {import("./types.js").KnowledgeRemoved} r
 */
function removedLine(r) {
  const day = momentDay(r.removedAt);
  return "Removed" + (r.removedBy ? " by " + r.removedBy : "") + (day ? ", " + day : "");
}

/**
 * Where a label of a document comes from, as the details say it after the value.
 * @param {"source" | "folder" | "document" | undefined} from
 */
const labelFrom = (from) => (from === "document" ? "its own" : from === "folder" ? "from the folder" : from === "source" ? "from the source" : "");

/**
 * The view one step up from where the person stands, or null when Back leaves the knowledge.
 * @param {import("./types.js").KnowledgeView} view
 * @returns {import("./types.js").KnowledgeView | null}
 */
function knowledgeBack(view) {
  const { agent, know } = view;
  switch (know.page) {
    case "sources": return agent ? { agent: null, know: { page: "agents" } } : null;
    case "agents": return { agent: null, know: { page: "sources" } };
    case "source": return { agent, know: know.path ? { page: "source", source: know.source, path: parentPath(know.path) } : { page: "sources" } };
    case "document": return { agent, know: { page: "source", source: know.source, path: parentPath(know.path) } };
    case "edit": return { agent, know: { page: "document", source: know.source, path: know.path } };
    case "writeUp": return { agent, know: { page: "source", source: FOLDER, path: "" } };
    case "draft": return { agent, know: { page: "writeUp", id: know.id } };
    default: return null;
  }
}

export {
  FOLDER, addressWords, draftCount, draftsWords, folderLine, keptDrafts, knowledgeBack, labelFrom, parentPath, pathIn,
  pathName, plural, removedLine, rowLine, sourceHolds, sourceName, sourceNameBreaks, sourceWhere, withDraft, writeUpWho,
};
