// voiceLines.js — the lines a voice session that does not speak shows as text.
//
// A line the assistant would have said (a re-ask, a close's confirmation) is a message in the thread when the session is
// silent. The assistant's record holds turns and not these lines, so a conversation read again from it keeps the lines
// this surface showed, each in its place by time.

/**
 * The message for a line of a session that does not speak.
 * @param {string} text
 * @returns {import("./types.js").Message}
 */
export const voiceLine = (text) => ({ role: "assistant", content: text, ts: Date.now(), voiceLine: true });

/**
 * A conversation read from the assistant, with the voice lines of what it replaces put back where their times fall.
 * @param {import("./types.js").Message[]} read the messages as the assistant's record gives them
 * @param {import("./types.js").Message[]} [before] the messages this surface held
 * @returns {import("./types.js").Message[]}
 */
export function keepVoiceLines(read, before = []) {
  const lines = before.filter((m) => m && m.voiceLine);
  if (!lines.length) return read;
  const out = read.slice();
  for (const line of lines) {
    let at = out.length;
    while (at > 0 && typeof out[at - 1].ts === "number" && out[at - 1].ts > line.ts) at--;
    out.splice(at, 0, line);
  }
  return out;
}
