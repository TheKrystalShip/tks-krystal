// ChatThread — renders a conversation's message list, dispatching each entry to the part that draws
// its role. A product's own roles go through `renderEntry(msg, key)` first: whatever it returns other
// than `undefined` is drawn for that entry, and `undefined` falls through to the shared roles below.
// `renderCommand(msg, key)` draws a proposed action; the shared roles cover events, the command
// cards, verification, and the two sides of the conversation.
//
// The thread also reads the entries as a sequence. A `verify` entry carrying the `cmdId` of a command
// drawn here is folded into that command as `msg.verify`, so the action's card shows what it came to.
// Each assistant answer learns whether it leads its run (`lead`), the run being the assistant-side
// entries between two messages from the person. A day separator goes in where the calendar day changes
// between timestamped entries, and above the first one when that is not today.
// `onUseCommand(name)` is handed to the /help card's Use buttons, and `loadAttachment(attachment)` reads
// a sent attachment back for the bubble that shows it.
//
// The actions are offered through `onFork(index)`, `onEdit(index)` and `onRetry(index)`: a person's message
// gains Fork and Edit, a recorded answer gains Fork and Retry, each handed its place in `messages`. `editingIndex`
// outlines the message being edited and fades what follows it, which the send rewinds, and `onOpenConversation(id)`
// follows the fork markers (`branchFrom`, `branchTo`) to the other conversation. `rows` false leaves every
// message without its row, for a transcript that is only read.
//
// A change or an edit is drawn on the row of the call that made it, in its answer's activity list:
// the answer is the assistant entry it stands beside, after the command and question entries between
// them (behind it once the turn is done, ahead of it while the turn streams), and the row is the one
// whose id is the change's `toolId`. `onOpenChange(msg)` opens the changes dock at one from that row.
// A change with no such row is drawn by `renderCommand` where it stands.
//
// `notes` are quiet lines of what happened in the conversation without waking the model. Each stands by its time
// between turns: ahead of the first turn that began after it, and after the last turn when none did, so no line
// parts a turn's message from its answer. A run nobody started that had nothing to tell (`silent`) is not drawn as a
// turn: consecutive ones are one quiet line that counts them.
//
// A sub-agent that waits on the person has its ask drawn after the thread ("{description} asks"), answered through the
// sub-agent handle; a memory review's entry is its event line with the lines it wrote (ChatReview).

import { ChatEvent, ChatMemoryNote, ChatVerify, ChatDaySeparator, entryTime, dayKeyOf } from "./ChatMessageParts.jsx";
import { ChatWaiting } from "./ChatInbox.jsx";
import { ChatMessage } from "./ChatMessage.jsx";
import { ChatCommandHelp, ChatCommandTools } from "./ChatCommandCards.jsx";
import { ChatQuestions } from "./ChatQuestions.jsx";
import { ChatAsk } from "./ChatAsk.jsx";
import { ChatForm } from "./ChatForm.jsx";
import { ChatWord } from "./ChatWord.jsx";
import { ChatBranchMarker } from "./ChatBranch.jsx";
import { ChatQuietNote, ChatSilentNote } from "./ChatQuietNotes.jsx";
import { ChatSubagentAsk } from "./ChatSubagents.jsx";
import { ChatReview } from "./ChatReview.jsx";
import { silentRuns } from "./silent.js";
import { askedBy } from "./conversation.js";
import { isChange } from "./changes.js";
import { allowsHere } from "./rules.js";

const BESIDE = new Set(["command", "question", "ask", "form"]);

/**
 * Each change drawn on a row, by the place of the answer it belongs to, keyed by that row's id.
 * @param {import("./types.js").Message[]} messages
 * @returns {{ byAnswer: Map<number, Map<string | number, import("./types.js").Message>>, placed: Set<import("./types.js").Message> }}
 */
function changesOnRows(messages) {
  const byAnswer = new Map();
  const placed = new Set();
  const owns = (at, id) => at >= 0 && at < messages.length && messages[at].role === "assistant"
    && (messages[at].tools || []).some((t) => t.id === id);
  messages.forEach((m, i) => {
    if (!isChange(m) || m.toolId == null) return;
    let back = i - 1;
    while (back >= 0 && BESIDE.has(messages[back].role)) back--;
    let ahead = i + 1;
    while (ahead < messages.length && BESIDE.has(messages[ahead].role)) ahead++;
    const at = owns(back, m.toolId) ? back : owns(ahead, m.toolId) ? ahead : -1;
    if (at < 0) return;
    if (!byAnswer.has(at)) byAnswer.set(at, new Map());
    byAnswer.get(at).set(m.toolId, m);
    placed.add(m);
  });
  return { byAnswer, placed };
}

const EVENT_ROLES = new Set(["system", "scope", "checkpoint", "toggle", "notice", "rule", "setting"]);

/**
 * @param {object} props
 * @param {import("./types.js").Message[]} props.messages The conversation's entries, oldest first.
 * @param {any} [props.user] The signed-in person, passed to the renderers.
 * @param {string} [props.assistantName] What the assistant's turns are named.
 * @param {(msg: import("./types.js").Message, key: number) => import("react").ReactNode | undefined} [props.renderEntry] a product's own roles; `undefined` falls through to the shared ones
 * @param {(msg: import("./types.js").Message, key: number) => import("react").ReactNode} [props.renderCommand] draws a proposed action
 * @param {(msg: import("./types.js").Message) => import("react").ReactNode} [props.renderCards] Draws the cards under a finished answer, given the message.
 * @param {(row: import("./types.js").ToolRow) => import("react").ReactNode} [props.renderCallCard] Draws the card of a call's result that its row in the Activity list opens to, given the row; null draws none.
 * @param {(turnId: number, rating: "up" | "down" | null, note?: string) => void} [props.onRate] Called with the record id, the rating (null clears it) and an optional note when the person rates an answer.
 * @param {boolean} [props.readOnlyFeedback] Shows each answer's rating without letting it change.
 * @param {(name: string) => void} [props.onUseCommand] given to the /help card's Use buttons
 * @param {(msg: import("./types.js").Message, answers: import("./types.js").Answer[]) => void} [props.onAnswer] Called with the question message and the person's answers when they answer an asked question.
 * @param {(msg: import("./types.js").Message, reply: "once" | "always" | "reject", message?: string) => unknown} [props.onReply] Answers an ask a running call put to the person; it may return a promise.
 * @param {(msg: import("./types.js").Message) => import("./types.js").AskView} [props.askView] How the product names an ask: its title, line, body and icon.
 * @param {(attachment: import("./types.js").AttachmentInfo) => Promise<Blob>} [props.loadAttachment] Reads a sent attachment back as a Blob.
 * @param {import("./types.js").PictureHandle} [props.pictures] What the thread may do with the pictures in it: read them, say where each stands, open the form on one's job, withdraw a job.
 * @param {(key: string) => void} [props.onOpenMemory] Opens a memory the assistant wrote, from the line under its answer or its Activity line; without it the line is only read.
 * @param {(turn: import("./types.js").PastTurn) => void} [props.onOpenPast] Opens the past conversation a card under an answer names, at its turn; without it the cards are only read.
 * @param {{ recordId: number, seen: boolean } | null} [props.place] The turn the conversation was opened at, ringed until it was `seen`.
 * @param {import("react").Ref<HTMLDivElement>} [props.placeRef] The ringed turn's element, for the surface to scroll to.
 * @param {(index: number) => void} [props.onFork] Called with the place of a person's message, or of a recorded answer, when they press its Fork; without it neither has one.
 * @param {(index: number) => void} [props.onEdit] Called with the place of a person's message when they press its Edit; without it messages have none.
 * @param {(index: number) => void} [props.onRetry] Called with the place of a recorded answer when they press its Retry; without it answers have none.
 * @param {(index: number) => void} [props.onReadAloud] Called with the place of a finished answer when they press its Read aloud, or its Stop while it is read; without it answers have none.
 * @param {number | null} [props.readingIndex] The place of the answer being read aloud, whose button reads Stop.
 * @param {number | null} [props.readFailedIndex] The place of the answer whose reading could not be played.
 * @param {number | null} [props.editingIndex] The place of the message being edited, outlined, with what follows it faded.
 * @param {boolean} [props.rows] Draws each message's row of actions; `true` by default.
 * @param {(conversationId: string) => void} [props.onOpenConversation] Opens the conversation a fork marker names; without it the marker is only read.
 * @param {(msg: import("./types.js").Message) => void} [props.onOpenChange] Opens the changes dock at an undecided change, from the row of the call that made it; without it the row's counts are only read.
 * @param {{ onOpen: (hook: string) => void }} [props.hooks] Opens a hook that broke an answer, for the host's operators.
 * @param {() => void} [props.onContinue] Continues the last answer when it was cut off, as a turn with no prompt.
 * @param {() => void} [props.onResume] Resumes the last answer when it stopped part-way, as the same turn.
 * @param {() => void} [props.onCarryOn] Asks the assistant to carry on, offered under the last answer when it stopped itself.
 * @param {() => void} [props.onSignIn] Takes the person through the site's sign-in again, offered where an answer failed for want of it.
 * @param {import("./types.js").PendingInput[]} [props.waiting] What the conversation's inbox holds, drawn after the thread as the person's messages waiting.
 * @param {(inputId: string) => void} [props.onSendNow] Sends a waiting message into the running answer.
 * @param {(inputId: string) => void} [props.onWait] Has a message sent now wait for the answer instead.
 * @param {(inputId: string) => void} [props.onCancelInput] Cancels a waiting message.
 * @param {boolean} [props.unattended] The running turn is one nobody started, which a waiting message waits for.
 * @param {import("./types.js").MonitorHandle} [props.monitors] What the answers' monitor cards read and may do.
 * @param {import("./types.js").SubagentHandle} [props.subagents] What the answers' sub-agent cards read and may do, and the sub-agents whose asks wait on the person.
 * @param {import("./types.js").ReviewHandle} [props.review] What the lines of a memory review may do.
 * @param {import("./types.js").QuietNote[]} [props.notes] What happened in the conversation without waking the model, oldest first, each placed by its time between turns.
 * @param {import("./types.js").ConversationRule[] | null} [props.rules] The conversation's own rules, by which an ask that is put all the same says so.
 * @param {import("./types.js").RememberHandle} [props.remember] Remember under every message, on the pictures the person sent and on selected words; absent, none is offered.
 * @param {(msg: import("./types.js").Message, answer: import("./types.js").FormAnswer) => unknown} [props.onAnswerForm] Answers a form an agent asks for; it may return a promise.
 * @param {{ requestId: string, nonce: number } | null} [props.formAsked] The form the person asked to see, brought into view on each new `nonce`.
 * @param {import("./types.js").ShellHandle} [props.shell] The conversation's commands, what they print and Stop.
 */
function ChatThread({
  messages, user, assistantName, renderEntry, renderCommand, renderCards, renderCallCard, onRate, readOnlyFeedback, onUseCommand,
  onAnswer, onReply, askView, loadAttachment, pictures, onOpenMemory, onFork, onEdit, onRetry, onReadAloud, readingIndex = null, readFailedIndex = null, editingIndex = null, rows = true, onOpenConversation, onOpenChange,
  onContinue, onResume, onCarryOn, hooks, onSignIn, waiting, onSendNow, onWait, onCancelInput, unattended, monitors, subagents, review, notes,
  remember, rules, onOpenPast, place = null, placeRef, onAnswerForm, formAsked = null, shell,
}) {
  const onRows = changesOnRows(messages);
  const quiet = silentRuns(messages);
  // Questions are answerable while they are the last thing said: once the person has written
  // something else beneath them, they stay on the page as plain text.
  let lastUser = -1;
  let lastAnswer = -1;
  messages.forEach((m, i) => {
    if (quiet.hidden.has(i)) return;
    if (m.role === "user") lastUser = i;
    if (m.role === "assistant") lastAnswer = i;
  });
  const outcomes = new Map();
  for (const m of messages) {
    if (m.role === "verify" && m.cmdId != null) outcomes.set(m.cmdId, m);
  }
  const folded = new Set();
  const out = [];
  // Starting from today puts a separator above the first dated entry only when it is from another day.
  let day = dayKeyOf(Date.now());
  let runLed = false;

  const askEntry = (m, i) => {
    const v = (askView && askView(m)) || {};
    return <ChatAsk key={i} msg={m} title={v.title} sub={v.sub} body={v.body} icon={v.icon} alsoHere={!!m.rule && allowsHere(rules, m.permission)}
      onReply={onReply} onSignIn={onSignIn} open={!!onReply && m.state === "open"} />;
  };
  const commandEntry = (m, i) => {
    if (!renderCommand) return null;
    const verify = m.cmdId != null ? outcomes.get(m.cmdId) : undefined;
    if (!verify) return renderCommand(m, i);
    folded.add(m.cmdId);
    return renderCommand({ ...m, verify }, i);
  };

  const turn = (m, i) => {
    const lead = m.role !== "user" && !runLed;
    if (m.role !== "user") runLed = true;
    return (
      <ChatMessage key={i} msg={m} lead={lead} rows={rows} user={user} assistantName={assistantName}
        renderCards={renderCards} renderCallCard={renderCallCard} onRate={onRate} readOnlyFeedback={readOnlyFeedback} loadAttachment={loadAttachment}
        pictures={pictures} monitors={monitors} subagents={subagents} shell={shell} waits={!!m.live && messages.some((f) => f.role === "form" && f.state === "open")}
        remember={remember && !m.source ? remember : undefined} onOpenMemory={onOpenMemory} onOpenPast={onOpenPast}
        onFork={onFork && ((m.role === "user" && !m.source) || (m.role === "assistant" && m.turnId != null && !m.live)) ? () => onFork(i) : undefined}
        onEdit={onEdit && m.role === "user" ? () => onEdit(i) : undefined}
        editing={editingIndex === i}
        changes={onRows.byAnswer.get(i)} onOpenChange={onOpenChange}
        onRetry={onRetry && m.role === "assistant" && m.turnId != null && !m.continues && askedBy(messages, i) >= 0 ? () => onRetry(i) : undefined}
        onReadAloud={onReadAloud && m.role === "assistant" && !m.live ? () => onReadAloud(i) : undefined}
        reading={readingIndex === i} readFailed={readFailedIndex === i}
        onContinue={onContinue && i === lastAnswer && i > lastUser && m.ended === "cutoff" ? onContinue : undefined}
        onResume={onResume && i === lastAnswer && i > lastUser && m.ended === "unfinished" ? onResume : undefined}
        onCarryOn={onCarryOn && i === lastAnswer && i > lastUser && m.ended === "capHit" ? onCarryOn : undefined}
        hooks={hooks} onSignIn={onSignIn} />
    );
  };

  const pending = (notes || []).slice();
  // The lines that stand before a turn that began at `t`, or every one left when `t` is null.
  const notesBefore = (t) => {
    while (pending.length && (t == null || pending[0].at < t)) {
      const note = pending.shift();
      out.push(<ChatQuietNote key={"note:" + note.key} note={note} />);
    }
  };

  // Where what follows the message being edited begins: it is drawn faded until the send rewinds it.
  let rewoundFrom = -1;
  // The turn the conversation was opened at: the person's message, where they wrote one, down to its answer.
  const placeEnd = place ? messages.findIndex((m) => m.role === "assistant" && m.turnId === place.recordId) : -1;
  const placeAsked = placeEnd < 0 || messages[placeEnd].continues ? -1 : askedBy(messages, placeEnd);
  const placeStart = placeAsked >= 0 ? placeAsked : placeEnd;
  let ringed = -1;
  messages.forEach((m, i) => {
    const run = quiet.runs.get(i);
    if (run) out.push(<ChatSilentNote key={"silent:" + i} count={run.count} titles={run.titles} at={run.at} />);
    if (quiet.hidden.has(i)) return;
    const t = entryTime(m);
    if (m.role === "user" && t != null) notesBefore(t);
    if (t != null) {
      const key = dayKeyOf(t);
      if (key !== day) out.push(<ChatDaySeparator key={"day:" + i} at={t} />);
      day = key;
    }

    if (m.role === "user") runLed = false;
    if (i === placeStart) ringed = out.length;
    const own = renderEntry ? renderEntry(m, i) : undefined;
    if (own !== undefined) { out.push(own); return; }

    if (m.role === "verify" && m.cmdId != null && folded.has(m.cmdId)) return;
    if (onRows.placed.has(m)) return;

    out.push(
      EVENT_ROLES.has(m.role)
          ? <ChatEvent key={i} msg={m} />
        : m.role === "commandHelp"
          ? <ChatCommandHelp key={i} msg={m} onUseCommand={onUseCommand} />
        : m.role === "commandTools"
          ? <ChatCommandTools key={i} msg={m} />
        : m.role === "command"
          ? commandEntry(m, i)
        : m.role === "branchFrom"
          ? <ChatBranchMarker key={i} from={m.from} onOpen={onOpenConversation} />
        : m.role === "branchTo"
          ? <ChatBranchMarker key={i} branches={m.branches} onOpen={onOpenConversation} />
        : m.role === "form"
          ? <ChatForm key={"form:" + m.requestId} msg={m} assistantName={assistantName} onAnswer={onAnswerForm}
              asked={formAsked && formAsked.requestId === m.requestId ? formAsked.nonce : null} />
        : m.role === "word"
          ? <ChatWord key={i} msg={m} />
        : m.role === "question"
          ? <ChatQuestions key={i} msg={m} onAnswer={onAnswer}
              open={!!onAnswer && m.state === "open" && i > lastUser} />
        : m.role === "ask"
          ? askEntry(m, i)
        : m.role === "review"
          ? <ChatReview key={i} msg={m} review={review} />

        : m.role === "verify"
          ? <ChatVerify key={i} msg={m} />
          : turn(m, i),
    );
    // What the turn changed in the person's memory follows its answer, one line per change.
    if (m.role === "assistant" && m.memories) {
      m.memories.forEach((note, n) => out.push(<ChatMemoryNote key={i + ":memory:" + n} note={note} onOpen={onOpenMemory} />));
    }
    if (i === placeEnd && ringed >= 0) {
      out.push(
        <div key="place" ref={placeRef} className={"k-chat-thread__place" + (place.seen ? " k-is-seen" : "")}>{out.splice(ringed)}</div>);
    }
    if (i === editingIndex) rewoundFrom = out.length;
  });

  notesBefore(null);

  return (
    <div className="k-chat-thread">
      {rewoundFrom < 0 ? out : out.slice(0, rewoundFrom)}
      {rewoundFrom >= 0 && out.length > rewoundFrom && (
        <div className="k-chat-thread__rewound">{out.slice(rewoundFrom)}</div>
      )}
      {subagents && subagents.asking.map((sub) => (
        <ChatSubagentAsk key={sub.id + ":" + sub.ask.requestId} sub={sub} onReply={subagents.onReply} askView={askView} onSignIn={onSignIn} />
      ))}
      {waiting && waiting.length > 0 && (
        <ChatWaiting inputs={waiting} onSendNow={onSendNow} onWait={onWait} onCancel={onCancelInput} unattended={unattended}
          parentTitle={subagents && subagents.parentTitle} />
      )}
    </div>
  );
}

export { ChatThread };
