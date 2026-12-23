import React from "react";
import { Button, IconButton, Notice, SettingsRow, SettingsSection, Skeleton } from "@thekrystalship/krystal";
import { monitorEnd, monitorIcon, monitorProgress, monitorStanding, monitorUntil, stopWords } from "../chat/monitors.js";
import { momentWords } from "../chat/moments.js";

// AssistantMonitors — every monitor of the person's, drawn by the chat in the conversation's place beside Permissions:
// those that watch, soonest first, then those that ended in the last day, so one that fired while the person was away
// is still found. A watching row says when it comes due or when it ends on its own, which conversation it wakes and what
// its last check showed, opens that conversation, and stops the monitor; stopping one here stops it everywhere it is
// drawn. An ended row says how it ended. Work the assistant follows is among them, with how it stands; stopping it ends the
// following, and the work goes on.
//
// `client` is the assistant client, stable across renders; its `monitors` reads the list and `stopMonitor` stops one.
// `version` changes whenever a conversation's monitors change, which reads the list again. With no client there is
// nothing to read, and the view shows `unavailable`.

/**
 * @param {object} props
 * @param {import("../chat/types.js").AssistantClient | null} props.client The assistant's client. Null shows `unavailable`.
 * @param {number} [props.version] Changes when any conversation's monitors change; the list is read again.
 * @param {(conversationId: string) => string} [props.titleOf] The title of the conversation a monitor wakes.
 * @param {(conversationId: string) => void} [props.onOpenConversation] Opens the conversation a monitor wakes.
 * @param {(monitor: import("../chat/types.js").MonitorInfo) => Promise<unknown>} [props.onStop] Stops a monitor; the client's own `stopMonitor` when absent.
 * @param {import("react").ReactNode} [props.unavailable] why there is nothing to show
 */
function AssistantMonitors({ client, version = 0, titleOf, onOpenConversation, onStop, unavailable = null }) {
  const [list, setList] = React.useState(/** @type {import("../chat/types.js").MonitorInfo[] | null} */ (null));
  const [err, setErr] = React.useState(/** @type {string | null} */ (null));
  const [stopping, setStopping] = React.useState(/** @type {string | null} */ (null));
  const offered = !!client && typeof client.monitors === "function";

  React.useEffect(() => {
    if (!offered) return undefined;
    let live = true;
    client.monitors().then(
      (monitors) => { if (live) { setList(monitors); setErr(null); } },
      (e) => { if (live) setErr((e && e.userMessage) || "Couldn't read your monitors."); },
    );
    return () => { live = false; };
  }, [client, offered, version]);

  if (!offered) return <div className="k-assistant-panel">{unavailable}</div>;

  /** @param {import("../chat/types.js").MonitorInfo} m */
  const stop = (m) => {
    if (stopping) return;
    setStopping(m.id);
    const stopped = onStop ? onStop(m) : client.stopMonitor(m.id);
    Promise.resolve(stopped).then(
      () => {
        setStopping(null);
        setList((l) => (l ? l.map((x) => (x.id === m.id ? { ...x, endedAt: new Date().toISOString(), endedBecause: "stopped by the person" } : x)) : l));
      },
      (e) => { setStopping(null); setErr((e && e.userMessage) || "Couldn't stop that monitor."); },
    );
  };
  const open = (m) => onOpenConversation && (
    <Button variant="ghost" size="sm" onClick={() => onOpenConversation(m.conversationId)}>Open</Button>
  );
  const watching = list ? list.filter(monitorStanding) : [];
  const ended = list ? list.filter((m) => !monitorStanding(m)) : [];

  return (
    <div className="k-assistant-panel">
      {err && <Notice tone="danger">{err}</Notice>}
      <SettingsSection icon="eye" title="Watching">
        {!err && list === null && [0, 1].map((i) => (
          <SettingsRow key={i} icon="eye" title={<Skeleton w={160} />} sub={<Skeleton w="50%" h={10} />} />
        ))}
        {list && watching.length === 0 && <Notice>Nothing is being watched. Ask the assistant to tell you when something happens.</Notice>}
        {watching.map((m) => {
          const progress = monitorProgress(m);
          return (
            <SettingsRow key={m.id} icon={monitorIcon(m)} title={m.description}
              sub={[m.source === "clock" && m.nextAt ? momentWords(m.nextAt) : monitorUntil(m) && "until " + momentWords(monitorUntil(m)),
                titleOf && titleOf(m.conversationId), progress && progress.value].filter(Boolean).join(" · ")}>
              {open(m)}
              {m.source === "work"
                ? <Button variant="ghost" size="sm" aria-label={stopWords(m)} title={stopWords(m)}
                    busy={stopping === m.id} disabled={!!stopping} onClick={() => stop(m)}>Stop following</Button>
                : <IconButton icon="circle-stop" label={stopWords(m)} variant="ghost" size="sm"
                    busy={stopping === m.id} disabled={!!stopping} onClick={() => stop(m)} />}
            </SettingsRow>
          );
        })}
      </SettingsSection>
      {ended.length > 0 && (
        <SettingsSection icon="history" title="Ended today">
          {ended.map((m) => (
            <SettingsRow key={m.id} icon={monitorIcon(m)} title={m.description}
              sub={[monitorEnd(m) + (m.endedAt ? " " + momentWords(m.endedAt) : ""), titleOf && titleOf(m.conversationId)].filter(Boolean).join(" · ")}>
              {open(m)}
            </SettingsRow>
          ))}
        </SettingsSection>
      )}
    </div>
  );
}

export { AssistantMonitors };
