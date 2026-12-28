import React from "react";

import { AssistantPermissions, ChatAsk } from "@thekrystalship/krystal-chat";
import { Section, Sub } from "../kit.jsx";

const STOP = {
  role: "ask", id: "c1", requestId: "r1", tool: "stop_server", title: "Stop Valheim",
  summary: "Three players are on it, and they are disconnected.", state: "open",
};
const EDIT = {
  role: "ask", id: "c2", requestId: "r2", tool: "edit_file", title: "Edit server.properties",
  summary: "Raise the player limit to 20.", state: "open",
  edits: [{ path: "saves/server.properties", startLine: 23, before: "level-name=world\nmax-players=10\n", after: "level-name=world\nmax-players=20\n" }],
};

const GAME = {
  role: "ask", id: "c4", requestId: "r4", tool: "try_game", title: "Add the game Quake Live",
  summary: "Its server was tried in a closed test and worked. It is downloaded from Steam, and tried once more here before it is added.", state: "open",
  edits: [{ path: "quake-live.yaml", before: "", after: Array.from({ length: 40 }, (_, i) => "setting_" + (i + 1) + ": ''").join("\n") + "\n" }],
};

const PUSH = {
  role: "ask", id: "c3", requestId: "r3", tool: "shell", permission: "shell", rule: "push", everyTime: true,
  title: "Push to origin", summary: "git push origin main", state: "open",
};

// The permissions page reads a client; this one answers at once with a profile's rules, two approvals and the commands
// that always ask.
const CLIENT = {
  permissions: () => Promise.resolve({
    rules: [
      { permission: "stop_server", pattern: "*", action: "ask" },
      { permission: "uninstall_server", pattern: "*", action: "ask" },
      { permission: "edit_file", pattern: "*", action: "ask" },
      { permission: "delete_backup", pattern: "*", action: "deny" },
      { permission: "start_server", pattern: "*", action: "allow" },
    ],
    approvals: [
      { id: "a1", permission: "stop_server", pattern: "valheim", title: "Stop Valheim", createdAt: "2026-11-16T21:04:00Z" },
      { id: "a2", permission: "edit_file", pattern: "saves/server.properties", title: "Edit server.properties", createdAt: "2026-11-15T09:12:00Z" },
    ],
    always: [
      { rule: "push", title: "Push to a remote", folder: "/srv/work/tks-toolbox", asks: true },
      { rule: "download", title: "Run what it downloads", asks: true },
      { rule: "source", title: "Add a package source", asks: true },
      { rule: "publish", title: "Publish a package", asks: true },
    ],
  }),
  setAlwaysAsk: () => Promise.resolve(null),
  removeApproval: () => Promise.resolve(null),
};

/** An ask that answers itself in a moment, so each press shows how the card ends. */
function Live({ msg, alsoHere, folded }) {
  const [m, setM] = React.useState(msg);
  const reply = (_msg, r, message) => new Promise((done) => setTimeout(() => { setM({ ...m, state: r, message }); done(); }, 600));
  return <ChatAsk msg={m} open alsoHere={alsoHere} folded={folded} onReply={reply} />;
}

export default function ChatAsksSection() {
  return (
    <Section id="chat-asks" title="Asks and permissions">
      <Sub title="ChatAsk, waiting: Allow once, Always allow, or Reject with what to do instead">
        <div style={{ maxWidth: 640 }}><Live msg={STOP} /></div>
      </Sub>
      <Sub title="ChatAsk carrying the edit it asks about">
        <div style={{ maxWidth: 640 }}><Live msg={EDIT} /></div>
      </Sub>
      <Sub title="ChatAsk whose edit is a technical file: hidden behind Show details, and scrolled to its end when shown">
        <div style={{ maxWidth: 640 }}><Live msg={GAME} folded /></div>
      </Sub>
      <Sub title="ChatAsk of a command that always asks, and the same where the conversation allows every other">
        <div style={{ maxWidth: 640, display: "grid", gap: 8 }}>
          <Live msg={PUSH} />
          <Live msg={PUSH} alsoHere />
        </div>
      </Sub>
      <Sub title="How an ask ends: allowed once, always allowed, rejected with words, ended with its turn">
        <div style={{ maxWidth: 640, display: "grid", gap: 8 }}>
          <ChatAsk msg={{ ...STOP, state: "once" }} />
          <ChatAsk msg={{ ...STOP, state: "always" }} />
          <ChatAsk msg={{ ...STOP, state: "reject", message: "wait until the raid is over" }} />
          <ChatAsk msg={{ ...STOP, state: "ended" }} />
        </div>
      </Sub>
      <Sub title="At 390px">
        <div style={{ width: 390, maxWidth: "100%" }}><Live msg={EDIT} /></div>
      </Sub>
      <Sub title="AssistantPermissions: what the person always allows, and what the assistant asks about">
        <div style={{ maxWidth: 640 }}><AssistantPermissions client={CLIENT} /></div>
      </Sub>
    </Section>
  );
}
