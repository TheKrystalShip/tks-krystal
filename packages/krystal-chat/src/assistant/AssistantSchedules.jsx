import React from "react";
import { Button, IconButton, Notice, SettingsRow, SettingsSection, Skeleton } from "@thekrystalship/krystal";
import { momentWords, pausedWords, scheduleIcon, whenWords } from "../chat/schedules.js";

// AssistantSchedules — every standing schedule of the person's conversations, soonest first, drawn by the chat in the
// conversation's place beside Permissions. Each row says when it is next due, which conversation it wakes and how
// often, opens that conversation, and removes the schedule; removing one here removes it everywhere it is drawn.
//
// `client` is the assistant client, stable across renders; its `schedules` reads the list and `removeSchedule`
// removes one. A schedule whose person's grant has ended is Paused, with no time it is next due, and offers Sign in again.
// `version` changes whenever a conversation's schedules change, which reads the list again. With no
// client there is nothing to read, and the view shows `unavailable`.

/**
 * @param {object} props
 * @param {import("../chat/types.js").AssistantClient | null} props.client The assistant's client. Null shows `unavailable`.
 * @param {number} [props.version] Changes when any conversation's schedules change; the list is read again.
 * @param {(conversationId: string) => string} [props.titleOf] The title of the conversation a schedule wakes.
 * @param {(conversationId: string) => void} [props.onOpenConversation] Opens the conversation a schedule wakes.
 * @param {(schedule: import("../chat/types.js").ScheduleInfo) => Promise<unknown>} [props.onRemove] Removes a schedule; the client's own `removeSchedule` when absent.
 * @param {() => void} [props.onSignIn] Takes the person through the site's sign-in again, offered on each paused schedule.
 * @param {import("react").ReactNode} [props.unavailable] why there is nothing to show
 */
function AssistantSchedules({ client, version = 0, titleOf, onOpenConversation, onRemove, onSignIn, unavailable = null }) {
  const [list, setList] = React.useState(/** @type {import("../chat/types.js").ScheduleInfo[] | null} */ (null));
  const [err, setErr] = React.useState(/** @type {string | null} */ (null));
  const [removing, setRemoving] = React.useState(/** @type {string | null} */ (null));
  const offered = !!client && typeof client.schedules === "function";

  React.useEffect(() => {
    if (!offered) return undefined;
    let live = true;
    client.schedules().then(
      (schedules) => { if (live) { setList(schedules); setErr(null); } },
      (e) => { if (live) setErr((e && e.userMessage) || "Couldn't read your schedules."); },
    );
    return () => { live = false; };
  }, [client, offered, version]);

  if (!offered) return <div className="k-assistant-panel">{unavailable}</div>;

  /** @param {import("../chat/types.js").ScheduleInfo} s */
  const remove = (s) => {
    if (removing) return;
    setRemoving(s.id);
    const removal = onRemove ? onRemove(s) : client.removeSchedule(s.conversationId, s.id);
    Promise.resolve(removal).then(
      () => { setRemoving(null); setList((l) => (l ? l.filter((x) => x.id !== s.id) : l)); },
      (e) => { setRemoving(null); setErr((e && e.userMessage) || "Couldn't remove that schedule."); },
    );
  };

  return (
    <div className="k-assistant-panel">
      {err && <Notice tone="danger">{err}</Notice>}
      <SettingsSection icon="calendar-clock" title="Schedules"
        meta="What wakes your conversations on its own. The rules each conversation has apply when it does.">
        {!err && list === null && [0, 1].map((i) => (
          <SettingsRow key={i} icon="calendar-clock" title={<Skeleton w={160} />} sub={<Skeleton w="50%" h={10} />} />
        ))}
        {list && list.length === 0 && <Notice>Nothing is scheduled. Ask the assistant to do something later or every so often.</Notice>}
        {list && list.map((s) => (
          <SettingsRow key={s.id} icon={scheduleIcon(s)} title={s.title}
            sub={[pausedWords(s) ? "Paused: " + pausedWords(s) : s.nextAt && "next " + momentWords(s.nextAt, s.zone),
              titleOf && titleOf(s.conversationId), whenWords(s)]
              .filter(Boolean).join(" · ")}>
            {pausedWords(s) && onSignIn && <Button variant="ghost" size="sm" onClick={onSignIn}>Sign in again</Button>}
            {onOpenConversation && (
              <Button variant="ghost" size="sm" onClick={() => onOpenConversation(s.conversationId)}>Open</Button>
            )}
            <IconButton icon="trash-2" label={"Remove " + s.title} variant="ghost" size="sm" tone="danger"
              busy={removing === s.id} disabled={!!removing} onClick={() => remove(s)} />
          </SettingsRow>
        ))}
      </SettingsSection>
    </div>
  );
}

export { AssistantSchedules };
