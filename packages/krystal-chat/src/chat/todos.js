// The assistant's todo list: its own tool `todowrite`, whose `result` is `{ todos: [{ content, status }] }`,
// the whole list as the call left it (wire contract, "The todo list"). The conversation's list is the
// newest such result; an empty one clears it. This module reads the wire shape and names the words the
// chat draws it in; it holds no state.

/** The assistant's tool that writes the list. */
const TODOWRITE = "todowrite";

/** @type {Record<string, "pending" | "active" | "done" | "skipped">} */
const STATUS = { pending: "pending", in_progress: "active", completed: "done", cancelled: "skipped" };

/** What a screen reader hears for each standing. */
const TODO_LABELS = { pending: "Pending", active: "In progress", done: "Completed", skipped: "Cancelled" };

/**
 * The list a `todowrite` result carries, or null when the result is no list. An item that is not
 * `{ content, status }` is left out, and a status the chat does not know reads as pending.
 * @param {any} result
 * @returns {import("./types.js").TodoItem[] | null}
 */
function todosOf(result) {
  if (!result || !Array.isArray(result.todos)) return null;
  return result.todos
    .filter((t) => t && typeof t.content === "string")
    .map((t) => ({ content: t.content, status: STATUS[t.status] ? t.status : "pending" }));
}

/**
 * The conversation's list: the newest one an answer was told of (`plan.updated`) or any `todowrite` call left, or null
 * when there is none or the newest was cleared.
 * @param {import("./types.js").Message[]} messages
 * @returns {import("./types.js").TodoItem[] | null}
 */
function currentTodos(messages) {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role !== "assistant") continue;
    const told = messages[i].todos;
    if (told) return told.length ? told : null;
    const tools = messages[i].tools;
    if (!tools) continue;
    for (let k = tools.length - 1; k >= 0; k--) {
      const todos = tools[k].todos;
      if (todos) return todos.length ? todos : null;
    }
  }
  return null;
}

/**
 * @param {import("./types.js").TodoItem[]} todos
 * @returns {string} "2 of 4 done"
 */
function todoOutcome(todos) {
  return todos.filter((t) => t.status === "completed").length + " of " + todos.length + " done";
}

/**
 * Every item is completed or cancelled.
 * @param {import("./types.js").TodoItem[]} todos
 */
function todosFinished(todos) {
  return todos.length > 0 && todos.every((t) => t.status === "completed" || t.status === "cancelled");
}

/**
 * The items as the design system's task list takes them.
 * @param {import("./types.js").TodoItem[]} todos
 */
function todoItems(todos) {
  return todos.map((t) => ({ label: t.content, status: STATUS[t.status] }));
}

/**
 * One segment per item, in the tone of its standing.
 * @param {import("./types.js").TodoItem[]} todos
 */
function todoSegments(todos) {
  /** @type {Record<string, "success" | "accent" | "neutral" | "empty">} */
  const TONE = { completed: "success", in_progress: "accent", cancelled: "neutral", pending: "empty" };
  return todos.map((t) => ({ tone: TONE[t.status] }));
}

export { TODOWRITE, TODO_LABELS, currentTodos, todoItems, todoOutcome, todoSegments, todosFinished, todosOf };
