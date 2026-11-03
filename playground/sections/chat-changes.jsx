import React from "react";
import { ChatActivity, ChatChange, ChatChangesDock, ChatCommand, ChatThread } from "@thekrystalship/krystal-chat";
import { Section, Sub } from "../kit.jsx";

// A server.properties long enough that its unchanged runs fold.
const PROPERTIES = [
  "allow-flight=false", "allow-nether=true", "broadcast-console-to-ops=true", "broadcast-rcon-to-ops=true",
  "enable-jmx-monitoring=false", "enable-query=false", "enable-rcon=false", "enable-status=true", "difficulty=easy",
  "enable-command-block=false", "entity-broadcast-range-percentage=100", "force-gamemode=false", "function-permission-level=2",
  "gamemode=survival", "generate-structures=true", "hardcore=false", "hide-online-players=false", "level-seed=",
  "level-type=minecraft\\:normal", "log-ips=true", "max-chained-neighbor-updates=1000000", "max-tick-time=60000",
  "level-name=world", "max-players=10", "network-compression-threshold=256", "online-mode=true", "op-permission-level=4",
  "player-idle-timeout=0", "prevent-proxy-connections=false", "pvp=true", "query.port=25565", "rate-limit=0",
  "rcon.port=25575", "require-resource-pack=false", "server-port=25565", "simulation-distance=10", "spawn-animals=true",
  "spawn-monsters=true", "spawn-npcs=true", "spawn-protection=16", "sync-chunk-writes=true", "use-native-transport=true",
  "view-distance=10", "white-list=false", "enforce-whitelist=false", "enforce-secure-profile=true", "motd=Survival",
  "initial-enabled-packs=vanilla", "initial-disabled-packs=", "region-file-compression=deflate", "accepts-transfers=false",
  "bug-report-link=",
].join("\n") + "\n";
const PROPERTIES_AFTER = PROPERTIES.replace("difficulty=easy", "difficulty=normal").replace("max-players=10", "max-players=20");

const change = (cmdId, fields) => ({
  role: "command", kind: "change", cmdId, token: "h-" + cmdId, verb: "set", target: "Survival", state: "proposed", ...fields,
});

const ARGS = change("args", {
  subject: "executable_arguments", target: "DeepCave", summary: "Set executable_arguments of DeepCave",
  edits: [{
    path: "corekeeper.config.ini", startLine: 223,
    before: "executable_arguments=\"\"\n",
    after: "executable_arguments=\"-datapath $instance_saves_dir -worldname $instance_level_name\"\n",
  }],
});
const LEVEL = change("level", {
  subject: "level_name", target: "DeepCave", summary: "Set level_name of DeepCave",
  edits: [{ path: "corekeeper.config.ini", startLine: 224, before: "level_name=0\n", after: "level_name=Fresh\n" }],
});
const PLAYERS = change("players", {
  subject: "max-players", summary: "Set max-players of Survival",
  edits: [{ path: "saves/server.properties", startLine: 24, before: "max-players=10\n", after: "max-players=20\n" }],
});
const DIFFICULTY = change("difficulty", {
  subject: "difficulty", summary: "Set difficulty of Survival",
  edits: [{ path: "saves/server.properties", startLine: 9, before: "difficulty=easy\n", after: "difficulty=normal\n" }],
});
const FILE = change("file", {
  kind: "edit",
  subject: "server.properties", summary: "Edit server.properties of Survival",
  edits: [{ path: "saves/server.properties", before: PROPERTIES, after: PROPERTIES_AFTER }],
});

const marksOf = (m) => [m.subject, m.target].filter(Boolean);

// Every way a change stands, side by side.
const STATES = [
  ["Undecided", ARGS],
  ["Kept", { ...ARGS, cmdId: "kept", state: "kept" }],
  ["Undone", { ...ARGS, cmdId: "undone", state: "undone", outcome: "executable_arguments is empty again" }],
  ["Undo failed", { ...LEVEL, cmdId: "failed", state: "failed", outcome: "level_name was changed again since; it was left as it is" }],
  ["Undoing", { ...ARGS, cmdId: "undoing", state: "deciding", decision: "undo", progress: "Writing the old value back" }],
  ["An edit, applied (press it for the diff)", { ...FILE, cmdId: "applied", state: "kept" }],
  ["An edit, discarded", { ...FILE, cmdId: "discarded", state: "undone" }],
  ["An edit whose apply failed", { ...FILE, cmdId: "apply-failed", state: "failed", decision: "keep", outcome: "server.properties changed since the edit was written; nothing was applied" }],
];

// The call each change came from, as its row in the answer's activity list.
const callOf = (m, i) => ({
  id: "call-" + m.cmdId, tool: m.kind === "edit" ? "edit_file" : "set_setting", label: m.summary, values: marksOf(m),
  state: "done", summary: m.summary + " on " + m.target + ".\n" + (m.edits || []).map((e) => e.path).join("\n"),
  ...(m.kind === "edit" ? {} : { outcome: m.subject }), cls: m.kind === "edit" ? "staged" : "reversible", durationMs: 180 + 40 * i,
});
const onRow = (m) => ({ ...m, toolId: "call-" + m.cmdId });

// One answer whose calls made a change in every way one stands.
const STATE_TURN = (() => {
  const changes = STATES.map(([, m]) => onRow(m));
  return {
    msg: { role: "assistant", content: "", startedAt: 0, endedAt: 21_000, tools: STATES.map(([, m], i) => callOf(m, i)) },
    changes: new Map(changes.map((m) => [m.toolId, m])),
  };
})();

const RESTART = { role: "command", kind: "proposal", state: "proposed", verb: "restart", target: "Survival", summary: "Restarts the server so the new limit and difficulty apply. The 3 players online are disconnected." };

/** A chat's frame at a given height: the answer, its calls carrying their changes, over the composer with the dock on it. */
function ChangesFrame({ height, startOpen, at }) {
  const [changes, setChanges] = React.useState([PLAYERS, DIFFICULTY, FILE].map(onRow));
  const [open, setOpen] = React.useState(!!startOpen);
  const [focus, setFocus] = React.useState(at || null);
  const decide = (msg, state) => { setChanges((ms) => ms.map((m) => (m.cmdId === msg.cmdId ? { ...m, state, at: Date.now() } : m))); return state; };
  const messages = [
    { role: "user", content: "raise survival to 20 players and make it normal difficulty" },
    { role: "assistant", content: "I raised the player limit to 20 and set the difficulty to normal. Both apply when Survival restarts; it has 3 players on it now, so the restart waits for you.",
      startedAt: 0, endedAt: 14_000, tools: changes.map(callOf) },
    ...changes,
    RESTART,
  ];
  const items = changes.map((m) => ({ msg: m, title: m.summary, marks: marksOf(m) }));
  return (
    <div className="k-chat-main" style={{ height, maxWidth: 760 }}>
      <div className="k-chat-scroll">
        <ChatThread messages={messages} assistantName="KGSM"
          onOpenChange={(msg) => { setFocus(msg.cmdId); setOpen(true); }}
          renderCommand={(m, k) => (
            <ChatCommand key={k} msg={m} onRun={() => {}} onDecline={() => {}} meta={{ label: "Restart", icon: "rotate-cw" }} title="Restart Survival" />
          )} />
      </div>
      <div className="k-chat-composer">
        <ChatChangesDock changes={items} open={open} onOpenChange={setOpen} at={focus}
          onKeep={(m) => decide(m, "kept")} onUndo={(m) => decide(m, "undone")} />
        <div className="k-chat-composer__box" style={{ padding: "12px 14px", color: "var(--fg-3)", fontSize: 14 }}>Message the assistant</div>
      </div>
    </div>
  );
}

export default function ChatChangesSection() {
  return (
    <Section id="chat-changes" title="Changes">
      <Sub title="On the row of the call that made it, by how it stands (open the line, then a row's chevron for its diff)">
        <div style={{ maxWidth: 560 }}>
          <ChatActivity msg={STATE_TURN.msg} changes={STATE_TURN.changes} onOpenChange={() => {}} />
        </div>
      </Sub>
      <Sub title="ChatChange: a change whose call has no row in the answer, by how it stands">
        <div style={{ display: "grid", gap: 10, maxWidth: 520 }}>
          {STATES.map(([label, msg]) => (
            <div key={msg.cmdId} style={{ display: "grid", gap: 4 }}>
              <span style={{ fontSize: 12, color: "var(--fg-3)" }}>{label}</span>
              <ChatChange msg={msg} title={msg.summary} marks={marksOf(msg)} onOpen={() => {}} />
            </div>
          ))}
        </div>
      </Sub>
      <Sub title="ChatChangesDock, collapsed: Keep all, Undo all, or press the row, or a call's counts, to open it">
        <ChangesFrame height={560} />
      </Sub>
      <Sub title="ChatChangesDock, open at a change">
        <ChangesFrame height={720} startOpen at="difficulty" />
      </Sub>
    </Section>
  );
}
