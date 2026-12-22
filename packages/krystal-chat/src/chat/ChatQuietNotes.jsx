// The quiet lines among the turns: what happened in the conversation without waking the model (`ChatQuietNote`: a monitor
// stopped, a sub-agent ended), and the unattended runs that had nothing to tell the person (`ChatSilentNote`).

import { Button } from "@thekrystalship/krystal";
import { ChatEventRow } from "./ChatMessageParts.jsx";

/**
 * What happened without waking the model, as one quiet line in the transcript.
 * @param {object} props
 * @param {import("./types.js").QuietNote} props.note
 */
function ChatQuietNote({ note }) {
  return (
    <ChatEventRow icon={note.icon} tone={note.tone} alert={note.alert} at={note.time} className="k-chat-event--note"
      action={note.action && <Button variant="ghost" size="xs" onClick={note.action.onClick}>{note.action.label}</Button>}>
      {note.text}
    </ChatEventRow>
  );
}

/**
 * The quiet line for unattended runs that had nothing to tell the person: one line for a run of consecutive ones.
 * @param {object} props
 * @param {number} props.count How many consecutive runs the line stands for.
 * @param {string[]} [props.titles] The titles of the sources that started them, in order.
 * @param {number | null} [props.at] When the last of them ended, epoch ms.
 */
function ChatSilentNote({ count, titles = [], at }) {
  const sources = [...new Set(titles.filter(Boolean))];
  const text = (count === 1 ? "Nothing to tell" : "Nothing to tell, " + count + " runs") + (sources.length ? ": " + sources.join(", ") : "");
  return <ChatEventRow icon="bell-off" at={at} className="k-chat-event--silent">{text}</ChatEventRow>;
}

export { ChatQuietNote, ChatSilentNote };
