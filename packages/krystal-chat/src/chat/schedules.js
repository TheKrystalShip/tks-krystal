// A conversation's schedules (wire contract, "Schedules"): what wakes the conversation that made it, its prompt arriving
// as a message from the schedule and the run unattended. The assistant makes, lists and removes its own conversation's
// with its tools (`schedule_create`, `schedule_list`, `schedule_remove`), whose result is the schedule or `{ schedules }`;
// the person removes. A schedule says when it runs in words (`when`), never as a cron, and keeps its latest runs, which
// the transcript draws as quiet lines where they did not wake the model. This module reads the wire shape and names the
// words the chat draws it in; it holds no state.

/** The assistant's tools that make, list and remove a conversation's schedules. */
const SCHEDULE_CREATE = "schedule_create";
const SCHEDULE_LIST = "schedule_list";
const SCHEDULE_REMOVE = "schedule_remove";
const SCHEDULE_TOOLS = new Set([SCHEDULE_CREATE, SCHEDULE_LIST, SCHEDULE_REMOVE]);

/**
 * Whether a tool result is a schedule.
 * @param {any} card
 * @returns {card is import("./types.js").ScheduleInfo}
 */
function isSchedule(card) {
  return !!card && typeof card.id === "string" && typeof card.conversationId === "string" && typeof card.when === "string";
}

/**
 * The icon a schedule's tile carries: a clock for once, a loop for every, a calendar for a time of day or a calendar rule.
 * @param {import("./types.js").ScheduleInfo} s
 */
function scheduleIcon(s) {
  return s.kind === "once" ? "clock" : s.kind === "every" ? "repeat" : "calendar-clock";
}

/**
 * Whether a schedule still stands: not removed, and due again.
 * @param {import("./types.js").ScheduleInfo} s
 */
function scheduleStanding(s) {
  return !s.removedAt && !!s.nextAt;
}

/**
 * Whether a standing schedule is paused: the person's grant ended, so its latest run is `suspended` and nothing fires it
 * until they sign in again. Its `nextAt` is then a time that has passed, which is never shown.
 * @param {import("./types.js").ScheduleInfo} s
 */
function schedulePaused(s) {
  const last = s.runs && s.runs.length ? s.runs[s.runs.length - 1] : null;
  return scheduleStanding(s) && !!last && last.outcome === "suspended";
}

/**
 * Why a paused schedule waits, as the suspension's own run says it; the person's own words when it says nothing.
 * @param {import("./types.js").ScheduleInfo} s
 * @returns {string | null} null while the schedule is not paused
 */
function pausedWords(s) {
  if (!schedulePaused(s)) return null;
  const last = s.runs[s.runs.length - 1];
  return last.detail || "Your sign-in has ended. It runs again when you sign in.";
}

/**
 * `zone` when the browser knows it, else undefined, which reads as the browser's own.
 * @param {string} [zone]
 * @returns {string | undefined}
 */
function knownZone(zone) {
  if (!zone) return undefined;
  try { new Intl.DateTimeFormat(undefined, { timeZone: zone }); return zone; } catch { return undefined; }
}

/**
 * The calendar day a moment falls on in `timeZone`, as a key two moments compare equal on.
 * @param {number} t
 * @param {string | undefined} timeZone
 */
function dayIn(t, timeZone) {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(t);
}

/**
 * A moment in the person's locale and in `zone`, said against now: the time alone today, "tomorrow" and the time,
 * else the weekday, the date and the time.
 * @param {number | string} at epoch ms, or an ISO string
 * @param {string} [zone] the IANA zone the schedule keeps, the person's
 * @param {number} [now]
 */
function momentWords(at, zone, now = Date.now()) {
  const t = typeof at === "number" ? at : Date.parse(at);
  if (!Number.isFinite(t)) return "";
  const timeZone = knownZone(zone);
  const time = new Date(t).toLocaleTimeString([], { timeZone, hour: "numeric", minute: "2-digit" });
  const day = dayIn(t, timeZone);
  if (day === dayIn(now, timeZone)) return time;
  if (day === dayIn(now + 86400000, timeZone)) return "tomorrow " + time;
  return new Date(t).toLocaleDateString([], { timeZone, weekday: "short", day: "numeric", month: "short" }) + ", " + time;
}

/**
 * When a schedule runs and on what condition, in words: `when`, then the check an `if` or an `until` makes.
 * @param {import("./types.js").ScheduleInfo} s
 */
function whenWords(s) {
  return [s.when, s.if && "if " + s.if.says, s.until && "until " + s.until.says].filter(Boolean).join(" · ");
}

/**
 * How a schedule stands once it is no longer due: removed, and by whom, or ended by its `until`, or over.
 * Null while it stands.
 * @param {import("./types.js").ScheduleInfo} s
 * @returns {string | null}
 */
function scheduleEnd(s) {
  if (s.removedAt) return s.removedBy === "assistant" ? "Removed by the assistant" : "Removed by you";
  if (s.nextAt) return null;
  const last = s.runs && s.runs.length ? s.runs[s.runs.length - 1] : null;
  return last && last.outcome === "ended" ? "Ended" + (last.detail ? ": " + last.detail : "") : "Over";
}

/**
 * The line a schedule's card and row carry under its title: when it runs and when next, or how it ended.
 * @param {import("./types.js").ScheduleInfo} s
 * @param {number} [now]
 */
function scheduleLine(s, now = Date.now()) {
  const end = scheduleEnd(s);
  if (schedulePaused(s)) return whenWords(s) + " · paused";
  return whenWords(s) + (end ? " · " + end : s.nextAt ? " · next " + momentWords(s.nextAt, s.zone, now) : "");
}

const RUN_WORDS = { woke: "woke", skipped: "skipped", ended: "ended", missed: "missed", failed: "failed", suspended: "paused" };

/**
 * A schedule's last run in words ("last: skipped, still 4 players"), or null when it has not run.
 * @param {import("./types.js").ScheduleInfo} s
 * @returns {string | null}
 */
function lastRunWords(s) {
  const last = s.runs && s.runs.length ? s.runs[s.runs.length - 1] : null;
  if (!last) return null;
  return "last: " + (RUN_WORDS[last.outcome] || last.outcome) + (last.detail ? ", " + last.detail : "");
}

/**
 * The quiet lines the transcript draws for what a conversation's schedules did without waking the model, oldest
 * first: an `until` that ended one, a run that missed its time or failed, one the person's ended grant paused, a removal, and the checks that did not match,
 * each run of consecutive skips folded into one line that says how many there were since the first. A wake is its own
 * turn and has no line. `at` places a line among the turns; `time` is the moment it shows, absent where its words say it.
 * @param {import("./types.js").ScheduleInfo[] | null | undefined} schedules
 * @param {number} [now]
 * @returns {import("./types.js").ScheduleNote[]}
 */
function scheduleNotes(schedules, now = Date.now()) {
  /** @type {import("./types.js").ScheduleNote[]} */
  const out = [];
  for (const s of schedules || []) {
    const icon = scheduleIcon(s);
    const runs = s.runs || [];
    for (let i = 0; i < runs.length; i++) {
      const run = runs[i];
      const at = Date.parse(run.at || run.due);
      if (!Number.isFinite(at)) continue;
      if (run.outcome === "skipped") {
        let j = i;
        while (j + 1 < runs.length && runs[j + 1].outcome === "skipped") j++;
        const lastRun = runs[j];
        const count = j - i + 1;
        const said = s.title + ": " + (lastRun.detail || "nothing to do");
        out.push({
          key: s.id + ":skip:" + i, at, icon,
          text: count === 1
            ? said + ", checked " + momentWords(at, s.zone, now)
            : said + ", checked " + count + " times since " + momentWords(at, s.zone, now),
        });
        i = j;
      } else if (run.outcome === "ended") {
        out.push({ key: s.id + ":run:" + i, at, time: at, icon: "check", tone: "success",
          text: s.title + " ended" + (run.detail ? ": " + run.detail : "") });
      } else if (run.outcome === "missed") {
        out.push({ key: s.id + ":run:" + i, at, icon: "triangle-alert", alert: true,
          text: s.title + " could not run at " + momentWords(run.due, s.zone, now) + (run.detail ? " · " + run.detail : "") });
      } else if (run.outcome === "suspended") {
        out.push({ key: s.id + ":run:" + i, at, time: at, icon: "pause", alert: true,
          text: s.title + " is paused" + (run.detail ? ": " + run.detail : "") });
      } else if (run.outcome === "failed") {
        out.push({ key: s.id + ":run:" + i, at, time: at, icon: "triangle-alert", alert: true,
          text: s.title + " failed" + (run.detail ? ": " + run.detail : "") });
      }
    }
    const removed = s.removedAt ? Date.parse(s.removedAt) : NaN;
    if (Number.isFinite(removed)) {
      out.push({ key: s.id + ":removed", at: removed, time: removed, icon,
        text: s.title + (s.removedBy === "assistant" ? " removed by the assistant" : " removed by you") });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

/**
 * What a source a turn or a held message came from is called: "Schedule · {title}".
 * @param {import("./types.js").TurnSource} source
 */
function sourceWords(source) {
  if (source.kind === "subagent-report") return "Report from " + source.title;
  if (source.kind === "subagent") return "From the assistant";
  const kind = source.kind === "schedule" ? "Schedule" : source.kind ? source.kind.charAt(0).toUpperCase() + source.kind.slice(1) : "";
  return [kind, source.title].filter(Boolean).join(" · ");
}

export {
  SCHEDULE_CREATE, SCHEDULE_LIST, SCHEDULE_REMOVE, SCHEDULE_TOOLS,
  isSchedule, scheduleIcon, scheduleStanding, schedulePaused, pausedWords, momentWords, whenWords, scheduleEnd, scheduleLine, lastRunWords,
  scheduleNotes, sourceWords,
};
