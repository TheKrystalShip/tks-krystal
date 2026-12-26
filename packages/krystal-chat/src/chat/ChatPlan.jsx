// ChatPlan — a plan an agent wrote as a page, under the answer that wrote it: its first lines, and the whole of it on Open.
// Written again, the page changes in place. A plan that is a list is the to-do list instead.

import React from "react";

import { Button } from "@thekrystalship/krystal";

import { ChatCard } from "./ChatCard.jsx";
import { renderMarkdown } from "./markdown.jsx";

// A page's title and the rest of it: its first line, which is most often a heading.
function partsOf(text) {
  const [first, ...rest] = text.trim().split("\n");
  const heading = /^#{1,6}\s+(.*)$/.exec(first);
  return heading ? { title: heading[1].replace(/[*_`]/g, ""), body: rest.join("\n").trim() } : { title: null, body: text.trim() };
}

/**
 * @param {object} props
 * @param {import("./types.js").PlanPage} props.plan
 */
function ChatPlan({ plan }) {
  const [open, setOpen] = React.useState(false);
  const { title, body } = partsOf(plan.text);
  return (
    <ChatCard className={"k-chat-plan" + (open ? " k-is-open" : "")} icon="list" tone="accent" title="Plan" sub={title} subMono={false}
      action={body && <Button variant="ghost" size="xs" aria-expanded={open} onClick={() => setOpen((o) => !o)}>{open ? "Close" : "Open"}</Button>}>
      {body && <div className="k-chat-plan__body">{renderMarkdown(body)}</div>}
    </ChatCard>
  );
}

export { ChatPlan };
