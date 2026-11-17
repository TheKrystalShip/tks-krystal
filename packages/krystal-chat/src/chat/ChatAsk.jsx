// ChatAsk — an action a running call asked the person to allow, OpenCode's permission prompt. While it
// waits it is drawn with what would change (each edit's diff) and three answers: Allow once, Always
// allow, and Reject, which opens a field for what the assistant should do instead and sends the
// rejection with those words, or without any. Once answered, or once its turn has ended, it is one line
// saying how it ended, and what the person wrote with a rejection.
//
// `msg` is an `ask` entry: `{ requestId, tool, title, summary?, edits?, state, message? }`, its state
// `open`, `once`, `always`, `reject` or `ended`. A product names the action its own way through `title`,
// `sub` (null draws no line), `body` (drawn above the edits) and `icon`. `open` says the person may still answer;
// `onReply(msg, reply, message?)` takes `once`, `always` or `reject` and may return a promise, the
// buttons staying busy until it settles. A reply that fails leaves the ask answerable.

import React from "react";

import { Button } from "@thekrystalship/krystal";
import { Input } from "@thekrystalship/krystal";

import { ChatCard } from "./ChatCard.jsx";
import { ChatChangeDiff } from "./ChatChanges.jsx";

const ENDED = {
  once: { icon: "check", sub: "Allowed once" },
  always: { icon: "check-check", sub: "Always allowed" },
  reject: { icon: "x", sub: "Rejected" },
  ended: { icon: "clock", sub: "Ended before you answered" },
};

/**
 * @param {object} props
 * @param {import("./types.js").Message} props.msg
 * @param {string} [props.title] names the action in place of the ask's title
 * @param {string | null} [props.sub] the line under the title in place of the summary; null draws none
 * @param {import("react").ReactNode} [props.body] what the action does, under its title
 * @param {string} [props.icon] a Lucide name for the card while it waits
 * @param {boolean} [props.open] whether the person may still answer
 * @param {(msg: import("./types.js").Message, reply: "once" | "always" | "reject", message?: string) => unknown} [props.onReply]
 */
function ChatAsk({ msg, title: named, sub: subGiven, body, icon = "shield-question", open, onReply }) {
  const [sending, setSending] = React.useState(/** @type {string | null} */ (null));
  const [rejecting, setRejecting] = React.useState(false);
  const [feedback, setFeedback] = React.useState("");
  const fieldRef = React.useRef(/** @type {HTMLInputElement | null} */ (null));
  React.useEffect(() => {
    if (rejecting && fieldRef.current) fieldRef.current.focus({ preventScroll: true });
  }, [rejecting]);

  const title = named || msg.title || msg.tool;
  const answerable = open && msg.state === "open" && !!onReply;

  if (!answerable) {
    const end = ENDED[msg.state] || ENDED.ended;
    const sub = msg.state === "reject" && msg.message ? "Rejected · " + msg.message : end.sub;
    return <ChatCard className="k-chat-actcard k-chat-ask" icon={end.icon} title={title} sub={sub} subMono={false} />;
  }

  /** @param {"once" | "always" | "reject"} reply */
  const send = async (reply) => {
    if (sending) return;
    setSending(reply);
    try {
      const text = feedback.trim();
      await onReply(msg, reply, reply === "reject" && text ? text : undefined);
    } catch {
      setSending(null);
    }
  };

  const edits = Array.isArray(msg.edits) ? msg.edits : [];

  return (
    <ChatCard className="k-chat-actcard k-chat-ask" tone="warn" icon={icon} title={title}
      sub={subGiven !== undefined ? subGiven : msg.summary || null} subMono={false}>
      {body}
      {edits.map((edit, i) => <ChatChangeDiff key={edit.path || i} edit={edit} />)}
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
          <Button variant="secondary" size="sm" icon="check-check" busy={sending === "always"} disabled={!!sending} onClick={() => send("always")}>
            Always allow
          </Button>
          <Button variant="ghost" size="sm" tone="danger" icon="x" disabled={!!sending} onClick={() => setRejecting(true)}>
            Reject
          </Button>
        </div>
      )}
    </ChatCard>
  );
}

export { ChatAsk };
