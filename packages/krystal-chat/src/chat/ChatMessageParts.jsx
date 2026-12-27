// Chat message sub-components — leaf renderers with narrow prop interfaces.
// No parent state awareness, no conversation coupling.

import { Button, Icon } from "@thekrystalship/krystal";

// ---------- time ----------
// An entry's moment is `ts` (epoch ms) or `at` (epoch ms or an ISO string, as a stored entry carries
// it); null when it has neither or it does not parse.
/**
 * An entry's moment in epoch ms from its `ts` or `at`; null when it has neither or it does not parse.
 * @param {{ ts?: number, at?: number | string } | null | undefined} msg
 * @returns {number | null}
 */
function entryTime(msg) {
  const v = msg && (msg.ts != null ? msg.ts : msg.at);
  if (v == null) return null;
  const t = typeof v === "number" ? v : Date.parse(v);
  return Number.isFinite(t) ? t : null;
}

function clockOf(t) {
  return t == null ? null : new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

// The local calendar day a moment falls on, as a key two moments compare equal on.
/**
 * @param {number} t epoch ms
 * @returns {string}
 */
function dayKeyOf(t) {
  const d = new Date(t);
  return d.getFullYear() + "-" + d.getMonth() + "-" + d.getDate();
}

function dayLabel(t, now = Date.now()) {
  const key = dayKeyOf(t);
  if (key === dayKeyOf(now)) return "Today";
  const y = new Date(now);
  y.setDate(y.getDate() - 1);
  if (key === dayKeyOf(y.getTime())) return "Yesterday";
  const d = new Date(t);
  const sameYear = d.getFullYear() === new Date(now).getFullYear();
  return d.toLocaleDateString([], sameYear
    ? { weekday: "long", month: "long", day: "numeric" }
    : { month: "long", day: "numeric", year: "numeric" });
}

// A sentence used as a title loses its full stop; an ellipsis stays.
function asTitle(text) {
  return typeof text === "string" && /[^.]\.$/.test(text) ? text.slice(0, -1) : text;
}

function baseName(path) {
  const s = String(path || "");
  return s.slice(s.lastIndexOf("/") + 1) || s;
}

// ---------- events ----------
// Something that happened to the conversation rather than in it: one quiet centred line, an icon, a
// few words, the time. Colour is on the icon only, and only for a mode or an outcome — `tone` accent,
// warning or success; `alert` sets the whole line in the warning colour, for the one event that
// changes what the person can do next. `icon` is a Lucide name or a node. `action` is one quiet
// control at the line's end, for the event a person may want to act on where they read it.
/**
 * @param {object} props
 * @param {string | import("react").ReactNode} [props.icon] a Lucide name or a node
 * @param {"accent" | "warning" | "success"} [props.tone] The icon's colour; accent, warning or success.
 * @param {boolean} [props.alert] sets the whole line in the warning colour
 * @param {number | null} [props.at] epoch ms
 * @param {string} [props.className] Extra class on the row.
 * @param {import("react").ReactNode} [props.action] One control at the end of the line.
 * @param {string} [props.title] The event's words in full, for a line that cuts them short.
 * @param {import("react").ReactNode} [props.children] The words of the event.
 */
function ChatEventRow({ icon, tone, alert = false, at, className, action, title, children }) {
  const time = clockOf(entryTime({ at }));
  return (
    <div className={"k-chat-event" + (alert ? " k-chat-event--alert" : "") + (className ? " " + className : "")}>
      {icon && (
        <span className={"k-chat-event__icon" + (tone ? " k-chat-event__icon--" + tone : "")}>
          {typeof icon === "string" ? <Icon name={icon} size={14} strokeWidth={2} /> : icon}
        </span>
      )}
      <span className="k-chat-event__text" title={title}>{children}</span>
      {time && <span className="k-chat-event__time">{"· " + time}</span>}
      {action && <span className="k-chat-event__action">{action}</span>}
    </div>
  );
}

// What the assistant wrote down or forgot about the person during a turn, under that turn's answer, on
// one line as every event is: a long memory is cut short, and read whole by pointing at it or opening it.
// A memory written is offered for correcting where it is read; one forgotten is gone and offers
// nothing. `onOpen(key)` opens the memory; without it (a transcript under review, where the memory is
// somebody else's) the line is only read.
/**
 * @param {object} props
 * @param {import("./types.js").MemoryNote} props.note
 * @param {((key: string) => void) | null} [props.onOpen] Opens the memory written, to read or correct it.
 */
function ChatMemoryNote({ note, onOpen }) {
  const written = note.action === "remembered";
  return (
    <ChatEventRow icon="brain" tone={written ? "accent" : undefined} className="k-chat-event--memory"
      title={note.summary}
      action={written && onOpen
        ? <Button variant="ghost" size="xs" onClick={() => onOpen(note.key)}>Edit</Button>
        : null}>
      {(written ? "Remembered: " : "Forgot: ") + note.summary}
    </ChatEventRow>
  );
}

// Where a conversation crosses into another day.
/**
 * @param {object} props
 * @param {number | string | null} props.at epoch ms or an ISO string
 */
function ChatDaySeparator({ at }) {
  const t = entryTime({ at });
  if (t == null) return null;
  return <div className="k-chat-event k-chat-event--day" role="separator">{dayLabel(t)}</div>;
}

// An event entry in the transcript, worded from what it records — which switch moved and where it
// stands, which assistant is now spoken to, which host's assistant left or came back.
/**
 * An event entry in the transcript, worded from what it records.
 * @param {object} props
 * @param {import("./types.js").Message} props.msg The event message: a `toggle`, `scope`, `checkpoint`, `system` or `day` entry, or any entry with a `label`.
 */
function ChatEvent({ msg }) {
  const at = entryTime(msg);
  switch (msg.role) {
    case "toggle":
      return (
        <ChatEventRow icon="lightbulb" tone={msg.on ? "accent" : undefined} at={at}>
          {msg.on ? "Thinking turned on" : "Thinking turned off"}
        </ChatEventRow>
      );
    case "scope":
      return <ChatEventRow icon="target" at={at}>{msg.name ? "Talking to " + msg.name : msg.label}</ChatEventRow>;
    case "checkpoint":
      return <ChatEventRow icon="history" at={at}>Earlier messages summarized</ChatEventRow>;
    case "notice":
      return <ChatEventRow icon="clock" at={at}>{msg.label}</ChatEventRow>;
    // A setting the agent names, where it now stands.
    case "setting":
      return <ChatEventRow icon={msg.icon} at={at}>{msg.label}</ChatEventRow>;
    case "rule":
      return (
        <ChatEventRow icon={msg.allowed ? "shield-check" : "shield-off"} tone={msg.allowed ? "accent" : undefined} at={at}>
          {(msg.allowed ? "Allowed here: " : "No longer allowed here: ") + (msg.permission === "*" ? "every ask" : msg.title || msg.permission)}
        </ChatEventRow>
      );
    case "system":
      return (
        <ChatEventRow icon="alert-triangle" alert at={at}>
          The assistant stopped answering · messages wait until it’s back
        </ChatEventRow>
      );
    case "day":
      return <ChatDaySeparator at={at} />;
    default:
      return msg.label ? <ChatEventRow at={at}>{msg.label}</ChatEventRow> : null;
  }
}

export {
  baseName, asTitle, clockOf,
  ChatEvent, ChatEventRow, ChatMemoryNote, ChatDaySeparator, entryTime, dayKeyOf,
};
