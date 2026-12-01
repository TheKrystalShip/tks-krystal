// What the chat draws of a conversation's event subscriptions (events.js). A subscription the assistant made is a card
// under the answer whose call made it: the event type's title, what it follows in words, and Remove; once removed, the
// card says so in Remove's place and dims. A subscription whose grant has ended says it waits for the person to sign
// in again. The event that wakes the conversation is drawn as its source (`ChatWakeSource`), and what the
// conversation's unattended runs had nothing to tell stands among the turns as one quiet line (`ChatSilentNote`).

import { Button } from "@thekrystalship/krystal";
import { ChatCard, ChatCardRow, ChatCardRows } from "./ChatCard.jsx";
import { ChatEventRow } from "./ChatMessageParts.jsx";
import { useRemoval } from "./ChatSchedules.jsx";
import { eventEnd, eventLine, eventStanding } from "./events.js";

/**
 * A subscription the assistant made, as a card under the answer.
 * @param {object} props
 * @param {import("./types.js").EventSubscriptionInfo} props.subscription The subscription as the conversation's list holds it now.
 * @param {(subscription: import("./types.js").EventSubscriptionInfo) => Promise<unknown>} [props.onRemove] Removes it; absent, the card offers no Remove.
 */
function ChatEventSubscriptionCard({ subscription, onRemove }) {
  const { busy, failed, remove } = useRemoval(onRemove);
  const standing = eventStanding(subscription);
  const end = eventEnd(subscription);
  const why = failed[subscription.id];
  return (
    <ChatCard className="k-chat-subscription" icon="bell-ring" tone={standing ? "accent" : "muted"}
      title={subscription.eventTitle} sub={eventLine(subscription)} subMono={false}
      action={standing && onRemove
        ? <Button variant="ghost" size="xs" busy={busy === subscription.id} onClick={() => remove(subscription)}>Remove</Button>
        : end ? <span className="k-chat-subscription__end">{end}</span> : null}>
      {(standing && subscription.suspended) || why ? (
        <ChatCardRows>
          {standing && subscription.suspended && <ChatCardRow label="Paused" value={subscription.suspended} />}
          {why && <ChatCardRow value={<span role="alert">{why}</span>} verdict="danger" verdictLabel="Not removed" />}
        </ChatCardRows>
      ) : null}
    </ChatCard>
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

export { ChatEventSubscriptionCard, ChatSilentNote };
