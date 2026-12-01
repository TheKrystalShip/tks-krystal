// ChatBranch — the marker where a conversation and a fork of it part: a rule with the fork mark and
// a line that names the other side. In the fork it stands just before the first message the fork
// wrote itself, "Forked from <title>"; in the original it stands under the message a fork was sent
// from, "Forked to <title>", or "N forks" opening to them when several were sent from one message.
// The title links to the other conversation through `onOpen`. A fork whose original is deleted says
// so and links nowhere.

import React from "react";
import { Icon } from "@thekrystalship/krystal";
import { conversationTitle } from "./conversation.js";

/**
 * The name of the other side, opening it when the chat can.
 * @param {object} props
 * @param {import("./types.js").BranchTo} props.to
 * @param {(conversationId: string) => void} [props.onOpen]
 */
function BranchLink({ to, onOpen }) {
  const title = conversationTitle(to);
  if (!onOpen) return <span className="k-chat-branch__title">{title}</span>;
  return (
    <button type="button" className="k-chat-branch__link" onClick={() => onOpen(to.conversationId)}>
      {title}
    </button>
  );
}

/**
 * Where a fork and the conversation it came from part.
 * @param {object} props
 * @param {import("./types.js").BranchedFrom} [props.from] Set on the fork's side: the conversation it came from.
 * @param {import("./types.js").BranchTo[]} [props.branches] Set on the original's side: the forks sent from the message above.
 * @param {(conversationId: string) => void} [props.onOpen] Called with the other conversation's id when its title is pressed.
 */
function ChatBranchMarker({ from, branches, onOpen }) {
  const [open, setOpen] = React.useState(false);
  const gone = !!from && (from.deleted || !from.conversationId);
  const several = !!branches && branches.length > 1;
  return (
    <div className="k-chat-branch">
      <div className="k-chat-branch__line">
        <Icon name="git-branch" size={14} className="k-chat-branch__mark" />
        {from && (gone
          ? <span className="k-chat-branch__text">Forked from a deleted chat</span>
          : <span className="k-chat-branch__text">Forked from <BranchLink to={from} onOpen={onOpen} /></span>)}
        {branches && !several && branches[0] && (
          <span className="k-chat-branch__text">Forked to <BranchLink to={branches[0]} onOpen={onOpen} /></span>
        )}
        {several && (
          <button type="button" className="k-chat-branch__link" aria-expanded={open}
            onClick={() => setOpen((o) => !o)}>
            {branches.length + " forks"}
          </button>
        )}
      </div>
      {several && open && (
        <ul className="k-chat-branch__list" aria-label="Forks">
          {branches.map((b) => (
            <li key={b.conversationId}><BranchLink to={b} onOpen={onOpen} /></li>
          ))}
        </ul>
      )}
    </div>
  );
}

export { ChatBranchMarker };
