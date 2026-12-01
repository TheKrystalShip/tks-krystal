import { ChatBranchMarker, ChatMessage, ChatThread } from "@thekrystalship/krystal-chat";
import { Section, Sub } from "../kit.jsx";

const NOW = Date.UTC(2026, 9, 30, 14, 2);

const THREAD = [
  { role: "user", content: "my new core keeper server keeps loading the old world", ts: NOW },
  { role: "branchTo", branches: [{ conversationId: "b1", title: "…it's DeepCave and it was installed yesterday" }] },
  { role: "assistant", content: "DeepCave had no `-datapath`, so it used the default folder. I set it to use its own saves folder.", turnId: 11, ts: NOW + 21000 },
];

const EDITING = [
  { role: "user", content: "restart Sunday Factory and tell me when it is back", ts: NOW },
  { role: "assistant", content: "Sunday Factory is back up: it took 41 seconds and all 3 players rejoined.", turnId: 14, ts: NOW + 41000 },
];

export default function ChatBranchesSection() {
  return (
    <Section id="chat-branches" title="Fork, edit and retry">
      <Sub title="ChatMessage: under a message of yours its time, Fork, Edit and Copy; under a finished answer Fork, Retry and Copy, then the rating and the time">
        <div style={{ display: "grid", gap: 16, maxWidth: 560 }}>
          <ChatMessage msg={{ role: "user", content: "start DeepCave and Terraria", ts: NOW }} onFork={() => {}} onEdit={() => {}} />
          <ChatMessage msg={{ role: "assistant", content: "DeepCave is starting.", turnId: 12, ts: NOW }} onFork={() => {}} onRetry={() => {}} onRate={() => {}} />
        </div>
      </Sub>
      <Sub title="ChatMessage: the message being edited is outlined; one the conversation was rewound to reads Edited beside its time">
        <div style={{ display: "grid", gap: 16, maxWidth: 560 }}>
          <ChatMessage msg={{ role: "user", content: "start DeepCave and Terraria", ts: NOW }} onFork={() => {}} onEdit={() => {}} editing />
          <ChatMessage msg={{ role: "user", content: "start DeepCave and Terraria once the players leave", ts: NOW, edited: true }} onFork={() => {}} onEdit={() => {}} />
        </div>
      </Sub>
      <Sub title="ChatMessage: no Fork in a sub-agent's conversation, and no row at all in a room's conversation or under a command's reply">
        <div style={{ display: "grid", gap: 16, maxWidth: 560 }}>
          <ChatMessage msg={{ role: "user", content: "also check jessie's servers", ts: NOW }} onEdit={() => {}} />
          <ChatMessage msg={{ role: "assistant", content: "jessie's two servers backed up last night.", turnId: 13, ts: NOW }} onRetry={() => {}} />
          <ChatMessage msg={{ role: "user", content: "start DeepCave", ts: NOW }} rows={false} />
          <ChatMessage msg={{ role: "assistant", content: "Thinking is on.", commandReply: true }} onFork={() => {}} />
        </div>
      </Sub>
      <Sub title="ChatBranchMarker: in the fork, in the original, several forks, a deleted original">
        <div style={{ display: "grid", gap: 16, maxWidth: 560 }}>
          <ChatBranchMarker from={{ conversationId: "orig", title: "my new core keeper server keeps loading the old world" }} onOpen={() => {}} />
          <ChatBranchMarker branches={[{ conversationId: "b1", title: "…it's DeepCave and it was installed yesterday" }]} onOpen={() => {}} />
          <ChatBranchMarker branches={[{ conversationId: "b1", title: "…it's DeepCave" }, { conversationId: "b2", title: "…it's DeepCave, on the same node as MethLab" }]} onOpen={() => {}} />
          <ChatBranchMarker from={{ conversationId: "", title: "", deleted: true }} />
        </div>
      </Sub>
      <Sub title="ChatThread: the marker stands under the message a fork was sent from">
        <div style={{ maxWidth: 560 }}>
          <ChatThread messages={THREAD} onFork={() => {}} onEdit={() => {}} onRetry={() => {}} onOpenConversation={() => {}} />
        </div>
      </Sub>
      <Sub title="ChatThread: editing a message fades what follows it, which the send rewinds">
        <div style={{ maxWidth: 560 }}>
          <ChatThread messages={EDITING} editingIndex={0} onFork={() => {}} onEdit={() => {}} onRetry={() => {}} />
        </div>
      </Sub>
    </Section>
  );
}
