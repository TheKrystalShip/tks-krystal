// What the chat reads of the commands an agent runs in a conversation (wire contract, "Commands that run"): which call each
// belongs to, how long it has run and how it ended. Pure functions, no React.

/** @typedef {import("./types.js").ShellCommand} ShellCommand */

/** @param {ShellCommand} c */
const commandRuns = (c) => !c.endedAt;

/** The command on one line. @param {ShellCommand} c */
const commandLine = (c) => c.command.trim().split("\n")[0] + (c.command.trim().includes("\n") ? " \u2026" : "");

/**
 * How long something has run, as a card says it: "42 s", "4 min", "2 h 5 min".
 * @param {number} ms
 */
function spanWords(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return s + " s";
  const min = Math.floor(s / 60);
  return min < 60 ? min + " min" : Math.floor(min / 60) + " h" + (min % 60 ? " " + (min % 60) + " min" : "");
}

/**
 * How a command ended, in the words of its line; null while it runs, and when nothing says.
 * @param {ShellCommand} c
 */
function commandEnd(c) {
  if (commandRuns(c)) return null;
  switch (c.end) {
    case "stopped-by-person": return "Stopped by you";
    case "stopped": return "Stopped";
    case "timed-out": return "Ran out of time";
    case "too-much-output": return "Stopped, it printed too much";
    default: return "Ended" + (c.exitCode != null ? " \u00b7 exit " + c.exitCode : "");
  }
}

/**
 * A conversation's commands as they are told now, with those the assistant waited for that ended while this page watched:
 * the listing lets go of them, and their rows still say how they ended.
 * @param {ShellCommand[] | undefined} held
 * @param {ShellCommand[]} told
 */
function mergeCommands(held, told) {
  const known = new Set(told.map((c) => c.id));
  return (held || []).filter((c) => c.endedAt && !c.background && !known.has(c.id)).concat(told);
}

/**
 * The command a call runs, or ran.
 * @param {ShellCommand[] | null | undefined} commands
 * @param {{ id: string | number, callId?: string }} row
 */
const commandOf = (commands, row) => (commands || []).find((c) => c.callId != null && c.callId === String(row.callId ?? row.id));

export { commandEnd, commandLine, commandOf, commandRuns, mergeCommands, spanWords };
