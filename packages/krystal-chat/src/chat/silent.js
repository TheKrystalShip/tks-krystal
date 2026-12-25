// Runs nobody started that had nothing to tell the person. An unattended run that replied `[SILENT]` is recorded with
// `silent`, and the transcript draws no wake and no answer for it: consecutive ones fold into one quiet line that
// counts them. This module finds those runs among a conversation's messages; it holds no state.

import { sourceTitles } from "./wakes.js";

const SILENT = "[SILENT]";

/**
 * Whether a reply is the marker of a run with nothing to tell, or, while it is still being written, the start of it.
 * The marker is never drawn, so a reply that is exactly `[SILENT]` shows nothing before `turn.ended` says the run was silent.
 * @param {string | undefined} content
 * @param {boolean} [writing] the reply is still being written, so a start of the marker may yet become it
 */
function isSilentReply(content, writing = false) {
  const text = String(content || "").trim();
  if (!text) return false;
  return text === SILENT || (writing && SILENT.startsWith(text));
}

/**
 * Whether a message is the answer of a silent run.
 * @param {import("./types.js").Message | undefined} m
 */
function isSilentAnswer(m) {
  return !!m && m.role === "assistant" && m.silent === true && !m.live && !m.error;
}

/**
 * The silent runs among the messages. `hidden` holds the index of every message a run folds away: each run's answer and
 * the wake message before it. `runs` holds, by the index where a run begins, how many consecutive silent runs the line
 * stands for, the titles of the sources that started them and when the last one ended.
 * @param {import("./types.js").Message[]} messages
 * @returns {{ hidden: Set<number>, runs: Map<number, { count: number, titles: string[], at: number | null }> }}
 */
function silentRuns(messages) {
  const hidden = new Set();
  /** @type {Map<number, { count: number, titles: string[], at: number | null }>} */
  const runs = new Map();
  let current = null;
  let end = -2;
  messages.forEach((m, i) => {
    if (!isSilentAnswer(m)) return;
    const wake = i > 0 && messages[i - 1].role === "user" && messages[i - 1].source ? messages[i - 1] : null;
    const start = wake ? i - 1 : i;
    if (wake) hidden.add(i - 1);
    hidden.add(i);
    if (!current || start !== end + 1) {
      current = { count: 0, titles: [], at: null };
      runs.set(start, current);
    }
    current.count++;
    if (wake && wake.source) current.titles.push(...sourceTitles(wake.source));
    current.at = typeof m.ts === "number" ? m.ts : current.at;
    end = i;
  });
  return { hidden, runs };
}

export { isSilentAnswer, isSilentReply, silentRuns };
