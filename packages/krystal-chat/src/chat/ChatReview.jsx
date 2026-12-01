// ChatReview — what a memory review of the conversation wrote, as one event line in the transcript ("Remembered 3 things
// and forgot 1 from this conversation · 8:30 PM") with Review, which opens the lines under it: each says what was
// remembered and which message of the person's or result of a call showed it ("From your message at 8:04 PM"), and a line
// it removed is struck through ("Forgot · from your message at 8:04 PM"). A remembered line has Forget, which asks twice
// as the memory page does and goes through the memory route; "All memories" opens that page. The line stands only where a
// review wrote something.
//
// `msg` is a `review` entry: `{ remembered, forgotten, at }`, each line `{ text, from? }`. `review` is what the chat may do
// with them (`onForget(line)`, which may reject with a sentence, and `onOpenMemories()`); without it, a transcript under
// review, the lines are only read.

import React from "react";
import { Button } from "@thekrystalship/krystal";
import { Icon } from "@thekrystalship/krystal";
import { ChatEventRow, entryTime } from "./ChatMessageParts.jsx";
import { memorySourceWords, reviewWords } from "./memories.js";

/** @param {string | null} words @returns {string} */
function forgotWords(words) {
  return "Forgot" + (words ? " · " + words.charAt(0).toLowerCase() + words.slice(1) : "");
}

/**
 * @param {object} props
 * @param {import("./types.js").Message} props.msg The `review` entry.
 * @param {import("./types.js").ReviewHandle} [props.review] What the lines may do; absent, they are only read.
 */
function ChatReview({ msg, review }) {
  const [open, setOpen] = React.useState(false);
  const [armed, setArmed] = React.useState(/** @type {number | null} */ (null));
  const [busy, setBusy] = React.useState(/** @type {number | null} */ (null));
  const [gone, setGone] = React.useState(() => /** @type {Set<number>} */ (new Set()));
  const [failed, setFailed] = React.useState(/** @type {Record<number, string>} */ ({}));
  const listId = React.useId();
  const remembered = msg.remembered || [];
  const forgotten = msg.forgotten || [];
  const onForget = review && review.onForget;

  const forget = (i) => {
    if (busy != null) return;
    if (armed !== i) { setArmed(i); return; }
    setBusy(i);
    setFailed((f) => { const { [i]: _, ...rest } = f; return rest; });
    Promise.resolve(onForget(remembered[i])).then(
      () => { setBusy(null); setArmed(null); setGone((g) => new Set(g).add(i)); },
      (e) => { setBusy(null); setArmed(null); setFailed((f) => ({ ...f, [i]: (e && e.userMessage) || "Couldn’t forget that." })); },
    );
  };

  const line = (l, i, struck, kept) => {
    const source = memorySourceWords(l.from);
    return (
      <li key={(struck ? "f" : "r") + i} className={"k-chat-review__line" + (struck ? " k-chat-review__line--forgot" : "")}>
        <span className="k-chat-review__tile"><Icon name={struck ? "eraser" : "brain"} size={12} strokeWidth={2} /></span>
        <span className="k-chat-review__words">
          <span className="k-chat-review__text">{l.text}</span>
          <span className="k-chat-review__source">{struck ? forgotWords(source) : source}</span>
          {kept && failed[i] && <span className="k-chat-review__source k-chat-review__source--error" role="alert">{failed[i]}</span>}
        </span>
        {kept && onForget && (
          <Button variant="ghost" size="xs" icon="trash-2" armed={armed === i} busy={busy === i}
            disabled={busy != null && busy !== i} aria-label={"Forget: " + l.text} onClick={() => forget(i)}>
            {armed === i ? "Forget for good" : "Forget"}
          </Button>
        )}
      </li>
    );
  };

  const standing = remembered.map((l, i) => ({ l, i })).filter(({ i }) => !gone.has(i));
  const struck = [...remembered.filter((_, i) => gone.has(i)), ...forgotten];
  return (
    <>
      <ChatEventRow icon="brain" tone="accent" at={entryTime(msg)} className="k-chat-event--review" title={reviewWords(msg)}
        action={(
          <Button variant="ghost" size="xs" aria-expanded={open} aria-controls={open ? listId : undefined}
            onClick={() => setOpen((o) => !o)}>
            Review
          </Button>
        )}>
        {reviewWords(msg)}
      </ChatEventRow>
      {open && (
        <div className="k-chat-review" id={listId}>
          <div className="k-chat-review__head">
            <span className="k-chat-review__title">{standing.length ? "Remembered from this conversation" : "Forgotten from this conversation"}</span>
            {review && review.onOpenMemories && (
              <Button variant="ghost" size="xs" iconRight="arrow-right" onClick={review.onOpenMemories}>All memories</Button>
            )}
          </div>
          <ul className="k-chat-review__lines">
            {standing.map(({ l, i }) => line(l, i, false, true))}
            {struck.map((l, i) => line(l, i, true, false))}
          </ul>
        </div>
      )}
    </>
  );
}

export { ChatReview };
