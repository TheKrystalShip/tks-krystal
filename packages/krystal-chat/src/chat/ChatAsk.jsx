// ChatAsk — an action a running call asked the person to allow, OpenCode's permission prompt. While it
// waits it is drawn with what would change (each edit's diff) and three answers: Allow once, Always
// allow, and Reject, which opens a field for what the assistant should do instead and sends the
// rejection with those words, or without any. Once answered, or once its turn has ended, it is one line
// saying how it ended, and what the person wrote with a rejection.
//
// `msg` is an `ask` entry: `{ requestId, tool, title, summary?, edits?, state, message?, reasked?, heldUntil?, rule? }`, its
// state `open`, `once`, `always`, `reject`, `ended` (its turn ended first) or `elsewhere` (answered on another
// surface). A product names the action its own way through `title`, `sub` (null draws no line), `body` (drawn above
// the edits), `icon`, and `folded` where its edits are a technical file that its words already say: they then stand behind
// "Show details". An ask put again because what it will do changed since the person answered says so, and one
// whose notification waits for the person's quiet hours to end says until when. One of a command that asks every time
// whatever was allowed (`rule`) says so, "also here" where the conversation allows the others (`alsoHere`), and shows the
// command. An answer that carries where it came from (`answeredFrom`, "Cinema", "a notification") and when (`repliedAt`)
// says both: "Allowed once · from Cinema · 8:20 PM". `open` says the person may still answer;
// `onReply(msg, reply, message?)` takes `once`, `always` or `reject` and may return a promise, the buttons staying
// busy until it settles. A reply that fails leaves the ask answerable and says why on the card, in the assistant's own
// sentence; one refused because the person's grant ended offers `onSignIn`.

import React from "react";

import { Button, Icon } from "@thekrystalship/krystal";
import { Input } from "@thekrystalship/krystal";

import { ChatCard, ChatCardRow, ChatCardRows } from "./ChatCard.jsx";
import { ChatChangeDiff } from "./ChatChanges.jsx";
import { clockOf } from "./ChatMessageParts.jsx";
import { momentWords } from "./moments.js";
import { SecretText } from "./SecretText.jsx";

const ENDED = {
  once: { icon: "check", sub: "Allowed once" },
  always: { icon: "check-check", sub: "Always allowed" },
  reject: { icon: "x", sub: "Rejected" },
  ended: { icon: "clock", sub: "Ended before you answered" },
  elsewhere: { icon: "check", sub: "Answered on another device" },
};

const REASKED = "What this will do changed since you answered, so it asks again.";

/**
 * @param {object} props
 * @param {import("./types.js").Message} props.msg
 * @param {string} [props.title] names the action in place of the ask's title
 * @param {string | null} [props.sub] the line under the title in place of the summary; null draws none
 * @param {import("react").ReactNode} [props.body] what the action does, under its title
 * @param {string} [props.icon] a Lucide name for the card while it waits
 * @param {boolean} [props.folded] whether the edits begin hidden behind "Show details"
 * @param {boolean} [props.open] whether the person may still answer
 * @param {boolean} [props.alsoHere] whether the conversation's own rules allow the others of its kind, for an ask that is put all the same
 * @param {(msg: import("./types.js").Message, reply: "once" | "always" | "reject", message?: string) => unknown} [props.onReply]
 * @param {() => void} [props.onSignIn] Takes the person through the site's sign-in again, offered when a reply is refused because their grant ended.
 */
function ChatAsk({ msg, title: named, sub: subGiven, body, icon = "shield-question", folded = false, open, alsoHere = false, onReply, onSignIn }) {
  const [sending, setSending] = React.useState(/** @type {string | null} */ (null));
  const [failed, setFailed] = React.useState(/** @type {{ why: string, signIn: boolean } | null} */ (null));
  const [rejecting, setRejecting] = React.useState(false);
  const [feedback, setFeedback] = React.useState("");
  const [detailed, setDetailed] = React.useState(false);
  const fieldRef = React.useRef(/** @type {HTMLInputElement | null} */ (null));
  React.useEffect(() => {
    if (rejecting && fieldRef.current) fieldRef.current.focus({ preventScroll: true });
  }, [rejecting]);

  const title = named || msg.title || msg.tool;
  const asked = msg.rule && !named ? title + "?" : title;
  const answerable = open && msg.state === "open" && !!onReply;

  if (!answerable) {
    const end = ENDED[msg.state] || ENDED.ended;
    const answer = msg.state === "once" || msg.state === "always" || msg.state === "reject";
    const sub = [
      end.sub,
      answer && msg.answeredFrom ? "from " + msg.answeredFrom : null,
      answer && msg.repliedAt != null ? clockOf(msg.repliedAt) : null,
      msg.state === "reject" && msg.message ? msg.message : null,
    ].filter(Boolean).join(" \u00b7 ");
    return <ChatCard className="k-chat-actcard k-chat-ask" icon={end.icon} title={title} sub={sub} subMono={false} />;
  }

  /** @param {"once" | "always" | "reject"} reply */
  const send = async (reply) => {
    if (sending) return;
    setSending(reply);
    setFailed(null);
    try {
      const text = feedback.trim();
      await onReply(msg, reply, reply === "reject" && text ? text : undefined);
    } catch (e) {
      setSending(null);
      setFailed({
        why: (e && e.userMessage) || "That didn\u2019t go through. Try again.",
        signIn: !!(e && e.envCode === "grant-ended"),
      });
    }
  };

  const edits = Array.isArray(msg.edits) ? msg.edits : [];
  const own = msg.rule ? (alsoHere ? "Always asks, also here" : "Always asks") : msg.summary || null;

  return (
    <ChatCard className="k-chat-actcard k-chat-ask" tone="warn" icon={icon} title={asked}
      sub={subGiven !== undefined ? subGiven : own} subMono={false}>
      {body !== undefined ? body : msg.rule && msg.summary && <pre className="k-chat-ask__command"><SecretText text={msg.summary} /></pre>}
      {folded && edits.length > 0 && (
        <button type="button" className="k-chat-change__head k-chat-ask__details" aria-expanded={detailed} onClick={() => setDetailed(!detailed)}>
          <span className="k-chat-change__pen k-chat-change__pen--muted">
            <Icon name={detailed ? "chevron-down" : "chevron-right"} size={14} strokeWidth={2} />
          </span>
          {detailed ? "Hide details" : "Show details"}
        </button>
      )}
      {(!folded || detailed) && edits.map((edit, i) => <ChatChangeDiff key={edit.path || i} edit={edit} />)}
      {(msg.reasked || msg.heldUntil != null || failed) && (
        <ChatCardRows>
          {msg.reasked && <ChatCardRow label="Changed" value={REASKED} />}
          {msg.heldUntil != null && <ChatCardRow label="Notification" value={"Held until " + momentWords(msg.heldUntil)} />}
          {failed && (
            <ChatCardRow value={<span role="alert">{failed.why}</span>} verdict="danger" verdictLabel="Not sent" />
          )}
        </ChatCardRows>
      )}
      {failed && failed.signIn && onSignIn && (
        <div className="k-chat-ask__foot">
          <Button variant="secondary" size="sm" icon="log-in" onClick={onSignIn}>Sign in again</Button>
        </div>
      )}
      {rejecting ? (
        <div className="k-chat-ask__foot" role="group" aria-label={"Reject " + title}>
          <Input ref={fieldRef} size="sm" wide value={feedback} disabled={!!sending} maxLength={2000}
            aria-label="What the assistant should do instead" placeholder="What should it do instead? (optional)"
            onChange={(e) => setFeedback(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") { e.preventDefault(); send("reject"); }
              if (e.key === "Escape") { e.preventDefault(); setRejecting(false); }
            }} />
          <Button variant="danger" size="sm" icon="x" busy={sending === "reject"} disabled={!!sending} onClick={() => send("reject")}>
            Reject
          </Button>
          <Button variant="ghost" size="sm" disabled={!!sending} onClick={() => setRejecting(false)}>Back</Button>
        </div>
      ) : (
        <div className="k-chat-ask__foot" role="group" aria-label={"Allow " + title}>
          <Button variant="primary" size="sm" icon="check" busy={sending === "once"} disabled={!!sending} onClick={() => send("once")}>
            Allow once
          </Button>
          {!msg.everyTime && (
            <Button variant="secondary" size="sm" icon="check-check" busy={sending === "always"} disabled={!!sending} onClick={() => send("always")}>
              Always allow
            </Button>
          )}
          <Button variant="ghost" size="sm" tone="danger" icon="x" disabled={!!sending} onClick={() => setRejecting(true)}>
            Reject
          </Button>
        </div>
      )}
    </ChatCard>
  );
}

export { ChatAsk };
