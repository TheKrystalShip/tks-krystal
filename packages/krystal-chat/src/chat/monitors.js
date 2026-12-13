// A conversation's monitors (wire contract, "Monitors"): what the assistant watches in the background, and wakes the
// conversation that made it when that happens. One tool, `monitor`, makes and stops them; its result is the monitor. A
// monitor watches a time (`clock`), one of the agent's read tools until its result shows what it waits for (`poll`), or
// an event type of the agent's server (`event`), and ends on its own: when it fires, if it was made for once, or when
// its time is up. The person stops. This module reads the wire shape and names the words the chat draws it in; it holds
// no state.

import { toolLabel } from "./conversation.js";
import { momentWords } from "./schedules.js";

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
 * The icon a monitor's tile carries: a clock for a time, a bell for an event, an eye for a tool it checks.
 * @param {import("./types.js").MonitorInfo} m
 */
function monitorIcon(m) {
  return m.source === "clock" ? "clock" : m.source === "event" ? "bell-ring" : "eye";
}

// An event type's name as a person reads it: "server.event" is "Server event".
function eventLabel(name) {
  const words = String(name || "").replace(/[._-]+/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "";
}

/**
 * What a monitor watches, in words: when a time comes; the tool it checks, named as the activity line names it with its
 * arguments' values, and what it waits for; or the event it waits for.
 * @param {import("./types.js").MonitorInfo} m
 */
function watchWords(m) {
  if (m.source === "clock") return m.when || "";
  const values = Object.values(m.arguments || {}).filter((v) => typeof v === "string" && v);
  const every = m.once ? "" : " · every time";
  if (m.source === "event") {
    const what = [eventLabel(m.target), ...values].join(" · ");
    return "Waits for " + what + (m.until ? " showing “" + m.until + "”" : "") + every;
  }
  const what = [toolLabel(m.target), ...values].join(" · ");
  const until = m.on === "change" || !m.until ? "until it changes"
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
 * The line a monitor's card and row carry under its title: what it watches and until when, or how it ended and when.
 * @param {import("./types.js").MonitorInfo} m
 * @param {number} [now]
 */
function monitorLine(m, now = Date.now()) {
  const end = monitorEnd(m);
  if (end) return watchWords(m) + " · " + end + (m.endedAt ? " " + momentWords(m.endedAt, undefined, now) : "");
  return watchWords(m) + (m.endsAt ? " · until " + momentWords(m.endsAt, undefined, now) : "");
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
  return momentWords(t, undefined, now);
}

/**
 * The row a standing monitor's card carries under its line: what a check last showed and how many there were, the event
 * it has not yet seen, or when its time comes. Null once it has ended, or before anything is known.
 * @param {import("./types.js").MonitorInfo} m
 * @param {number} [now]
 * @returns {{ label: string, value: string, failed?: boolean } | null}
 */
function monitorProgress(m, now = Date.now()) {
  if (m.endedAt) return null;
  if (m.source === "clock") return m.nextAt ? { label: "In", value: inWords(m.nextAt, now) } : null;
  if (m.source === "event") return { label: "So far", value: "Nothing yet" };
  if (!m.lastCheck) return null;
  const when = momentWords(m.lastCheck.at, undefined, now);
  if (m.lastCheck.failed) return { label: "Last check", value: when + " · " + (m.lastCheck.saw || "the check failed"), failed: true };
  const checks = m.checks > 1 ? " · " + m.checks + " checks" : "";
  return { label: "Last check", value: [when, m.lastCheck.saw].filter(Boolean).join(" · ") + checks };
}

/**
 * The quiet lines the transcript draws for the monitors that stopped without waking the model, oldest first. A monitor
 * that fired or ran out of time woke the assistant, and its wake is its own turn; one that fired on a change the
 * assistant had nothing to say about is the turn's own quiet line.
 * @param {import("./types.js").MonitorInfo[] | null | undefined} monitors
 * @returns {import("./types.js").ScheduleNote[]}
 */
function monitorNotes(monitors) {
  /** @type {import("./types.js").ScheduleNote[]} */
  const out = [];
  for (const m of monitors || []) {
    const ended = m.endedAt ? Date.parse(m.endedAt) : NaN;
    if (!Number.isFinite(ended) || !(m.endedBecause || "").startsWith("stopped")) continue;
    const by = m.endedBecause === "stopped by the person" ? " stopped by you"
      : m.endedBecause === "stopped by the assistant" ? " stopped by the assistant" : " ended by the server";
    out.push({ key: m.id + ":stopped", at: ended, time: ended, icon: "circle-stop", text: m.description + by });
  }
  return out.sort((a, b) => a.at - b.at);
}

/**
 * The words of a monitor's wake a person reads: what it reported, quoted as data, or that it ended without firing and
 * why. The rest of the wake is addressed to the assistant and is never drawn.
 * @param {string} text the wake's message
 * @returns {{ data?: string, ended?: string }}
 */
function wakeWords(text) {
  const open = /<quoted\b[^>]*>\r?\n?/.exec(text || "");
  if (open) {
    const rest = text.slice(open.index + open[0].length);
    const close = rest.search(/\r?\n?<\/quoted>/i);
    return { data: (close < 0 ? rest : rest.slice(0, close)).replace(/<\\\/quoted/gi, "</quoted") };
  }
  const ended = /ended without firing: ([^\n]*?)\.?(\n|$)/.exec(text || "");
  return ended ? { ended: "Ended without firing: " + ended[1] } : {};
}

export {
  MONITOR, isMonitor, monitorStanding, monitorIcon, watchWords, monitorEnd, monitorLine, inWords, monitorProgress,
  monitorNotes, wakeWords,
};
