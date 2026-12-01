import React from "react";
import {
  ChatSubagentAsk, ChatSubagentCard, ChatThread, ConversationStatus, subagentNotes, subagentStatus,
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
const AGAIN = { ...BASE, state: "working", followUp: true, step: 1, maxSteps: 20, turnId: "t10" };

const REPORT = { kind: "subagent-report", id: "c2", title: "Backups" };
const call = (id, card, prompt, again) => ({ id, tool: "subagent", label: "Subagent", values: [], state: "done", summary: "", subagent: { prompt, description: "Backups", again, card } });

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
    role: "user", ts: T(20, 21), content: "", source: { ...REPORT, text: "2 servers have no backup in 7 days: valheim and Ketchup. The other two backed up last night." },
  },
  {
    role: "user", ts: T(20, 34), content: "",
    source: { ...REPORT, told: ["skip Ketchup, it is a test server"], text: "valheim has no backup in 9 days. The other three backed up last night." },
  },
];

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
  const forgotten = { onForget: () => new Promise((done) => setTimeout(done, 400)), onOpenMemories: () => {} };
  return (
    <Section id="chat-subagents" title="Sub-agents and the memory review: the card, the report, the child's own conversation and what a review wrote">
      <Sub title="A sub-agent in the answer: its row, its card, the report that wakes the parent and what you told it">
        <div className="k-chat-main" style={{ maxWidth: 760 }}>
          <ChatThread messages={PARENT} assistantName="KGSM" subagents={handle} />
        </div>
      </Sub>
      <Sub title="The card's states">
        <div className="k-chat-main" style={{ maxWidth: 760, display: "grid", gap: 8 }}>
          {[WORKING, WAITING, REPORTED, FAILED, STOPPED, AGAIN].map((s) => (
            <ChatSubagentCard key={s.state + (s.followUp ? "+" : "")} sub={s} onOpen={() => {}} onStop={() => Promise.resolve()} />
          ))}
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
              .concat(subagentNotes({ ...STOPPED, stoppedAt: iso(T(20, 23)) }, "Server health"))} />
          <p className="k-chat-composer__note">Server health hears what you said in its next report</p>
        </div>
      </Sub>
      <Sub title="What a row in the conversation list says">
        <div className="k-chat-main" style={{ maxWidth: 360, display: "grid", gap: 8 }}>
          {[
            { subagentsWorking: 1, subagentAsking: false },
            { subagentsWorking: 1, subagentAsking: true },
            { subagent: REPORTED }, { subagent: WAITING }, { subagent: FAILED }, { subagent: STOPPED },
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
