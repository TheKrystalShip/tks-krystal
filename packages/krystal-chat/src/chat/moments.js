// A moment as the chat says it: in the person's locale and time zone, and as short as today allows.

/**
 * A moment said against now: the time alone today, "tomorrow" and the time, else the weekday, the date and the time.
 * @param {number | string} at epoch ms, or an ISO string
 * @param {number} [now]
 */
function momentWords(at, now = Date.now()) {
  const t = typeof at === "number" ? at : Date.parse(at);
  if (!Number.isFinite(t)) return "";
  const time = new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const day = new Date(t).toDateString();
  if (day === new Date(now).toDateString()) return time;
  if (day === new Date(now + 86400000).toDateString()) return "tomorrow " + time;
  return new Date(t).toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" }) + ", " + time;
}

export { momentWords };
