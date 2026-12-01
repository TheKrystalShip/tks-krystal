// What the chat draws of a conversation's schedules (schedules.js). A schedule the assistant made is a card under the
// answer whose call made it: its tile by kind, its title, when it runs and when next, Remove, and the prompt it wakes the
// conversation with; once removed or over, the card says so in Remove's place and dims. The header's tag counts the
// conversation's standing schedules and opens them, each with its last run and Remove. A wake's message is the
// schedule's prompt under "Schedule · {title}", drawn as its source rather than as the person's bubble, and what a
// schedule did without waking the model stands among the turns as a quiet line.

import React from "react";
import { Button, Icon, IconButton, Popover } from "@thekrystalship/krystal";
import { ChatCard, ChatCardRow, ChatCardRows } from "./ChatCard.jsx";
import { ChatEventRow, clockOf } from "./ChatMessageParts.jsx";
import { lastRunWords, scheduleEnd, scheduleIcon, scheduleLine, scheduleStanding, sourceWords, whenWords } from "./schedules.js";

/**
 * Runs a removal, holding the button busy while it runs and the reason it was refused after.
 * @param {((schedule: import("./types.js").ScheduleInfo) => Promise<unknown>) | undefined} onRemove
 */
function useRemoval(onRemove) {
  const [busy, setBusy] = React.useState(/** @type {string | null} */ (null));
  const [failed, setFailed] = React.useState(/** @type {Record<string, string>} */ ({}));
  /** @param {import("./types.js").ScheduleInfo} schedule */
  const remove = (schedule) => {
    if (!onRemove || busy) return;
    setBusy(schedule.id);
    setFailed((f) => { const { [schedule.id]: _, ...rest } = f; return rest; });
    Promise.resolve(onRemove(schedule)).then(
      () => setBusy(null),
      (e) => {
        setBusy(null);
        setFailed((f) => ({ ...f, [schedule.id]: "Not removed" + (e && e.userMessage ? ": " + e.userMessage : "") }));
      },
    );
  };
  return { busy, failed, remove };
}

/**
 * A schedule the assistant made, as a card under the answer.
 * @param {object} props
 * @param {import("./types.js").ScheduleInfo} props.schedule The schedule as the conversation's list holds it now.
 * @param {(schedule: import("./types.js").ScheduleInfo) => Promise<unknown>} [props.onRemove] Removes it; absent, the card offers no Remove.
 */
function ChatScheduleCard({ schedule, onRemove }) {
  const { busy, failed, remove } = useRemoval(onRemove);
  const standing = scheduleStanding(schedule);
  const end = scheduleEnd(schedule);
  const why = failed[schedule.id];
  return (
    <ChatCard className="k-chat-schedule" icon={scheduleIcon(schedule)} tone={standing ? "accent" : "muted"}
      title={schedule.title} sub={standing ? scheduleLine(schedule) : whenWords(schedule)} subMono={false}
      action={standing && onRemove
        ? <Button variant="ghost" size="xs" busy={busy === schedule.id} onClick={() => remove(schedule)}>Remove</Button>
        : end ? <span className="k-chat-schedule__end">{end}</span> : null}>
      <ChatCardRows>
        <ChatCardRow label="Prompt" value={schedule.prompt} />
        {why && <ChatCardRow value={<span role="alert">{why}</span>} verdict="danger" verdictLabel="Not removed" />}
      </ChatCardRows>
    </ChatCard>
  );
}

/**
 * The header's tag: how many schedules stand in the conversation, opening them with their last run and Remove. Nothing
 * is drawn while none stands.
 * @param {object} props
 * @param {import("./types.js").ScheduleInfo[]} props.schedules The conversation's schedules, removed ones included.
 * @param {(schedule: import("./types.js").ScheduleInfo) => Promise<unknown>} [props.onRemove] Removes one.
 */
function ChatSchedulesButton({ schedules, onRemove }) {
  const { busy, failed, remove } = useRemoval(onRemove);
  const standing = schedules.filter(scheduleStanding);
  if (!standing.length) return null;
  const count = standing.length + (standing.length === 1 ? " schedule" : " schedules");
  return (
    <Popover title="Schedules here" placement="bottom-start" className="k-chat-schedules"
      trigger={<Button variant="outline" size="xs" icon="calendar-clock" className="k-chat-head__schedules">{count}</Button>}>
      <ul className="k-chat-schedules__list">
        {standing.map((s) => (
          <li key={s.id} className="k-chat-schedules__row">
            <span className="k-chat-schedules__tile"><Icon name={scheduleIcon(s)} size={12} strokeWidth={2} /></span>
            <span className="k-chat-schedules__titles">
              <span className="k-chat-schedules__title">{s.title}</span>
              <span className="k-chat-schedules__sub">{[scheduleLine(s), lastRunWords(s)].filter(Boolean).join(" · ")}</span>
              {failed[s.id] && <span className="k-chat-schedules__sub k-chat-schedules__sub--error" role="alert">{failed[s.id]}</span>}
            </span>
            {onRemove && (
              <IconButton icon="trash-2" label={"Remove " + s.title} variant="ghost" size="sm" tone="danger"
                busy={busy === s.id} disabled={!!busy && busy !== s.id} onClick={() => remove(s)} />
            )}
          </li>
        ))}
      </ul>
    </Popover>
  );
}

/**
 * What a schedule did without waking the model, as one quiet line in the transcript.
 * @param {object} props
 * @param {import("./types.js").ScheduleNote} props.note
 */
function ChatScheduleNote({ note }) {
  return (
    <ChatEventRow icon={note.icon} tone={note.tone} alert={note.alert} at={note.time} className="k-chat-event--schedule">
      {note.text}
    </ChatEventRow>
  );
}

/**
 * A message that comes from a source rather than the person, a schedule's wake: its tile, "Schedule · {title}" and the
 * time, over its words.
 * @param {object} props
 * @param {import("./types.js").TurnSource} props.source
 * @param {string} props.text The message: the schedule's prompt.
 * @param {number | null} [props.at] When it arrived, epoch ms.
 * @param {boolean} [props.held] It waits in the conversation's inbox, not yet delivered.
 */
function ChatWakeSource({ source, text, at, held = false }) {
  const time = at != null ? clockOf(at) : null;
  return (
    <div className={"k-chat-source" + (held ? " k-chat-source--held" : "")}>
      <span className="k-chat-source__tile"><Icon name="calendar-clock" size={12} strokeWidth={2} /></span>
      <div className="k-chat-source__body">
        <span className="k-chat-source__from">{sourceWords(source) + (time ? " · " + time : "")}</span>
        <span className="k-chat-source__text">{text}</span>
      </div>
    </div>
  );
}

export { ChatScheduleCard, ChatScheduleNote, ChatSchedulesButton, ChatWakeSource };
