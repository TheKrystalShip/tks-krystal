// ChatActivity — the one line above an answer that says what the assistant did to produce it: its
// thinking, the calls it made and the steps a long-running tool reported, drawn as a single line that
// opens to a list.
//
// It has three states. Working: a spinner and the call in hand by its title ("Console of DeepCave"),
// with how long it has run, or "Thinking" before anything has arrived. Done: what the work came to — the
// skill it followed, the calls counted by kind, any that failed and any that were refused and so not run — and how
// long the turn took. Open: the list, one row per thing done. An answer reached with no thinking and no calls has no line at all.
//
// A row is a call: its mark (running, done, failed, refused, or a loaded skill), its title with the
// values that came from its arguments in bold, the tool's own line on what came of it, and its time. The
// title and the outcome run on as one text that wraps in a narrow column, with the time on its first
// line. The text the model read sits folded behind the row, without the harness's frame around what it quotes (quotes.js),
// and opens on its tail; a short text with no outcome line stands in for one, and a failure shows its reason in place.
//
// A call whose result the product draws as a card (`renderCard`) carries the card mark beside its chevron and opens to
// that card: the card is the call's evidence, kept in its row rather than under the answer. The braces in the card's
// head switch the fold to the raw result, the structured result as the tool returned it with the text the model read
// under it, and Card switches back; Copy takes both. Nothing in the list opens on its own.
//
// A call that made a change or an edit (changes.js) is that change's place in the answer: its row
// carries the lines it added and removed, how it ended once the changes dock decided it, and its diff
// behind the fold; pressing the counts of an undecided one opens the dock at it. The folded line counts
// those calls as edits, with their lines, rather than by their class.
//
// A call the conversation's own rules let run without asking says so after its outcome, " · allowed here", so a change
// nobody was asked about is never silent.
//
// A command still running stands open at what it prints, with Stop, which ends it alone (`shell`); one the person stopped
// says so.
//
// A call that handed work to a sub-agent reads "Asked a sub-agent: the prompt" (a follow-up, "Asked Backups again: the
// prompt"), and one that was refused "Could not ask a sub-agent" with its reason after it; the sub-agent itself is a
// card under the answer.
//
// Past conversations the harness or the assistant searched read "Looked through past conversations", on the folded line and in the
// list, where a call names what it looked for and how much it found.
//
// A call to the todo tool is a row like any other, compact: its title and what it left ("2 of 4 done"),
// opening to that call's list. The calls are counted on the folded line as list updates, however many
// the turn made, and the list itself stands in the drawer over the composer (ChatChangesDock).
//
// The turn's duration is the answer's own `endedAt − startedAt`, taken where the turn was watched or
// recorded; a turn with either stamp missing shows none rather than one measured from the wrong moment.

import React from "react";

import { Button } from "@thekrystalship/krystal";
import { Icon } from "@thekrystalship/krystal";
import { IconButton } from "@thekrystalship/krystal";
import { Spinner } from "@thekrystalship/krystal";
import { copyText } from "@thekrystalship/krystal";
import { TaskList } from "@thekrystalship/krystal";
import { TODOWRITE, TODO_LABELS, todoItems, todoOutcome } from "./todos.js";
import { SecretText } from "./SecretText.jsx";
import { skillTitle } from "./conversation.js";
import { ChangeCount, ChatChangeDiff } from "./ChatChanges.jsx";
import { ChatCardRawContext } from "./ChatCard.jsx";
import { changeStanding, changeWords, editTotals } from "./changes.js";
import { GENERATE_IMAGE, stepWords } from "./pictures.js";
import { withoutFrame } from "./quotes.js";
import { SUBAGENT_TOOL, subagentRowWords } from "./subagents.js";
import { SEARCH_CONVERSATIONS } from "./past.js";
import { CommandOutput, PrintedText, StopCommand } from "./ChatShell.jsx";
import { commandOf, commandRuns } from "./shell.js";

// The tool that runs a command.
const SHELL = "shell";

// The lines of a call's text shown when its fold opens; the rest wait behind "Show all".
const TAIL_LINES = 12;

// A text short enough to stand on the row in place of an outcome line.
function isShort(text) {
  return !!text && text.length <= 80 && !text.includes("\n");
}

function plural(n, one, many) { return n + " " + (n === 1 ? one : many); }

// What a call of each class is counted as on the folded line.
const ANY_KIND = ["tool", "tools"];
const KIND_WORDS = {
  read: ["read", "reads"],
  search: ["search", "searches"],
  fetch: ["page fetched", "pages fetched"],
  write: ["change", "changes"],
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

// What the entries put beside the message were: the person's memory, the agent's knowledge, or both.
function usedWords(memories) {
  const own = memories.some((m) => !m.knowledge);
  const known = memories.some((m) => m.knowledge);
  return own && known ? "Used your memory and the knowledge" : known ? "Used the knowledge" : "Used your memory";
}

// What a search of the person's other conversations with the assistant is called, whoever began it.
const LOOKED = "Looked through past conversations";

// The folded line's words for a finished turn: the skill it followed, whether it thought, its calls by
// kind, how many failed, how many were refused and not run, how many a hook stopped, the last check that had the answer written again, and the edits it made with
// their lines.
/** @param {(row: any) => boolean} [stoppedByPerson] */
function summarize(thought, tools, changes, memories, rewrites, past, stoppedByPerson = (_row) => false) {
  const parts = [];
  // The entries put beside the message came before anything the model did.
  if (memories.length) parts.push(usedWords(memories));
  if (past.length || tools.some((t) => t.tool === SEARCH_CONVERSATIONS)) parts.push(parts.length ? LOOKED[0].toLowerCase() + LOOKED.slice(1) : LOOKED);
  const skills = tools.filter((t) => t.skill);
  if (skills.length) parts.push(skillTitle(skills[skills.length - 1].skill.name));
  if (thought) parts.push(parts.length ? "thought" : "Thought");
  const counts = new Map();
  const edits = [];
  let drew = 0;
  let listed = 0;
  let handed = 0;
  for (const t of tools) {
    if (t.skill || t.tool === SEARCH_CONVERSATIONS) continue;
    if (t.tool === SUBAGENT_TOOL) { if (t.state === "done") handed++; continue; }
    if (t.tool === TODOWRITE) { listed++; continue; }
    // A picture is counted as drawn, not as a change.
    if (t.tool === GENERATE_IMAGE) { if (t.state === "done") drew++; continue; }
    const change = changes && changes.get(t.id);
    if (change) { edits.push(change); continue; }
    const words = KIND_WORDS[t.cls] || ANY_KIND;
    counts.set(words, (counts.get(words) || 0) + 1);
  }
  for (const [[one, many], n] of counts) parts.push(parts.length ? plural(n, one, many) : "Used " + plural(n, one, many));
  if (drew) parts.push(parts.length ? plural(drew, "picture", "pictures") : "Drew " + plural(drew, "picture", "pictures"));
  if (listed) parts.push(parts.length ? plural(listed, "list update", "list updates") : "Made " + plural(listed, "list update", "list updates"));
  if (handed) parts.push(parts.length ? "asked " + plural(handed, "sub-agent", "sub-agents") : "Asked " + plural(handed, "sub-agent", "sub-agents"));
  const isStopped = (t) => !!t.hook || stoppedByPerson(t);
  const failed = tools.filter((t) => !isStopped(t) && t.state === "failed").length;
  const notRun = tools.filter((t) => !isStopped(t) && t.state === "refused").length;
  const stopped = tools.filter(isStopped).length;
  const again = rewrites.length ? rewrites[rewrites.length - 1].title : null;
  const made = edits.length ? { count: edits.length, totals: editTotals(edits.flatMap((c) => c.edits || [])) } : null;
  // Memory alone says how many entries it was.
  if (parts.length === 1 && memories.length && !made) parts.push(memories.every((m) => m.knowledge) ? plural(memories.length, "section", "sections") : plural(memories.length, "entry", "entries"));
  return { words: parts.join(" · "), failed, notRun, stopped, again, edits: made };
}

// What the turn is doing right now, or null once it is only writing (or finished). A tool's own step
// is more specific than the call, and either is more specific than the thinking.
function currentWork(msg, waits) {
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
    // Several calls in flight at once is the one case where "which of how many" is known. A picture
    // being drawn counts its steps.
    const done = tools.length - pending.length;
    const drawing = pending[0].tool === GENERATE_IMAGE ? stepWords(msg.pictures) : null;
    return {
      label: pending[0].skill ? "Skill " + skillTitle(pending[0].skill.name) : pending[0].label || "Working",
      count: drawing || (pending.length > 1 ? (done + 1) + " of " + tools.length : null),
      since: pending[0].startedAt,
    };
  }
  if (!msg.content && !msg.error && !msg.endedAt && !msg.recorded && !waits) return { label: "Thinking" };
  return null;
}

// Whether the person stopped the command a call ran while it was waited for.
function commandStopped(shell, row) {
  const command = shell ? commandOf(shell.commands, row) : null;
  return !!command && !command.background && command.end === "stopped-by-person";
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

// A command the assistant's service refused. A command's title is the command itself, which reads as one that ran, so its
// row says it did not.
const isNotRun = (row) => row.state === "refused" && row.tool === SHELL && !row.hook;

function RowMark({ row, standing }) {
  if (row.state === "pending" || standing === "deciding") return <Spinner size={10} />;
  if (standing === "undone") return <Icon name="undo-2" size={11} strokeWidth={2.4} />;
  if (standing === "failed") return <Icon name="x" size={11} strokeWidth={2.6} />;
  if (standing) return <Icon name="pen-line" size={11} strokeWidth={2.2} />;
  if (row.state === "failed" || isNotRun(row)) return <Icon name="x" size={11} strokeWidth={2.6} />;
  if (row.state === "refused") return <Icon name="ban" size={11} strokeWidth={2.4} />;
  if (row.skill) return <Icon name="book-open" size={11} strokeWidth={2.2} />;
  if (row.subagent) return <Icon name="git-fork" size={11} strokeWidth={2.2} />;
  return <Icon name="check" size={11} strokeWidth={2.4} />;
}

// The text the model read, from its tail, with the rest behind a press.
/**
 * @param {object} props
 * @param {string} [props.id] The id the row's toggle controls, when the fold is the whole of what it opens.
 * @param {string} props.text The text, drawn from its tail.
 */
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
      <pre className="k-chat-activity__block"><SecretText text={hidden > 0 ? lines.slice(hidden).join("\n") : text} /></pre>
    </div>
  );
}

// A structured result as text: JSON set out over lines, or the text itself when it is one.
function rawText(card) {
  if (typeof card === "string") return card;
  try { return JSON.stringify(card, null, 2); } catch { return String(card); }
}

// A call's raw result in its card's place: the result as the tool returned it, then the text the model read when that
// says something else, each from its tail; Card goes back to the card and Copy takes both.
function RawFold({ id, row, onCard }) {
  const [copied, setCopied] = React.useState(null);
  React.useEffect(() => {
    if (copied === null) return undefined;
    const t = setTimeout(() => setCopied(null), 2000);
    return () => clearTimeout(t);
  }, [copied]);
  const result = rawText(row.card);
  const read = row.summary && row.summary !== result ? row.summary : null;
  return (
    <div className="k-chat-activity__raw" id={id}>
      <Fold text={result} />
      {read && <span className="k-chat-activity__raw-label">Text the model read</span>}
      {read && <Fold text={read} />}
      <div className="k-chat-activity__raw-bar">
        <Button variant="ghost" size="xs" icon="panel-top" onClick={onCard}>Card</Button>
        <Button variant="ghost" size="xs" icon={copied === true ? "check" : "copy"}
          onClick={() => copyText(read ? result + "\n\n" + read : result).then(setCopied)}>
          {copied === true ? "Copied" : copied === false ? "Couldn’t copy" : "Copy"}
        </Button>
      </div>
    </div>
  );
}

// What a change's row says after its counts once it is decided, or while a decision is carried out.
function ChangeEnded({ change, standing }) {
  if (standing === "undecided") return null;
  return (
    <span className={"k-chat-activity__ended k-chat-activity__ended--" + standing}
      role={standing === "deciding" ? "status" : undefined}>
      {" · " + (standing === "deciding" && change.progress ? change.progress : changeWords(change, standing).toLowerCase())}
    </span>
  );
}

function ToolRowItem({ row, now, change, onOpenChange, renderCard, shell }) {
  const [pressed, setPressed] = React.useState(/** @type {boolean | null} */ (null));
  // The command this call runs, once it has run for a moment: its row stands open at what it prints until it ends.
  const command = shell ? commandOf(shell.commands, row) : null;
  const working = row.state === "pending" && !!command && !command.background && commandRuns(command);
  const open = pressed ?? working;
  const setOpen = () => setPressed(!open);
  const [raw, setRaw] = React.useState(false);
  const foldId = React.useId();
  const standing = change ? changeStanding(change) : null;
  const edits = (change && change.edits) || [];
  const pending = row.state === "pending";
  const failed = row.state === "failed" || row.state === "refused";
  const summary = withoutFrame(row.summary || "");
  const notRun = isNotRun(row);
  // What stands on the row after the title: the tool's own outcome, else a text short enough to.
  const todos = row.todos && row.todos.length ? row.todos : null;
  const handed = !!row.subagent;
  // A refused sub-agent call says why on its row; a call that went through has nothing more to read.
  const stoppedByThem = commandStopped(shell, row);
  const inline = stoppedByThem ? "stopped by you" : row.hook ? "stopped by " + row.hook.title
    : handed ? (failed && summary ? summary : null)
    : row.outcome || (todos ? todoOutcome(todos) : null) || (!failed && isShort(summary) ? summary : null);
  // A failure's reason stands under the title when it is short; anything else longer is folded.
  const reason = !row.hook && !handed && failed && summary && isShort(summary) ? summary : null;
  // The product's card for the call's result, which the fold opens to in place of what the model read.
  const card = !pending && !edits.length && !todos && !handed && renderCard ? renderCard(row) : null;
  const printed = row.printed || row.tool === SHELL;
  // The todo list is the call's own text: its list opens in place of what the model read.
  const folded = card || edits.length || row.todos || handed ? null : !pending && summary && summary !== inline && summary !== reason ? summary : null;
  const foldable = working || edits.length > 0 || !!folded || !!todos || !!card;
  const showRaw = React.useCallback(() => setRaw(true), []);
  // A decided change's own words under the row: why it failed, or what undoing it left.
  const changeNote = change && (standing === "failed" || standing === "undone") && change.outcome ? change.outcome : null;
  const totals = change ? editTotals(edits) : null;
  const time = pending
    ? (row.startedAt ? formatDuration(Math.max(0, now - row.startedAt)) : null)
    : (row.durationMs && !row.skill ? formatCallTime(row.durationMs) : null);
  const stateClass = stoppedByThem ? " k-is-undone" : pending || standing === "deciding" ? " k-is-active"
    : row.state === "failed" || notRun || standing === "failed" ? " k-is-failed"
    : row.state === "refused" ? " k-is-refused" : standing === "undone" ? " k-is-undone" : " k-is-done";

  return (
    <li className={"k-chat-activity__row" + stateClass + (row.skill ? " k-chat-activity__row--skill" : "")
      + (change ? " k-chat-activity__row--change" : "")}>
      <span className="k-chat-activity__mark">{stoppedByThem ? <Icon name="square" size={10} strokeWidth={2.4} /> : <RowMark row={row} standing={standing} />}</span>
      <div className="k-chat-activity__row-body">
        <div className="k-chat-activity__line">
          <span className="k-chat-activity__head">
            {row.skill ? (
              <span className="k-chat-activity__label">
                {"Skill "}<b className="k-chat-activity__value">{skillTitle(row.skill.name)}</b>
              </span>
            ) : handed ? (
              <span className="k-chat-activity__label k-chat-activity__label--asked" title={row.subagent.prompt}>{subagentRowWords(row)}</span>
            ) : (
              <Title
                label={notRun ? "Not run: " + row.label : row.past == null || row.state !== "done" ? row.label : row.past ? LOOKED + " for " + row.past : "Read on in a past conversation"}
                values={row.past ? [row.past] : row.values} />
            )}
            {row.skill && row.skill.file && <span className="k-chat-activity__detail"> · {baseName(row.skill.file)}</span>}
            {!row.skill && inline && <span className="k-chat-activity__detail"> · {inline}</span>}
            {row.allowedHere && <span className="k-chat-activity__detail"> · allowed here</span>}
            {change && (standing === "undecided" && onOpenChange ? (
              <button type="button" className="k-chat-activity__count" aria-haspopup="dialog"
                aria-label={"Open the changes at this one, " + totals.added + " added, " + totals.removed + " removed"}
                onClick={() => onOpenChange(change)}>
                <ChangeCount totals={totals} />
              </button>
            ) : (
              <span className="k-chat-activity__count"><ChangeCount totals={totals} /></span>
            ))}
            {change && <ChangeEnded change={change} standing={standing} />}
          </span>
          {card && <span className="k-chat-activity__card-mark"><Icon name="panel-top" size={12} strokeWidth={2} /></span>}
          {foldable && (
            <IconButton variant="ghost" size="xs" className="k-chat-activity__fold-toggle"
              icon={open ? "chevron-down" : "chevron-right"}
              label={edits.length ? (open ? "Hide the diff" : "Show the diff")
                : todos ? (open ? "Hide the list" : "Show the list")
                : card ? (open ? "Hide the card" : "Show the card")
                : working || printed ? (open ? "Hide the output" : "Show the output")
                : open ? "Hide what it read" : "Show what it read"}
              aria-expanded={open} aria-controls={open ? foldId : undefined}
              onClick={setOpen} />
          )}
          {working && shell.onStop && command.stoppable !== false && <StopCommand command={command} onStop={shell.onStop} />}
          {time && <span className="k-chat-activity__time">{time}</span>}
        </div>
        {reason && <div className="k-chat-activity__reason">{reason}</div>}
        {changeNote && <div className={"k-chat-activity__reason" + (standing === "undone" ? " k-chat-activity__reason--note" : "")}>{changeNote}</div>}
        {open && working && <CommandOutput id={foldId} command={command} read={shell.output} />}
        {open && folded && (printed ? <PrintedText id={foldId} text={folded} /> : <Fold id={foldId} text={folded} />)}
        {open && card && !raw && (
          <div className="k-chat-activity__card" id={foldId}>
            <ChatCardRawContext.Provider value={showRaw}>{card}</ChatCardRawContext.Provider>
          </div>
        )}
        {open && card && raw && <RawFold id={foldId} row={row} onCard={() => setRaw(false)} />}
        {open && todos && (
          <div className="k-chat-activity__todos" id={foldId}>
            <TaskList size="sm" items={todoItems(todos)} labels={TODO_LABELS} aria-label="The todo list as this call left it" />
          </div>
        )}
        {open && edits.length > 0 && (
          <div className="k-chat-activity__diffs" id={foldId}>
            {edits.map((edit, i) => <ChatChangeDiff key={i} edit={edit} />)}
          </div>
        )}
      </div>
    </li>
  );
}

// A step the harness took in the turn that is no call: a stop gate that sent the reply back over what was still open, a
// check that had the answer written again,
// or the turn picking up after a restart of the assistant. It stands after the calls that had answered by then.
function MarkRow({ mark }) {
  const gate = mark.kind === "gate";
  const rewrite = mark.kind === "rewrite";
  const open = gate && mark.open && mark.open.length ? mark.open : null;
  const label = rewrite ? "Answer written again" : !gate ? "Picked up where it left off after the assistant restarted"
    : open ? "Went on: " + plural(open.length, "item", "items") + " on its list " + (open.length === 1 ? "was" : "were") + " still open"
    : "Went on: its list was not finished";
  return (
    <li className={"k-chat-activity__row k-chat-activity__row--mark k-is-done"}>
      <span className="k-chat-activity__mark"><Icon name={rewrite ? "undo-2" : gate ? "list-checks" : "rotate-ccw"} size={11} strokeWidth={2} /></span>
      <div className="k-chat-activity__row-body">
        <div className="k-chat-activity__line">
          <span className="k-chat-activity__head">
            <span className="k-chat-activity__label">{label}</span>
            {open && <span className="k-chat-activity__detail"> · {open.join(", ")}</span>}
            {rewrite && <span className="k-chat-activity__detail"> · {mark.title}</span>}
          </span>
        </div>
      </div>
    </li>
  );
}

// The gates, rewrites and resumes of a turn, each with the number of calls that had answered before it.
function marksOf(msg) {
  return [
    ...(msg.gates || []).map((g) => ({ ...g, kind: "gate" })),
    ...(msg.rewrites || []).map((r) => ({ ...r, kind: "rewrite" })),
    ...(msg.resumes || []).map((r) => ({ ...r, kind: "resume" })),
  ];
}

// How an entry beside the message was found, as the harness ran its two searches.
const MATCH_WORDS = { words: "found by its words", meaning: "found by meaning", both: "found by its words and by meaning", link: "found by a link" };

function ActivityList({ id, msg, now, changes, onOpenChange, onOpenMemory, renderCard, shell }) {
  const tools = msg.tools || [];
  const steps = msg.steps || [];
  const memories = msg.memoryUses || [];
  const past = msg.pastFound || [];
  const marks = marksOf(msg);
  const marksAt = (i) => marks.filter((m) => (i < tools.length ? m.after === i : m.after >= i))
    .map((m, n) => <MarkRow key={"mark:" + i + ":" + n} mark={m} />);
  return (
    <ol className="k-chat-activity__list" id={id}>
      {memories.map((m) => (
        <li key={"memory:" + m.key} className="k-chat-activity__row k-chat-activity__row--memory">
          <span className="k-chat-activity__mark"><Icon name={m.knowledge ? "book-open" : "bookmark"} size={11} strokeWidth={2} /></span>
          <div className="k-chat-activity__row-body">
            <span className="k-chat-activity__label">
              {m.knowledge ? "Found in the knowledge: " : "Found in your memory: "}
              {onOpenMemory && !m.knowledge
                ? <button type="button" className="k-chat-activity__memory" onClick={() => onOpenMemory(m.key)}>{m.summary}</button>
                : <b>{m.summary}</b>}
            </span>
            <span className="k-chat-activity__detail">{" · " + (MATCH_WORDS[m.match] || MATCH_WORDS.words)}</span>
          </div>
        </li>
      ))}
      {past.length > 0 && (
        <li className="k-chat-activity__row k-is-done">
          <span className="k-chat-activity__mark"><Icon name="check" size={11} strokeWidth={2.4} /></span>
          <div className="k-chat-activity__row-body">
            <span className="k-chat-activity__label">{LOOKED}</span>
            <span className="k-chat-activity__detail">{" · " + past.length + " found"}</span>
          </div>
        </li>
      )}
      {msg.thinking && (
        <li className="k-chat-activity__row">
          <span className="k-chat-activity__mark"><Icon name="brain" size={11} strokeWidth={2} /></span>
          <div className="k-chat-activity__row-body">
            <span className="k-chat-activity__label">Thought</span>
            <p className="k-chat-activity__thought">{msg.thinking}</p>
          </div>
        </li>
      )}
      {tools.map((t, i) => (
        <React.Fragment key={(t.id || "t") + ":" + i}>
          {marksAt(i)}
          <ToolRowItem row={t} now={now} change={(changes && changes.get(t.id)) || null} onOpenChange={onOpenChange} renderCard={renderCard} shell={shell} />
        </React.Fragment>
      ))}
      {marksAt(tools.length)}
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
 * @param {Map<string | number, import("./types.js").Message>} [props.changes] The changes and edits the turn's calls made, by the id of the row of the call that made each.
 * @param {(msg: import("./types.js").Message) => void} [props.onOpenChange] Opens the changes dock at an undecided change, from its row's counts; absent, the counts are only read.
 * @param {(key: string) => void} [props.onOpenMemory] Opens a saved entry the turn's message was answered beside; absent, its summary is only read. A passage of the agent's knowledge is only read.
 * @param {(row: import("./types.js").ToolRow) => import("react").ReactNode} [props.renderCard] The product's card for a call's result, which its row opens to, or null for a call it draws none for.
 * @param {import("./types.js").ShellHandle} [props.shell] The conversation's commands: the row of one still running shows what it prints and may stop it.
 * @param {boolean} [props.waits] The answer waits for a form the person has not answered, so nothing is thought meanwhile.
 */
function ChatActivity({ msg, changes, onOpenChange, onOpenMemory, renderCard, shell, waits = false }) {
  const [open, setOpen] = React.useState(false);
  const listId = React.useId();

  const tools = msg.tools || [];
  const steps = msg.steps || [];
  const memories = msg.memoryUses || [];
  const past = msg.pastFound || [];
  const thought = !!msg.thinking;
  const hasList = thought || tools.length > 0 || steps.length > 0 || memories.length > 0 || past.length > 0 || marksOf(msg).length > 0;
  const work = currentWork(msg, waits);
  useTick(!!work && tools.some((t) => t.state === "pending"));
  const now = Date.now();

  if (!work && !hasList) return null;

  const duration = !work && msg.startedAt && msg.endedAt && msg.endedAt >= msg.startedAt
    ? formatDuration(msg.endedAt - msg.startedAt) : null;
  const done = work ? null : summarize(thought, tools, changes, memories, msg.rewrites || [], past, (t) => commandStopped(shell, t));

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
      {done && done.notRun > 0 && <span className="k-chat-activity__aside">· {done.notRun} not run</span>}
      {done && done.stopped > 0 && <span className="k-chat-activity__aside">· {done.stopped} stopped</span>}
      {done && done.again && <span className="k-chat-activity__aside k-chat-activity__aside--again">{(done.words ? "· answer" : "Answer") + " written again: " + done.again}</span>}
      {done && done.edits && (
        <span className="k-chat-activity__aside">
          {(done.words ? "· " : "Made ") + plural(done.edits.count, "edit", "edits") + " "}
          <ChangeCount totals={done.edits.totals} />
        </span>
      )}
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
      {open && hasList && <ActivityList id={listId} msg={msg} now={now} changes={changes} onOpenChange={onOpenChange} onOpenMemory={onOpenMemory} renderCard={renderCard} shell={shell} />}
    </div>
  );
}

export { ChatActivity };
