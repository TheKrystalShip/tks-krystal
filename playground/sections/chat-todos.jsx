import React from "react";
import { ChatActivity, ChatChangesDock, ChatThread } from "@thekrystalship/krystal-chat";
import { Section, Sub } from "../kit.jsx";

const A = "Investigate why romestead hit an unhandled exception at startup";
const B = "Check if Ketchup's abnormal exit is a crash";
const C = "Tell whether valheim needs an update";
const D = "Restart Ketchup to clear its stuck process";
const list = (...s) => [A, B, C, D].slice(0, s.length).map((content, i) => ({ content, status: s[i] }));

const WORKING = list("completed", "completed", "in_progress", "pending");
const FINISHED = list("completed", "completed", "completed", "cancelled");

// The six updates one turn made, as the calls it left in its Activity list.
const UPDATES = [
  list("in_progress", "pending", "pending"),
  list("completed", "in_progress", "pending"),
  list("completed", "in_progress", "pending", "pending"),
  list("completed", "completed", "in_progress", "pending"),
  list("completed", "completed", "in_progress", "cancelled"),
  FINISHED,
];
const outcome = (t) => t.filter((i) => i.status === "completed").length + " of " + t.length + " done";
const call = (todos, i) => ({
  id: "u" + i, tool: "todowrite", label: "Update the todo list", values: [], state: "done", summary: "Todos updated", outcome: outcome(todos), todos,
});
const read = (id, label, extra) => ({ id, tool: "server_console", label, values: [], cls: "read", state: "done", summary: "", ...extra });
const TURN = {
  role: "assistant", content: "romestead failed on a missing save folder, Ketchup was stopped by a signal, and valheim has one update waiting.",
  startedAt: 0, endedAt: 41_000,
  tools: [
    call(UPDATES[0], 0), read("r1", "Read romestead's console", { outcome: "unhandled exception" }),
    call(UPDATES[1], 1), read("r2", "Read Ketchup's logs", { outcome: "stopped by a signal" }),
    call(UPDATES[2], 2), call(UPDATES[3], 3), call(UPDATES[4], 4),
    read("r3", "Checked valheim's build", { outcome: "1 update available" }), call(UPDATES[5], 5),
  ],
};

const HELD = [
  { inputId: "in1", delivery: "queue", text: "then check the backups of every server", messageId: "m2", attachments: 0, createdAt: "2026-12-01T10:00:00Z" },
  { inputId: "in2", delivery: "steer", text: "skip valheim, nobody plays it", messageId: "m3", attachments: 0, createdAt: "2026-12-01T10:00:05Z" },
  { inputId: "in3", delivery: "queue", text: "here are the crash logs", messageId: "m4", attachments: 2, createdAt: "2026-12-01T10:00:09Z" },
];

// The conversation's own rules, as the assistant lists them: the permissions the product asks about, then every ask.
const RULES = [
  { permission: "server.update", title: "Update servers", allowed: true },
  { permission: "server.lifecycle", title: "Restart servers", allowed: true },
  { permission: "server.files", title: "Edit server files", allowed: false },
  { permission: "*", title: "", allowed: false },
];

// A run nobody started, with a step the rules let run and a waiting message.
const ALONE = {
  role: "assistant", content: "", live: true, unattended: true, startedAt: 0,
  tools: [
    { id: "x1", tool: "update_server", label: "Updated terraria", values: ["terraria"], cls: "write", state: "done", summary: "", outcome: "1.4.4.9", allowedHere: true },
    { id: "x2", tool: "update_server", label: "Updating valheim", values: ["valheim"], cls: "write", state: "pending" },
  ],
};

/** The drawer where it stands, on a stand-in for the composer's box, with the inbox's messages also under the thread. */
function Drawer({ todos, inputs = [], rules: startRules, open: startOpen, asked, answer, height = 360 }) {
  const [held, setHeld] = React.useState(inputs);
  const [open, setOpen] = React.useState(!!startOpen);
  const [rules, setRules] = React.useState(startRules || null);
  const onSet = (permission, allowed) => setRules((r) => r.map((x) => (x.permission === permission ? { ...x, allowed } : x)));
  const change = (inputId, delivery) => setHeld((h) => h.map((i) => (i.inputId === inputId ? { ...i, delivery } : i)));
  const handlers = {
    inputs: held,
    onSendNow: (id) => change(id, "steer"),
    onWait: (id) => change(id, "queue"),
    onCancel: (id) => setHeld((h) => h.filter((i) => i.inputId !== id)),
  };
  return (
    <div className="k-chat-main" style={{ height, maxWidth: 760 }}>
      <div className="k-chat-scroll">
        <ChatThread messages={[{ role: "user", content: answer ? "Update every server that has an update" : "check my servers" },
          answer || { role: "assistant", content: "Checking them now.", live: true }]}
          assistantName="KGSM" waiting={held} onSendNow={handlers.onSendNow} onWait={handlers.onWait} onCancelInput={handlers.onCancel}
          unattended={!!(answer && answer.unattended)} />
      </div>
      <div className="k-chat-composer">
        <ChatChangesDock changes={[]} onKeep={() => {}} onUndo={() => {}} open={open} onOpenChange={setOpen}
          todos={todos} held={{ ...handlers, unattended: !!(answer && answer.unattended) }}
          rules={rules ? { rules, onSet, asked: !!asked && open } : undefined} />
        <div className="k-chat-composer__box" style={{ padding: "12px 14px", color: "var(--fg-3)", fontSize: 14 }}>Message the assistant</div>
      </div>
    </div>
  );
}

export default function ChatTodosSection() {
  return (
    <Section id="chat-todos" title="The drawer: messages, the todo list and the rules here">
      <Sub title="One message waiting for the answer: drawn under the answer with Send now, and on the drawer's bar">
        <Drawer inputs={HELD.slice(0, 1)} />
      </Sub>
      <Sub title="The todo list, working (press the bar to open it)">
        <Drawer todos={WORKING} />
      </Sub>
      <Sub title="Messages and the todo list together, open: a section for each">
        <Drawer todos={list("completed", "in_progress", "pending", "cancelled")} inputs={HELD} open height={720} />
      </Sub>
      <Sub title="A finished list">
        <Drawer todos={FINISHED} />
      </Sub>
      <Sub title="Rules here, opened from the composer's button: a switch per rule, applied as it is switched">
        <Drawer rules={RULES.map((r) => ({ ...r, allowed: false }))} open asked height={520} />
      </Sub>
      <Sub title="Rules allowed, closed: the bar counts them beside what else it holds">
        <Drawer rules={RULES} todos={WORKING} />
      </Sub>
      <Sub title="A run nobody started: one tag on its answer, a step the rules allowed, and a message waiting for the run">
        <Drawer rules={RULES} answer={ALONE} inputs={HELD.slice(0, 1)} height={440} />
      </Sub>
      <Sub title="The calls in the answer's Activity list: one line each, a call's chevron opens that call's list (a turn of six updates)">
        <div style={{ maxWidth: 560 }}>
          <ChatActivity msg={TURN} />
        </div>
      </Sub>
    </Section>
  );
}
