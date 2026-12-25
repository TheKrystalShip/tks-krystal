// ChatPastCards — where an answer that drew on another conversation found it: a card for each conversation, under the answer, with its
// title, the day and what was said there. The card is the way to it: pressed, it opens that conversation at that turn, or as it
// stands when the turn was taken back. One deleted since keeps its place, dimmed, and opens nothing.

import React from "react";
import { Icon } from "@thekrystalship/krystal";
import { ChatCard } from "./ChatCard.jsx";
import { pastLine } from "./past.js";

/**
 * @param {object} props
 * @param {import("./types.js").PastTurn[]} props.turns The turns of past conversations the answer drew on, best first.
 * @param {(turn: import("./types.js").PastTurn) => void} [props.onOpen] Opens the conversation at the turn; absent, the cards are only read.
 */
function ChatPastCards({ turns, onOpen }) {
  return (
    <div className="k-chat-past">
      {turns.map((turn) => {
        const opens = onOpen && !turn.deleted;
        return (
          <ChatCard key={turn.conversationId + ":" + turn.at} icon="messages-square" tone={turn.deleted ? "muted" : "neutral"}
            title={turn.title || "Past conversation"} sub={pastLine(turn)} subMono={false}
            onClick={opens ? () => onOpen(turn) : undefined}
            action={opens ? <Icon name="arrow-right" size={14} strokeWidth={2} /> : null} />
        );
      })}
    </div>
  );
}

export { ChatPastCards };
