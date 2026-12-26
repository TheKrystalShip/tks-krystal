// ChatWord — what an agent has to say beside its answer, by its weight: something to know is an event line, something to
// mind and something that went wrong are bordered cards.

import { ChatCard } from "./ChatCard.jsx";
import { ChatEventRow, entryTime } from "./ChatMessageParts.jsx";

/**
 * @param {object} props
 * @param {import("./types.js").Message} props.msg The `word` entry: `{ severity, title, description? }`.
 */
function ChatWord({ msg }) {
  if (msg.severity === "info") {
    return <ChatEventRow icon="info" at={entryTime(msg)} title={msg.description}>{[msg.title, msg.description].filter(Boolean).join(" \u00b7 ")}</ChatEventRow>;
  }
  const wrong = msg.severity === "error";
  return (
    <div role={wrong ? "alert" : "status"}>
      <ChatCard className={"k-chat-word k-chat-word--" + msg.severity} icon={wrong ? "x" : "triangle-alert"} tone={wrong ? "danger" : "warn"}
        title={msg.title} sub={msg.description} subMono={false} />
    </div>
  );
}

export { ChatWord };
