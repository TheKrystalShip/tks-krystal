// What wakes a conversation, in the words a person reads. A turn nobody started, and a message the inbox holds that no
// person sent, name what they came from (`TurnSource`): its kind and its title. The chat draws any kind by those two and
// has words of its own for a sub-agent's and for work the assistant follows (`work`): what a tool began and goes on by itself.
// Such a wake quotes each piece of work as its server tells it, whose first line says to a person how it stands; what is under
// it is written for the assistant. Sub-agents that went idle and commands that ended are the source's `reports`, one for each
// that started the turn. A monitor's wake may join several occurrences (`times`), which its quote parts with empty lines. This
// module reads the wire shape; it holds no state.

/**
 * Whether a source is a sub-agent's: the task its parent gave it, or the report it sent back.
 * @param {import("./types.js").TurnSource} source
 */
const fromSubagent = (source) => source.kind === "subagent" || source.kind === "subagent-report";

/**
 * The reports a source holds, oldest first: one for each sub-agent that went idle or each command that ended. A transcript
 * this browser keeps may hold a source that names its one report in fields of its own, read as a list of one. Empty for any
 * other kind.
 * @param {import("./types.js").TurnSource & { told?: string[] }} source
 * @returns {import("./types.js").SourceReport[]}
 */
function reportsOf(source) {
  if (source.kind !== "subagent-report" && source.kind !== "shell") return [];
  if (Array.isArray(source.reports) && source.reports.length) return source.reports;
  return [{ id: source.id || "", title: source.title || "", text: source.text, told: source.told }];
}

/**
 * What a source a turn or a held message came from is called: its kind and its title, "Monitor · {title}", with how many
 * times it happened where it was more than once; the title alone of work the assistant follows; how many reports there are
 * where there are several.
 * @param {import("./types.js").TurnSource} source
 */
function sourceWords(source) {
  const reports = reportsOf(source);
  if (reports.length > 1) return reports.length + (source.kind === "shell" ? " commands" : " reports");
  if (source.kind === "subagent-report") return "Report from " + reports[0].title;
  if (source.kind === "subagent") return "From the assistant";
  if (source.kind === "work") return source.title || "Work it follows";
  const kind = source.kind ? source.kind.charAt(0).toUpperCase() + source.kind.slice(1) : "";
  return [kind, source.title, source.times > 1 && source.times + " times"].filter(Boolean).join(" · ");
}

/**
 * The titles of what a source tells of: each report's, or the source's own.
 * @param {import("./types.js").TurnSource} source
 * @returns {string[]}
 */
function sourceTitles(source) {
  const reports = reportsOf(source);
  return (reports.length ? reports.map((r) => r.title) : [source.title]).filter(Boolean);
}

/**
 * The icon a source's message carries: an eye for a monitor, a fork for a sub-agent, a pulse for followed work, a bell for
 * any other kind.
 * @param {import("./types.js").TurnSource} source
 */
function sourceIcon(source) {
  return fromSubagent(source) ? "git-fork" : source.kind === "monitor" ? "eye" : source.kind === "work" ? "activity" : "bell-ring";
}

/**
 * What started an answer nobody started, by its source's kind: "a monitor", "work it follows". Null where the source is a sub-agent's, or
 * names no kind.
 * @param {import("./types.js").TurnSource | undefined} source
 * @returns {string | null}
 */
function starterWords(source) {
  if (!source || !source.kind || fromSubagent(source)) return null;
  if (source.kind === "work") return "work it follows";
  return (/^[aeiou]/i.test(source.kind) ? "an " : "a ") + source.kind;
}

// The text between a quote's tags as its writer wrote it: a closing tag inside it arrives broken.
const quotedText = (text) => text.replace(/<\\\/quoted/gi, "</quoted");

/**
 * How each piece of followed work in a wake's message stands, for a person: its title and the first line of what its server
 * told.
 * @param {string} text the wake's message
 * @returns {{ title: string, line: string }[]}
 */
function workWords(text) {
  return [...(text || "").matchAll(/<quoted\b(?:\s+source="([^"]*)")?[^>]*>\r?\n?([\s\S]*?)<\/quoted>/gi)]
    .map(([, title, told]) => ({ title: title || "", line: quotedText(told).trim().split(/\r?\n/)[0] }))
    .filter((w) => w.line);
}

/**
 * The occurrences a quote holds, where a wake joins several: an empty line parts them. Null for a wake about one, and
 * where the quote does not part into as many as the source says it holds, so none is counted wrongly.
 * @param {import("./types.js").TurnSource} source
 * @param {string} data the quote
 * @returns {string[] | null}
 */
function occurrencesOf(source, data) {
  if (!(source.times > 1)) return null;
  const parts = data.split(/\r?\n[ \t]*\r?\n/).filter((p) => p.trim());
  return parts.length === source.times - (source.unread || 0) ? parts : null;
}

/**
 * The words of a wake's message a person reads. A message about followed work is one line for each piece, under its title
 * where there are several. A message that quotes data is that data, with each occurrence it holds where there are several,
 * and one that says a monitor ended without firing is that and why: what stands around either is addressed to the
 * assistant. A command's end is its report's text. Any other message is its own text, except a monitor's, which is
 * addressed to the assistant whole.
 * @param {import("./types.js").TurnSource} source
 * @param {string} text the wake's message
 * @returns {{ data?: string, occurrences?: string[], text?: string, works?: { title: string, line: string }[] }}
 */
function wakeWords(source, text) {
  if (source.kind === "shell") {
    const said = reportsOf(source).map((r) => r.text).filter(Boolean).join("\n\n");
    return said ? { text: said } : {};
  }
  if (source.kind === "work") {
    const works = workWords(text);
    return works.length > 1 ? { works } : works.length ? { text: works[0].line } : {};
  }
  const open = /<quoted\b[^>]*>\r?\n?/.exec(text || "");
  if (open) {
    const rest = text.slice(open.index + open[0].length);
    const close = rest.search(/\r?\n?<\/quoted>/i);
    const data = quotedText(close < 0 ? rest : rest.slice(0, close));
    const occurrences = occurrencesOf(source, data);
    return occurrences ? { data, occurrences } : { data };
  }
  if (source.kind !== "monitor") return text ? { text } : {};
  const ended = /ended without firing: ([^\n]*?)\.?(\n|$)/.exec(text || "");
  return ended ? { text: "Ended without firing: " + ended[1] } : {};
}

export { fromSubagent, reportsOf, sourceIcon, sourceTitles, sourceWords, starterWords, wakeWords };
