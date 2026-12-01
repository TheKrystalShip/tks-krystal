// What the chat says of where a memory came from and of what a memory review did (wire contract §5): a memory line the
// assistant saved names the message of the person or the result of a call that showed it, and a review of a conversation
// leaves one entry that counts the lines it remembered and forgot. Pure functions, no React.

import { momentWords } from "./schedules.js";

/**
 * Where a line came from, in words: "From your message at 8:04 PM", "From the result of List servers at 8:12 PM". Null
 * when the line records no source (one written by hand, or saved before lines named one).
 * @param {import("./types.js").MemorySource | null | undefined} from
 * @param {number} [now]
 * @returns {string | null}
 */
function memorySourceWords(from, now = Date.now()) {
  if (!from || (from.kind !== "message" && from.kind !== "result")) return null;
  const at = from.at ? " at " + momentWords(from.at, undefined, now) : "";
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

export { memorySourceWords, reviewWords };
