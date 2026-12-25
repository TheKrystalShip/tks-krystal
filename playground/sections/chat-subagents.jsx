import React from "react";
import {
  ChatSubagentAsk, ChatSubagentCard, ChatThread, ChatWakeSource, ConversationStatus, subagentNotes, subagentStatus,
} from "@thekrystalship/krystal-chat";
import { Button, IconButton, Pill } from "@thekrystalship/krystal";
import { Section, Sub } from "../kit.jsx";

// Fixed moments, so the examples read the same on every run: the transcript's turns stand on 1 December.
const T = (h, m = 0) => Date.UTC(2026, 11, 1, h, m);
const iso = (t) => new Date(t).toISOString();

const BASE = { id: "c2", parentId: "c1", description: "Backups", createdAt: iso(T(20, 0)) };
const WORKING = { ...BASE, state: "working", step: 3, maxSteps: 20, turnId: "t9" };
const WAITING = { ...BASE, state: "waiting", step: 4, maxSteps: 20, turnId: "t9", ask: {
  requestId: "r1", callId: "k5", tool: "backup_create", title: "Back up valheim now?", summary: "The last backup is 9 days old",
} };
const REPORTED = { ...BASE, state: "reported", reportedAt: iso(T(20, 21)) };
const FAILED = { ...BASE, state: "failed", reason: "could not read Ketchup's backups" };
const STOPPED = { ...BASE, state: "stopped", stoppedAt: iso(T(20, 19)), parentTold: true };
const PARTIAL = { ...BASE, state: "partial", limit: "steps", steps: 20, reportedAt: iso(T(20, 21)) };
const REPEATED = { ...PARTIAL, limit: "loop-guard" };
const AGAIN = { ...BASE, state: "working", followUp: true, step: 1, maxSteps: 20, turnId: "t10" };

/** The source of a turn those reports started, oldest first. */
const reportsOf = (...reports) => ({ kind: "subagent-report", id: "", title: reports.map((r) => r.title).join(", "), reports });
const REPORT = { id: "c2", title: "Backups", state: "reported" };
const call = (id, card, prompt, again) => ({ id, tool: "subagent", label: "Subagent", values: [], state: "done", summary: "", subagent: { prompt, description: card.description, again, card } });

const PARENT = [
  { role: "user", content: "Check the backups of every server, and meanwhile tell me which ones have updates", ts: T(20, 0) },
  {
    role: "assistant", ts: T(20, 1), startedAt: T(20, 0), endedAt: T(20, 1),
    content: "Valheim and terraria have updates waiting. On backups: valheim and Ketchup haven't backed up in a week.",
    tools: [
      call("k1", WORKING, "check every server's backups", false),
      { id: "k2", tool: "check_updates", label: "Checked for updates", values: [], state: "done", summary: "", outcome: "valheim and terraria have one" },
    ],
    subagents: [WORKING],
  },
  {
    role: "user", ts: T(20, 21), content: "", source: reportsOf({ ...REPORT, text: "2 servers have no backup in 7 days: valheim and Ketchup. The other two backed up last night." }),
  },
  {
    role: "user", ts: T(20, 34), content: "",
    source: reportsOf({ ...REPORT, told: ["skip Ketchup, it is a test server"], text: "valheim has no backup in 9 days. The other three backed up last night." }),
  },
];

// Three that work at the same time: their cards while the last works, and the one turn their reports start.
const UPDATES = { ...BASE, id: "c3", description: "Updates" };
const LOGS = { ...BASE, id: "c4", description: "Ketchup logs" };
const BACKUPS_TOLD = { ...REPORT, text: "valheim has no backup in 9 days. terraria and Sunday Factory: last night." };
const UPDATES_TOLD = { id: "c3", title: "Updates", state: "reported", text: "valheim and terraria have an update waiting." };
const LOGS_TOLD = { id: "c4", title: "Ketchup logs", state: "reported", text: "It ran out of memory at 8:02 PM, in the same place as on Tuesday." };
const LOGS_CUT = { ...LOGS_TOLD, state: "partial", limit: "steps", steps: 20, text: "It crashed at 8:02 PM. I read the last two of its five logs." };
const UPDATES_FAILED = { id: "c3", title: "Updates", state: "failed", reason: "Could not reach the update server" };
const asked = (step, at) => {
  const three = [
    { ...BASE, state: "reported", reportedAt: iso(at) },
    { ...UPDATES, state: "working", step, maxSteps: 20, turnId: "t11" },
    { ...LOGS, state: "reported", reportedAt: iso(at) },
  ];
  const prompts = ["check every server's backups", "which servers have updates", "why did Ketchup crash"];
  return [
    { role: "user", ts: T(20, 20), content: "How are my servers? Look at the backups, the updates and why Ketchup crashed" },
    { role: "assistant", ts: T(20, 21), startedAt: T(20, 20), endedAt: T(20, 21), content: "", tools: three.map((s, i) => call("a" + i, s, prompts[i], false)), subagents: three },
  ];
};
const told = (at, answer, ...reports) => [
  { role: "user", ts: at, content: "", source: reportsOf(...reports) },
  { role: "assistant", ts: at, unattended: true, source: reportsOf(...reports), content: answer },
];
const ALL_IN = told(T(20, 24), "valheim needs you most: no backup in 9 days, and an update is waiting. terraria has an update, too. Ketchup crashed because it ran out of memory, as it did on Tuesday.",
  BACKUPS_TOLD, UPDATES_TOLD, LOGS_TOLD);
const TEN_MINUTES = [
  ...asked(14, T(20, 21)),
  ...told(T(20, 31), "valheim has no backup in 9 days, and Ketchup ran out of memory. I'm still waiting to hear about the updates.", BACKUPS_TOLD, LOGS_TOLD),
  ...told(T(20, 36), "valheim and terraria have an update waiting.", UPDATES_TOLD),
];

// Commands the assistant left in the background.
const BUILD = { id: "sh_1", title: "npm run build", text: "Exit code: 0" };
const BACKUP = { id: "sh_2", title: "./backup.sh valheim", text: "valheim: 1.2 GB written. Exit code: 0" };
const commands = (...reports) => ({ kind: "shell", id: "", title: reports.map((r) => r.title).join(", "), reports });

const AROUND = [
  { role: "user", content: "Also check jessie's servers, and start another one for the updates", ts: T(20, 39) },
  {
    role: "assistant", ts: T(20, 40), content: "Asked again, and the second ask could not start.",
    tools: [
      call("k3", { ...AGAIN, asked: "also check jessie's servers" }, "also check jessie's servers", true),
      { id: "k4", tool: "subagent", label: "Subagent", values: [], state: "failed", summary: "10 are already running in this conversation",
        subagent: { prompt: "another", description: "Updates", again: false } },
    ],
  },
];

const CHILD = [
  { role: "user", ts: T(20, 0), source: { kind: "subagent", id: "c1", title: "Backups", text: "Check every server's backups and report which have none in the last 7 days." }, content: "" },
  {
    role: "assistant", ts: T(20, 21), startedAt: T(20, 1), endedAt: T(20, 21), unattended: false,
    content: "valheim: last backup 9 days ago. Ketchup: last backup 8 days ago. terraria and Sunday Factory: last night.",
    tools: [{ id: "c0", tool: "list_backups", label: "Read four servers' backups", values: [], state: "done", summary: "" }],
  },
];

const REVIEW = {
  role: "review", id: "review:1", at: iso(T(20, 30)),
  remembered: [
    { key: "weekends", text: "You play on Sunday Factory on weekends.", from: { kind: "message", at: iso(T(20, 4)) } },
    { key: "test-server", text: "Ketchup is a test server; its crashes are not urgent.", from: { kind: "message", at: iso(T(20, 26)) } },
    { key: "ketchup-host", text: "Ketchup runs on jessie.", from: { kind: "result", at: iso(T(20, 12)), title: "List servers" } },
  ],
  forgotten: [{ key: "daily", text: "You restart Sunday Factory every day.", from: { kind: "message", at: iso(T(20, 4)) } }],
};
const REVIEW_THREAD = [
  { role: "user", content: "Restart Sunday Factory at 6 every Saturday", ts: T(20, 29) },
  { role: "assistant", content: "Done: Sunday Factory restarts at 6 every Saturday from now on.", ts: T(20, 29, 30) },
  REVIEW,
];

/** A parent's cards that react: Stop ends the run, and an ask answers after a moment. */
function useCards() {
  const [sub, setSub] = React.useState(WORKING);
  const stop = () => new Promise((done) => setTimeout(() => { setSub({ ...WORKING, state: "stopped", turnId: undefined, stoppedAt: iso(T(20, 19)), parentTold: true }); done(); }, 500));
  return { sub, setSub, stop };
}

export default function ChatSubagentsSection() {
  const { sub, setSub, stop } = useCards();
  const handle = { current: () => sub, asking: [], onOpen: () => {}, onStop: stop };
  const asking = { ...handle, asking: [WAITING], onReply: () => new Promise((done) => setTimeout(done, 400)) };
  const childHandle = { current: (s) => s, asking: [], parentTitle: "Server health" };
  const openHandle = { current: (s) => s, asking: [], onOpen: () => {}, onStop: () => Promise.resolve() };
  const waiting = { ...openHandle, waitsFor: (s) => (s.id === "c3" ? null : "Updates") };
  const forgotten = { onForget: () => new Promise((done) => setTimeout(done, 400)), onOpenMemories: () => {} };
  return (
    <Section id="chat-subagents" title="Sub-agents and the memory review: the card, the report, the child's own conversation and what a review wrote">
      <Sub title="A sub-agent in the answer: its row, its card, the report that wakes the parent and what you told it">
        <div className="k-chat-main" style={{ maxWidth: 760 }}>
          <ChatThread messages={PARENT} assistantName="KGSM" subagents={handle} />
        </div>
      </Sub>
      <Sub title="Three that work at the same time: two are done and wait for the last">
        <div className="k-chat-main" style={{ maxWidth: 760 }}>
          <div style={{ width: "100%" }}><ChatThread messages={asked(6, T(20, 21))} assistantName="KGSM" subagents={waiting} /></div>
        </div>
      </Sub>
      <Sub title="All are in: one turn answers the three reports, each opening to what it says">
        <div className="k-chat-main" style={{ maxWidth: 760 }}>
          <div style={{ width: "100%" }}><ChatThread messages={ALL_IN} assistantName="KGSM" subagents={childHandle} /></div>
        </div>
      </Sub>
      <Sub title="Ten minutes after the first report one still works: the two that are in are answered, and its own later">
        <div className="k-chat-main" style={{ maxWidth: 760 }}>
          <div style={{ width: "100%" }}><ChatThread messages={TEN_MINUTES} assistantName="KGSM" subagents={openHandle} /></div>
        </div>
      </Sub>
      <Sub title="A sub-agent that stopped itself, in its report alone and among others">
        <div className="k-chat-main" style={{ maxWidth: 760, display: "grid", gap: 12 }}>
          <ChatWakeSource source={reportsOf(LOGS_CUT)} text="" at={T(20, 21)} />
          <ChatWakeSource source={reportsOf(BACKUPS_TOLD, LOGS_CUT, UPDATES_FAILED)} text="" at={T(20, 24)} />
        </div>
      </Sub>
      <Sub title="Commands left in the background that ended: one, and several in one turn">
        <div className="k-chat-main" style={{ maxWidth: 760, display: "grid", gap: 12 }}>
          <ChatWakeSource source={commands(BUILD)} text="" at={T(20, 40)} />
          <ChatWakeSource source={commands(BUILD, BACKUP)} text="" at={T(20, 41)} />
        </div>
      </Sub>
      <Sub title="The card's states">
        <div className="k-chat-main" style={{ maxWidth: 760, display: "grid", gap: 8 }}>
          {[WORKING, WAITING, REPORTED, PARTIAL, REPEATED, FAILED, STOPPED, AGAIN].map((s) => (
            <ChatSubagentCard key={s.state + (s.limit || "") + (s.followUp ? "+" : "")} sub={s} onOpen={() => {}} onStop={() => Promise.resolve()} />
          ))}
          <ChatSubagentCard sub={REPORTED} waitsFor="Updates" onOpen={() => {}} />
          <ChatSubagentCard sub={PARTIAL} waitsFor="2 others" onOpen={() => {}} />
          <ChatSubagentCard sub={sub} onOpen={() => {}} onStop={stop} />
          <Button variant="ghost" size="xs" style={{ justifySelf: "start" }} onClick={() => setSub(WORKING)}>Run it again</Button>
        </div>
      </Sub>
      <Sub title="Around the card: a follow-up, a call refused at the cap, and a sub-agent's ask answered in the parent">
        <div className="k-chat-main" style={{ maxWidth: 760 }}>
          <div style={{ width: "100%" }}><ChatThread messages={AROUND} assistantName="KGSM" subagents={handle} /></div>
          <div style={{ marginTop: 10 }}><ChatSubagentAsk sub={WAITING} onReply={asking.onReply} /></div>
        </div>
      </Sub>
      <Sub title="The sub-agent's own conversation: the way back, its parent over the title, its task and how it ended">
        <div className="k-chat-main" style={{ maxWidth: 760 }}>
          <div className="k-chat-head" style={{ position: "static" }}>
            <IconButton icon="arrow-left" label="Back to Server health" variant="ghost" size="sm" className="k-chat-head__back" />
            <span className="k-chat-head__title k-chat-head__title--child">
              <span className="k-chat-head__parent">{"Server health ›"}</span>
              <span className="k-chat-head__name">Backups</span>
            </span>
            <Pill size="sm" className="k-chat-head__tag">Sub-agent</Pill>
          </div>
          <ChatThread messages={CHILD} assistantName="KGSM" subagents={childHandle}
            notes={subagentNotes({ ...REPORTED, reportedAt: iso(T(20, 22)) }, "Server health")
              .concat(subagentNotes({ ...STOPPED, stoppedAt: iso(T(20, 23)) }, "Server health"))
              .concat(subagentNotes({ ...PARTIAL, reportedAt: iso(T(20, 24)) }, "Server health"))} />
          <p className="k-chat-composer__note">Server health hears what you said in its next report</p>
        </div>
      </Sub>
      <Sub title="What a row in the conversation list says">
        <div className="k-chat-main" style={{ maxWidth: 360, display: "grid", gap: 8 }}>
          {[
            { subagentsWorking: 1, subagentAsking: false },
            { subagentsWorking: 1, subagentAsking: true },
            { subagent: REPORTED }, { subagent: WAITING }, { subagent: PARTIAL }, { subagent: FAILED }, { subagent: STOPPED },
          ].map((c, i) => <ConversationStatus key={i} status={subagentStatus(c)} />)}
        </div>
      </Sub>
      <Sub title="What the memory review remembered: the line, then the lines it wrote with their sources">
        <div className="k-chat-main" style={{ maxWidth: 760 }}>
          <div style={{ width: "100%" }}><ChatThread messages={REVIEW_THREAD} assistantName="KGSM" review={forgotten} /></div>
        </div>
      </Sub>
    </Section>
  );
}
