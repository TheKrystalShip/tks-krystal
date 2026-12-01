// What the chat draws of a conversation's event subscriptions (events.js). A subscription the assistant made is a card
// under the answer whose call made it: the event type's title, what it follows in words, and Remove; once removed, the
// card says so in Remove's place and dims, and its last run stands in a row. A subscription whose grant has ended is
// Paused, says it waits for the person to sign in again and offers that. The header's tag counts the conversation's
// standing subscriptions and opens them, each with its last run and Remove. The event that wakes the conversation is drawn as its source (`ChatWakeSource`), and what the
// conversation's unattended runs had nothing to tell stands among the turns as one quiet line (`ChatSilentNote`).

import { Button, Icon, IconButton, Popover } from "@thekrystalship/krystal";
import { ChatCard, ChatCardRow, ChatCardRows } from "./ChatCard.jsx";
import { ChatEventRow } from "./ChatMessageParts.jsx";
import { useRemoval } from "./ChatSchedules.jsx";
import { eventEnd, eventLastRunWords, eventLine, eventStanding } from "./events.js";

/**
 * A subscription the assistant made, as a card under the answer.
 * @param {object} props
 * @param {import("./types.js").EventSubscriptionInfo} props.subscription The subscription as the conversation's list holds it now.
 * @param {(subscription: import("./types.js").EventSubscriptionInfo) => Promise<unknown>} [props.onRemove] Removes it; absent, the card offers no Remove.
 * @param {() => void} [props.onSignIn] Takes the person through the site's sign-in again, offered while the subscription is paused; absent, the card only says it is paused.
 */
function ChatEventSubscriptionCard({ subscription, onRemove, onSignIn }) {
  const { busy, failed, remove } = useRemoval(onRemove);
  const standing = eventStanding(subscription);
  const end = eventEnd(subscription);
  const why = failed[subscription.id];
  const paused = standing && subscription.suspended;
  const lastRun = eventLastRunWords(subscription);
  return (
    <ChatCard className="k-chat-subscription" icon="bell-ring" tone={standing ? "accent" : "muted"}
      title={subscription.eventTitle} sub={eventLine(subscription)} subMono={false}
      action={standing && onRemove
        ? <Button variant="ghost" size="xs" busy={busy === subscription.id} onClick={() => remove(subscription)}>Remove</Button>
        : end ? <span className="k-chat-subscription__end">{end}</span> : null}>
      {paused || lastRun || why ? (
        <ChatCardRows>
          {lastRun && <ChatCardRow label="Last run" value={lastRun} />}
          {paused && (
            <ChatCardRow label="Paused" value={subscription.suspended}
              action={onSignIn ? <Button variant="ghost" size="xs" onClick={onSignIn}>Sign in again</Button> : undefined} />
          )}
          {why && <ChatCardRow value={<span role="alert">{why}</span>} verdict="danger" verdictLabel="Not removed" />}
        </ChatCardRows>
      ) : null}
    </ChatCard>
  );
}

/**
 * The header's tag: how many event subscriptions stand in the conversation, opening them with their last run and Remove.
 * Nothing is drawn while none stands.
 * @param {object} props
 * @param {import("./types.js").EventSubscriptionInfo[]} props.subscriptions The conversation's subscriptions, removed ones included.
 * @param {(subscription: import("./types.js").EventSubscriptionInfo) => Promise<unknown>} [props.onRemove] Removes one.
 * @param {() => void} [props.onSignIn] Takes the person through the site's sign-in again, offered on each paused subscription.
 */
function ChatEventsButton({ subscriptions, onRemove, onSignIn }) {
  const { busy, failed, remove } = useRemoval(onRemove);
  const standing = subscriptions.filter(eventStanding);
  if (!standing.length) return null;
  const count = standing.length + (standing.length === 1 ? " event" : " events");
  return (
    <Popover title="Events followed here" placement="bottom-start" className="k-chat-schedules"
      trigger={<Button variant="outline" size="xs" icon="bell-ring" className="k-chat-head__schedules">{count}</Button>}>
      <ul className="k-chat-schedules__list">
        {standing.map((s) => (
          <li key={s.id} className="k-chat-schedules__row">
            <span className="k-chat-schedules__tile"><Icon name="bell-ring" size={12} strokeWidth={2} /></span>
            <span className="k-chat-schedules__titles">
              <span className="k-chat-schedules__title">{s.title || s.eventTitle}</span>
              <span className="k-chat-schedules__sub">
                {[eventLine(s), s.suspended ? "paused: " + s.suspended : eventLastRunWords(s)].filter(Boolean).join(" · ")}
              </span>
              {failed[s.id] && <span className="k-chat-schedules__sub k-chat-schedules__sub--error" role="alert">{failed[s.id]}</span>}
              {s.suspended && onSignIn && <Button variant="ghost" size="xs" onClick={onSignIn}>Sign in again</Button>}
            </span>
            {onRemove && (
              <IconButton icon="trash-2" label={"Remove " + (s.title || s.eventTitle)} variant="ghost" size="sm" tone="danger"
                busy={busy === s.id} disabled={!!busy && busy !== s.id} onClick={() => remove(s)} />
            )}
          </li>
        ))}
      </ul>
    </Popover>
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

export { ChatEventSubscriptionCard, ChatEventsButton, ChatSilentNote };
