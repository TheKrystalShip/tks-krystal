// ChatActivity — the one line above an answer that says what the assistant did to produce it: its
// thinking, the calls it made and the steps a long-running tool reported, drawn as a single line that
// opens to a list.
//
// It has three states. Working: a spinner and the call in hand by its title ("Console of DeepCave"),
// with how long it has run, or "Thinking" before anything has arrived. Done: what the work came to — the
// skill it followed, the calls counted by kind, any that failed — and how long the turn took. Open: the
// list, one row per thing done. An answer reached with no thinking and no calls has no line at all.
//
// A row is a call: its mark (running, done, failed, refused, or a loaded skill), its title with the
// values that came from its arguments in bold, the tool's own line on what came of it, and its time. The
// title and the outcome run on as one text that wraps in a narrow column, with the time on its first
// line. The
// text the model read sits folded behind the row and opens on its tail; a short text with no outcome line
// stands in for one, and a failure shows its reason in place.
//
// The turn's duration is the answer's own `endedAt − startedAt`, taken where the turn was watched or
// recorded; a turn with either stamp missing shows none rather than one measured from the wrong moment.

import React from "react";

import { Button } from "@thekrystalship/krystal";
import { Icon } from "@thekrystalship/krystal";
import { IconButton } from "@thekrystalship/krystal";
import { Spinner } from "@thekrystalship/krystal";
import { skillTitle } from "./conversation.js";

// The lines of a call's text shown when its fold opens; the rest wait behind "Show all".
const TAIL_LINES = 12;

// A text short enough to stand on the row in place of an outcome line.
function isShort(text) {
  return !!text && text.length <= 80 && !text.includes("\n");
}

function plural(n, one, many) { return n + " " + (n === 1 ? one : many); }

// What a call of each class is counted as on the folded line.
const KIND_WORDS = {
  read: ["read", "reads"],
  search: ["search", "searches"],
  fetch: ["page fetched", "pages fetched"],
  write: ["change", "changes"],
  staged: ["proposal", "proposals"],
  reversible: ["change", "changes"],
};

function baseName(path) {
  const s = String(path || "");
  return s.slice(s.lastIndexOf("/") + 1) || s;
}

function formatDuration(ms) {
  const s = Math.max(1, Math.round(ms / 1000));
  if (s < 60) return s + "s";
  const m = Math.floor(s / 60);
  return m + "m" + (s % 60 ? " " + (s % 60) + "s" : "");
}

// A call's own time: tenths of a second while it is short, whole seconds after.
function formatCallTime(ms) {
  return ms < 10000 ? Math.max(0.1, ms / 1000).toFixed(1) + "s" : formatDuration(ms);
}

// The folded line's words for a finished turn: the skill it followed, whether it thought, its calls by
// kind, and how many failed.
function summarize(thought, tools) {
  const parts = [];
  const skills = tools.filter((t) => t.skill);
  if (skills.length) parts.push(skillTitle(skills[skills.length - 1].skill.name));
  if (thought) parts.push(parts.length ? "thought" : "Thought");
  const counts = new Map();
  for (const t of tools) {
    if (t.skill) continue;
    const words = KIND_WORDS[t.cls] || ["tool", "tools"];
    counts.set(words, (counts.get(words) || 0) + 1);
  }
  for (const [[one, many], n] of counts) parts.push(parts.length ? plural(n, one, many) : "Used " + plural(n, one, many));
  const failed = tools.filter((t) => t.state === "failed" || t.state === "refused").length;
  return { words: parts.join(" · "), failed };
}

// What the turn is doing right now, or null once it is only writing (or finished). A tool's own step
// is more specific than the call, and either is more specific than the thinking.
function currentWork(msg) {
  if (msg.waiting) {
    return { label: "Waiting for the turn ahead", count: msg.waiting > 1 ? msg.waiting + " ahead" : null };
  }
  if (msg.compacting) {
    return { label: msg.compacting === "summarizing" ? "Summarizing earlier messages" : "Clearing old tool output" };
  }
  const steps = msg.steps || [];
  const tools = msg.tools || [];
  const activeStep = steps.find((s) => s.status === "active");
  const pending = tools.filter((t) => t.state === "pending");
  if (activeStep) return { label: activeStep.label || pending[0]?.label || "Working", since: pending[0]?.startedAt };
  if (pending.length) {
    // Several calls in flight at once is the one case where "which of how many" is known.
    const done = tools.length - pending.length;
    return {
      label: pending[0].skill ? "Skill " + skillTitle(pending[0].skill.name) : pending[0].label || "Working",
      count: pending.length > 1 ? (done + 1) + " of " + tools.length : null,
      since: pending[0].startedAt,
    };
  }
  if (!msg.content && !msg.error && !msg.endedAt) return { label: "Thinking" };
  return null;
}

// Re-renders every second while `on`, for the timers of running calls.
function useTick(on) {
  const [, setTick] = React.useState(0);
  React.useEffect(() => {
    if (!on) return undefined;
    const t = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [on]);
}

// The label with each argument value it holds in bold, first occurrences only, in order of position.
function Title({ label, values }) {
  const spans = [];
  for (const v of values || []) {
    const at = label.indexOf(v);
    if (at < 0 || spans.some((s) => at < s.end && at + v.length > s.at)) continue;
    spans.push({ at, end: at + v.length });
  }
  spans.sort((a, b) => a.at - b.at);
  const out = [];
  let i = 0;
  spans.forEach((s, n) => {
    if (s.at > i) out.push(label.slice(i, s.at));
    out.push(<b key={n} className="k-chat-activity__value">{label.slice(s.at, s.end)}</b>);
    i = s.end;
  });
  if (i < label.length) out.push(label.slice(i));
  return <span className="k-chat-activity__label">{out}</span>;
}

function RowMark({ row }) {
  if (row.state === "pending") return <Spinner size={10} />;
  if (row.state === "failed") return <Icon name="x" size={11} strokeWidth={2.6} />;
  if (row.state === "refused") return <Icon name="ban" size={11} strokeWidth={2.4} />;
  if (row.skill) return <Icon name="book-open" size={11} strokeWidth={2.2} />;
  return <Icon name="check" size={11} strokeWidth={2.4} />;
}

// The text the model read, from its tail, with the rest behind a press.
function Fold({ id, text }) {
  const [all, setAll] = React.useState(false);
  const lines = text.split("\n");
  const hidden = all ? 0 : Math.max(0, lines.length - TAIL_LINES);
  return (
    <div className="k-chat-activity__fold" id={id}>
      {hidden > 0 && (
        <Button variant="ghost" size="xs" className="k-chat-activity__more" onClick={() => setAll(true)}>
          {"Show all " + plural(lines.length, "line", "lines")}
        </Button>
      )}
      <pre className="k-chat-activity__block">{hidden > 0 ? lines.slice(hidden).join("\n") : text}</pre>
    </div>
  );
}

function ToolRowItem({ row, now }) {
  const [open, setOpen] = React.useState(false);
  const foldId = React.useId();
  const pending = row.state === "pending";
  const failed = row.state === "failed" || row.state === "refused";
  const summary = row.summary || "";
  // What stands on the row after the title: the tool's own outcome, else a text short enough to.
  const inline = row.outcome || (!failed && isShort(summary) ? summary : null);
  // A failure's reason stands under the title when it is short; anything else longer is folded.
  const reason = failed && isShort(summary) ? summary : null;
  const folded = !pending && summary && summary !== inline && summary !== reason ? summary : null;
  const time = pending
    ? (row.startedAt ? formatDuration(Math.max(0, now - row.startedAt)) : null)
    : (row.durationMs && !row.skill ? formatCallTime(row.durationMs) : null);
  const stateClass = pending ? " k-is-active" : row.state === "failed" ? " k-is-failed"
    : row.state === "refused" ? " k-is-refused" : " k-is-done";

  return (
    <li className={"k-chat-activity__row" + stateClass + (row.skill ? " k-chat-activity__row--skill" : "")}>
      <span className="k-chat-activity__mark"><RowMark row={row} /></span>
      <div className="k-chat-activity__row-body">
        <div className="k-chat-activity__line">
          <span className="k-chat-activity__head">
            {row.skill ? (
              <span className="k-chat-activity__label">
                {"Skill "}<b className="k-chat-activity__value">{skillTitle(row.skill.name)}</b>
              </span>
            ) : (
              <Title label={row.label} values={row.values} />
            )}
            {row.skill && row.skill.file && <span className="k-chat-activity__detail"> · {baseName(row.skill.file)}</span>}
            {!row.skill && inline && <span className="k-chat-activity__detail"> · {inline}</span>}
          </span>
          {folded && (
            <IconButton variant="ghost" size="xs" className="k-chat-activity__fold-toggle"
              icon={open ? "chevron-down" : "chevron-right"}
              label={open ? "Hide what it read" : "Show what it read"}
              aria-expanded={open} aria-controls={open ? foldId : undefined}
              onClick={() => setOpen((o) => !o)} />
          )}
          {time && <span className="k-chat-activity__time">{time}</span>}
        </div>
        {reason && <div className="k-chat-activity__reason">{reason}</div>}
        {open && folded && <Fold id={foldId} text={folded} />}
      </div>
    </li>
  );
}

function ActivityList({ id, msg, now }) {
  const tools = msg.tools || [];
  const steps = msg.steps || [];
  return (
    <ol className="k-chat-activity__list" id={id}>
      {msg.thinking && (
        <li className="k-chat-activity__row">
          <span className="k-chat-activity__mark"><Icon name="brain" size={11} strokeWidth={2} /></span>
          <div className="k-chat-activity__row-body">
            <span className="k-chat-activity__label">Thought</span>
            <p className="k-chat-activity__thought">{msg.thinking}</p>
          </div>
        </li>
      )}
      {tools.map((t, i) => <ToolRowItem key={(t.id || "t") + ":" + i} row={t} now={now} />)}
      {steps.map((s, i) => {
        const active = s.status === "active";
        return (
          <li key={(s.key || "s") + ":" + i} className={"k-chat-activity__row" + (active ? " k-is-active" : " k-is-done")}>
            <span className="k-chat-activity__mark">
              {active ? <Spinner size={10} /> : <Icon name="check" size={11} strokeWidth={2.4} />}
            </span>
            <div className="k-chat-activity__row-body">
              <span className="k-chat-activity__label">{s.label}</span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * @param {object} props
 * @param {import("./types.js").Message} props.msg The assistant message whose thinking, tool rows, steps and compaction state the line summarizes.
 */
function ChatActivity({ msg }) {
  const [open, setOpen] = React.useState(false);
  const listId = React.useId();

  const tools = msg.tools || [];
  const steps = msg.steps || [];
  const thought = !!msg.thinking;
  const hasList = thought || tools.length > 0 || steps.length > 0;
  const work = currentWork(msg);
  useTick(!!work && tools.some((t) => t.state === "pending"));
  const now = Date.now();

  if (!work && !hasList) return null;

  const duration = !work && msg.startedAt && msg.endedAt && msg.endedAt >= msg.startedAt
    ? formatDuration(msg.endedAt - msg.startedAt) : null;
  const done = work ? null : summarize(thought, tools);

  const lead = work
    ? <Spinner size={12} />
    : <Icon name={open ? "chevron-down" : "chevron-right"} size={13} strokeWidth={2.2} />;
  const words = (
    <>
      <span className="k-chat-activity__text" role={work ? "status" : undefined}>
        {work ? work.label : done.words}
      </span>
      {work && work.count && <span className="k-chat-activity__aside">· {work.count}</span>}
      {work && work.since && <span className="k-chat-activity__aside">· {formatDuration(Math.max(0, now - work.since))}</span>}
      {done && done.failed > 0 && <span className="k-chat-activity__failed">· {done.failed} failed</span>}
      {duration && <span className="k-chat-activity__aside">· {duration}</span>}
    </>
  );

  return (
    <div className={"k-chat-activity" + (work ? " k-chat-activity--working" : "") + (open ? " k-chat-activity--open" : "")}>
      {hasList ? (
        <Button variant="ghost" size="xs" className="k-chat-activity__toggle" icon={lead}
          aria-expanded={open} aria-controls={open ? listId : undefined}
          onClick={() => setOpen((o) => !o)}>
          {words}
        </Button>
      ) : (
        <div className="k-chat-activity__toggle k-chat-activity__toggle--static">{lead}{words}</div>
      )}
      {open && hasList && <ActivityList id={listId} msg={msg} now={now} />}
    </div>
  );
}

export { ChatActivity };
