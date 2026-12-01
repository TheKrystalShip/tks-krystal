// What the chat draws of a conversation's sub-agents (subagents.js). The assistant's `subagent` call is a row of its
// answer's activity list ("Asked a sub-agent: the prompt"), and the sub-agent it started is a card under the answer:
// its description, how it stands (working with its step, waiting on you with the ask's title, reported, failed with
// why, stopped), Open for its own conversation and Stop while it runs. The card reads the sub-agent live; the call's own
// copy is only how it stood when the call returned. A sub-agent that waits on the person has its ask drawn in the
// parent as "{description} asks", with the ask card's own answers, which go to the route the ask is answered on. Its
// report is the parent's next input, drawn as "Report from {description}" with what the person wrote to the
// sub-agent above the answer; the task a sub-agent's own conversation was given is drawn as "From the assistant in
// {parent}".

import React from "react";
import { Button, Icon, IconButton, Spinner } from "@thekrystalship/krystal";
import { ChatCard, ChatCardRow, ChatCardRows } from "./ChatCard.jsx";
import { ChatAsk } from "./ChatAsk.jsx";
import { clockOf } from "./ChatMessageParts.jsx";
import { renderMarkdown } from "./markdown.jsx";
import { askMessage } from "./conversation.js";
import { reportHead, sourceText, subagentRuns, subagentState } from "./subagents.js";

/**
 * A sub-agent the assistant started, as a card under its answer.
 * @param {object} props
 * @param {import("./types.js").SubagentInfo} props.sub The sub-agent as the conversation's list holds it now.
 * @param {(sub: import("./types.js").SubagentInfo) => void} [props.onOpen] Opens its conversation; absent, the card offers no Open.
 * @param {(sub: import("./types.js").SubagentInfo) => Promise<unknown>} [props.onStop] Ends its run; absent, the card offers no Stop.
 */
function ChatSubagentCard({ sub, onOpen, onStop }) {
  const [stopping, setStopping] = React.useState(false);
  const [why, setWhy] = React.useState(/** @type {string | null} */ (null));
  const state = subagentState(sub);
  const stoppable = !!onStop && subagentRuns(sub) && !!sub.turnId;
  const stop = () => {
    if (stopping) return;
    setStopping(true);
    setWhy(null);
    Promise.resolve(onStop(sub)).then(
      () => setStopping(false),
      (e) => { setStopping(false); setWhy("Not stopped" + (e && e.userMessage ? ": " + e.userMessage : "")); },
    );
  };
  const action = onOpen || stoppable ? (
    <>
      {onOpen && (
        <Button variant="ghost" size="xs" iconRight="arrow-right" className="k-chat-card__open" onClick={() => onOpen(sub)}>
          Open
        </Button>
      )}
      {stoppable && (
        <IconButton icon="square" label={"Stop " + sub.description} variant="ghost" size="xs" busy={stopping} onClick={stop} />
      )}
    </>
  ) : null;
  return (
    <ChatCard className="k-chat-subagent" tone={state.tone}
      icon={state.icon === "spinner" ? <Spinner size={14} /> : state.icon}
      title={sub.description} sub={state.words} subMono={false} action={action}>
      {why && (
        <ChatCardRows>
          <ChatCardRow value={<span role="alert">{why}</span>} verdict="danger" verdictLabel="Not stopped" />
        </ChatCardRows>
      )}
    </ChatCard>
  );
}

/**
 * What a sub-agent waits on the person for, in the parent: "{description} asks" over the ask card, whose answers are
 * the ask's own.
 * @param {object} props
 * @param {import("./types.js").SubagentInfo} props.sub A sub-agent that waits, holding its `ask` and `turnId`.
 * @param {(msg: import("./types.js").Message, reply: "once" | "always" | "reject", message?: string) => unknown} [props.onReply] Answers the ask; absent, the ask is only read.
 * @param {(msg: import("./types.js").Message) => import("./types.js").AskView} [props.askView] How the product names an ask.
 * @param {() => void} [props.onSignIn] Takes the person through the site's sign-in again, offered where the reply is refused for want of it.
 */
function ChatSubagentAsk({ sub, onReply, askView, onSignIn }) {
  const msg = askMessage({ ...sub.ask, turnId: sub.turnId });
  const v = (askView && askView(msg)) || {};
  return (
    <div className="k-chat-subask">
      <span className="k-chat-subask__who">
        <Icon name="git-fork" size={12} strokeWidth={2} />
        {sub.description + " asks"}
      </span>
      <ChatAsk msg={msg} title={v.title} sub={v.sub} body={v.body} icon={v.icon}
        onReply={onReply} onSignIn={onSignIn} open={!!onReply} />
    </div>
  );
}

/**
 * A message of a sub-agent's, drawn as its source's rather than as the person's: the report it sent its parent ("Report
 * from {description} · time", what the person told it, then its whole last answer), or the task its parent gave it
 * ("From the assistant in {parent}").
 * @param {object} props
 * @param {import("./types.js").TurnSource} props.source
 * @param {number | null} [props.at] When it arrived, epoch ms.
 * @param {string} [props.parentTitle] On a sub-agent's own conversation, the title of the conversation that started it.
 * @param {boolean} [props.held] It waits in the conversation's inbox, not yet delivered.
 */
function ChatSubagentSource({ source, at, parentTitle, held = false }) {
  const report = source.kind === "subagent-report";
  const time = at != null ? clockOf(at) : null;
  const told = report && Array.isArray(source.told) ? source.told : [];
  return (
    <div className={"k-chat-source k-chat-source--subagent" + (held ? " k-chat-source--held" : "")}>
      <span className="k-chat-source__tile"><Icon name={report ? "git-fork" : "bot"} size={12} strokeWidth={2} /></span>
      <div className="k-chat-source__body">
        <span className="k-chat-source__from">
          {report ? reportHead(source) + (time ? " · " + time : "") : "From the assistant" + (parentTitle ? " in " + parentTitle : "")}
        </span>
        {told.length === 1 && <span className="k-chat-source__told">{"You told it: " + told[0]}</span>}
        {told.length > 1 && (
          <span className="k-chat-source__told">
            {"You told it:"}
            <ul className="k-chat-source__told-list">{told.map((t, i) => <li key={i}>{t}</li>)}</ul>
          </span>
        )}
        <div className="k-chat-source__text">{renderMarkdown(sourceText(source))}</div>
      </div>
    </div>
  );
}

export { ChatSubagentCard, ChatSubagentAsk, ChatSubagentSource };
