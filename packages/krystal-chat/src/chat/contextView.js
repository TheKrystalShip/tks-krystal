// The itemized context window the chat's Context view draws, from the harness's
// `GET /conversations/{id}/context` report: its rows, the stacked bar's segments and the words of the total.

/**
 * @typedef {object} ContextLine
 * @property {string} key
 * @property {number} tokens
 * @property {number} [count]
 */
/**
 * @typedef {object} ContextReport
 * @property {ContextLine[]} lines
 * @property {boolean} countAvailable false when the model cannot count its context; `lines` is then empty
 * @property {number} [tokens] the exact count of the context, absent when it is unavailable
 * @property {number} windowTokens
 * @property {number} reserveTokens
 * @property {number} [freeTokens] absent when the count is unavailable
 * @property {boolean} [running]
 */
/**
 * @typedef {object} ContextRow
 * @property {string} key
 * @property {string} label
 * @property {string} tokens the figure as read, or an em dash for a row that holds none
 * @property {string} pct the share of the window, or an empty string for a row that holds none
 * @property {string} swatch the colour's name: `series-N` for a line, `reserve`, `free`, or `deferred` for a row with no swatch
 * @property {number} width the bar segment's share of the window, 0 to 100
 * @property {string} [note] words after the label
 */

// What each line is called, and the series colour it keeps whether or not its neighbours are present.
const LINES = {
  "system-prompt": { label: "System prompt", series: 1 },
  "product-instructions": { label: "Product instructions", series: 2 },
  "base-tools": { label: "Base tools", series: 3 },
  "product-tools": { label: "Product tools", series: 4 },
  "skills": { label: "Skills", series: 5 },
  "memory": { label: "Memory", series: 6 },
  "summary": { label: "Summary", series: 7 },
  "messages": { label: "Your messages", series: 8 },
  "replies": { label: "Replies", series: 9 },
  "tool-calls": { label: "Tool calls", series: 10 },
  "images": { label: "Images", series: 11 },
};

/**
 * A token count as a reader wants it: whole below a thousand, then thousands to one decimal.
 * @param {number} n
 * @returns {string}
 */
function formatTokens(n) {
  const v = Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
  if (v < 1000) return String(v);
  if (v < 1000000) return (v / 1000).toFixed(1) + "K";
  return (v / 1000000).toFixed(1) + "M";
}

/**
 * A share of the window, whole percent, "<1%" for something present but smaller.
 * @param {number} tokens
 * @param {number} windowTokens
 * @returns {string}
 */
function formatShare(tokens, windowTokens) {
  if (!(windowTokens > 0) || !(tokens > 0)) return "0%";
  const p = (tokens / windowTokens) * 100;
  if (p < 1) return "<1%";
  return Math.round(p) + "%";
}

/**
 * The total's words: `13.0K / 34.8K`, or the window alone (`34.8K window`) when the model cannot count.
 * @param {ContextReport} report
 * @returns {string}
 */
function totalWords(report) {
  if (!report.countAvailable) return formatTokens(report.windowTokens) + " window";
  return formatTokens(report.tokens) + " / " + formatTokens(report.windowTokens);
}

/**
 * The percent of the window the conversation occupies, 0 when the count is unavailable.
 * @param {ContextReport} report
 * @returns {number}
 */
function usedPercent(report) {
  if (!report.countAvailable || !(report.windowTokens > 0)) return 0;
  return Math.min(100, Math.round((report.tokens / report.windowTokens) * 100));
}

/**
 * The rows, in the order the harness sends them, then the reply reserve and the free space. A line holding
 * nothing is left out, and deferred tools and Images are told by their count.
 * @param {ContextReport} report
 * @returns {ContextRow[]}
 */
function contextRows(report) {
  if (!report.countAvailable) return [];
  const win = report.windowTokens;
  const width = (t) => (win > 0 ? Math.min(100, Math.max(0, (t / win) * 100)) : 0);
  /** @type {ContextRow[]} */
  const rows = [];
  for (const line of report.lines || []) {
    if (line.key === "deferred-tools") {
      const n = line.count || 0;
      if (n > 0) {
        rows.push({ key: line.key, label: n + " deferred tool" + (n === 1 ? "" : "s"), tokens: "—", pct: "", swatch: "deferred", width: 0 });
      }
      continue;
    }
    const known = LINES[line.key];
    if (!known || !(line.tokens > 0)) continue;
    const note = line.key === "images" && line.count > 0 ? "(" + line.count + ")" : undefined;
    rows.push({
      key: line.key, label: known.label, tokens: formatTokens(line.tokens), pct: formatShare(line.tokens, win),
      swatch: "series-" + known.series, width: width(line.tokens), note,
    });
  }
  if (report.reserveTokens > 0) {
    rows.push({ key: "reserve", label: "Reply reserve", tokens: formatTokens(report.reserveTokens),
      pct: formatShare(report.reserveTokens, win), swatch: "reserve", width: width(report.reserveTokens) });
  }
  rows.push({ key: "free", label: "Free space", tokens: formatTokens(report.freeTokens),
    pct: formatShare(report.freeTokens, win), swatch: "free", width: width(report.freeTokens) });
  return rows;
}

/**
 * Whether a body is a report this view can draw.
 * @param {any} body
 * @returns {body is ContextReport}
 */
function isContextReport(body) {
  return !!body && Array.isArray(body.lines) && body.windowTokens > 0 && typeof body.countAvailable === "boolean"
    && (!body.countAvailable || (Number.isFinite(body.tokens) && Number.isFinite(body.freeTokens)));
}

/**
 * A value that changes when the conversation moves on in a way the figures follow: a message arrives, a tool
 * call settles, a turn starts or ends.
 * @param {any[] | undefined} messages
 * @param {boolean} running
 * @returns {string}
 */
function contextSignal(messages, running) {
  let settled = 0;
  for (const m of messages || []) {
    for (const t of (m && m.tools) || []) if (t.state !== "pending") settled++;
  }
  return (messages ? messages.length : 0) + ":" + settled + ":" + (running ? 1 : 0);
}

export { formatTokens, formatShare, totalWords, usedPercent, contextRows, isContextReport, contextSignal };
