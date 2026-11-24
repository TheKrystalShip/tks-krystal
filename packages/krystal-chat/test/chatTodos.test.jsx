import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { ChatActivity } from "../src/chat/ChatActivity.jsx";
import { ChatTodos } from "../src/chat/ChatTodos.jsx";
import { reduceTurnFrame, scaffoldHistory, scaffoldLiveTurn } from "../src/chat/conversation.js";
import { currentTodos, todoOutcome, todosOf } from "../src/chat/todos.js";

const A = "Investigate why romestead hit an unhandled exception at startup";
const B = "Check if Ketchup's abnormal exit is a crash";
const C = "Tell whether valheim needs an update";
const D = "Restart Ketchup to clear its stuck process";
const list = (...pairs) => pairs.map(([content, status]) => ({ content, status }));
const working = list([A, "completed"], [B, "in_progress"], [C, "pending"], [D, "cancelled"]);
const settled = list([A, "completed"], [B, "completed"], [C, "completed"], [D, "cancelled"]);

const write = (id, todos, outcome) => [
  { type: "tool.started", callId: id, tool: "todowrite", title: "Update the todo list" },
  { type: "tool.success", callId: id, tool: "todowrite", text: "Todos updated", outcome, card: { todos } },
];
const run = (frames, from = [{ role: "user", content: "check my servers" }, { role: "assistant", content: "" }]) =>
  frames.reduce((m, f) => reduceTurnFrame(m, f), from);

describe("the todo list, read from the wire", () => {
  it("is the newest todowrite result of the conversation", () => {
    const messages = run([
      ...write(1, list([A, "in_progress"], [B, "pending"]), "0 of 2 done"),
      ...write(2, working, "1 of 4 done"),
    ]);
    expect(currentTodos(messages)).toEqual(working);
  });

  it("is gone once the newest call cleared it, and absent when there never was one", () => {
    const base = run([...write(1, working, "1 of 4 done"), ...write(2, [], "cleared")]);
    expect(currentTodos(base)).toBeNull();
    expect(currentTodos(run([]))).toBeNull();
  });

  it("skips a call that failed and reads a status it does not know as pending", () => {
    const failed = [
      { type: "tool.started", callId: 3, tool: "todowrite" },
      { type: "tool.failed", callId: 3, tool: "todowrite", text: "bad" },
    ];
    const messages = run([...write(1, working, "1 of 4 done"), ...failed]);
    expect(currentTodos(messages)).toEqual(working);
    expect(todosOf({ todos: [{ content: "x", status: "later" }, { nope: 1 }] })).toEqual([{ content: "x", status: "pending" }]);
    expect(todosOf({ summary: "no list" })).toBeNull();
  });

  it("is read from a loaded history the same way, from the stored card or the result", () => {
    const entry = (tools) => ({ kind: "turn", createdAt: "2026-10-14T10:00:02Z", turn: { prompt: "p", final: "f", outcome: "ok", tools } });
    const out = scaffoldHistory([
      entry([{ tool: "todowrite", title: "Update the todo list", outcome: "1 of 4 done", card: { todos: working } }]),
      entry([{ tool: "todowrite", title: "Update the todo list", outcome: "3 of 4 done", result: { todos: settled } }]),
    ]);
    expect(currentTodos(out)).toEqual(settled);
    expect(out[1].tools[0].todos).toEqual(working);
    expect(out[1].cards).toBeUndefined();
  });

  it("is read from a turn joined in progress", () => {
    const out = scaffoldLiveTurn([], { prompt: "p", state: "running", tools: [
      { id: "1", name: "todowrite", title: "Update the todo list", state: "done", outcome: "1 of 4 done", card: { todos: working } },
    ] });
    expect(currentTodos(out)).toEqual(working);
  });

  it("is never offered to the product as a card", () => {
    let offered = 0;
    const profile = { adaptCard: () => { offered++; return { kind: "x" }; } };
    const out = write(1, working, "1 of 4 done").reduce((m, f) => reduceTurnFrame(m, f, profile), [{ role: "assistant", content: "" }]);
    expect(offered).toBe(0);
    expect(out[0].pendingCards).toBeUndefined();
  });

  it("counts done items out of all of them", () => {
    expect(todoOutcome(working)).toBe("1 of 4 done");
    expect(todoOutcome(settled)).toBe("3 of 4 done");
  });
});

describe("ChatTodos", () => {
  it("closed, says how far the list has got and what is being done now", () => {
    render(<ChatTodos todos={working} />);
    const head = screen.getByRole("button", { expanded: false });
    expect(head.textContent).toBe("1 of 4 done" + B);
    expect(screen.queryByRole("list")).toBeNull();
    const bar = screen.getByRole("progressbar", { hidden: true });
    expect([...bar.children].map((s) => s.className.match(/--(\w+)$/)[1])).toEqual(["success", "accent", "empty", "neutral"]);
  });

  it("opens to every item, each with its standing in words", () => {
    render(<ChatTodos todos={working} />);
    fireEvent.click(screen.getByRole("button", { expanded: false }));
    const rows = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(rows.map((r) => r.textContent)).toEqual([
      "Completed: " + A, "In progress: " + B, "Pending: " + C, "Cancelled: " + D,
    ]);
    fireEvent.click(screen.getByRole("button", { expanded: true }));
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("keeps the person's choice of open or closed through an update", () => {
    const { rerender } = render(<ChatTodos todos={working} />);
    fireEvent.click(screen.getByRole("button", { expanded: false }));
    rerender(<ChatTodos todos={settled} />);
    expect(screen.getByRole("list")).toBeTruthy();
  });

  it("finished, says so and names what was cancelled instead of an item", () => {
    const { container } = render(<ChatTodos todos={settled} />);
    expect(screen.getByRole("button").textContent).toBe("3 of 4 done" + "Finished · 1 cancelled");
    expect(container.firstChild.classList.contains("k-is-finished")).toBe(true);
  });

  it("names the next pending item when none is in progress", () => {
    render(<ChatTodos todos={list([A, "completed"], [B, "pending"])} />);
    expect(screen.getByRole("button").textContent).toBe("1 of 2 done" + B);
  });
});

describe("a todowrite call in the Activity line", () => {
  const call = (id, todos, outcome) => ({
    id, tool: "todowrite", label: "Update the todo list", values: [], state: "done", summary: "Todos updated: long model text",
    outcome, todos,
  });
  const msg = {
    role: "assistant", content: "Done.", startedAt: 1_000, endedAt: 42_000,
    tools: [
      call("1", list([A, "in_progress"], [B, "pending"]), "0 of 2 done"),
      { id: "2", tool: "server_status", label: "Status of Ketchup", values: [], cls: "read", state: "done", summary: "" },
      call("3", list([A, "completed"], [B, "in_progress"]), "1 of 2 done"),
      call("4", [], "cleared"),
    ],
  };

  it("counts the calls as list updates on the folded line", () => {
    render(<ChatActivity msg={msg} />);
    expect(screen.getByRole("button", { expanded: false }).textContent).toBe("Used 1 read · 3 list updates· 41s");
  });

  it("is one line with its outcome, and opens to that call's list only", () => {
    render(<ChatActivity msg={msg} />);
    fireEvent.click(screen.getByRole("button", { expanded: false }));
    const rows = screen.getAllByRole("listitem").filter((r) => r.className.includes("k-chat-activity__row"));
    expect(rows[0].textContent).toBe("Update the todo list · 0 of 2 done");
    expect(rows[2].textContent).toBe("Update the todo list · 1 of 2 done");
    expect(rows[0].querySelector("pre")).toBeNull();
    fireEvent.click(within(rows[2]).getByRole("button", { name: "Show the list" }));
    const shown = within(rows[2]).getAllByRole("listitem").map((r) => r.textContent);
    expect(shown).toEqual(["Completed: " + A, "In progress: " + B]);
    expect(within(rows[0]).queryByRole("button", { name: /list/ })).not.toBeNull();
  });

  it("has nothing to open for a call that cleared the list", () => {
    render(<ChatActivity msg={msg} />);
    fireEvent.click(screen.getByRole("button", { expanded: false }));
    const cleared = screen.getAllByRole("listitem").filter((r) => r.className.includes("k-chat-activity__row"))[3];
    expect(cleared.textContent).toBe("Update the todo list · cleared");
    expect(within(cleared).queryByRole("button")).toBeNull();
  });
});
