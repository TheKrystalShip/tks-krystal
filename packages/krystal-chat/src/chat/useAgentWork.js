// useAgentWork — what an agent tells of a conversation beside its turns: the commands that run in it, the settings it names,
// and what it says beside its answers. Each is read when the conversation opens and whenever the stream may have missed a
// change, and kept by the client's events; a client without the calls offers none of it.

import React from "react";

import { commandRuns, mergeCommands } from "./shell.js";
import { isThinking, settingLine, settingsMoved } from "./settings.js";
import { wordMessage } from "./entries.js";

/** @typedef {import("./types.js").AgentSetting} AgentSetting */

/** The messages with entries put in where the transcript stands: ahead of the answer being drawn. */
const withLines = (messages, lines) => {
  const live = messages.findIndex((m) => m.live && m.role === "assistant");
  return live < 0 ? [...messages, ...lines] : [...messages.slice(0, live), ...lines, ...messages.slice(live)];
};

/**
 * @param {object} options
 * @param {import("./types.js").AssistantClient | null} options.client The assistant while it can be asked.
 * @param {string | null} options.clientKey Its id.
 * @param {string | null} options.conversationId The open conversation.
 * @param {number} options.version Counts the times the stream may have missed something.
 * @param {(change: (convos: import("./types.js").Conversation[]) => import("./types.js").Conversation[]) => void} options.setConvos
 * @param {() => string} options.begin The open conversation's id, begun when there is none.
 */
export function useAgentWork({ client, clientKey, conversationId, version, setConvos, begin }) {
  const [shells, setShells] = React.useState(/** @type {Record<string, import("./types.js").ShellCommand[]>} */ ({}));
  const [settingsBy, setSettingsBy] = React.useState(/** @type {Record<string, AgentSetting[]>} */ ({}));
  const settingsRef = React.useRef(settingsBy);
  settingsRef.current = settingsBy;
  const key = conversationId || "";

  const offersShell = !!client && typeof client.conversationShell === "function" && typeof client.shellOutput === "function";
  const offersSettings = !!client && typeof client.settings === "function" && typeof client.setSetting === "function";

  const say = React.useCallback((id, lines) => {
    if (!lines.length) return;
    setConvos((prev) => prev.map((c) => (c.id === id && c.messages.length > 0 ? { ...c, messages: withLines(c.messages, lines) } : c)));
  }, [setConvos]);

  // The settings as they now stand; one that moved, whoever moved it, is told among the turns.
  const settingsNow = React.useCallback((id, settings) => {
    const moved = settingsMoved(settingsRef.current[id], settings);
    settingsRef.current = { ...settingsRef.current, [id]: settings };
    setSettingsBy(settingsRef.current);
    say(id, moved.map(settingLine));
  }, [say]);

  const readShell = React.useCallback((id, signal) => client.conversationShell(id, signal ? { signal } : undefined)
    .then((commands) => setShells((prev) => ({ ...prev, [id]: mergeCommands(prev[id], commands) }))),
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the client is the host's, which clientKey names
  [clientKey, offersShell]);

  React.useEffect(() => {
    if (!conversationId || !offersShell) return undefined;
    const ctrl = new AbortController();
    readShell(conversationId, ctrl.signal).catch(() => {});
    return () => ctrl.abort();
  }, [conversationId, version, offersShell, readShell]);

  React.useEffect(() => {
    if (!offersSettings) return undefined;
    let live = true;
    client.settings(key).then((settings) => { if (live) settingsNow(key, settings); }, () => {});
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the client is the host's, which clientKey names
  }, [key, version, offersSettings, clientKey, settingsNow]);

  // Whether the event was one of these.
  const onEvent = React.useCallback((evt) => {
    const id = evt.conversationId;
    if (typeof id !== "string") return false;
    if (evt.type === "shell.updated") {
      setShells((prev) => ({ ...prev, [id]: mergeCommands(prev[id], evt.commands || []) }));
      return true;
    }
    if (evt.type === "conversation.settings") { settingsNow(id, evt.settings || []); return true; }
    // Thinking moved, on any surface. A conversation whose settings were not read yet says it when they are.
    if (evt.type === "conversation.switches") {
      const known = settingsRef.current[id];
      if (known) settingsNow(id, known.map((s) => (isThinking(s) ? { ...s, value: !!evt.think } : s)));
      return true;
    }
    if (evt.type === "agent.word") { say(id, [wordMessage(evt, Date.now())]); return true; }
    return false;
  }, [say, settingsNow]);

  const commands = shells[key];
  const shell = React.useMemo(() => (offersShell && conversationId ? {
    commands: commands || [],
    output: (command, after) => client.shellOutput(conversationId, command.id, after),
    onStop: typeof client.stopShell === "function" ? (command) => client.stopShell(conversationId, command.id)
      .catch((e) => { if (!(e && e.status === 404)) throw e; })
      .then(() => readShell(conversationId).catch(() => {})) : undefined,
  } : undefined),
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the client is the host's, which clientKey names
  [offersShell, conversationId, commands, clientKey, readShell]);
  const read = shell && shell.output;
  const steady = React.useRef(read);
  steady.current = read;
  // One function for as long as the conversation is open, so a command's output is read from its start once.
  const output = React.useCallback((command, after) => steady.current(command, after), []);
  const handle = React.useMemo(() => (shell ? { ...shell, output } : undefined), [shell, output]);

  const setSetting = async (setting, value) => {
    const id = conversationId || begin();
    if (!settingsRef.current[id]) settingsRef.current = { ...settingsRef.current, [id]: settingsRef.current[key] || [] };
    settingsNow(id, await client.setSetting(id, setting.id, value));
  };

  return {
    shell: handle,
    background: (commands || []).filter((c) => c.background && commandRuns(c)),
    // Null until they are read, and where the client has none to read.
    settings: offersSettings ? settingsBy[key] || null : null,
    setSetting, onEvent,
  };
}
