// ChatMessage — one turn of the conversation. A person's message is a bubble on the right with what
// they attached above it, and under it a row of its time (marked Edited when the conversation was
// rewound to it), Fork, Edit and Copy, each where the chat offers it: on hover or focus with a mouse, on a
// tap of the bubble on a touch screen. The assistant's
// answer is text in the column: its Activity line, whose call rows open to the product's card for each call's result
// (`renderCallCard(row)`), what the person steered into it while it ran (as their own bubbles), the answer,
// whatever cards the product draws under it (`renderCards(msg)`, given the message when it carries
// `cards`), and once it is finished a row of Fork, Retry, Copy and Read aloud, then its rating and time, on a tap of the
// answer on a touch screen. `rows` false draws neither row.
//
// `lead` marks the first assistant entry of a run — consecutive assistant-side entries with no message
// from the person between them — and only that one carries the assistant's mark and name. A turn that
// failed (`error`) says so in a warning line under whatever it had already written; `errorText` is the
// reason, and without one the content is the reason. An answer nobody started (`unattended`, such as a monitor's wake)
// carries one "On its own" tag at its head, which says what started it and that the conversation's rules apply, and
// nothing else of it changes; the message that woke it is drawn as its source's (ChatWakeSource), not as a bubble of the
// person's. The monitors an answer's calls made are cards under it, read as the conversation's list holds them now. So
// are the sub-agents its calls started, which the card reads live, opens and stops, and stands under the activity line,
// ahead of the answer.

import React from "react";

import { Button, Notice, Pill } from "@thekrystalship/krystal";
import { SelectionToolbar } from "@thekrystalship/krystal";
import { IconButton } from "@thekrystalship/krystal";
import { Icon } from "@thekrystalship/krystal";
import { copyText } from "@thekrystalship/krystal";
import { ChatMessageAttachments } from "./ChatAttachments.jsx";
import { ChatPictureCard, ChatPictureTile } from "./ChatPictures.jsx";
import { renderMarkdown } from "./markdown.jsx";
import { useArrivalFade } from "./arrivalFade.jsx";
import { ChatActivity } from "./ChatActivity.jsx";
import { ChatFeedback } from "./ChatFeedback.jsx";
import { ChatWakeSource } from "./ChatWakeSource.jsx";
import { ChatMonitorCard } from "./ChatMonitors.jsx";
import { ChatCommandCard } from "./ChatShell.jsx";
import { ChatPlan } from "./ChatPlan.jsx";
import { commandOf } from "./shell.js";
import { ChatPastCards } from "./ChatPast.jsx";
import { ChatSubagentCard } from "./ChatSubagents.jsx";
import { momentWords } from "./moments.js";
import { toolLabel } from "./conversation.js";
import { isSilentReply } from "./silent.js";
import { starterWords } from "./wakes.js";

const FAILED = "This turn didn’t complete.";

/**
 * @param {{ ts?: number, edited?: boolean }} props
 */
function TurnTime({ ts, edited }) {
  if (!ts) return null;
  const d = new Date(ts);
  const at = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return (
    <time className={"k-chat-turn__time" + (edited ? " k-chat-turn__time--edited" : "")} dateTime={d.toISOString()} title={d.toLocaleString()}>
      {edited ? "Edited \u00b7 " + at : at}
    </time>
  );
}

function CopyButton({ text, what }) {
  const [copied, setCopied] = React.useState(null);
  React.useEffect(() => {
    if (copied === null) return undefined;
    const t = setTimeout(() => setCopied(null), 2000);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <IconButton variant="ghost" size="xs" className="k-chat-turn__copy"
      icon={copied === true ? "check" : "copy"}
      label={copied === true ? "Copied" : copied === false ? "Couldn’t copy" : "Copy " + what}
      onClick={() => copyText(text).then(setCopied)} />
  );
}

// Remember, first in a message's row: keeps the whole message (with its pictures), and once kept is filled and opens
// the entry instead of keeping a second copy.
function RememberButton({ msg, remember, what }) {
  const kept = remember.kept(msg);
  return (
    <IconButton variant="ghost" size="xs" icon="bookmark" className={"k-chat-turn__remember" + (kept ? " k-is-kept" : "")}
      label={kept ? "Remembered: open it in Memory" : "Remember this " + what} title={kept ? "Open in Memory" : "Remember"}
      onClick={() => remember.onRemember(msg)} />
  );
}

// Copy and Remember over words selected in a message: Remember keeps only the selection, with the message as its source.
function SelectedWords({ within, msg, remember }) {
  return (
    <SelectionToolbar within={within} label="Selected text">
      {(sel) => (
        <>
          <Button variant="ghost" size="sm" icon="copy" onClick={() => copyText(sel.text)}>Copy</Button>
          <Button variant="ghost" size="sm" icon="bookmark" onClick={() => remember.onRemember(msg, { text: sel.text })}>Remember</Button>
        </>
      )}
    </SelectionToolbar>
  );
}

// Reads the answer aloud, and is the Stop for it while it plays. A reading that failed says so on the button.
function ReadAloudButton({ reading, failed, onClick }) {
  return (
    <IconButton variant="ghost" size="xs" className="k-chat-turn__read" icon={reading ? "square" : "volume-2"}
      label={reading ? "Stop" : failed ? "Couldn’t read aloud" : "Read aloud"} aria-pressed={reading} onClick={onClick} />
  );
}

function UserTurn({ msg, loadAttachment, pictures, onFork, onEdit, editing, rows, remember }) {
  // On a touch screen the row opens on a tap of the bubble; a mouse finds it by hover and focus.
  const [tapped, setTapped] = React.useState(false);
  const said = React.useRef(null);
  const hasMeta = rows && (!!msg.ts || !!msg.content || !!onFork || !!onEdit || !!remember);
  return (
    <div className={"k-chat-turn k-chat-turn--user" + (tapped ? " k-is-tapped" : "") + (editing ? " k-is-editing" : "")}>
      <ChatMessageAttachments attachments={msg.attachments} load={loadAttachment}
        remember={remember && { kept: (a) => remember.kept(msg, a), onRemember: (a) => remember.onRemember(msg, { attachment: a }) }} />
      {msg.content && (
        <div className="k-chat-turn__bubble" onClick={() => setTapped((t) => !t)}>
          <div ref={said} className="k-chat-turn__said">{renderMarkdown(msg.content)}</div>
        </div>
      )}
      {remember && msg.content && <SelectedWords within={said} msg={msg} remember={remember} />}
      {msg.picture && <div className="k-chat-turn__attachments"><ChatPictureTile picture={msg.picture} pictures={pictures} /></div>}
      {hasMeta && (
        <div className="k-chat-turn__meta">
          <TurnTime ts={msg.ts} edited={msg.edited} />
          {remember && <RememberButton msg={msg} remember={remember} what="message" />}
          {onFork && (
            <IconButton variant="ghost" size="xs" className="k-chat-turn__fork" icon="git-branch"
              label="Fork" title="Fork from here" onClick={onFork} />
          )}
          {onEdit && (
            <IconButton variant="ghost" size="xs" className="k-chat-turn__edit" icon="pencil"
              label="Edit message" title="Edit and send again" onClick={onEdit} />
          )}
          {msg.content && <CopyButton text={msg.content} what="message" />}
        </div>
      )}
    </div>
  );
}

// The person's message within the answer it reached.
function SteerBubble({ steer }) {
  return (
    <div className="k-chat-turn k-chat-turn--user k-chat-turn--steer">
      <div className="k-chat-turn__bubble"><div className="k-chat-turn__said">{renderMarkdown(steer.text)}</div></div>
    </div>
  );
}

// The answer's text with what stands within it: what the person sent while it was written, where it reached it, and the
// pictures the agent put in it. Each stands after `replyAt` characters of the reply, and the rest of the reply goes on.
function AnswerParts({ answer, steers, shown, loadAttachment, onTap, fade }) {
  const parts = [];
  let from = 0;
  const within = [...steers, ...shown].filter((st) => typeof st.replyAt === "number" && st.replyAt > 0 && st.replyAt <= answer.length)
    .sort((a, b) => a.replyAt - b.replyAt);
  within.forEach((st, i) => {
    const head = answer.slice(from, Math.max(from, st.replyAt)).trim();
    if (head) parts.push(<div key={"a" + i} className="k-chat-turn__answer" onClick={onTap}>{renderMarkdown(head)}</div>);
    parts.push(st.kind ? <ChatMessageAttachments key={"p" + i} attachments={[st]} load={loadAttachment} /> : <SteerBubble key={"s" + i} steer={st} />);
    from = Math.max(from, st.replyAt);
  });
  const rest = answer.slice(from).trim();
  if (rest) parts.push(<div key="rest" className="k-chat-turn__answer" onClick={onTap}>{renderMarkdown(rest, fade)}</div>);
  return <>{parts}</>;
}

// How an answer that did not simply finish ended, as one closing line: the person stopped it, a call nobody answered
// cut it off (which offers to continue it), it stopped part-way (which offers to resume it) or it stopped itself (the
// loop guard or its step limit), which offers to carry on.
function TurnEnd({ msg, onContinue, onResume, onCarryOn, hooks }) {
  if (msg.ended === "stopped") {
    return <div className="k-chat-turn__end"><Icon name="square" size={12} strokeWidth={2} /><span>You stopped it</span></div>;
  }
  // A hook that broke stopped the work: what was left undone, why for the people who can mend it, and the way on.
  if (msg.brokenBy) {
    const { point, tool, title } = msg.brokenBy;
    return (
      <Notice tone="warn" className="k-chat-turn__broke"
        title={point === "before-call" ? toolLabel(tool) + " was not run" : point === "after-call" ? "Stopped after " + toolLabel(tool) : "This answer is not checked"}
        action={(hooks || onContinue) && (
          <>
            {hooks && <Button variant="ghost" size="xs" onClick={() => hooks.onOpen(msg.brokenBy.hook)}>Fix</Button>}
            {onContinue && <Button variant="outline" size="xs" onClick={onContinue}>Continue</Button>}
          </>
        )}>
        {hooks ? "“" + title + "” broke." : "A check of the assistant broke."}
      </Notice>
    );
  }
  if (msg.ended === "cutoff") {
    return (
      <div className="k-chat-turn__end k-chat-turn__end--warn">
        <Icon name="unplug" size={12} strokeWidth={2} />
        <span>{"Cut off" + (msg.errorText ? ": " + msg.errorText : "")}</span>
        {onContinue && <Button variant="ghost" size="xs" onClick={onContinue}>Continue</Button>}
      </div>
    );
  }
  if (msg.ended === "unfinished") {
    return (
      <div className="k-chat-turn__end k-chat-turn__end--warn">
        <Icon name="circle-pause" size={12} strokeWidth={2} />
        <span>Stopped part-way</span>
        {onResume && <Button variant="ghost" size="xs" onClick={onResume}>Resume</Button>}
      </div>
    );
  }
  if (msg.ended === "capHit") {
    return (
      <div className="k-chat-turn__end k-chat-turn__end--warn">
        <Icon name="octagon-alert" size={12} strokeWidth={2} />
        <span>Stopped itself</span>
        {onCarryOn && <Button variant="ghost" size="xs" onClick={onCarryOn}>Continue</Button>}
      </div>
    );
  }
  return null;
}

function AssistantTurn({ msg, assistantName, lead, rows, renderCards, renderCallCard, pictures, monitors, subagents, shell, waits, loadAttachment, onRate, readOnlyFeedback, onFork, onRetry, onReadAloud, reading, readFailed, onContinue, onResume, onCarryOn, hooks, onSignIn, changes, onOpenChange, onOpenMemory, onOpenPast, remember }) {
  // Content written by an older surface as the failure itself, with no separate reason.
  const errorOnly = msg.error && !msg.errorText;
  const steers = msg.steers || [];
  const early = steers.filter((st) => !(typeof st.replyAt === "number" && st.replyAt > 0));
  // A run with nothing to tell replies `[SILENT]`, which is never drawn, whether or not the turn has ended yet.
  const answer = errorOnly || isSilentReply(msg.content, !!msg.live) ? "" : msg.content;
  // The pictures the agent put in its answer: those within its text, and those it holds beside none.
  const shown = msg.shown || [];
  const shownWithin = shown.filter((p) => p.replyAt > 0 && p.replyAt <= (answer || "").length);
  // The commands of this answer's calls that go on without it, or went on.
  const beside = shell ? (msg.tools || []).map((t) => commandOf(shell.commands, t)).filter((c) => c && c.background) : [];
  const errorText = msg.error ? (msg.errorText || msg.content || FAILED) : null;
  const finished = !msg.live && !!answer && rows && !msg.commandReply;
  // On a touch screen the row opens on a tap of the answer; a mouse finds it by hover and focus.
  const [tapped, setTapped] = React.useState(false);
  const tap = () => setTapped((t) => !t);
  // What has just arrived of a live answer fades in; a recorded answer draws as it is.
  const fade = useArrivalFade(answer, !!msg.live);
  const words = React.useRef(null);
  const starter = starterWords(msg.source);

  return (
    <div className={"k-chat-turn k-chat-turn--assistant" + (lead ? " k-chat-turn--lead" : "") + (msg.error ? " k-chat-turn--error" : "") + (tapped ? " k-is-tapped" : "")}>
      {lead && (
        <div className="k-chat-turn__head">
          <span className="k-chat-turn__tile" aria-hidden="true"><Icon name="bot" size={13} strokeWidth={2} /></span>
          <span className="k-chat-turn__name">{assistantName}</span>
        </div>
      )}
      {msg.unattended && (
        <div className="k-chat-turn__alone">
          <Pill size="sm">On its own</Pill>
          {starter && <span className="k-chat-turn__alone-note">Started by {starter} · the rules for this conversation apply</span>}
        </div>
      )}
      <ChatActivity msg={msg} changes={changes} onOpenChange={onOpenChange} onOpenMemory={onOpenMemory} renderCard={renderCallCard} shell={shell} waits={waits} />
      {/* A sub-agent stands where it was asked, ahead of the answer that goes on without it. */}
      {msg.subagents && msg.subagents.map((s) => (
        <ChatSubagentCard key={s.id} sub={subagents ? subagents.current(s) : s}
          waitsFor={subagents && subagents.waitsFor ? subagents.waitsFor(s) : null}
          onOpen={subagents && subagents.onOpen} onStop={subagents && subagents.onStop} />
      ))}
      {/* What the person sent while the turn ran is theirs, drawn as their message within the answer it reached. */}
      {early.map((steer, i) => <SteerBubble key={(steer.inputId || steer.messageId || "s") + ":" + i} steer={steer} />)}
      {answer && (
        <div ref={words} className="k-chat-turn__words">
          {early.length === steers.length && !shownWithin.length
            ? <div className="k-chat-turn__answer" onClick={tap}>{renderMarkdown(answer, fade)}</div>
            : <AnswerParts answer={answer} steers={steers} shown={shownWithin} loadAttachment={loadAttachment} onTap={tap} fade={fade} />}
        </div>
      )}
      {shown.length > shownWithin.length && <ChatMessageAttachments attachments={shown.filter((p) => !shownWithin.includes(p))} load={loadAttachment} />}
      {msg.plan && <ChatPlan plan={msg.plan} />}
      {finished && remember && <SelectedWords within={words} msg={msg} remember={remember} />}
      {msg.past && !msg.live && <ChatPastCards turns={msg.past} onOpen={onOpenPast} />}
      {!msg.live && <TurnEnd msg={msg} onContinue={onContinue} onResume={onResume} onCarryOn={onCarryOn} hooks={hooks} />}
      {msg.heldUntil != null && !msg.live && (
        <div className="k-chat-turn__end">
          <Icon name="moon" size={12} strokeWidth={2} />
          <span>{"Held until " + momentWords(msg.heldUntil)}</span>
        </div>
      )}
      {errorText && msg.ended !== "cutoff" && (
        <div className="k-chat-turn__warning" role="alert">
          <Icon name="alert-triangle" size={14} strokeWidth={2} />
          <span>{errorText}</span>
          {msg.signIn && onSignIn && <Button variant="ghost" size="xs" onClick={onSignIn}>Sign in again</Button>}
        </div>
      )}
      {msg.pictures && msg.pictures.map((p, i) => <ChatPictureCard key={p.callId ?? p.id ?? i} picture={p} pictures={pictures} />)}
      {msg.monitors && msg.monitors.map((m) => (
        <ChatMonitorCard key={m.id} monitor={monitors ? monitors.current(m) : m} onStop={monitors && monitors.onStop} />
      ))}
      {beside.map((c) => <ChatCommandCard key={c.id} command={c} shell={shell} />)}
      {msg.cards && msg.cards.length > 0 && renderCards && renderCards(msg)}
      {/* Only a finished answer can be copied or judged: a turn still streaming has nothing to rate yet. */}
      {finished && (
        <div className="k-chat-turn__meta">
          {remember && <RememberButton msg={msg} remember={remember} what="answer" />}
          {onFork && (
            <IconButton variant="ghost" size="xs" className="k-chat-turn__fork" icon="git-branch"
              label="Fork" title="Fork from here" onClick={onFork} />
          )}
          {onRetry && (
            <IconButton variant="ghost" size="xs" className="k-chat-turn__retry" icon="rotate-ccw"
              label="Retry" title="Try this answer again" onClick={onRetry} />
          )}
          <CopyButton text={answer} what="answer" />
          {onReadAloud && <ReadAloudButton reading={!!reading} failed={!!readFailed} onClick={onReadAloud} />}
          {/* Only an answer the assistant recorded as a turn can be rated; a command's reply has none. */}
          {(onRate || readOnlyFeedback) && msg.turnId != null && (
            <ChatFeedback
              turnId={msg.turnId}
              feedback={msg.feedback}
              readOnly={readOnlyFeedback}
              onRate={(rating, note) => onRate && onRate(msg.turnId, rating, note)} />
          )}
          <TurnTime ts={msg.ts} />
        </div>
      )}
    </div>
  );
}

/**
 * @param {object} props
 * @param {import("./types.js").Message} props.msg The user or assistant message to draw.
 * @param {string} [props.assistantName] What the assistant's lead turn is named; `Assistant` by default.
 * @param {any} [props.user] the signed-in person; a thread passes it on and no part of the message draws it
 * @param {boolean} [props.lead] first assistant entry of a run: carries the assistant's mark and name
 * @param {(msg: import("./types.js").Message) => import("react").ReactNode} [props.renderCards] Draws the cards under a finished answer, given the message.
 * @param {(row: import("./types.js").ToolRow) => import("react").ReactNode} [props.renderCallCard] Draws the card of a call's result that its row in the Activity list opens to, given the row; null draws none.
 * @param {(turnId: number, rating: "up" | "down" | null, note?: string) => void} [props.onRate] Called with the record id, the rating (null clears it) and an optional note when the person rates an answer.
 * @param {boolean} [props.readOnlyFeedback] Shows the rating the answer carries without letting it change.
 * @param {(attachment: import("./types.js").AttachmentInfo) => Promise<Blob>} [props.loadAttachment] Reads a sent attachment back as a Blob, for the pictures and files on a user turn.
 * @param {import("./types.js").PictureHandle} [props.pictures] What the message may do with the pictures it holds: the answer's cards and the person's tile.
 * @param {import("./types.js").ShellHandle} [props.shell] The conversation's commands: a running one's row shows what it prints, and one that outlives the answer is a card under it.
 * @param {boolean} [props.waits] The answer being written waits for a form the person has not answered.
 * @param {import("./types.js").MonitorHandle} [props.monitors] What the answer's monitor cards read and may do: each monitor as it stands now, and stopping it.
 * @param {import("./types.js").SubagentHandle} [props.subagents] What the answer's sub-agent cards read and may do: each sub-agent as it stands now, opening it and stopping it; on a sub-agent's own conversation, its parent's title.
 * @param {() => void} [props.onFork] Starts a new conversation from the message or the answer, sending nothing; without it the message has no Fork.
 * @param {() => void} [props.onEdit] Puts a person's message in the composer to be sent again with the conversation taken back to it; without it the message has no Edit.
 * @param {boolean} [props.editing] Outlines a person's message that the composer is editing.
 * @param {() => void} [props.onRetry] Sends the message an answer replied to again, with the conversation taken back to it; without it the answer has no Retry.
 * @param {() => void} [props.onReadAloud] Reads the answer aloud, or stops it while it is being read; without it the answer has no Read aloud.
 * @param {boolean} [props.reading] The answer is being read aloud now: its button reads Stop.
 * @param {boolean} [props.readFailed] The last reading of the answer could not be played: the button says so.
 * @param {boolean} [props.rows] Draws the row of actions under a message and under a finished answer; `true` by default.
 * @param {{ onOpen: (hook: string) => void }} [props.hooks] Opens a hook that broke; given to the host's operators alone.
 * @param {() => void} [props.onContinue] Continues an answer that was cut off, as a turn with no prompt; without it the closing line offers nothing.
 * @param {() => void} [props.onResume] Resumes an answer that stopped part-way, as the same turn; without it the closing line offers nothing.
 * @param {() => void} [props.onCarryOn] Asks the assistant to carry on after an answer that stopped itself; without it the closing line offers nothing.
 * @param {() => void} [props.onSignIn] Takes the person through the site's sign-in again, offered on an answer that failed because their grant ended; without it the failure offers nothing.
 * @param {Map<string | number, import("./types.js").Message>} [props.changes] The changes and edits the answer's calls made, by the id of the row of the call that made each; each is drawn on that row.
 * @param {(msg: import("./types.js").Message) => void} [props.onOpenChange] Opens the changes dock at an undecided change, from its row.
 * @param {(key: string) => void} [props.onOpenMemory] Opens a saved entry the answer's message was answered beside, from its Activity line.
 * @param {(turn: import("./types.js").PastTurn) => void} [props.onOpenPast] Opens the past conversation a card under the answer names, at its turn.
 * @param {import("./types.js").RememberHandle} [props.remember] Remember on the message, its pictures and its selected words; absent, the message offers none.
 */
function ChatMessage({ msg, assistantName = "Assistant", lead = true, rows = true, renderCards, renderCallCard, onRate, readOnlyFeedback, loadAttachment, pictures, monitors, subagents, shell, waits, onFork, onEdit, editing, onRetry, onReadAloud, reading, readFailed, onContinue, onResume, onCarryOn, hooks, onSignIn, changes, onOpenChange, onOpenMemory, onOpenPast, remember }) {
  if (msg.role === "user" && msg.source) {
    return <ChatWakeSource source={msg.source} text={msg.content || ""} at={msg.ts || null} parentTitle={subagents && subagents.parentTitle} />;
  }
  if (msg.role === "user") return <UserTurn msg={msg} loadAttachment={loadAttachment} pictures={pictures} onFork={onFork} onEdit={onEdit} editing={editing} rows={rows} remember={remember} />;
  return (
    <AssistantTurn msg={msg} assistantName={assistantName} lead={lead} rows={rows}
      renderCards={renderCards} renderCallCard={renderCallCard} pictures={pictures} monitors={monitors} subagents={subagents} shell={shell} waits={waits} loadAttachment={loadAttachment} onRate={onRate} readOnlyFeedback={readOnlyFeedback} onFork={onFork} onRetry={onRetry}
      onReadAloud={onReadAloud} reading={reading} readFailed={readFailed}
      onContinue={onContinue} onResume={onResume} onCarryOn={onCarryOn} hooks={hooks} onSignIn={onSignIn} changes={changes} onOpenChange={onOpenChange}
      onOpenMemory={onOpenMemory} onOpenPast={onOpenPast} remember={remember} />
  );
}

export { ChatMessage };
