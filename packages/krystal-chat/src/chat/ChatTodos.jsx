// ChatTodos — the assistant's todo list, docked above the composer: one card that says how far the list has
// got and what is being done now, and opens to every item. The list is the conversation's newest
// `todowrite` result (todos.js), so the card follows the assistant while it works and stays after the turn,
// until the assistant clears the list, which removes it.
//
// Closed is the default and the person's choice stands between updates: the head is the count ("1 of 3
// done") with the item in progress under it, and a bar of one segment per item. Open, the card lists every
// item, each in its own standing. A finished list (every item completed or cancelled) turns the mark green
// and says so instead of naming an item.

import React from "react";

import { Button, Icon, SegmentBar, Spinner, TaskList } from "@thekrystalship/krystal";
import { TODO_LABELS, todoItems, todoOutcome, todoSegments, todosFinished } from "./todos.js";

/**
 * @param {object} props
 * @param {import("./types.js").TodoItem[]} props.todos The whole list, as the assistant's newest `todowrite` call left it; never empty.
 * @param {boolean} [props.defaultOpen] Whether the card first shows every item; closed by default.
 */
function ChatTodos({ todos, defaultOpen = false }) {
  const [open, setOpen] = React.useState(defaultOpen);
  const listId = React.useId();
  const finished = todosFinished(todos);
  const cancelled = todos.filter((t) => t.status === "cancelled").length;
  const current = todos.find((t) => t.status === "in_progress");
  const next = current || todos.find((t) => t.status === "pending");
  return (
    <section className={"k-chat-todos" + (finished ? " k-is-finished" : "") + (open ? " k-is-open" : "")}
      aria-label="The assistant's todo list">
      <Button variant="bare" className="k-chat-todos__head" aria-expanded={open} aria-controls={open ? listId : undefined}
        onClick={() => setOpen((o) => !o)}>
        <span className="k-chat-todos__tile">
          <Icon name={finished ? "check" : "list-checks"} size={14} strokeWidth={2.2} />
        </span>
        <span className="k-chat-todos__words">
          <span className="k-chat-todos__title">{todoOutcome(todos)}</span>
          {finished ? (
            <span className="k-chat-todos__sub">{"Finished" + (cancelled ? " · " + cancelled + " cancelled" : "")}</span>
          ) : (
            <span className="k-chat-todos__sub k-chat-todos__sub--now">
              {current && <Spinner size={10} />}
              <span className="k-chat-todos__now">{next ? next.content : ""}</span>
            </span>
          )}
        </span>
        <Icon name="chevron-right" size={14} className="k-chat-todos__chevron" />
      </Button>
      <SegmentBar className="k-chat-todos__bar" aria-hidden="true" segments={todoSegments(todos)} />
      {open && (
        <div className="k-chat-todos__list" id={listId}>
          <TaskList items={todoItems(todos)} labels={TODO_LABELS} />
        </div>
      )}
    </section>
  );
}

export { ChatTodos };
