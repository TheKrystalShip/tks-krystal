// A conversation's monitors (wire contract, "Monitors"): what the assistant watches in the background, and wakes the
// conversation that made it when that happens. One tool, `monitor`, makes and stops them; its result is the monitor. A
// monitor watches a time (`clock`), one of the agent's read tools until its result shows what it waits for (`poll`), or
// an event type of the agent's server (`event`), and ends on its own: when it fires, if it was made for once, or when
// its time is up. The assistant's service makes one of its own for work a tool began that goes on by itself (`work`), and it ends
// with the work. The person stops; stopping followed work ends the following, and the work goes on. This module reads the wire shape and names the words the chat draws it in; it holds
// no state.

import { toolLabel } from "./entries.js";
import { momentWords } from "./moments.js";

/** The assistant's tool that makes and stops a conversation's monitors. */
const MONITOR = "monitor";

/**
 * Whether a tool result is a monitor.
 * @param {any} card
 * @returns {card is import("./types.js").MonitorInfo}
 */
function isMonitor(card) {
  return !!card && typeof card.id === "string" && typeof card.conversationId === "string"
    && typeof card.watches === "string" && typeof card.source === "string";
}

/**
 * Whether a monitor still watches.
 * @param {import("./types.js").MonitorInfo} m
 */
function monitorStanding(m) {
  return !m.endedAt;
}

/**
 * The icon a monitor's tile carries: a clock for a time, a bell for an event, a pulse for followed work, an eye for a
 * tool it checks.
 * @param {import("./types.js").MonitorInfo} m
 */
function monitorIcon(m) {
  return m.source === "clock" ? "clock" : m.source === "event" ? "bell-ring" : m.source === "work" ? "activity" : "eye";
}

// An event type's name as a person reads it: "server.event" is "Server event".
function eventLabel(name) {
  const words = String(name || "").replace(/[._-]+/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "";
}

/**
 * What a monitor watches, in words: when a time comes; the tool it checks, named as the activity line names it with its
 * arguments' values, and what it waits for; the event it waits for; or that it follows the work to its end.
 * @param {import("./types.js").MonitorInfo} m
 */
function watchWords(m) {
  if (m.source === "clock") return m.when || "";
  if (m.source === "work") return "Follows it to its end";
  const values = Object.values(m.arguments || {}).filter((v) => typeof v === "string" && v);
  const every = m.once ? "" : " · every time";
  if (m.source === "event") {
    const what = [eventLabel(m.target), ...values].join(" · ");
    return "Waits for " + what + (m.until ? " showing “" + m.until + "”" : "") + every;
  }
  const what = [toolLabel(m.target), ...values].join(" · ");
  const until = m.on === "over" ? "until it is over" : m.on === "change" || !m.until ? "until it changes"
    : m.on === "no-match" ? "until it stops showing “" + m.until + "”"
    : "until it shows “" + m.until + "”";
  return "Checks " + what + " " + until + every;
}

/**
 * How a monitor ended, in words, or null while it watches.
 * @param {import("./types.js").MonitorInfo} m
 * @returns {string | null}
 */
function monitorEnd(m) {
  if (!m.endedAt) return null;
  if (m.source === "work" && (m.endedBecause || "").startsWith("stopped")) return "No longer followed";
  switch (m.endedBecause) {
    case "woke": return "Fired";
    case "expired": return "Time ran out";
    case "stopped by the person": return "Stopped by you";
    case "stopped by the assistant": return "Stopped by the assistant";
    case "stopped by the server": return "Ended by the server";
    default: return "Ended";
  }
}

/**
 * When a monitor ends on its own, for a line that says until when it watches; undefined for followed work, which ends with
 * the work and whose own bound says nothing to a person.
 * @param {import("./types.js").MonitorInfo} m
 * @returns {string | undefined}
 */
function monitorUntil(m) {
  return m.source === "work" ? undefined : m.endsAt;
}

/**
 * What stopping a monitor is called: "Stop {name}", or for followed work what stops and what does not.
 * @param {import("./types.js").MonitorInfo} m
 */
function stopWords(m) {
  return m.source === "work" ? "Stop following " + m.description + ". The work itself goes on." : "Stop " + m.description;
}

/**
 * The line a monitor's card and row carry under its title: what it watches and until when, or how it ended and when.
 * @param {import("./types.js").MonitorInfo} m
 * @param {number} [now]
 */
function monitorLine(m, now = Date.now()) {
  const end = monitorEnd(m);
  if (end) return watchWords(m) + " · " + end + (m.endedAt ? " " + momentWords(m.endedAt, now) : "");
  const until = monitorUntil(m);
  return watchWords(m) + (until ? " · until " + momentWords(until, now) : "");
}

/**
 * How long until a moment, said briefly: "in 22 minutes", "in 3 hours", else the moment itself.
 * @param {string | undefined} at
 * @param {number} [now]
 */
function inWords(at, now = Date.now()) {
  const t = at ? Date.parse(at) : NaN;
  if (!Number.isFinite(t)) return "";
  const minutes = Math.round((t - now) / 60000);
  if (minutes < 1) return "now";
  if (minutes < 60) return "in " + minutes + (minutes === 1 ? " minute" : " minutes");
  if (minutes < 600) { const h = Math.round(minutes / 60); return "in " + h + (h === 1 ? " hour" : " hours"); }
  return momentWords(t, now);
}

/**
 * The row a standing monitor's card carries under its line: what a check last showed and how many there were, how followed
 * work stands, the event it has not yet seen, or when its time comes. Null once it has ended, or before anything is known.
 * @param {import("./types.js").MonitorInfo} m
 * @param {number} [now]
 * @returns {{ label: string, value: string, failed?: boolean } | null}
 */
function monitorProgress(m, now = Date.now()) {
  if (m.endedAt) return null;
  if (m.source === "clock") return m.nextAt ? { label: "In", value: inWords(m.nextAt, now) } : null;
  if (m.source === "event") return { label: "So far", value: "Nothing yet" };
  if (!m.lastCheck) return m.source === "work" ? { label: "Now", value: "Under way" } : null;
  if (m.source === "work" && !m.lastCheck.failed) return { label: "Now", value: m.lastCheck.saw || "Under way" };
  const when = momentWords(m.lastCheck.at, now);
  if (m.lastCheck.failed) return { label: "Last check", value: when + " · " + (m.lastCheck.saw || "the check failed"), failed: true };
  const checks = m.checks > 1 ? " · " + m.checks + " checks" : "";
  return { label: "Last check", value: [when, m.lastCheck.saw].filter(Boolean).join(" · ") + checks };
}

/**
 * The quiet lines the transcript draws for the monitors that stopped without waking the model, oldest first. A monitor
 * that fired or ran out of time woke the assistant, and its wake is its own turn; one that fired on a change the
 * assistant had nothing to say about is the turn's own quiet line.
 * @param {import("./types.js").MonitorInfo[] | null | undefined} monitors
 * @returns {import("./types.js").QuietNote[]}
 */
function monitorNotes(monitors) {
  /** @type {import("./types.js").QuietNote[]} */
  const out = [];
  for (const m of monitors || []) {
    const ended = m.endedAt ? Date.parse(m.endedAt) : NaN;
    if (!Number.isFinite(ended) || !(m.endedBecause || "").startsWith("stopped")) continue;
    if (m.source === "work") {
      out.push({ key: m.id + ":stopped", at: ended, time: ended, icon: "circle-stop", text: "No longer following " + m.description + ". The work itself goes on." });
      continue;
    }
    const by = m.endedBecause === "stopped by the person" ? " stopped by you"
      : m.endedBecause === "stopped by the assistant" ? " stopped by the assistant" : " ended by the server";
    out.push({ key: m.id + ":stopped", at: ended, time: ended, icon: "circle-stop", text: m.description + by });
  }
  return out.sort((a, b) => a.at - b.at);
}

export {
  MONITOR, isMonitor, monitorStanding, monitorIcon, watchWords, monitorEnd, monitorUntil, stopWords, monitorLine, inWords, monitorProgress,
  monitorNotes,
};
