import React from "react";
import { Button, IconButton, Notice, SettingsRow, SettingsSection, Skeleton } from "@thekrystalship/krystal";
import { eventLastRunWords, eventLine } from "../chat/events.js";

// AssistantEvents — every standing event subscription of the person's, drawn by the chat in the conversation's place
// beside Schedules. Each row says what it follows, the conversation it wakes (or that every occurrence opens one of its
// own), its last run and, while the person's grant has ended, that it is paused, and removes the subscription; removing
// one here removes it everywhere it is drawn. A subscription made to open a conversation of its own for each occurrence
// belongs to no conversation, so this list is the one place it is found.
//
// `client` is the assistant client, stable across renders; its `eventSubscriptions` reads the list and
// `removeEventSubscription` removes one. `version` changes whenever the person's subscriptions change, which reads the
// list again. With no client there is nothing to read, and the view shows `unavailable`.

/**
 * @param {object} props
 * @param {import("../chat/types.js").AssistantClient | null} props.client The assistant's client. Null shows `unavailable`.
 * @param {number} [props.version] Changes when any subscription changes; the list is read again.
 * @param {(conversationId: string) => string} [props.titleOf] The title of the conversation a subscription wakes.
 * @param {(conversationId: string) => void} [props.onOpenConversation] Opens the conversation a subscription wakes.
 * @param {(subscription: import("../chat/types.js").EventSubscriptionInfo) => Promise<unknown>} [props.onRemove] Removes a subscription; the client's own `removeEventSubscription` when absent.
 * @param {() => void} [props.onSignIn] Takes the person through the site's sign-in again, offered on each paused subscription.
 * @param {import("react").ReactNode} [props.unavailable] why there is nothing to show
 */
function AssistantEvents({ client, version = 0, titleOf, onOpenConversation, onRemove, onSignIn, unavailable = null }) {
  const [list, setList] = React.useState(/** @type {import("../chat/types.js").EventSubscriptionInfo[] | null} */ (null));
  const [err, setErr] = React.useState(/** @type {string | null} */ (null));
  const [removing, setRemoving] = React.useState(/** @type {string | null} */ (null));
  const offered = !!client && typeof client.eventSubscriptions === "function";

  React.useEffect(() => {
    if (!offered) return undefined;
    let live = true;
    client.eventSubscriptions().then(
      (subscriptions) => { if (live) { setList(subscriptions); setErr(null); } },
      (e) => { if (live) setErr((e && e.userMessage) || "Couldn't read the events you follow."); },
    );
    return () => { live = false; };
  }, [client, offered, version]);

  if (!offered) return <div className="k-assistant-panel">{unavailable}</div>;

  /** @param {import("../chat/types.js").EventSubscriptionInfo} s */
  const remove = (s) => {
    if (removing) return;
    setRemoving(s.id);
    const removal = onRemove ? onRemove(s) : client.removeEventSubscription(s.id);
    Promise.resolve(removal).then(
      () => { setRemoving(null); setList((l) => (l ? l.filter((x) => x.id !== s.id) : l)); },
      (e) => { setRemoving(null); setErr((e && e.userMessage) || "Couldn't remove that subscription."); },
    );
  };

  return (
    <div className="k-assistant-panel">
      {err && <Notice tone="danger">{err}</Notice>}
      <SettingsSection icon="bell-ring" title="Events"
        meta="What wakes your conversations when something happens. The rules each conversation has apply when it does.">
        {!err && list === null && [0, 1].map((i) => (
          <SettingsRow key={i} icon="bell-ring" title={<Skeleton w={160} />} sub={<Skeleton w="50%" h={10} />} />
        ))}
        {list && list.length === 0 && <Notice>Nothing is followed. Ask the assistant to tell you when something happens.</Notice>}
        {list && list.map((s) => (
          <SettingsRow key={s.id} icon="bell-ring" title={s.title || s.eventTitle}
            sub={[
              s.conversationId ? titleOf && titleOf(s.conversationId) : "A conversation of its own for each",
              eventLine(s),
              s.suspended ? "paused: " + s.suspended : eventLastRunWords(s),
            ].filter(Boolean).join(" · ")}>
            {s.suspended && onSignIn && <Button variant="ghost" size="sm" onClick={onSignIn}>Sign in again</Button>}
            {s.conversationId && onOpenConversation && (
              <Button variant="ghost" size="sm" onClick={() => onOpenConversation(s.conversationId)}>Open</Button>
            )}
            <IconButton icon="trash-2" label={"Remove " + (s.title || s.eventTitle)} variant="ghost" size="sm" tone="danger"
              busy={removing === s.id} disabled={!!removing} onClick={() => remove(s)} />
          </SettingsRow>
        ))}
      </SettingsSection>
    </div>
  );
}

export { AssistantEvents };
