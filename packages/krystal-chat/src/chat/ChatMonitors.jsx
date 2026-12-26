// What the chat draws of a conversation's monitors (monitors.js). A monitor the assistant made is a card under the answer
// whose call made it: its tile by what it watches, its name, what it watches and until when, and Stop; while it watches,
// one row says what its last check showed (a failed check in the warning tone, and it watches on), that its event has
// not come yet, or when its time comes. Once it has ended, the card says how in Stop's place and dims. Every standing
// monitor of the conversation is also a row of the drawer's Watching section (ChatChanges), and the person's monitors
// are listed on the Monitors panel (AssistantMonitors). A wake is drawn as its source (ChatWakeSource), with only what
// it reported, quoted as data.

import React from "react";
import { Button } from "@thekrystalship/krystal";
import { ChatCard, ChatCardRow, ChatCardRows } from "./ChatCard.jsx";
import { monitorEnd, monitorIcon, monitorLine, monitorProgress, monitorStanding } from "./monitors.js";

/**
 * Stops a monitor, or another thing at work, busy while the stop runs and holding the reason it was refused after.
 * @template T
 * @param {T} monitor
 * @param {((monitor: T) => Promise<unknown>) | undefined} onStop
 */
function useStop(monitor, onStop) {
  const [busy, setBusy] = React.useState(false);
  const [failed, setFailed] = React.useState(/** @type {string | null} */ (null));
  const stop = () => {
    if (!onStop || busy) return;
    setBusy(true);
    setFailed(null);
    Promise.resolve(onStop(monitor)).then(
      () => setBusy(false),
      (e) => { setBusy(false); setFailed("Not stopped" + (e && e.userMessage ? ": " + e.userMessage : "")); },
    );
  };
  return { busy, failed, stop };
}

/**
 * A monitor the assistant made, as a card under the answer.
 * @param {object} props
 * @param {import("./types.js").MonitorInfo} props.monitor The monitor as the conversation's list holds it now.
 * @param {(monitor: import("./types.js").MonitorInfo) => Promise<unknown>} [props.onStop] Stops it; absent, the card offers no Stop.
 */
function ChatMonitorCard({ monitor, onStop }) {
  const { busy, failed, stop } = useStop(monitor, onStop);
  const standing = monitorStanding(monitor);
  const end = monitorEnd(monitor);
  const progress = monitorProgress(monitor);
  return (
    <ChatCard className="k-chat-monitor" icon={monitorIcon(monitor)} tone={standing ? "accent" : "muted"}
      title={monitor.description} sub={monitorLine(monitor)} subMono={false}
      action={standing && onStop && monitor.stoppable !== false
        ? <Button variant="ghost" size="xs" busy={busy} onClick={stop}>Stop</Button>
        : end ? <span className="k-chat-monitor__end">{end}</span> : null}>
      {progress || failed ? (
        <ChatCardRows>
          {progress && (
            <ChatCardRow label={progress.label} value={progress.value}
              verdict={progress.failed ? "warn" : undefined} verdictLabel={progress.failed ? "The check failed" : undefined} />
          )}
          {failed && <ChatCardRow value={<span role="alert">{failed}</span>} verdict="danger" verdictLabel="Not stopped" />}
        </ChatCardRows>
      ) : null}
    </ChatCard>
  );
}

export { ChatMonitorCard, useStop };
