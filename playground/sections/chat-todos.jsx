import { ChatActivity, ChatTodos } from "@thekrystalship/krystal-chat";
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

/** The card where it stands, over a stand-in for the composer's box. */
function Docked({ todos, open }) {
  return (
    <div className="k-chat-composer" style={{ maxWidth: 760, padding: 12 }}>
      <ChatTodos todos={todos} defaultOpen={open} />
      <div className="k-chat-composer__box" style={{ padding: "12px 14px", color: "var(--fg-3)", fontSize: 14 }}>Message the assistant</div>
    </div>
  );
}

export default function ChatTodosSection() {
  return (
    <Section id="chat-todos" title="Todo list">
      <Sub title="ChatTodos, working: closed (press the head to open it)">
        <Docked todos={WORKING} />
      </Sub>
      <Sub title="ChatTodos, working, open: every item in its standing">
        <Docked open todos={list("completed", "in_progress", "pending", "cancelled")} />
      </Sub>
      <Sub title="ChatTodos, finished: closed, then open">
        <Docked todos={FINISHED} />
        <Docked open todos={FINISHED} />
      </Sub>
      <Sub title="At 390px, closed and open">
        <div style={{ width: 390, maxWidth: "100%" }}><Docked todos={WORKING} /><Docked open todos={WORKING} /></div>
      </Sub>
      <Sub title="The calls in the answer's Activity list: one line each, a call's chevron opens that call's list (a turn of six updates)">
        <div style={{ maxWidth: 560 }}>
          <ChatActivity msg={TURN} />
        </div>
      </Sub>
    </Section>
  );
}
