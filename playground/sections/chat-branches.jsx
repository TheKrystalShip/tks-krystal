import { ChatBranchMarker, ChatMessage, ChatThread } from "@thekrystalship/krystal-chat";
import { Section, Sub } from "../kit.jsx";

const NOW = Date.UTC(2026, 9, 30, 14, 2);

const THREAD = [
  { role: "user", content: "my new core keeper server keeps loading the old world", ts: NOW },
  { role: "branchTo", branches: [{ conversationId: "b1", title: "…it's DeepCave and it was installed yesterday" }] },
  { role: "assistant", content: "DeepCave had no `-datapath`, so it used the default folder. I set it to use its own saves folder.", turnId: 11, ts: NOW + 21000 },
];

export default function ChatBranchesSection() {
  return (
    <Section id="chat-branches" title="Branches">
      <Sub title="ChatMessage: Edit under a message of yours, Retry beside Copy under an answer; the message being edited is outlined">
        <div style={{ display: "grid", gap: 16, maxWidth: 560 }}>
          <ChatMessage msg={{ role: "user", content: "start DeepCave and Terraria", ts: NOW }} onEdit={() => {}} />
          <ChatMessage msg={{ role: "user", content: "start DeepCave and Terraria", ts: NOW }} onEdit={() => {}} editing />
          <ChatMessage msg={{ role: "assistant", content: "DeepCave is starting.", turnId: 12, ts: NOW }} onRetry={() => {}} />
        </div>
      </Sub>
      <Sub title="ChatBranchMarker: in the branch, in the original, several branches, a deleted original">
        <div style={{ display: "grid", gap: 16, maxWidth: 560 }}>
          <ChatBranchMarker from={{ conversationId: "orig", title: "my new core keeper server keeps loading the old world" }} onOpen={() => {}} />
          <ChatBranchMarker branches={[{ conversationId: "b1", title: "…it's DeepCave and it was installed yesterday" }]} onOpen={() => {}} />
          <ChatBranchMarker branches={[{ conversationId: "b1", title: "…it's DeepCave" }, { conversationId: "b2", title: "…it's DeepCave, on the same node as MethLab" }]} onOpen={() => {}} />
          <ChatBranchMarker from={{ conversationId: "", title: "", deleted: true }} />
        </div>
      </Sub>
      <Sub title="ChatThread: the marker stands under the message a branch was sent from">
        <div style={{ maxWidth: 560 }}>
          <ChatThread messages={THREAD} onEdit={() => {}} onRetry={() => {}} onOpenConversation={() => {}} />
        </div>
      </Sub>
    </Section>
  );
}
