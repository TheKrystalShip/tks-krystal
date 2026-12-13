// What the chat draws of a conversation's schedules (schedules.js). A schedule the assistant made is a card under the
// answer whose call made it: its tile by kind, its title, when it runs and when next, Remove, and the prompt it wakes the
// conversation with; once removed or over, the card says so in Remove's place and dims. The header's tag counts the
// conversation's standing schedules and opens them, each with its last run and Remove. A schedule whose person's grant
// has ended is Paused, says so in place of when it is next due, and offers Sign in again. A wake's message is the
// schedule's prompt under "Schedule · {title}", drawn as its source rather than as the person's bubble (a sub-agent's report and task are
// drawn as theirs, ChatSubagents), and what a
// schedule did without waking the model stands among the turns as a quiet line.

import React from "react";
import { Button, Icon, IconButton, Popover } from "@thekrystalship/krystal";
import { ChatCard, ChatCardRow, ChatCardRows } from "./ChatCard.jsx";
import { ChatEventRow, clockOf } from "./ChatMessageParts.jsx";
import { ChatSubagentSource } from "./ChatSubagents.jsx";
import { lastRunWords, pausedWords, scheduleEnd, scheduleIcon, scheduleLine, scheduleStanding, sourceWords, whenWords } from "./schedules.js";
import { wakeWords } from "./monitors.js";

/**
 * Runs a removal, holding the button busy while it runs and the reason it was refused after.
 * @template {{ id: string }} T
 * @param {((item: T) => Promise<unknown>) | undefined} onRemove
 * @param {string} [verb] what the removal is called in its refusal: "Not removed", "Not stopped".
 */
function useRemoval(onRemove, verb = "removed") {
  const [busy, setBusy] = React.useState(/** @type {string | null} */ (null));
  const [failed, setFailed] = React.useState(/** @type {Record<string, string>} */ ({}));
  /** @param {T} schedule */
  const remove = (schedule) => {
    if (!onRemove || busy) return;
    setBusy(schedule.id);
    setFailed((f) => { const { [schedule.id]: _, ...rest } = f; return rest; });
    Promise.resolve(onRemove(schedule)).then(
      () => setBusy(null),
      (e) => {
        setBusy(null);
        setFailed((f) => ({ ...f, [schedule.id]: "Not " + verb + (e && e.userMessage ? ": " + e.userMessage : "") }));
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
 * @param {() => void} [props.onSignIn] Takes the person through the site's sign-in again, offered while the schedule is paused; absent, the card only says it is paused.
 */
function ChatScheduleCard({ schedule, onRemove, onSignIn }) {
  const { busy, failed, remove } = useRemoval(onRemove);
  const standing = scheduleStanding(schedule);
  const end = scheduleEnd(schedule);
  const paused = pausedWords(schedule);
  const why = failed[schedule.id];
  return (
    <ChatCard className="k-chat-schedule" icon={scheduleIcon(schedule)} tone={standing ? "accent" : "muted"}
      title={schedule.title} sub={standing ? scheduleLine(schedule) : whenWords(schedule)} subMono={false}
      action={standing && onRemove
        ? <Button variant="ghost" size="xs" busy={busy === schedule.id} onClick={() => remove(schedule)}>Remove</Button>
        : end ? <span className="k-chat-schedule__end">{end}</span> : null}>
      <ChatCardRows>
        <ChatCardRow label="Prompt" value={schedule.prompt} />
        {paused && (
          <ChatCardRow label="Paused" value={paused}
            action={onSignIn ? <Button variant="ghost" size="xs" onClick={onSignIn}>Sign in again</Button> : undefined} />
        )}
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
 * @param {() => void} [props.onSignIn] Takes the person through the site's sign-in again, offered on each paused schedule.
 */
function ChatSchedulesButton({ schedules, onRemove, onSignIn }) {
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
              <span className="k-chat-schedules__sub">
                {[scheduleLine(s), pausedWords(s) ? "paused: " + pausedWords(s) : lastRunWords(s)].filter(Boolean).join(" · ")}
              </span>
              {pausedWords(s) && onSignIn && <Button variant="ghost" size="xs" onClick={onSignIn}>Sign in again</Button>}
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
    <ChatEventRow icon={note.icon} tone={note.tone} alert={note.alert} at={note.time} className="k-chat-event--schedule"
      action={note.action && <Button variant="ghost" size="xs" onClick={note.action.onClick}>{note.action.label}</Button>}>
      {note.text}
    </ChatEventRow>
  );
}

/**
 * An event's wake split into what the harness says of it and the occurrence's data it quotes; null when the text quotes
 * nothing. Only the words before the quote and the data are kept: what follows the quote is addressed to the model.
 * @param {string} text
 * @returns {{ lead: string, data: string } | null}
 */
function quotedOccurrence(text) {
  const open = /<quoted\b[^>]*>\r?\n?/.exec(text);
  if (!open) return null;
  const rest = text.slice(open.index + open[0].length);
  const close = rest.search(/\r?\n?<\/quoted>/i);
  return { lead: text.slice(0, open.index).trim(), data: (close < 0 ? rest : rest.slice(0, close)).replace(/<\\\/quoted/gi, "</quoted") };
}

/**
 * A message that comes from a source rather than the person, a schedule's or an event's wake: its tile, "Schedule · {title}"
 * or "Event · {title}" and the time, over its words. An event's words carry its occurrence as quoted data, which the
 * chat draws as the text it is and never acts on.
 * @param {object} props
 * @param {import("./types.js").TurnSource} props.source
 * @param {string} props.text The message: the schedule's prompt, or the event's occurrence.
 * @param {number | null} [props.at] When it arrived, epoch ms.
 * @param {boolean} [props.held] It waits in the conversation's inbox, not yet delivered.
 * @param {string} [props.parentTitle] On a sub-agent's own conversation, the title of the conversation that started it.
 */
function ChatWakeSource({ source, text, at, held = false, parentTitle }) {
  if (source.kind === "subagent" || source.kind === "subagent-report") {
    return <ChatSubagentSource source={source} at={at} held={held} parentTitle={parentTitle} />;
  }
  const time = at != null ? clockOf(at) : null;
  // A monitor's wake shows only what it reported, quoted as data, or that it ran out of time: the rest is the assistant's.
  if (source.kind === "monitor") {
    const said = wakeWords(text);
    return (
      <div className={"k-chat-source" + (held ? " k-chat-source--held" : "")}>
        <span className="k-chat-source__tile"><Icon name="eye" size={12} strokeWidth={2} /></span>
        <div className="k-chat-source__body">
          <span className="k-chat-source__from">{sourceWords(source) + (time ? " · " + time : "")}</span>
          {said.data != null && <pre className="k-chat-source__quoted">{said.data}</pre>}
          {said.ended && <span className="k-chat-source__text">{said.ended}</span>}
        </div>
      </div>
    );
  }
  const quoted = source.kind === "event" ? quotedOccurrence(text) : null;
  return (
    <div className={"k-chat-source" + (held ? " k-chat-source--held" : "")}>
      <span className="k-chat-source__tile"><Icon name={source.kind === "event" ? "bell-ring" : "calendar-clock"} size={12} strokeWidth={2} /></span>
      <div className="k-chat-source__body">
        <span className="k-chat-source__from">{sourceWords(source) + (time ? " · " + time : "")}</span>
        {quoted
          ? <>
              <span className="k-chat-source__text">{quoted.lead}</span>
              <pre className="k-chat-source__quoted">{quoted.data}</pre>
            </>
          : <span className="k-chat-source__text">{text}</span>}
      </div>
    </div>
  );
}

export { useRemoval, ChatScheduleCard, ChatScheduleNote, ChatSchedulesButton, ChatWakeSource };
