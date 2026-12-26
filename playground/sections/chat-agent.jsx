import React from "react";
import { Chat, ChatChangesDock, ChatSignIn, ChatThread } from "@thekrystalship/krystal-chat";
import { Section, Sub } from "../kit.jsx";

// Fixed moments, so the examples read the same on every run.
const T = (h, m = 0) => Date.UTC(2026, 11, 13, h, m);
const iso = (t) => new Date(t).toISOString();
const WIDE = { maxWidth: 760 };

const FIELDS = [
  { name: "name", kind: "text", label: "Name", value: "staging" },
  { name: "port", kind: "number", label: "Port", value: 8080, min: 1024, max: 65535, whole: true },
  { name: "region", kind: "one", label: "Region", value: "fra", options: [{ value: "fra", label: "Frankfurt", description: "Closest to the database" }, { value: "par", label: "Paris" }] },
  { name: "day", kind: "day", label: "Goes live on", optional: true },
  { name: "data", kind: "yesno", label: "Copy the production data" },
];
const form = (state, more) => ({ role: "form", requestId: "f-" + state, title: "Set up the staging deploy", fields: FIELDS, state, repliedAt: T(20, 6), ...more });
const page = (state) => ({ role: "form", requestId: "p-" + state, title: "Connect your GitHub account", url: "https://github.com/login/device", state, repliedAt: T(20, 7) });

const PRINTED = Array.from({ length: 212 }, (_, i) => "✓ case " + (i + 1) + " (2 ms)").join("\n")
  + "\n✗ parses an empty string\n  expected null, got NaN\n✓ parses a range (4 ms)\n";
const TESTS = { id: "s1", callId: "t2", command: "npm test", startedAt: iso(Date.now() - 42_000) };
const SERVER = { id: "s2", callId: "t9", command: "npm run dev", background: true, startedAt: iso(Date.now() - 4 * 60_000) };
const ENDED = { ...SERVER, id: "s3", callId: "t10", startedAt: iso(T(20)), endedAt: iso(T(20, 31)), end: "exited", exitCode: 1 };
const LINT = { id: "s4", callId: "t7", command: "npm run lint", startedAt: iso(T(20)), endedAt: iso(T(20)), end: "stopped-by-person" };
const shell = {
  commands: [TESTS, SERVER, ENDED, LINT],
  output: (c, after) => Promise.resolve({ text: after ? "" : c === TESTS ? PRINTED : "VITE ready in 312 ms\n➜ Local: http://localhost:5173/\n", next: 1, running: false }),
  onStop: () => Promise.resolve(),
};
const row = (id, label, more) => ({ id, tool: "shell", label, values: [label], state: "done", summary: PRINTED, ...more });
const WORKING = [
  { role: "user", content: "Run the tests and fix what fails", ts: T(20) },
  { role: "assistant", content: "", live: true, tools: [
    { id: "t1", tool: "read", label: "Read package.json", values: ["package.json"], state: "done", summary: "" },
    { ...row("t2", "npm test"), state: "pending", summary: undefined, startedAt: Date.now() - 42_000 },
  ] },
];
const WORKED = [
  { role: "user", content: "Run the tests and fix what fails", ts: T(20) },
  { role: "assistant", content: "An empty string now gives **null**. All 42 tests pass.", ts: T(20, 1), startedAt: T(20), endedAt: T(20, 1), tools: [
    row("t5", "npm test", { state: "failed", outcome: "exit 1", durationMs: 48_000 }), row("t6", "npm test", { outcome: "exit 0", durationMs: 31_000 }),
    row("t7", "npm run lint", { state: "failed", durationMs: 12_000 }),
  ] },
  { role: "user", content: "Start the dev server", ts: T(20, 2) },
  { role: "assistant", content: "It runs at localhost:5173.", ts: T(20, 2), tools: [row("t9", "npm run dev", { summary: "" })] },
  { role: "user", content: "And the old one?", ts: T(20, 32) },
  { role: "assistant", content: "It ended a minute ago.", ts: T(20, 32), tools: [row("t10", "npm run dev", { summary: "" })] },
];

const PICTURE = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="150"><rect width="300" height="150" fill="steelblue"/><circle cx="220" cy="60" r="34" fill="gold"/></svg>');
const PLAN = "# Move the parser to its own file\n1. Take the parser out of `date.js`\n2. Give it tests of its own\n3. Point the calendar at it\n\n**Left alone**\n\nThe date picker: it has its own parser.";
const SAID = [
  { role: "user", content: "How does it look now?", ts: T(20) },
  { role: "assistant", content: "This is the page after the change:", ts: T(20), plan: { planId: "p1", text: PLAN },
    shown: [{ id: "a1", kind: "image", name: "after.png", localUrl: PICTURE, replyAt: 34 }, { id: "a2", kind: "image", name: "before.png", replyAt: 34 }] },
  { role: "setting", icon: "list-filter", label: "Mode · Plan only", at: T(20, 6) },
  { role: "word", severity: "info", title: "Claude Code 3.1 is ready to install", at: T(20, 6) },
  { role: "word", severity: "warning", title: "You have used 90% of this week’s limit", description: "It starts again on Monday", at: T(20, 6) },
  { role: "word", severity: "error", title: "The project’s settings cannot be read", description: ".claude/settings.json, line 12", at: T(20, 6) },
];

const SETTINGS = [
  { id: "mode", name: "Mode", category: "mode", type: "select", value: "ask", options: [{ value: "ask", name: "Ask before edits" }, { value: "edits", name: "Accept edits" }, { value: "plan", name: "Plan only" }] },
  { id: "think", name: "Thinking", category: "thought_level", type: "boolean", value: true },
  { id: "model", name: "Model", category: "model", type: "select", value: "large", options: [{ value: "small", name: "Small" }, { value: "large", name: "Large" }, { value: "huge", name: "Huge" }] },
  { id: "web", name: "Search the web", type: "boolean", value: false },
];

// An agent of another make as the chat's client: it names settings, takes words after a command, says what it costs, and
// refuses one model.
function otherAgent() {
  let settings = SETTINGS;
  const listeners = new Set();
  const usage = { usedTokens: 68000, contextWindow: 200000, cost: { amount: 0.42, currency: "USD" } };
  return {
    health: () => Promise.resolve({ status: "ok", registered: true }),
    agentInfo: () => Promise.resolve({ id: "agent", name: "agent", memory: false, pastConversations: false }),
    speech: () => Promise.resolve({ hear: false, speak: false }),
    commands: () => Promise.resolve([{ name: "review", description: "Review a change", hint: "what to look at" }, { name: "init", description: "Describe this project" }]),
    runCommand: () => Promise.resolve({ message: "" }),
    conversations: () => Promise.resolve([{ id: "c1", title: "Fix the thing with dates", lastActivityAt: iso(T(20, 6)) }, { id: "c2", title: "Deploy to staging", lastActivityAt: iso(T(19)) }]),
    conversation: (id) => Promise.resolve({ id, think: false, entries: [{ kind: "turn", startedAt: iso(T(20)), createdAt: iso(T(20, 1)), turn: { prompt: "Where does the date parser fail?", final: "On an empty string.", outcome: "ok", usage } }] }),
    renameConversation: () => Promise.resolve(null),
    deleteConversation: () => Promise.resolve(null),
    settings: () => Promise.resolve(settings),
    setSetting: (id, settingId, value) => {
      if (value === "huge") return Promise.reject(Object.assign(new Error(), { userMessage: "Huge is not part of your plan" }));
      settings = settings.map((s) => (s.id === settingId ? { ...s, value } : s));
      return Promise.resolve(settings);
    },
    turns: () => Promise.resolve([]), inbox: () => Promise.resolve([]), turn: () => Promise.resolve(),
    events: ({ onEvent }) => { listeners.add(onEvent); onEvent({ type: "hello" }); return new Promise(() => {}); },
  };
}

const SUBAGENT = { id: "k1", parentId: "c1", description: "Look for the same mistake elsewhere", state: "working", step: 4, turnId: "u1" };
const FORMS = [form("open")];

const Thread = ({ children }) => <div className="k-chat-main" style={WIDE}><div className="k-chat-scroll">{children}</div></div>;

export default function ChatAgentSection() {
  const [messages, setMessages] = React.useState([{ role: "user", content: "Deploy this to staging", ts: T(20) }, form("open"), page("open")]);
  const [open, setOpen] = React.useState(false);
  const [client] = React.useState(otherAgent);
  const settle = (msg, answer) => new Promise((resolve) => setTimeout(() => {
    setMessages((all) => all.map((m) => (m.requestId !== msg.requestId ? m
      : { ...m, state: m.url && answer.action === "accept" ? "opened" : answer.action, given: answer.content, repliedAt: Date.now() })));
    resolve(undefined);
  }, 300));
  return (
    <Section id="chat-agent" title="An agent at work: a form, a command, its settings, a plan and what it says beside its answers">
      <Sub title="A form where the work stopped, and a page to open">
        <Thread><ChatThread messages={messages} assistantName="Claude Code" onAnswerForm={settle} /></Thread>
      </Sub>
      <Sub title="How a form ended, one line each">
        <Thread><ChatThread messages={[form("accept", { given: { name: "staging", port: 8080, region: "fra", data: false } }), form("decline"), form("ended"), page("done")]} /></Thread>
      </Sub>
      <Sub title="A command while it runs: open the line">
        <Thread><ChatThread messages={WORKING} assistantName="Claude Code" shell={shell} /></Thread>
      </Sub>
      <Sub title="Commands that ended, one stopped by the person, one that goes on after the answer and one that no longer does">
        <Thread><ChatThread messages={WORKED} assistantName="Claude Code" shell={shell} /></Thread>
      </Sub>
      <Sub title="A picture in the answer and one that cannot be read, a plan as a page, a setting that changed, and words by their weight">
        <Thread><ChatThread messages={SAID} assistantName="Claude Code" /></Thread>
      </Sub>
      <Sub title="The drawer above the composer: a question that waits, and everything that still runs">
        <div className="k-chat-composer" style={{ maxWidth: 520, position: "relative" }}>
          <ChatChangesDock changes={[]} onKeep={() => {}} onUndo={() => {}} open={false} onOpenChange={() => {}} forms={{ waiting: FORMS, onShow: () => {} }} />
        </div>
        <div className="k-chat-composer" style={{ maxWidth: 520, position: "relative", marginTop: 12 }}>
          <ChatChangesDock changes={[]} onKeep={() => {}} onUndo={() => {}} open={open} onOpenChange={setOpen}
            running={{ commands: [SERVER], shell, subagents: [SUBAGENT], handle: { current: (s) => s, onOpen: () => {}, onStop: () => Promise.resolve() } }} />
        </div>
      </Sub>
      <Sub title="Its settings: the mode on the composer, the others in Chat options with what the conversation cost">
        <div style={{ height: 420, maxWidth: 860 }}>
          <Chat user={{ userId: "play-agent" }} assistantHost={{ id: "agent", name: "Claude Code" }} clientFor={() => client} authed assistantName="Claude Code" framed />
        </div>
      </Sub>
      <Sub title="It wants the person signed in">
        <div style={WIDE}>
          <ChatSignIn ask={{ name: "Claude Code", methods: [{ id: "a", name: "Claude account" }, { id: "b", name: "In a terminal", command: "claude /login" }] }}
            onStart={() => new Promise((_, reject) => setTimeout(() => reject(Object.assign(new Error(), { userMessage: "the code had run out" })), 1500))} onCancel={() => {}} />
        </div>
      </Sub>
    </Section>
  );
}
