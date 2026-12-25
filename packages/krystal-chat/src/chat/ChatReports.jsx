// The reports a turn was started by, inside their source's message (wakes.js, `reportsOf`). Several stand under one head
// ("3 reports · 8:24 PM"), oldest first, a row each: a mark for how the run ended, the sub-agent's name with that in words
// where it did not end with its answer ("Stopped itself after 20 steps", "Failed"), and what it wrote on one line. A row
// opens to the report as one alone is drawn: what the person told the sub-agent, why it failed, its whole text. Commands
// that ended are rows too, by their command line, with nothing said of a state.

import React from "react";
import { Icon } from "@thekrystalship/krystal";
import { clockOf } from "./ChatMessageParts.jsx";
import { markdownWords, renderMarkdown } from "./markdown.jsx";
import { reportEnd } from "./subagents.js";
import { reportsOf, sourceIcon, sourceWords } from "./wakes.js";

// The most characters of a report its closed row holds: past any width it is drawn at, and short enough to be read out.
const LINE_CHARS = 200;

// How a report's run ended, as its row's mark. Only the first is said by the mark alone; the others stand in words too.
/** @type {Record<string, { icon: string, tone: "ok" | "danger" | "neutral", label?: string }>} */
const MARKS = {
  reported: { icon: "check", tone: "ok", label: "Reported" },
  partial: { icon: "octagon-alert", tone: "neutral" },
  failed: { icon: "circle-x", tone: "danger" },
  stopped: { icon: "square", tone: "neutral" },
};

/** @param {import("./types.js").SourceReport} report */
const toldOf = (report) => (Array.isArray(report.told) ? report.told : []);

/**
 * What a report says: what the person told the sub-agent, why it failed, and its whole text.
 * @param {object} props
 * @param {import("./types.js").SourceReport} props.report
 * @param {boolean} [props.command] It is a command's end, whose text is drawn as it is.
 */
function ChatReportWords({ report, command = false }) {
  const told = toldOf(report);
  return (
    <>
      {told.length === 1 && <span className="k-chat-source__told">{"You told it: " + told[0]}</span>}
      {told.length > 1 && (
        <span className="k-chat-source__told">
          {"You told it:"}
          <ul className="k-chat-source__told-list">{told.map((t, i) => <li key={i}>{t}</li>)}</ul>
        </span>
      )}
      {report.reason && <div className="k-chat-source__text">{report.reason}</div>}
      {report.text && <div className="k-chat-source__text">{command ? report.text : renderMarkdown(report.text)}</div>}
    </>
  );
}

/**
 * What a report comes to on one line: why it failed, or what it wrote.
 * @param {import("./types.js").SourceReport} report
 * @param {boolean} command
 */
function lineOf(report, command) {
  const words = report.reason || (command ? (report.text || "").replace(/\s+/g, " ").trim() : markdownWords(report.text));
  return words.length > LINE_CHARS ? words.slice(0, LINE_CHARS).trimEnd() + "…" : words;
}

/**
 * @param {object} props
 * @param {import("./types.js").SourceReport} props.report
 * @param {boolean} props.command
 */
function ReportRow({ report, command }) {
  const [open, setOpen] = React.useState(false);
  const wordsId = React.useId();
  const line = React.useMemo(() => lineOf(report, command), [report, command]);
  const end = reportEnd(report);
  const mark = MARKS[report.state] || { icon: command ? "terminal" : "git-fork", tone: "neutral" };
  // One that says nothing has nothing to open to.
  const opens = !!(report.text || report.reason || toldOf(report).length);
  const row = (
    <>
      <span className={"k-chat-report__mark k-chat-report__mark--" + mark.tone} role={mark.label ? "img" : undefined}
        aria-label={mark.label} aria-hidden={mark.label ? undefined : true}>
        <Icon name={mark.icon} size={11} strokeWidth={2.2} />
      </span>
      {" "}
      <span className="k-chat-report__titles">
        <span className="k-chat-report__head">
          <span className="k-chat-report__name">{report.title}</span>
          {end && <>{" "}<span className="k-chat-report__end">{end}</span></>}
        </span>
        {!open && line && <>{" "}<span className="k-chat-report__line">{line}</span></>}
      </span>
      {opens && <span className="k-chat-report__chev"><Icon name={open ? "chevron-up" : "chevron-down"} size={14} strokeWidth={2} /></span>}
    </>
  );
  return (
    <li className="k-chat-report">
      {opens ? (
        <button type="button" className="k-chat-report__row" aria-expanded={open} aria-controls={open ? wordsId : undefined}
          onClick={() => setOpen((o) => !o)}>
          {row}
        </button>
      ) : <div className="k-chat-report__row">{row}</div>}
      {open && <div className="k-chat-report__words" id={wordsId}><ChatReportWords report={report} command={command} /></div>}
    </li>
  );
}

/**
 * The message of a turn that several reports started: how many and when, over a row for each.
 * @param {object} props
 * @param {import("./types.js").TurnSource} props.source A source with several `reports`.
 * @param {number | null} [props.at] When they were told, epoch ms.
 * @param {boolean} [props.held] They wait in the conversation's inbox, not yet delivered.
 */
function ChatReports({ source, at, held = false }) {
  const command = source.kind === "shell";
  const time = at != null ? clockOf(at) : null;
  return (
    <div className={"k-chat-source" + (command ? "" : " k-chat-source--subagent") + (held ? " k-chat-source--held" : "")}>
      <span className="k-chat-source__tile"><Icon name={sourceIcon(source)} size={12} strokeWidth={2} /></span>
      <div className="k-chat-source__body">
        <span className="k-chat-source__from">{sourceWords(source) + (time ? " · " + time : "")}</span>
        <ul className="k-chat-source__reports">
          {reportsOf(source).map((report, i) => <ReportRow key={report.id + ":" + i} report={report} command={command} />)}
        </ul>
      </div>
    </div>
  );
}

export { ChatReports, ChatReportWords };
