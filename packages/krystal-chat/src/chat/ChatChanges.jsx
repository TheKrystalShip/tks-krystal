// What a change or an edit looks like in the chat (see changes.js for the two kinds). In the answer
// each is the row of the call that made it, in the turn's activity list (ChatActivity); one whose call
// has no row there is a compact row of its own (ChatChange): a pencil, what it does, what it edits, and
// how many lines go in and out; pressed while undecided it opens the changes dock at it, and once
// decided it says how it ended and opens to its diff. The dock (ChatChangesDock) stands on top of the composer while any of
// the conversation's is undecided, for as long as that lasts: collapsed, a row counting them with Keep
// all and Undo all; pulled up or tapped, a sheet of every one with its diff and its own Keep and Undo,
// the decided ones folded below with how they ended.
//
// Pictures the assistant has drawn and the person has not yet decided stand in the same dock: the row counts
// them beside the changes, Keep all keeps both and the second action undoes the changes and discards the
// pictures, and the sheet holds a row for each picture (a thumbnail, its prompt and meta, Keep, Discard and
// the one button that opens the form on its job) under the changes, with the kept ones folded below.
//
// The monitors standing in the conversation stand in the same dock, before the rules: each with what it watches, until
// when, what its last check showed, and Stop. Closed, the bar counts them and names the latest check.
//
// The conversation's own rules stand in the same dock, last: one switch per permission the product asks about, then
// one for every ask in the conversation, each applied as it is switched. Closed, the bar counts the ones allowed; the
// dock stands while any is allowed, or while the composer's Rules here button holds it open.
//
// The questions a reading of something the person shared asks (keep it until the day it found, with a reminder the day
// before) stand in the same dock, first, under Memory: each with the day as its primary answer, full width, and Another
// day and No last day beside each other under it. A Remember's confirmation takes the bar for the six seconds it stands
// ("Remembered", with Edit and Undo), and gives it back.
//
// The chat's words for a change are its own; what a change is called comes from the caller as
// `title`, with `marks`, the argument values in it (the subject, the target) drawn in bold.

import React from "react";
import { Button, DatePicker, DockHandle, Icon, IconButton, Spinner, TaskList, Toggle, useDockDrag } from "@thekrystalship/krystal";
import { canCancel, canSteer, cancelLabel, heldWords } from "./ChatInbox.jsx";
import { sourceIcon, sourceWords } from "./wakes.js";
import { heldText } from "./subagents.js";
import { TODO_LABELS, todoItems, todoOutcome, todosFinished } from "./todos.js";
import { ChatDiff } from "./ChatDiff.jsx";
import { PictureThumb } from "./ChatPictures.jsx";
import { sizeWords } from "./pictures.js";
import { baseName, clockOf } from "./ChatMessageParts.jsx";
import { changeStanding, changeWords, editTotals, numberedDiff } from "./changes.js";
import { EVERY_ASK } from "./rules.js";
import { draftCount, draftsWords, keptDrafts } from "./knowledge.js";
import { dayWords } from "./memories.js";
import { useStop } from "./ChatMonitors.jsx";
import { CommandOutput, StopCommand, useNow } from "./ChatShell.jsx";
import { commandLine, spanWords } from "./shell.js";
import { subagentState } from "./subagents.js";
import { monitorIcon, monitorProgress, monitorStanding, monitorUntil, stopWords } from "./monitors.js";
import { momentWords } from "./moments.js";

const OPEN_SHARE = 0.75; // the open sheet stands at most this share of the room above the composer

/**
 * The title with each of `marks` found in it drawn in bold.
 * @param {object} props
 * @param {string} props.title
 * @param {string[]} [props.marks]
 */
function ChangeTitle({ title, marks }) {
  const found = (marks || []).filter((m) => typeof m === "string" && m && title.includes(m));
  if (!found.length) return <>{title}</>;
  const parts = [];
  let rest = title;
  let key = 0;
  while (rest) {
    let at = -1;
    let hit = "";
    for (const m of found) {
      const i = rest.indexOf(m);
      if (i >= 0 && (at < 0 || i < at || (i === at && m.length > hit.length))) { at = i; hit = m; }
    }
    if (at < 0) { parts.push(rest); break; }
    if (at > 0) parts.push(rest.slice(0, at));
    parts.push(<b key={key++}>{hit}</b>);
    rest = rest.slice(at + hit.length);
  }
  return <>{parts}</>;
}

/**
 * Lines added and removed, as `+A −D`.
 * @param {object} props
 * @param {{ added: number, removed: number }} props.totals
 */
function ChangeCount({ totals }) {
  return (
    <span className="k-chat-change__count"
      title={totals.added + " line" + (totals.added === 1 ? "" : "s") + " added, " + totals.removed + " removed"}>
      <span className="k-chat-change__added">{"+" + totals.added}</span>
      {" "}
      <span className="k-chat-change__removed">{"−" + totals.removed}</span>
    </span>
  );
}

/**
 * One edit's diff, numbered as the file numbers its lines.
 * @param {object} props
 * @param {import("./types.js").ChangeEdit} props.edit
 */
function ChatChangeDiff({ edit }) {
  const rows = React.useMemo(() => numberedDiff(edit), [edit]);
  return <ChatDiff rows={rows} label={"Changes to " + baseName(edit.path)} numbered />;
}

/** @param {import("./types.js").Message} msg */
const pathsOf = (msg) => (msg.edits || []).map((e) => e.path).filter(Boolean).join(", ");

/**
 * What a change came to, as one line: how it ended (Kept, Undone, Applied, Discarded, or a failure with the reason), or what is being done to it with its latest step.
 * @param {object} props
 * @param {import("./types.js").Message} props.msg
 * @param {import("./types.js").ChangeStanding} props.standing
 */
function ChangeEnd({ msg, standing }) {
  if (standing === "undecided") return null;
  if (standing === "deciding") {
    return (
      <div className="k-chat-change__end k-chat-change__end--deciding" role="status">
        <Spinner size={12} />
        <span className="k-chat-change__note">{msg.progress || changeWords(msg, standing)}</span>
      </div>
    );
  }
  return (
    <div className={"k-chat-change__end k-chat-change__end--" + standing}>
      {standing === "kept" && <Icon name="check" size={12} strokeWidth={2.6} />}
      <span className="k-chat-change__state">{changeWords(msg, standing)}</span>
      {msg.outcome && <span className="k-chat-change__note">{"· " + msg.outcome}</span>}
    </div>
  );
}

/**
 * The head every change is drawn with: a pencil, its title over the paths it edited, and its line count.
 * @param {object} props
 * @param {string} props.title
 * @param {string[]} [props.marks]
 * @param {import("./types.js").Message} props.msg
 * @param {import("./types.js").ChangeStanding} props.standing
 * @param {import("react").ReactNode} [props.end] What stands at the right in place of the line count.
 */
function ChangeHead({ title, marks, msg, standing, end }) {
  const totals = editTotals(msg.edits);
  const paths = pathsOf(msg);
  return (
    <>
        <span className={"k-chat-change__pen" + (standing === "undone" ? " k-chat-change__pen--muted" : "")}>
          <Icon name={standing === "undone" ? "undo-2" : "pen-line"} size={14} strokeWidth={2} />
        </span>
        <span className="k-chat-change__titles">
          <span className="k-chat-change__title"><ChangeTitle title={title} marks={marks} /></span>
          {paths && <span className="k-chat-change__path">{paths}</span>}
        </span>
        {end !== undefined ? end : <ChangeCount totals={totals} />}
    </>
  );
}

/**
 * A change in the answer: one compact row. Undecided, pressing it opens the dock at it; decided, it says how it ended and opens to its diff.
 * @param {object} props
 * @param {import("./types.js").Message} props.msg The `command` entry whose `kind` is `change` or `edit`.
 * @param {string} props.title What was done, in a few words.
 * @param {string[]} [props.marks] The argument values in the title, drawn in bold.
 * @param {(msg: import("./types.js").Message) => void} [props.onOpen] Opens the dock at this change; absent, an undecided change opens to its diff like a decided one.
 */
function ChatChange({ msg, title, marks, onOpen }) {
  const standing = changeStanding(msg);
  const [shown, setShown] = React.useState(false);
  const head = <ChangeHead title={title} marks={marks} msg={msg} standing={standing} />;
  const edits = msg.edits || [];
  return (
    <div className={"k-chat-change k-chat-change--" + standing}>
      {standing === "undecided" && onOpen ? (
        <button type="button" className="k-chat-change__head" aria-haspopup="dialog" onClick={() => onOpen(msg)}>{head}</button>
      ) : edits.length ? (
        <button type="button" className="k-chat-change__head" aria-expanded={shown} onClick={() => setShown(!shown)}>{head}</button>
      ) : (
        <div className="k-chat-change__head">{head}</div>
      )}
      {shown && edits.map((edit, i) => <ChatChangeDiff key={i} edit={edit} />)}
      <ChangeEnd msg={msg} standing={standing} />
    </div>
  );
}

/**
 * @typedef {object} ChangesDockItem
 * @property {import("./types.js").Message} msg The change's `command` entry.
 * @property {string} title What was done, in a few words.
 * @property {string[]} [marks] The argument values in the title, drawn in bold.
 */

/**
 * What the drawer holds besides changes and pictures: the conversation's inbox and the assistant's todo list.
 * @typedef {object} DockHeld
 * @property {import("./types.js").PendingInput[]} inputs What the conversation's inbox holds, oldest first.
 * @property {(inputId: string) => void} [onSendNow] Sends a waiting message into the running answer; absent, it only waits.
 * @property {(inputId: string) => void} onWait Has a message sent now wait for the answer instead.
 * @property {(inputId: string) => void} onCancel Cancels a held message.
 * @property {boolean} [unattended] The running turn is one nobody started, which a waiting message waits for.
 */

/**
 * The conversation's own rules, as the drawer offers them.
 * @typedef {object} DockRules
 * @property {import("./types.js").ConversationRule[]} rules The permissions the product asks about, in its order, then `*`.
 * @property {(permission: string, allowed: boolean) => void} onSet Allows one rule or takes it back.
 * @property {Record<string, string>} [failed] Why a rule's last change did not go through, by permission.
 * @property {boolean} [asked] The person opened the drawer at this section, which stands until the drawer closes even with no rule allowed.
 */

/**
 * What the bar says of the rules allowed, or null when none is.
 * @param {import("./types.js").ConversationRule[]} rules
 * @returns {string | null}
 */
function rulesWords(rules) {
  if (rules.some((r) => r.permission === EVERY_ASK && r.allowed)) return "Every ask allowed here";
  const n = rules.filter((r) => r.permission !== EVERY_ASK && r.allowed).length;
  return n ? n + (n === 1 ? " rule" : " rules") + " here" : null;
}

/**
 * One rule's row: what it lets happen, what happens otherwise, and its switch.
 * @param {object} props
 * @param {import("./types.js").ConversationRule} props.rule
 * @param {DockRules} props.rules
 */
function RuleRow({ rule, rules }) {
  const every = rule.permission === EVERY_ASK;
  const title = every ? "Allow every ask in this conversation" : rule.title;
  const failed = rules.failed && rules.failed[rule.permission];
  const sub = failed || (every ? "Nothing here waits for you" : rule.allowed ? null : "Otherwise asks you each time");
  return (
    <div className="k-chat-changes__row k-chat-changes__rule">
      <span className="k-chat-changes__titles">
        <span className="k-chat-changes__rule-title">{title}</span>
        {sub && (
          <span className={"k-chat-changes__rule-sub" + (failed ? " k-chat-changes__rule-sub--error" : "")} role={failed ? "alert" : undefined}>
            {sub}
          </span>
        )}
      </span>
      <Toggle on={rule.allowed} label={title} onChange={(next) => rules.onSet(rule.permission, next)} />
    </div>
  );
}

/**
 * The drawer joined to the top of the composer's box, the one thing that stands over the composer: the conversation's
 * held messages, the assistant's todo list, and the changes and pictures that wait on the person, each a section of its
 * sheet in that order. Drawn while any of them has something, gone once none has. It renders the scrim and then the
 * dock, and stands directly above the box, in a positioned composer inside a positioned frame.
 * @param {object} props
 * @param {ChangesDockItem[]} props.changes Every change and edit in the conversation, oldest first.
 * @param {(msg: import("./types.js").Message) => unknown} props.onKeep Keeps one change; Keep all waits on what it returns before the next, oldest first, and stops at the first that resolves to `failed` or rejects.
 * @param {(msg: import("./types.js").Message) => unknown} props.onUndo Undoes one change; Undo all waits on what it returns before the next, newest first.
 * @param {boolean} props.open Whether the sheet is open.
 * @param {(open: boolean) => void} props.onOpenChange Called with `true` when the sheet opens and `false` when it closes.
 * @param {string | null} [props.at] The `cmdId` of the change the sheet opens at.
 * @param {DockPictures} [props.pictures] The pictures the assistant drew that wait on the person.
 * @param {DockHeld} [props.held] The conversation's held messages and what may be done with them.
 * @param {import("./types.js").TodoItem[] | null} [props.todos] The assistant's todo list, its newest `todowrite`; null or absent when it has none.
 * @param {DockRules} [props.rules] The conversation's own rules; absent where the assistant offers none.
 * @param {DockNotice | null} [props.notice] A Remember's confirmation, which holds the bar while it stands.
 * @param {DockMemory | null} [props.memory] The questions about the person's memory, which stand first.
 * @param {DockKnowledge | null} [props.knowledge] The write-ups of the agent's knowledge waiting to be confirmed, for the people who manage it.
 * @param {DockWatching | null} [props.watching] The conversation's monitors; the standing ones are drawn.
 * @param {DockRunning | null} [props.running] The commands that go on after their answers and the sub-agents at work; the monitors stand with them while there are any.
 * @param {DockForms | null} [props.forms] What an agent waits for the person to fill in.
 */
function ChatChangesDock({ changes, onKeep, onUndo, open, onOpenChange, at, pictures, held, todos, rules, notice, memory, knowledge, watching, running, forms }) {
  const items = changes.map((c) => ({ ...c, standing: changeStanding(c.msg) }));
  const asks = memory ? memory.asks : [];
  const writeUps = knowledge ? knowledge.writeUps : [];
  const undecided = items.filter((c) => c.standing === "undecided");
  const drawn = pictures ? pictures.undecided : [];
  const inputs = held ? held.inputs : [];
  const list = todos && todos.length ? todos : null;
  const ruled = !!rules && (rules.asked || !!rulesWords(rules.rules));
  const watched = watching ? watching.monitors.filter(monitorStanding) : [];
  const runs = !!running && (running.commands.length > 0 || running.subagents.length > 0);
  const formed = !!forms && forms.waiting.length > 0;
  const pending = items.some((c) => c.standing === "undecided" || c.standing === "deciding") || drawn.length > 0
    || inputs.length > 0 || !!list || ruled || asks.length > 0 || writeUps.length > 0 || !!notice || watched.length > 0 || runs || formed;
  React.useEffect(() => {
    if (!pending && open) onOpenChange(false);
  }, [pending, open, onOpenChange]);
  if (!pending) return null;
  return <ChangesDockPanel items={items} undecided={undecided} onKeep={onKeep} onUndo={onUndo}
    open={open} onOpenChange={onOpenChange} at={at} pictures={pictures} held={held} todos={list}
    rules={ruled ? rules : null} notice={notice || null} running={runs ? running : null} forms={formed ? forms : null} memory={asks.length > 0 ? memory : null}
    knowledge={writeUps.length > 0 ? knowledge : null} watching={watched.length > 0 ? { ...watching, monitors: watched } : null} />;
}

/**
 * The conversation's monitors the dock holds, and stopping one.
 * @typedef {object} DockWatching
 * @property {import("./types.js").MonitorInfo[]} monitors The conversation's monitors; the dock draws those that stand.
 * @property {(monitor: import("./types.js").MonitorInfo) => Promise<unknown>} [onStop] Stops one; absent, the rows offer no Stop.
 */

/**
 * The conversation's commands and sub-agents the dock holds while they work, and what may be done with each.
 * @typedef {object} DockRunning
 * @property {import("./types.js").ShellCommand[]} commands The commands that go on after their answers.
 * @property {import("./types.js").ShellHandle} [shell]
 * @property {import("./types.js").SubagentInfo[]} subagents The sub-agents at work.
 * @property {import("./types.js").SubagentHandle} [handle]
 */

/**
 * The forms that wait on the person, and the way to one where it stands.
 * @typedef {object} DockForms
 * @property {import("./types.js").Message[]} waiting
 * @property {(msg: import("./types.js").Message) => void} onShow
 */

/**
 * One thing at work, as a row of the drawer: its icon, its name, how it stands, and what may be done with it.
 * @param {object} props
 * @param {string} props.icon
 * @param {import("react").ReactNode} props.title
 * @param {string} props.name for a screen reader
 * @param {string} props.words
 * @param {string | null} [props.failed]
 * @param {import("react").ReactNode} props.actions
 * @param {import("react").ReactNode} [props.children] What stands under the row.
 */
function RunRow({ icon, title, name, words, failed, actions, children }) {
  return (
    <div className="k-chat-changes__item k-chat-changes__run" data-run="" tabIndex={-1} role="group" aria-label={name}>
      <div className="k-chat-changes__row">
        <span className="k-chat-change__pen"><Icon name={icon} size={14} strokeWidth={2} /></span>
        <span className="k-chat-changes__titles">
          <span className="k-chat-change__title">{title}</span>
          <span className="k-chat-changes__words">{words}</span>
        </span>
        <span className="k-chat-changes__actions">{actions}</span>
      </div>
      {failed && <p className="k-chat-changes__outcome k-chat-changes__outcome--failed" role="alert">{failed}</p>}
      {children}
    </div>
  );
}

function CommandRow({ command, shell }) {
  const [shown, setShown] = React.useState(false);
  const now = useNow(true);
  return (
    <RunRow icon="square-terminal" title={<code>{commandLine(command)}</code>} name={commandLine(command)} words={command.startedAt ? spanWords(now - Date.parse(command.startedAt)) : "Running"}
      actions={shell && (
        <>
          <Button variant={shown ? "secondary" : "ghost"} size="xs" aria-expanded={shown} onClick={() => setShown((s) => !s)}>Output</Button>
          {shell.onStop && command.stoppable !== false && <StopCommand command={command} onStop={shell.onStop} />}
        </>
      )}>
      {shown && shell && <CommandOutput command={command} read={shell.output} />}
    </RunRow>
  );
}

function SubagentRow({ sub, handle }) {
  const { busy, failed, stop } = useStop(sub, handle && handle.onStop);
  const { words } = subagentState(sub, undefined, handle && handle.waitsFor ? handle.waitsFor(sub) : null);
  return (
    <RunRow icon="git-fork" title={sub.description} name={sub.description} words={words} failed={failed}
      actions={handle && (
        <>
          {handle.onOpen && <Button variant="ghost" size="xs" onClick={() => handle.onOpen(sub)}>Open</Button>}
          {handle.onStop && sub.turnId && <Button variant="ghost" size="xs" busy={busy} aria-label={"Stop " + sub.description} onClick={stop}>Stop</Button>}
        </>
      )} />
  );
}

/**
 * One monitor standing in the conversation, as the drawer's Watching section draws it: what it watches and until when,
 * what its last check showed, and Stop. Followed work stands there too, with how it stands, and what stops is the following.
 * @param {object} props
 * @param {import("./types.js").MonitorInfo} props.monitor
 * @param {DockWatching} props.watching
 */
function WatchRow({ monitor, watching }) {
  const { busy, failed, stop } = useStop(monitor, watching.onStop);
  const progress = monitorProgress(monitor);
  const until = monitorUntil(monitor);
  const work = monitor.source === "work";
  return (
    <div className="k-chat-changes__item k-chat-changes__watch" data-watch={monitor.id} tabIndex={-1} role="group" aria-label={monitor.description}>
      <div className="k-chat-changes__row">
        <span className="k-chat-change__pen"><Icon name={monitorIcon(monitor)} size={14} strokeWidth={2} /></span>
        <span className="k-chat-changes__titles">
          <span className="k-chat-change__path">{(work ? "Goes on by itself" : "Monitor") + (until ? " · until " + momentWords(until) : "")}</span>
          <span className="k-chat-change__title">{monitor.description}</span>
        </span>
      </div>
      <div className="k-chat-changes__foot">
        {failed
          ? <span className="k-chat-changes__note k-chat-changes__note--error" role="alert">{failed}</span>
          : progress && (
            <span className={"k-chat-changes__note" + (progress.failed ? " k-chat-changes__note--error" : "")}>{progress.value}</span>
          )}
        {watching.onStop && monitor.stoppable !== false && (
          <span className="k-chat-changes__actions">
            {work
              ? <Button variant="ghost" size="xs" aria-label={stopWords(monitor)} title={stopWords(monitor)} busy={busy} onClick={stop}>Stop following</Button>
              : <IconButton icon="circle-stop" label={stopWords(monitor)} variant="ghost" size="lg" busy={busy} onClick={stop} />}
          </span>
        )}
      </div>
    </div>
  );
}

const formsWords = (/** @type {import("./types.js").Message[]} */ forms) => forms.length + (forms.length === 1 ? " question" : " questions");

// What the bar says of the monitors when they are all the drawer holds: the one whose check last said something.
function watchWords(monitors) {
  const checked = monitors.filter((m) => m.lastCheck && m.lastCheck.saw)
    .sort((a, b) => Date.parse(b.lastCheck.at) - Date.parse(a.lastCheck.at))[0];
  return checked ? checked.description + " · " + checked.lastCheck.saw : monitors[0].description;
}

/**
 * The write-ups of the agent's knowledge the dock holds, and opening one to review.
 * @typedef {object} DockKnowledge
 * @property {import("./types.js").KnowledgeWriteUp[]} writeUps The write-ups with a draft to confirm, newest first.
 * @property {(id: string) => void} onReview Opens a write-up to review.
 */

/**
 * The questions about the person's memory the dock holds, and answering them.
 * @typedef {object} DockMemory
 * @property {import("./types.js").Memory[]} asks The entries whose reading proposed a day, waiting on the person.
 * @property {(key: string, answer: { accept: boolean, day?: string }) => Promise<unknown>} onAnswer Answers one: the day found, another day, or no last day.
 * @property {(key: string) => void} [onOpen] Opens the entry.
 */

/**
 * A Remember's confirmation, which holds the bar while it stands.
 * @typedef {object} DockNotice
 * @property {"kept" | "held" | "failed"} kind
 * @property {string} label
 * @property {string} text
 * @property {{ label: string, onClick: () => void }[]} actions
 */

// What the entry is, as the question names it: the summary up to its first separator.
const askTitle = (entry) => {
  const s = String(entry.summary || entry.key);
  const cut = s.search(/[:,.]| - /);
  return (cut > 0 ? s.slice(0, cut) : s).trim();
};

// Where the entry came from, as the question's first line says it.
const askSource = (entry) => {
  const files = entry.files || [];
  const pictures = files.filter((f) => f.kind === "image").length;
  return pictures > 1 ? "From the pictures you shared" : pictures === 1 ? "From the picture you shared" : files.length ? "From the file you shared" : "From what you kept";
};

const tomorrowOf = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
};

// One question about an entry: keep it until the day a reading found, until another, or with no last day.
function MemoryAsk({ entry, memory }) {
  const [choosing, setChoosing] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const day = dayWords(entry.proposedDay);
  const reply = (answer) => {
    setBusy(true);
    setError("");
    Promise.resolve(memory.onAnswer(entry.key, answer)).catch((e) => {
      setError((e && e.userMessage) || "Couldn\u2019t answer that just now.");
      setBusy(false);
    });
  };
  return (
    <div className="k-chat-changes__item k-chat-changes__ask" data-ask={entry.key} tabIndex={-1} role="group" aria-label={"Keep " + askTitle(entry) + " until " + day + "?"}>
      <div className="k-chat-changes__row">
        <span className="k-chat-change__pen k-chat-change__pen--ask"><Icon name="calendar-clock" size={14} strokeWidth={2} /></span>
        <span className="k-chat-changes__titles">
          <span className="k-chat-change__path">
            {askSource(entry) + " \u00b7 "}
            {memory.onOpen
              ? <button type="button" className="k-chat-changes__link" onClick={() => memory.onOpen(entry.key)}>{askTitle(entry)}</button>
              : askTitle(entry)}
          </span>
          <span className="k-chat-change__title k-chat-changes__question">
            Keep it until <b>{day}</b>, and remind you the day before?
          </span>
        </span>
      </div>
      {error && <p className="k-chat-changes__outcome k-chat-changes__outcome--failed" role="alert">{error}</p>}
      <div className="k-chat-changes__answers">
        <Button variant="primary" size="sm" wide busy={busy} onClick={() => reply({ accept: true })}>
          {"Keep until " + day}
        </Button>
        {choosing ? (
          <DatePicker size="sm" wide title="Keep it until" placeholder="Choose a day" min={tomorrowOf()}
            className="k-chat-changes__day" disabled={busy}
            onChange={(picked) => { if (picked) reply({ accept: true, day: picked }); }} />
        ) : (
          <>
            <Button variant="outline" size="sm" grow disabled={busy} onClick={() => setChoosing(true)}>Another day</Button>
            <Button variant="outline" size="sm" grow disabled={busy} onClick={() => reply({ accept: false })}>No last day</Button>
          </>
        )}
      </div>
    </div>
  );
}

// One write-up waiting to be confirmed: what it is called, how many drafts confirming it keeps, and Review.
function KnowledgeAsk({ writeUp, knowledge }) {
  const drafts = draftsWords(keptDrafts(writeUp).length);
  return (
    <div className="k-chat-changes__item k-chat-changes__ask" data-write-up={writeUp.id} tabIndex={-1} role="group"
      aria-label={drafts + " to confirm: " + writeUp.title}>
      <div className="k-chat-changes__row">
        <span className="k-chat-change__pen k-chat-change__pen--ask"><Icon name="book-open" size={14} strokeWidth={2} /></span>
        <span className="k-chat-changes__titles">
          <span className="k-chat-change__path">{drafts + " to confirm"}</span>
          <span className="k-chat-change__title k-chat-changes__question">{writeUp.title}</span>
        </span>
        <Button variant="outline" size="sm" onClick={() => knowledge.onReview(writeUp.id)}>Review</Button>
      </div>
    </div>
  );
}

/**
 * The pictures the dock holds.
 * @typedef {object} DockPictures
 * @property {import("./types.js").ImageInfo[]} undecided The pictures that wait on the person, oldest first.
 * @property {import("./types.js").ImageInfo[]} kept The pictures already kept, which the sheet folds below.
 * @property {(image: import("./types.js").ImageInfo) => Promise<Blob>} [load] Reads a picture's bytes, for its thumbnail.
 * @property {(image: import("./types.js").ImageInfo) => unknown} onKeep Keeps one picture.
 * @property {(image: import("./types.js").ImageInfo) => unknown} onDiscard Discards one picture.
 * @property {(job: import("./types.js").ImageJob) => void} [onAgain] Opens the form on a picture's job.
 */

// How long until the first of the pictures is removed, as the row says it.
/** @param {import("./types.js").ImageInfo[]} images */
function retention(images) {
  const due = images.map((i) => Date.parse(i.expiresAt)).filter((t) => t > 0);
  if (!due.length) return "";
  const left = Math.max(0, Math.min(...due) - Date.now());
  const days = Math.ceil(left / 86400000);
  if (days >= 1) return "removed in " + days + " d";
  return "removed in " + Math.max(1, Math.ceil(left / 3600000)) + " h";
}

/** @param {import("./types.js").ImageInfo} image */
const pictureMeta = (image) => [image.job.preset, sizeWords(image.job)].filter(Boolean).join(" · ");

/**
 * One picture's row in the dock's sheet.
 * @param {object} props
 * @param {import("./types.js").ImageInfo} props.image
 * @param {DockPictures} props.pictures
 * @param {boolean} props.decided
 */
function PictureRow({ image, pictures, decided }) {
  const again = pictures.onAgain
    ? <IconButton icon="image-plus" label="Generate again" variant="ghost" size="lg" onClick={() => pictures.onAgain(image.job)} />
    : null;
  return (
    <div className={"k-chat-changes__item k-chat-changes__picture" + (decided ? " k-chat-changes__item--done" : "")}
      data-picture={image.id} tabIndex={decided ? undefined : -1} role="group" aria-label={image.job.prompt}>
      <div className="k-chat-changes__row">
        <PictureThumb image={image} load={pictures.load} />
        <span className="k-chat-changes__titles">
          <span className="k-chat-change__title">{image.job.prompt}</span>
          <span className="k-chat-change__path">{pictureMeta(image)}</span>
        </span>
        {decided ? (
          <>
            <span className="k-chat-changes__ended">Kept</span>
            {again}
          </>
        ) : (
          <span className="k-chat-changes__actions">
            <IconButton icon="check" label="Keep" variant="ghost" size="lg" tone="success" onClick={() => pictures.onKeep(image)} />
            <IconButton icon="trash-2" label="Discard" variant="ghost" size="lg" tone="warning" onClick={() => pictures.onDiscard(image)} />
            {again}
          </span>
        )}
      </div>
    </div>
  );
}

/**
 * @param {object} props
 * @param {(ChangesDockItem & { standing: import("./types.js").ChangeStanding })[]} props.items
 * @param {(ChangesDockItem & { standing: import("./types.js").ChangeStanding })[]} props.undecided
 * @param {(msg: import("./types.js").Message) => unknown} props.onKeep
 * @param {(msg: import("./types.js").Message) => unknown} props.onUndo
 * @param {boolean} props.open
 * @param {(open: boolean) => void} props.onOpenChange
 * @param {string | null} [props.at]
 * @param {DockPictures} [props.pictures]
 * @param {DockHeld} [props.held]
 * @param {import("./types.js").TodoItem[] | null} [props.todos]
 * @param {DockRules | null} [props.rules] The rules, when the dock shows them.
 * @param {DockNotice | null} [props.notice] A Remember's confirmation.
 * @param {DockMemory | null} [props.memory] The questions about the person's memory.
 * @param {DockKnowledge | null} [props.knowledge] The write-ups waiting to be confirmed.
 * @param {DockWatching | null} [props.watching] The monitors standing in the conversation.
 * @param {DockRunning | null} [props.running] What works beside the answers, when there is any.
 * @param {DockForms | null} [props.forms] What an agent waits for the person to fill in, when there is any.
 */
function ChangesDockPanel({ items, undecided, onKeep, onUndo, open, onOpenChange, at, pictures, held, todos, rules, notice, memory, knowledge, watching, running, forms }) {
  const id = React.useId();
  const sheetId = id + "-sheet";
  const titleId = id + "-title";
  const bar = React.useRef(/** @type {any} */ (null));
  const summary = React.useRef(/** @type {any} */ (null));
  const returning = React.useRef(false);
  const placed = React.useRef(false);
  const content = React.useRef(/** @type {any} */ (null));
  const totals = editTotals(undecided.flatMap((c) => c.msg.edits || []));
  const drawn = pictures ? pictures.undecided : [];
  const keptPictures = pictures ? pictures.kept : [];

  const drag = useDockDrag({
    open,
    onOpenChange,
    eager: false,
    // The sheet stands on the composer's top edge, where the row ends. Closed it is the row's height;
    // open, as tall as its changes, at most three quarters of the room above the composer: from the
    // row's bottom up to the top of the frame the composer stands in (the composer's positioned
    // ancestor). The scrim covers that frame down to the box, so its reach is set here too.
    measure: ({ edge }) => {
      const scrim = drag.scrim.current;
      const composer = scrim && scrim.offsetParent;
      const frame = composer && (composer.offsetParent || composer);
      if (!frame || !bar.current) return null;
      const top = frame.getBoundingClientRect().top;
      const row = bar.current.getBoundingClientRect();
      const at = composer.getBoundingClientRect().top;
      scrim.style.setProperty("--k-chat-changes-above", Math.max(0, Math.round(at - top)) + "px");
      scrim.style.setProperty("--k-chat-changes-reach", Math.max(0, Math.round(row.bottom - at)) + "px");
      const head = drag.head.current;
      return {
        shut: Math.max(edge, Math.round(row.height)),
        natural: head && content.current ? edge + head.offsetHeight + content.current.offsetHeight : null,
        cap: Math.round((row.bottom - top) * OPEN_SHARE),
      };
    },
  });
  const { measure, rest, grabbing } = drag;

  React.useLayoutEffect(() => {
    const place = () => {
      measure();
      if (!grabbing()) rest(placed.current);
      placed.current = true;
    };
    place();
    window.addEventListener("resize", place);
    const composer = drag.scrim.current && drag.scrim.current.offsetParent;
    const frame = composer && composer.offsetParent;
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(place) : null;
    if (observer) for (const node of [bar.current, composer, frame, drag.head.current, content.current]) if (node) observer.observe(node);
    return () => {
      window.removeEventListener("resize", place);
      if (observer) observer.disconnect();
    };
  }, [measure, rest, grabbing, drag.scrim, drag.head, drag.live]);

  React.useEffect(() => {
    if (!open) return undefined;
    const escape = (/** @type {KeyboardEvent} */ e) => { if (e.key === "Escape") onOpenChange(false); };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [open, onOpenChange]);

  // Opened, focus goes to the change it opened at, or to the rules when it was opened at them, else the first;
  // closed, focus that was in the sheet returns to the row.
  const shown = open && drag.live;
  const atRules = !!(rules && rules.asked);
  React.useEffect(() => {
    const sheet = drag.panel.current;
    if (!shown || !sheet) return;
    const item = (at && sheet.querySelector('[data-change="' + CSS.escape(at) + '"]'))
      || (atRules && sheet.querySelector("[data-rules]"))
      || sheet.querySelector("[data-ask]") || sheet.querySelector("[data-write-up]") || sheet.querySelector("[data-input]")
      || sheet.querySelector("[data-run]") || sheet.querySelector("[data-watch]")
      || sheet.querySelector("[data-change]")
      || sheet.querySelector("[data-picture]");
    if (!item) return;
    // Only the sheet's body scrolls to it; the page stays where it is.
    const body = drag.body.current;
    if (body) body.scrollTop += item.getBoundingClientRect().top - body.getBoundingClientRect().top;
    item.focus({ preventScroll: true });
  }, [shown, at, atRules, drag.panel, drag.body]);
  const wasOpen = React.useRef(open);
  if (wasOpen.current && !open) {
    const sheet = drag.panel.current;
    returning.current = Boolean(sheet && document.activeElement && sheet.contains(document.activeElement));
  }
  wasOpen.current = open;
  React.useEffect(() => {
    if (open || !returning.current) return;
    returning.current = false;
    if (summary.current) summary.current.focus({ preventScroll: true });
  }, [open]);

  // Edits of one file apply in the order they were made, so Keep all goes oldest first, one at a
  // time, and stops at the first that fails.
  const keepAll = async () => {
    for (const c of undecided) {
      let ended;
      try { ended = await onKeep(c.msg); } catch { return; }
      if (ended === "failed") return;
    }
    for (const image of drawn) {
      try { await pictures.onKeep(image); } catch { /* each picture says how its own decision went */ }
    }
  };
  const undoAll = async () => {
    for (const c of [...undecided].reverse()) {
      try { await onUndo(c.msg); } catch { /* each change says how its own undo went */ }
    }
    for (const image of drawn) {
      try { await pictures.onDiscard(image); } catch { /* each picture says how its own decision went */ }
    }
  };
  const toggle = () => onOpenChange(!open);
  const count = undecided.length;
  const pictureCount = drawn.length;
  const waits = count + pictureCount;
  // A dock that holds pictures discards what the second action reaches; one of changes alone undoes them.
  const second = pictureCount > 0 ? { icon: "trash-2", label: "Discard all" } : { icon: "undo-2", label: "Undo all" };
  const both = (
    <>
      <IconButton icon="check-check" label="Keep all" variant="ghost" size="lg" tone="success" disabled={!waits} onClick={keepAll} />
      <IconButton icon={second.icon} label={second.label} variant="ghost" size="lg" tone="warning" disabled={!waits} onClick={undoAll} />
    </>
  );
  const kept = retention(drawn);
  const inputs = held ? held.inputs : [];
  const finished = todos ? todosFinished(todos) : false;
  const hasChanges = count > 0 || items.some((c) => c.standing === "deciding");
  const hasPictures = pictureCount > 0;
  const ruleWords = rules ? rulesWords(rules.rules) : null;
  const asks = memory ? memory.asks : [];
  const writeUps = knowledge ? knowledge.writeUps : [];
  const drafts = draftCount(writeUps);
  const watched = watching ? watching.monitors : [];
  const commands = running ? running.commands : [];
  const subs = running ? running.subagents : [];
  // What works beside the answers is one kind, "Running", once it is more than the monitors.
  const works = running ? commands.length + subs.length + watched.length : 0;
  const asksForms = forms ? forms.waiting : [];
  // The kinds the drawer holds now, in the sheet's order.
  const kinds = [(asks.length > 0 || asksForms.length > 0) && "Questions", writeUps.length > 0 && "Knowledge", inputs.length > 0 && "Waiting", !!todos && "To do", hasChanges && "Changes",
    hasPictures && "Pictures", works > 0 ? "Running" : watched.length > 0 && "Watching", !!rules && "Rules here"].filter(Boolean);
  const heading = kinds.length === 0 ? "Changes" : kinds.length === 1 ? kinds[0]
    : kinds.slice(0, -1).join(", ") + " and " + kinds[kinds.length - 1].toLowerCase();
  // Labels over the sections once the sheet holds more than one kind.
  const sections = kinds.length > 1 || ((count > 0 || items.length > 0) && (pictureCount > 0 || keptPictures.length > 0));
  // With one message alone in the drawer, the bar names it and sends it now.
  const lone = inputs.length === 1 && kinds.length === 1 ? inputs[0] : null;
  const current = todos ? todos.find((t) => t.status === "in_progress") || todos.find((t) => t.status === "pending") : null;
  const questions = asks.length + (asks.length === 1 ? " question" : " questions");
  const tallies = [
    asksForms.length > 0 && formsWords(asksForms),
    asks.length > 0 && asks.length + " about your memory",
    writeUps.length > 0 && draftsWords(drafts) + " to confirm",
    inputs.length > 0 && inputs.length + " waiting",
    todos && todoOutcome(todos),
    waits > 0 && waits + " undecided",
    works > 0 ? works + " running" : watched.length > 0 && watched.length + " watching",
    rules && (kinds.length === 1 ? "In this conversation, whoever is watching" : ruleWords),
  ].filter(Boolean);
  const decided = items.filter((c) => c.standing !== "undecided" && c.standing !== "deciding");
  const waiting = items.filter((c) => c.standing === "undecided" || c.standing === "deciding");

  // The scrim stands in the composer, over the room above it; the row and its sheet stand on the
  // composer's box.
  return (
    <>
    <div ref={drag.scrim} className={"k-chat-changes__scrim" + (open ? " k-is-open" : "")} aria-hidden="true" onClick={() => onOpenChange(false)} />
    <div className="k-chat-changes">
      <div ref={bar} className="k-chat-changes__bar" {...drag.grip}>
        <DockHandle className="k-chat-changes__handle" label={"Open " + heading.toLowerCase()} tabIndex={-1} aria-hidden="true" onClick={toggle} />
        {notice ? (
          <span className={"k-chat-changes__summary k-chat-changes__summary--notice" + (notice.kind === "failed" ? " k-chat-changes__summary--failed" : "")} role="status">
            <span className="k-chat-change__pen"><Icon name={notice.kind === "failed" ? "triangle-alert" : "bookmark"} size={14} strokeWidth={2} /></span>
            <span className="k-chat-changes__count">{notice.label}</span>
            <span className="k-chat-changes__lone">{notice.text}</span>
          </span>
        ) : (
        <button ref={summary} type="button" className="k-chat-changes__summary" aria-expanded={open} aria-controls={sheetId} onClick={toggle}>
          {asksForms.length > 0 && (
            <>
              <span className="k-chat-change__pen"><Icon name="circle-help" size={14} strokeWidth={2} /></span>
              <span className="k-chat-changes__count">{formsWords(asksForms)}</span>
              {kinds.length === 1 && asks.length === 0 && <span className="k-chat-changes__lone">{asksForms[0].title}</span>}
            </>
          )}
          {asksForms.length > 0 && (kinds.length > 1 || asks.length > 0) && <span className="k-chat-changes__sep" aria-hidden="true">·</span>}
          {asks.length > 0 && (
            <>
              <span className="k-chat-change__pen k-chat-change__pen--ask"><Icon name="calendar-clock" size={14} strokeWidth={2} /></span>
              <span className="k-chat-changes__count">{questions}</span>
              {kinds.length === 1 && asks.length === 1 && (
                <span className="k-chat-changes__lone">{"Keep " + askTitle(asks[0]) + " until " + dayWords(asks[0].proposedDay) + "?"}</span>
              )}
            </>
          )}
          {asks.length > 0 && kinds.length > 1 && <span className="k-chat-changes__sep" aria-hidden="true">·</span>}
          {writeUps.length > 0 && (
            <>
              <span className="k-chat-change__pen k-chat-change__pen--ask"><Icon name="book-open" size={14} strokeWidth={2} /></span>
              <span className="k-chat-changes__count">{draftsWords(drafts) + " to confirm"}</span>
              {kinds.length === 1 && writeUps.length === 1 && <span className="k-chat-changes__lone">{writeUps[0].title}</span>}
            </>
          )}
          {writeUps.length > 0 && kinds.length > (asks.length > 0 ? 2 : 1) && <span className="k-chat-changes__sep" aria-hidden="true">·</span>}
          {inputs.length > 0 && (
            <>
              <span className="k-chat-change__pen"><Icon name="clock" size={14} strokeWidth={2} /></span>
              <span className="k-chat-changes__count">{inputs.length + " waiting"}</span>
              {lone && <span className="k-chat-changes__lone">{heldText(lone)}</span>}
            </>
          )}
          {inputs.length > 0 && (todos || count > 0 || pictureCount > 0) && <span className="k-chat-changes__sep" aria-hidden="true">·</span>}
          {todos && (
            <>
              <span className={"k-chat-change__pen" + (finished ? " k-chat-change__pen--done" : "")}>
                <Icon name={finished ? "check" : "list-checks"} size={14} strokeWidth={2} />
              </span>
              <span className="k-chat-changes__count">{todoOutcome(todos)}</span>
              {kinds.length === 1 && (finished
                ? <span className="k-chat-changes__lone">Finished</span>
                : current && (
                  <span className="k-chat-changes__lone">
                    {current.status === "in_progress" && <Spinner size={10} />}
                    {current.content}
                  </span>
                ))}
            </>
          )}
          {todos && (count > 0 || pictureCount > 0) && <span className="k-chat-changes__sep" aria-hidden="true">·</span>}
          {count > 0 && (
            <>
              <span className="k-chat-change__pen"><Icon name="pen-line" size={14} strokeWidth={2} /></span>
              <span className="k-chat-changes__count">{count + " change" + (count === 1 ? "" : "s")}</span>
              <ChangeCount totals={totals} />
            </>
          )}
          {count > 0 && pictureCount > 0 && <span className="k-chat-changes__sep" aria-hidden="true">·</span>}
          {pictureCount > 0 && (
            <>
              <span className="k-chat-change__pen"><Icon name="image" size={14} strokeWidth={2} /></span>
              <span className="k-chat-changes__count">{pictureCount + " picture" + (pictureCount === 1 ? "" : "s")}</span>
              {kept && <span className="k-chat-changes__retention">{count > 0 ? kept.replace("removed in ", "") : kept}</span>}
            </>
          )}
          {(watched.length > 0 || works > 0) && (inputs.length > 0 || todos || count > 0 || pictureCount > 0) && <span className="k-chat-changes__sep" aria-hidden="true">·</span>}
          {works > 0 && (
            <>
              <span className="k-chat-change__pen"><Icon name={commands.length > 0 ? "square-terminal" : "git-fork"} size={14} strokeWidth={2} /></span>
              <span className="k-chat-changes__count">{works + " running"}</span>
              {kinds.length === 1 && <span className="k-chat-changes__lone">{commands.length > 0 ? commandLine(commands[0]) : subs[0].description}</span>}
            </>
          )}
          {works === 0 && watched.length > 0 && (
            <>
              <span className="k-chat-change__pen"><Icon name="eye" size={14} strokeWidth={2} /></span>
              <span className="k-chat-changes__count">{watched.length + " watching"}</span>
              {kinds.length === 1 && <span className="k-chat-changes__lone">{watchWords(watched)}</span>}
            </>
          )}
          {rules && (inputs.length > 0 || todos || count > 0 || pictureCount > 0 || watched.length > 0 || works > 0) && <span className="k-chat-changes__sep" aria-hidden="true">·</span>}
          {rules && (
            <>
              <span className="k-chat-change__pen"><Icon name="shield-check" size={14} strokeWidth={2} /></span>
              <span className="k-chat-changes__count">{ruleWords || "Rules here"}</span>
            </>
          )}
        </button>
        )}
        <span className="k-chat-changes__actions">
          {notice ? notice.actions.map((a) => <Button key={a.label} variant="ghost" size="xs" onClick={a.onClick}>{a.label}</Button>)
            : waits > 0 ? both : kinds.length === 1 && writeUps.length === 1
              ? <Button variant="ghost" size="xs" onClick={() => knowledge.onReview(writeUps[0].id)}>Review</Button> : lone && lone.delivery !== "steer" && canSteer(lone) && held && held.onSendNow
              ? <Button variant="ghost" size="xs" onClick={() => held.onSendNow(lone.inputId)}>Send now</Button>
              : null}
        </span>
      </div>
      <div ref={drag.panel} id={sheetId} role={drag.live ? "dialog" : undefined} aria-labelledby={drag.live ? titleId : undefined}
        className={"k-chat-changes__sheet" + (drag.live ? "" : " k-is-idle")}>
        {drag.live && (
          <div className="k-chat-changes__pane">
            <div ref={drag.head} className="k-chat-changes__head" {...drag.grip}>
              <DockHandle className="k-chat-changes__handle" label={"Close " + heading.toLowerCase()} onClick={toggle} />
              <span id={titleId} className="k-chat-changes__title">{heading}</span>
              <span className="k-chat-changes__tally">
                {tallies.join(" · ")}
                {count > 0 && pictureCount === 0 && <>{" · "}<ChangeCount totals={totals} /></>}
                {pictureCount > 0 && kept && " · " + kept}
              </span>
              {waits > 0 && <span className="k-chat-changes__actions">{both}</span>}
            </div>
            <div ref={drag.body} className="k-chat-changes__body">
              <div ref={content} className="k-chat-changes__content">
              {asksForms.length > 0 && (
                <>
                  {sections && <p className="k-chat-changes__section">Questions</p>}
                  {asksForms.map((m) => (
                    <RunRow key={m.requestId} icon={m.url ? "external-link" : "circle-help"} title={m.title} name={m.title} words="Waiting for your answer"
                      actions={<Button variant="ghost" size="xs" onClick={() => forms.onShow(m)}>Show</Button>} />
                  ))}
                </>
              )}
              {asks.length > 0 && (
                <>
                  <p className="k-chat-changes__section">Memory</p>
                  {asks.map((entry) => <MemoryAsk key={entry.key} entry={entry} memory={memory} />)}
                </>
              )}
              {writeUps.length > 0 && (
                <>
                  <p className="k-chat-changes__section">Knowledge</p>
                  {writeUps.map((w) => <KnowledgeAsk key={w.id} writeUp={w} knowledge={knowledge} />)}
                </>
              )}
              {inputs.length > 0 && (
                <>
                  {sections && <p className="k-chat-changes__section">Messages</p>}
                  {inputs.map((input) => {
                    const steering = input.delivery === "steer";
                    return (
                      <div key={input.inputId} className="k-chat-changes__item k-chat-changes__input" data-input={input.inputId}
                        tabIndex={-1} role="group" aria-label={heldText(input)}>
                        <div className="k-chat-changes__row">
                          <span className={"k-chat-change__pen" + (steering ? "" : " k-chat-change__pen--muted")}>
                            <Icon name={steering ? "corner-down-right" : input.source ? sourceIcon(input.source) : "clock"} size={14} strokeWidth={2} />
                          </span>
                          <span className="k-chat-changes__titles">
                            <span className="k-chat-change__path">
                              {(input.source ? sourceWords(input.source) : "Yours") + " · " + heldWords(input, held && held.unattended).toLowerCase()
                                + (input.attachments ? " · " + input.attachments + (input.attachments === 1 ? " file" : " files") : "")}
                            </span>
                            <span className="k-chat-change__title">{heldText(input)}</span>
                          </span>
                        </div>
                        {held && canCancel(input) && (
                          <div className="k-chat-changes__foot">
                            {input.attachments > 0 && <span className="k-chat-changes__note">A message with files waits for the answer</span>}
                            <span className="k-chat-changes__actions">
                              {!steering && canSteer(input) && held.onSendNow && <Button variant="ghost" size="xs" onClick={() => held.onSendNow(input.inputId)}>Send now</Button>}
                              {steering && <Button variant="ghost" size="xs" onClick={() => held.onWait(input.inputId)}>Wait for the answer</Button>}
                              <IconButton icon="x" label={cancelLabel(input)} variant="ghost" size="lg" onClick={() => held.onCancel(input.inputId)} />
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </>
              )}
              {todos && (
                <>
                  {sections && <p className="k-chat-changes__section">To do</p>}
                  <div className="k-chat-changes__item k-chat-changes__todos">
                    <TaskList items={todoItems(todos)} labels={TODO_LABELS} aria-label="The assistant's todo list" />
                  </div>
                </>
              )}
              {sections && waiting.length > 0 && <p className="k-chat-changes__section">Changes</p>}
              {waiting.map((c) => (
                <div key={c.msg.cmdId} className="k-chat-changes__item" data-change={c.msg.cmdId} tabIndex={-1}
                  role="group" aria-label={c.title}>
                  <div className="k-chat-change__head">
                    <ChangeHead title={c.title} marks={c.marks} msg={c.msg} standing={c.standing} />
                  </div>
                  {(c.msg.edits || []).map((edit, i) => <ChatChangeDiff key={i} edit={edit} />)}
                  <div className="k-chat-changes__foot">
                    {c.standing === "deciding" ? (
                      <span className="k-chat-changes__note" role="status">
                        <Spinner size={12} />
                        {c.msg.progress || changeWords(c.msg, c.standing)}
                      </span>
                    ) : (
                      <>
                        {typeof c.msg.error === "string" && <span className="k-chat-changes__note k-chat-changes__note--error" role="alert">{c.msg.error}</span>}
                        <span className="k-chat-changes__actions">
                          <IconButton icon="check" label="Keep" variant="ghost" size="lg" tone="success" onClick={() => onKeep(c.msg)} />
                          <IconButton icon="undo-2" label="Undo" variant="ghost" size="lg" tone="warning" onClick={() => onUndo(c.msg)} />
                        </span>
                      </>
                    )}
                  </div>
                </div>
              ))}
              {pictureCount > 0 && (
                <>
                  {sections && <p className="k-chat-changes__section">Pictures</p>}
                  {drawn.map((image) => <PictureRow key={image.id} image={image} pictures={pictures} decided={false} />)}
                </>
              )}
              {commands.length > 0 && (
                <>
                  <p className="k-chat-changes__section">Commands</p>
                  {commands.map((c) => <CommandRow key={c.id} command={c} shell={running.shell} />)}
                </>
              )}
              {subs.length > 0 && (
                <>
                  <p className="k-chat-changes__section">Sub-agents</p>
                  {subs.map((s) => <SubagentRow key={s.id} sub={s} handle={running.handle} />)}
                </>
              )}
              {watched.length > 0 && (
                <>
                  {(sections || works > 0) && <p className="k-chat-changes__section">Watching</p>}
                  {watched.map((m) => <WatchRow key={m.id} monitor={m} watching={watching} />)}
                </>
              )}
              {rules && (
                <>
                  {sections && (
                    <p className="k-chat-changes__section">
                      Rules here
                      <span className="k-chat-changes__section-sub">In this conversation, whoever is watching</span>
                    </p>
                  )}
                  <div className="k-chat-changes__item k-chat-changes__rules" data-rules="" tabIndex={-1} role="group" aria-label="Rules here">
                    {rules.rules.map((rule) => <RuleRow key={rule.permission} rule={rule} rules={rules} />)}
                  </div>
                </>
              )}
              {sections && (decided.length > 0 || keptPictures.length > 0) && <p className="k-chat-changes__section">Decided</p>}
              {keptPictures.map((image) => <PictureRow key={image.id} image={image} pictures={pictures} decided />)}
              {decided.map((c) => {
                const time = clockOf(typeof c.msg.at === "number" ? c.msg.at : c.msg.at ? Date.parse(c.msg.at) || null : null);
                return (
                  <div key={c.msg.cmdId} className={"k-chat-changes__item k-chat-changes__item--done k-chat-change--" + c.standing}
                    role="group" aria-label={c.title}>
                    <div className="k-chat-change__head">
                      <ChangeHead title={c.title} marks={c.marks} msg={c.msg} standing={c.standing}
                        end={<span className="k-chat-changes__ended">{changeWords(c.msg, c.standing) + (time ? " · " + time : "")}</span>} />
                    </div>
                    {c.msg.outcome && (
                      <p className={"k-chat-changes__outcome" + (c.standing === "failed" ? " k-chat-changes__outcome--failed" : "")}>{c.msg.outcome}</p>
                    )}
                  </div>
                );
              })}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
    </>
  );
}

export { ChangeCount, ChatChange, ChatChangeDiff, ChatChangesDock };
