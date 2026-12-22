// What wakes a conversation, in the words a person reads. A turn nobody started, and a message the inbox holds that no
// person sent, name what they came from (`TurnSource`): its kind and its title. The chat draws any kind by those two and
// has words of its own only for a sub-agent's. This module reads the wire shape; it holds no state.

/**
 * Whether a source is a sub-agent's: the task its parent gave it, or the report it sent back.
 * @param {import("./types.js").TurnSource} source
 */
const fromSubagent = (source) => source.kind === "subagent" || source.kind === "subagent-report";

/**
 * What a source a turn or a held message came from is called: its kind and its title, "Monitor · {title}".
 * @param {import("./types.js").TurnSource} source
 */
function sourceWords(source) {
  if (source.kind === "subagent-report") return "Report from " + source.title;
  if (source.kind === "subagent") return "From the assistant";
  const kind = source.kind ? source.kind.charAt(0).toUpperCase() + source.kind.slice(1) : "";
  return [kind, source.title].filter(Boolean).join(" · ");
}

/**
 * The icon a source's message carries: an eye for a monitor, a fork for a sub-agent, a bell for any other kind.
 * @param {import("./types.js").TurnSource} source
 */
function sourceIcon(source) {
  return fromSubagent(source) ? "git-fork" : source.kind === "monitor" ? "eye" : "bell-ring";
}

/**
 * What started an answer nobody started, by its source's kind: "a monitor". Null where the source is a sub-agent's, or
 * names no kind.
 * @param {import("./types.js").TurnSource | undefined} source
 * @returns {string | null}
 */
function starterWords(source) {
  if (!source || !source.kind || fromSubagent(source)) return null;
  return (/^[aeiou]/i.test(source.kind) ? "an " : "a ") + source.kind;
}

/**
 * The words of a wake's message a person reads. A message that quotes data is that data, and one that says a monitor
 * ended without firing is that and why: what stands around either is addressed to the assistant. Any other message is its
 * own text, except a monitor's, which is addressed to the assistant whole.
 * @param {import("./types.js").TurnSource} source
 * @param {string} text the wake's message
 * @returns {{ data?: string, text?: string }}
 */
function wakeWords(source, text) {
  const open = /<quoted\b[^>]*>\r?\n?/.exec(text || "");
  if (open) {
    const rest = text.slice(open.index + open[0].length);
    const close = rest.search(/\r?\n?<\/quoted>/i);
    return { data: (close < 0 ? rest : rest.slice(0, close)).replace(/<\\\/quoted/gi, "</quoted") };
  }
  if (source.kind !== "monitor") return text ? { text } : {};
  const ended = /ended without firing: ([^\n]*?)\.?(\n|$)/.exec(text || "");
  return ended ? { text: "Ended without firing: " + ended[1] } : {};
}

export { fromSubagent, sourceIcon, sourceWords, starterWords, wakeWords };
