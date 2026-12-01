import React from "react";
import { AssistantSchedules, ChatSchedulesButton, ChatThread, scheduleNotes } from "@thekrystalship/krystal-chat";
import { Section, Sub } from "../kit.jsx";

const DAY = 24 * 3600000;
// Fixed moments, so the examples read the same on every run: the transcript's turns stand on 1 December.
const T = (h, m = 0) => Date.UTC(2026, 11, 1, h, m);
const iso = (t) => new Date(t).toISOString();

const MORNING = {
  id: "s1", conversationId: "c1", title: "Morning check", prompt: "Check every server and tell me what changed overnight",
  when: "Every day at 8:00 AM", kind: "cron", zone: "UTC", nextAt: iso(T(8) + DAY), createdAt: iso(T(7, 30)),
  runs: [{ due: iso(T(8)), at: iso(T(8, 14)), outcome: "missed", detail: "ran at 8:14 AM" }],
};
const PLAYERS = {
  id: "s2", conversationId: "c1", title: "Watch the players", prompt: "Restart Sunday Factory once nobody is on it",
  when: "Every 15 minutes", kind: "every", zone: "UTC", createdAt: iso(T(19)),
  until: { tool: "server_status", says: "Sunday Factory has no players" },
  runs: [
    { due: iso(T(19)), at: iso(T(19)), outcome: "skipped", detail: "still 4 players" },
    { due: iso(T(19, 15)), at: iso(T(19, 15)), outcome: "skipped", detail: "still 4 players" },
    { due: iso(T(19, 30)), at: iso(T(19, 30)), outcome: "skipped", detail: "still 2 players" },
    { due: iso(T(19, 45)), at: iso(T(19, 45)), outcome: "ended", detail: "Sunday Factory has no players" },
  ],
};
const ONCE = {
  id: "s3", conversationId: "c1", title: "Check Ketchup again", prompt: "See whether Ketchup is still crashing",
  when: "Once, Tue 1 Dec, 8:42 PM", kind: "once", zone: "UTC", createdAt: iso(T(20, 12)), runs: [],
  removedAt: iso(T(20, 20)), removedBy: "person",
};
const SOURCE = { kind: "schedule", id: "s1", title: "Morning check" };

const THREAD = [
  { role: "user", content: "Check the servers every morning and tell me what changed overnight", ts: T(7, 30) },
  {
    role: "assistant", content: "Done. Every morning at 8 I'll check the servers and tell you what changed.", ts: T(7, 31),
    tools: [{ id: "k1", tool: "schedule_create", label: "Create a schedule", values: [], state: "done", summary: "", outcome: "every day at 8:00" }],
    schedules: [MORNING],
  },
  { role: "user", content: MORNING.prompt, ts: T(8, 14), source: SOURCE },
  {
    role: "assistant", ts: T(8, 15), startedAt: T(8, 14), endedAt: T(8, 15), unattended: true, source: SOURCE,
    content: "Overnight: terraria updated itself to 1.4.4.9, and Ketchup restarted once at 4:12 after a crash.",
    tools: [{ id: "k2", tool: "update_server", label: "Updated terraria", values: ["terraria"], cls: "write", state: "done", summary: "", outcome: "1.4.4.9", allowedHere: true }],
  },
  { role: "user", content: "Restart Sunday Factory once nobody is on it, and check on Ketchup in 30 minutes", ts: T(18, 59) },
  { role: "assistant", content: "I'll watch the players and look at Ketchup again at 8:42.", ts: T(19, 0), schedules: [PLAYERS, ONCE] },
];

/** The conversation's schedules kept as a list, as the chat keeps them, with a removal that marks one removed. */
function useSchedules() {
  const [list, setList] = React.useState([MORNING, PLAYERS, ONCE]);
  const onRemove = (s) => {
    setList((l) => l.map((x) => (x.id === s.id ? { ...x, nextAt: undefined, removedAt: new Date().toISOString(), removedBy: "person" } : x)));
    return Promise.resolve();
  };
  return { list, onRemove, current: (s) => list.find((x) => x.id === s.id) || s };
}

// A client that answers the page's two calls from the list.
function pageClient(list, onRemove) {
  return { schedules: () => Promise.resolve(list.filter((s) => !s.removedAt && s.nextAt)), removeSchedule: (_c, id) => onRemove({ id }) };
}

export default function ChatSchedulesSection() {
  const { list, onRemove, current } = useSchedules();
  const client = React.useMemo(() => pageClient(list, onRemove), [list]); // eslint-disable-line react-hooks/exhaustive-deps -- onRemove only reads the list's setter
  return (
    <Section id="chat-schedules" title="Schedules: the card, the header's tag, a wake and what runs without the model">
      <Sub title="A conversation with schedules: the card under the answer that made one, a wake opening with the schedule's message, and the quiet lines">
        <div className="k-chat-main" style={{ maxWidth: 760 }}>
          <div className="k-chat-head" style={{ position: "static" }}>
            <span className="k-chat-head__title">Server health</span>
            <ChatSchedulesButton schedules={list} onRemove={onRemove} />
          </div>
          <ChatThread messages={THREAD} assistantName="KGSM" schedules={{ current, onRemove }}
            notes={scheduleNotes(list)} />
        </div>
      </Sub>
      <Sub title="Every standing schedule, on the assistant's page beside Permissions">
        <div style={{ maxWidth: 640 }}>
          <AssistantSchedules client={client} titleOf={() => "Server health"} onOpenConversation={() => {}} onRemove={onRemove} />
        </div>
      </Sub>
    </Section>
  );
}

