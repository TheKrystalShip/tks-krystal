// ChatMessage — one turn of the conversation. A person's message is a bubble on the right with what
// they attached above it, and under it a meta row with its time, Copy and, where the chat can branch,
// Edit: on hover or focus with a mouse, on a tap of the bubble on a touch screen. The assistant's
// answer is text in the column: its Activity line, what the person steered into it while it ran (as their own
// bubbles), the answer,
// whatever cards the product draws under it (`renderCards(msg)`, given the message when it carries
// `cards`), and once it is finished a meta row to copy it, retry it, rate it and read its time.
//
// `lead` marks the first assistant entry of a run — consecutive assistant-side entries with no message
// from the person between them — and only that one carries the assistant's mark and name. A turn that
// failed (`error`) says so in a warning line under whatever it had already written; `errorText` is the
// reason, and without one the content is the reason.

import React from "react";

import { IconButton } from "@thekrystalship/krystal";
import { Icon } from "@thekrystalship/krystal";
import { copyText } from "@thekrystalship/krystal";
import { VoiceNoteBubble } from "./VoiceNote.jsx";
import { ChatMessageAttachments } from "./ChatAttachments.jsx";
import { ChatPictureCard, ChatPictureTile } from "./ChatPictures.jsx";
import { renderMarkdown } from "./markdown.jsx";
import { ChatActivity } from "./ChatActivity.jsx";
import { ChatFeedback } from "./ChatFeedback.jsx";

const FAILED = "This turn didn’t complete.";

function TurnTime({ ts }) {
  if (!ts) return null;
  const d = new Date(ts);
  return (
    <time className="k-chat-turn__time" dateTime={d.toISOString()} title={d.toLocaleString()}>
      {d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
    </time>
  );
}

function CopyButton({ text, what }) {
  const [copied, setCopied] = React.useState(null);
  React.useEffect(() => {
    if (copied === null) return undefined;
    const t = setTimeout(() => setCopied(null), 1600);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <IconButton variant="ghost" size="xs" className="k-chat-turn__copy"
      icon={copied === true ? "check" : "copy"}
      label={copied === true ? "Copied" : copied === false ? "Couldn’t copy" : "Copy " + what}
      onClick={() => copyText(text).then(setCopied)} />
  );
}

function UserTurn({ msg, loadAttachment, pictures, onEdit, editing }) {
  // On a touch screen the row opens on a tap of the bubble; a mouse finds it by hover and focus.
  const [tapped, setTapped] = React.useState(false);
  const hasMeta = !!msg.ts || !!msg.content || !!onEdit;
  return (
    <div className={"k-chat-turn k-chat-turn--user" + (tapped ? " k-is-tapped" : "") + (editing ? " k-is-editing" : "")}>
      <ChatMessageAttachments attachments={msg.attachments} load={loadAttachment} />
      {(msg.voice || msg.content) && (
        <div className={"k-chat-turn__bubble" + (msg.voice ? " k-chat-turn__bubble--voice" : "")}
          onClick={() => setTapped((t) => !t)}>
          {msg.voice && <VoiceNoteBubble voice={msg.voice} />}
          {msg.content && <div className="k-chat-turn__said">{renderMarkdown(msg.content)}</div>}
        </div>
      )}
      {msg.picture && <div className="k-chat-turn__attachments"><ChatPictureTile picture={msg.picture} pictures={pictures} /></div>}
      {hasMeta && (
        <div className="k-chat-turn__meta">
          <TurnTime ts={msg.ts} />
          {msg.content && <CopyButton text={msg.content} what="message" />}
          {onEdit && (
            <IconButton variant="ghost" size="xs" className="k-chat-turn__edit" icon="pencil"
              label="Edit message" onClick={onEdit} />
          )}
        </div>
      )}
    </div>
  );
}

function AssistantTurn({ msg, assistantName, lead, renderCards, pictures, onRate, readOnlyFeedback, onRetry, changes, onOpenChange }) {
  // Content written by an older surface as the failure itself, with no separate reason.
  const errorOnly = msg.error && !msg.errorText;
  const answer = errorOnly ? "" : msg.content;
  const errorText = msg.error ? (msg.errorText || msg.content || FAILED) : null;
  const finished = !msg.live && !!answer;

  return (
    <div className={"k-chat-turn k-chat-turn--assistant" + (lead ? " k-chat-turn--lead" : "") + (msg.error ? " k-chat-turn--error" : "")}>
      {lead && (
        <div className="k-chat-turn__head">
          <span className="k-chat-turn__tile" aria-hidden="true"><Icon name="bot" size={13} strokeWidth={2} /></span>
          <span className="k-chat-turn__name">{assistantName}</span>
        </div>
      )}
      <ChatActivity msg={msg} changes={changes} onOpenChange={onOpenChange} />
      {/* What the person sent while the turn ran is theirs, drawn as their message within the answer it reached. */}
      {msg.steers && msg.steers.map((steer, i) => (
        <div key={(steer.inputId || steer.messageId || "s") + ":" + i} className="k-chat-turn k-chat-turn--user k-chat-turn--steer">
          <div className="k-chat-turn__bubble"><div className="k-chat-turn__said">{renderMarkdown(steer.text)}</div></div>
        </div>
      ))}
      {answer && <div className="k-chat-turn__answer">{renderMarkdown(answer)}</div>}
      {errorText && (
        <div className="k-chat-turn__warning" role="alert">
          <Icon name="alert-triangle" size={14} strokeWidth={2} />
          <span>{errorText}</span>
        </div>
      )}
      {msg.pictures && msg.pictures.map((p, i) => <ChatPictureCard key={p.callId ?? p.id ?? i} picture={p} pictures={pictures} />)}
      {msg.cards && msg.cards.length > 0 && renderCards && renderCards(msg)}
      {/* Only a finished answer can be copied or judged: a turn still streaming has nothing to rate yet. */}
      {finished && (
        <div className="k-chat-turn__meta">
          <CopyButton text={answer} what="answer" />
          {onRetry && (
            <IconButton variant="ghost" size="xs" className="k-chat-turn__retry" icon="rotate-ccw"
              label="Retry" onClick={onRetry} />
          )}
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
 * @param {(turnId: number, rating: "up" | "down" | null, note?: string) => void} [props.onRate] Called with the record id, the rating (null clears it) and an optional note when the person rates an answer.
 * @param {boolean} [props.readOnlyFeedback] Shows the rating the answer carries without letting it change.
 * @param {(attachment: import("./types.js").AttachmentInfo) => Promise<Blob>} [props.loadAttachment] Reads a sent attachment back as a Blob, for the pictures and files on a user turn.
 * @param {import("./types.js").PictureHandle} [props.pictures] What the message may do with the pictures it holds: the answer's cards and the person's tile.
 * @param {() => void} [props.onEdit] Puts a person's message in the composer to be sent again as a branch; without it the message has no Edit.
 * @param {boolean} [props.editing] Outlines a person's message that the composer is editing.
 * @param {() => void} [props.onRetry] Sends the message an answer replied to again as a branch; without it the answer has no Retry.
 * @param {Map<string | number, import("./types.js").Message>} [props.changes] The changes and edits the answer's calls made, by the id of the row of the call that made each; each is drawn on that row.
 * @param {(msg: import("./types.js").Message) => void} [props.onOpenChange] Opens the changes dock at an undecided change, from its row.
 */
function ChatMessage({ msg, assistantName = "Assistant", lead = true, renderCards, onRate, readOnlyFeedback, loadAttachment, pictures, onEdit, editing, onRetry, changes, onOpenChange }) {
  if (msg.role === "user") return <UserTurn msg={msg} loadAttachment={loadAttachment} pictures={pictures} onEdit={onEdit} editing={editing} />;
  return (
    <AssistantTurn msg={msg} assistantName={assistantName} lead={lead}
      renderCards={renderCards} pictures={pictures} onRate={onRate} readOnlyFeedback={readOnlyFeedback} onRetry={onRetry}
      changes={changes} onOpenChange={onOpenChange} />
  );
}

export { ChatMessage };
