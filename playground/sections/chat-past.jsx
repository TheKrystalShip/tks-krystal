import React from "react";
import { AssistantPast, ChatPastCards, ChatThread } from "@thekrystalship/krystal-chat";
import { Section, Sub } from "../kit.jsx";

const LEAK = { conversationId: "leak", recordId: 7, title: "Leak under the sink", at: "2026-10-14T14:00:00Z", said: "Marek from Nowak & Sons is coming at four" };
const PAINT = { conversationId: "paint", recordId: 12, title: "Painting the hall", at: "2026-06-09T18:00:00Z", said: "Farrow Blue it is, two coats" };
const COLOURS = { conversationId: "colours", recordId: 20, title: "Colours for the hall", at: "2026-05-21T18:00:00Z", said: "maybe the green one, Chalk something" };

const ANSWERS = [
  { role: "user", content: "What was the plumber called who fixed the kitchen?" },
  {
    role: "assistant", content: "Marek, from Nowak & Sons. He came on 14 October and took €85.", past: [LEAK], startedAt: 1, endedAt: 2001,
    tools: [{ id: "a", tool: "search_conversations", cls: "read", state: "done", label: "Look through past conversations", past: "plumber, kitchen", outcome: "1 found", durationMs: 900, summary: "" }],
  },
  { role: "user", content: "Which paint did I use in the hall?" },
  { role: "assistant", content: "You settled on Farrow Blue in June. In May you had been thinking of Chalk Green.", pastFound: [PAINT, COLOURS], past: [PAINT, COLOURS], startedAt: 1, endedAt: 2001 },
];

const THERE = [
  { role: "user", content: "The sink leaks" },
  { role: "assistant", content: "Turn the valve under the sink clockwise first, then empty the cupboard.", turnId: 6 },
  { role: "user", content: "Marek from Nowak & Sons is coming at four" },
  { role: "assistant", content: "Good. Have the photo of the pipe ready, and ask what he takes for a visit.", turnId: 7 },
  { role: "user", content: "He's done, 85 euros" },
  { role: "assistant", content: "Noted. Keep the receipt for the warranty on the seal.", turnId: 8 },
];

/** A client whose search of past conversations stands as given and follows its switch. */
function pastClient(first) {
  let now = first;
  return {
    pastConversations: () => Promise.resolve(now),
    switchPastConversations: (on) => { now = on ? { on, conversations: 0, reading: { read: 40, of: 142 } } : { on, conversations: 0 }; return Promise.resolve(now); },
  };
}
const SEARCHED = /** @type {any} */ (pastClient({ on: true, conversations: 142, since: "2026-03-03T10:00:00Z" }));
const READING = /** @type {any} */ (pastClient({ on: true, conversations: 40, reading: { read: 40, of: 142 } }));
const OFF = /** @type {any} */ (pastClient({ on: false, conversations: 0 }));

export default function ChatPastSection() {
  const [seen, setSeen] = React.useState(false);
  return (
    <Section id="chat-past" title="Past conversations: where an answer found it, the turn it opens at, and the switch">
      <Sub title="A card for each conversation the answer drew on, and the step of its work">
        <div style={{ maxWidth: 760 }}>
          <ChatThread messages={ANSWERS} assistantName="Assistant" onOpenPast={() => {}} />
        </div>
      </Sub>
      <Sub title="A conversation deleted since opens nothing">
        <div style={{ maxWidth: 520 }}>
          <ChatPastCards turns={[{ ...LEAK, said: undefined, deleted: true }]} onOpen={() => {}} />
        </div>
      </Sub>
      <Sub title="The conversation opened at the turn, ringed until the person scrolls">
        <div style={{ maxWidth: 760 }} onWheel={() => setSeen(true)}>
          <ChatThread messages={THERE} assistantName="Assistant" place={{ recordId: 7, seen }} />
        </div>
      </Sub>
      <Sub title="The switch on the Memory page: searched, reading what is stored, off">
        <div style={{ maxWidth: 640, display: "grid", gap: 16 }}>
          <AssistantPast client={SEARCHED} />
          <AssistantPast client={READING} />
          <AssistantPast client={OFF} />
        </div>
      </Sub>
    </Section>
  );
}
