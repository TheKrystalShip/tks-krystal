import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AssistantHooks, hooksBack, hooksHead } from "../src/assistant/AssistantHooks.jsx";
import { ChatActivity } from "../src/chat/ChatActivity.jsx";
import { ChatMessage } from "../src/chat/ChatMessage.jsx";
import { reduceTurnFrame, scaffoldHistory } from "../src/chat/conversation.js";

afterEach(() => cleanup());

const CHECK = { name: "unmade-change", title: "A change that wasn't made", description: "Catches a claim.", source: "assistant", point: "before-end", on: true };
const HAND = { name: "own-1", title: "Updates by hand", description: "", source: "operator", point: "before-call", on: true, tool: "server_action", script: "exit 0\n" };
const SCHEMA = { type: "object", properties: { action: { type: "string", enum: ["stop", "update"] } }, required: ["action"] };
const LIST = {
  hooks: [CHECK, HAND], scripts: true, tools: [{ name: "remove_server", parameters: { type: "object" } }, { name: "server_action", parameters: SCHEMA }],
  starts: [{ point: "before-call", script: "# a call\n" }, { point: "after-call", script: "# a result\n" }, { point: "before-end", script: "# an answer\n" }],
};

function clientOf(extra = {}, list = LIST) {
  return {
    hooks: vi.fn(() => Promise.resolve(list)),
    switchHook: vi.fn((name, on) => Promise.resolve({ ...list, hooks: list.hooks.map((h) => (h.name === name ? { ...h, on } : h)) })),
    writeHook: vi.fn(() => Promise.resolve(list)),
    removeHook: vi.fn(() => Promise.resolve({ ...list, hooks: [CHECK] })),
    tryHook: vi.fn(() => Promise.resolve({ outcome: "passed" })),
    ...extra,
  };
}

const EDITOR = { page: "editor", name: "own-1", title: HAND.title, point: HAND.point, tool: HAND.tool };

// The page under the header the chat draws, which names it and leads back.
function Page({ client, start = { page: "list" } }) {
  const [view, setView] = React.useState(start);
  const drafts = React.useRef({});
  const head = hooksHead(view);
  return (
    <>
      <button type="button" onClick={() => setView(hooksBack(view))}>Back</button>
      <h1>{head.title}</h1><p>{head.sub}</p>
      <button type="button" onClick={() => setView({ page: "when" })}>Add</button>
      <AssistantHooks client={client} view={view} onView={setView} drafts={drafts} />
    </>
  );
}
const heading = (name) => screen.findByRole("heading", { name, level: 1 });
const write = (words) => fireEvent.change(screen.getByRole("textbox", { name: "Script" }), { target: { value: words } });

describe("the hooks page", () => {
  it("lists what was added over the assistant's own checks, and switches either", async () => {
    const client = clientOf();
    render(<Page client={client} />);
    expect(await screen.findByText("Before Server action")).toBeTruthy();
    fireEvent.click(screen.getByRole("switch", { name: "A change that wasn't made" }));
    await waitFor(() => expect(client.switchHook).toHaveBeenCalledWith("unmade-change", false));
    expect(screen.queryByRole("button", { name: "A change that wasn't made" })).toBeNull();
  });

  it("adds one a question at a time: when, which tool, the script", async () => {
    const client = clientOf();
    render(<Page client={client} />);
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    fireEvent.click(await screen.findByRole("button", { name: "After a tool" }));
    await heading("After which tool?");
    fireEvent.click(screen.getByRole("button", { name: "Server action" }));
    await heading("New hook");
    expect(screen.getByText("After Server action")).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Script" }).value).toBe("# a result\n");
    expect(screen.getByRole("button", { name: "Save" }).disabled).toBe(true);

    write("exit 2");
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Say who was on" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(client.writeHook).toHaveBeenCalledWith({ title: "Say who was on", point: "after-call", tool: "server_action", script: "exit 2" }, undefined));
    await heading("Hooks");
  });

  it("asks for no tool before the answer, and shows no schema", async () => {
    render(<Page client={clientOf()} start={{ page: "when" }} />);
    fireEvent.click(await screen.findByRole("button", { name: "Before it answers" }));
    await heading("New hook");
    expect(screen.queryByRole("tab", { name: "Schema" })).toBeNull();
  });

  it("prints the tool's schema as the assistant gave it", async () => {
    render(<Page client={clientOf()} start={EDITOR} />);
    fireEvent.click(await screen.findByRole("tab", { name: "Schema" }));
    expect(screen.getByLabelText("Schema of server_action").textContent).toBe(JSON.stringify(SCHEMA, null, 2));
  });

  it("tests the script as it stands, saving nothing", async () => {
    const client = clientOf({ tryHook: vi.fn(() => Promise.resolve({ outcome: "spoke", said: "Done by hand." })) });
    render(<Page client={client} start={EDITOR} />);
    await screen.findByRole("textbox", { name: "Script" });
    write("exit 2");
    fireEvent.click(screen.getByRole("button", { name: "Test" }));
    const dialog = await screen.findByRole("dialog", { name: "Test on a call" });
    fireEvent.change(within(dialog).getByLabelText("Arguments"), { target: { value: "{\"action\":\"update\"}" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Run" }));
    expect(await within(dialog).findByText("Stopped: Done by hand.")).toBeTruthy();
    expect(client.tryHook).toHaveBeenCalledWith({
      hook: { title: "Updates by hand", point: "before-call", tool: "server_action", script: "exit 2" }, arguments: "{\"action\":\"update\"}",
    });
    expect(client.writeHook).not.toHaveBeenCalled();
  });

  it("keeps what was written when the editor is left", async () => {
    render(<Page client={clientOf()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Updates by hand" }));
    write("exit 3");
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(await screen.findByText("Before Server action · not saved")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Updates by hand" }));
    expect(screen.getByRole("textbox", { name: "Script" }).value).toBe("exit 3");
  });

  it("asks before removing one", async () => {
    const client = clientOf();
    render(<Page client={client} start={EDITOR} />);
    fireEvent.click(await screen.findByRole("button", { name: "Remove" }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Remove Updates by hand?" })).getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(client.removeHook).toHaveBeenCalledWith("own-1"));
    await heading("Hooks");
    expect(screen.queryByText("Updates by hand")).toBeNull();
  });

  it("says why one broke on its own page", async () => {
    const broken = { ...HAND, broken: { hook: "own-1", title: HAND.title, point: "before-call", reason: "its script ended with exit code 1.", at: "2026-12-23T20:42:00Z" } };
    render(<Page client={clientOf({}, { ...LIST, hooks: [broken] })} />);
    expect(await screen.findByText(/^Broke at/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Updates by hand" }));
    expect(screen.getByText("Its script ended with exit code 1.")).toBeTruthy();
  });

  it("says that the tool is gone", async () => {
    render(<Page client={clientOf({}, { ...LIST, tools: [] })} start={EDITOR} />);
    fireEvent.click(await screen.findByRole("tab", { name: "Schema" }));
    expect(screen.getByText("The assistant has no Server action any longer.")).toBeTruthy();
  });
});

describe("hooks in a conversation", () => {
  const live = [{ role: "user", content: "Remove Ketchup" }, { role: "assistant", content: "", live: true }];
  const answered = { hook: "own-1", title: "Ketchup stays", point: "before-call", answer: "refused", callId: "t1" };
  const open = (msg) => { render(<ChatActivity msg={msg} />); fireEvent.click(screen.getByRole("button")); };

  it("names the hook that stopped a call, live and from the history", () => {
    let msgs = reduceTurnFrame(live, { type: "tool.started", callId: "t1", tool: "remove_server" });
    msgs = reduceTurnFrame(msgs, { type: "tool.failed", callId: "t1", tool: "remove_server", text: "Nothing was done.", hook: answered });
    open({ ...msgs.at(-1), live: false });
    expect(screen.getByText(/stopped by Ketchup stays/)).toBeTruthy();
    cleanup();

    const kept = scaffoldHistory([{ turn: { prompt: "Remove Ketchup", final: "It stays.", outcome: "ok", tools: [{ tool: "remove_server", summary: "Nothing was done.", isError: true, hook: answered }], hooks: [answered] } }]);
    open(kept.at(-1));
    expect(screen.getByText(/stopped by Ketchup stays/)).toBeTruthy();
  });

  it("says that an answer was written again and which check asked, live and from the history", () => {
    const taken = { hook: "unmade-change", title: "A change that wasn't made", point: "before-end", answer: "taken-back", after: 0 };
    const msgs = reduceTurnFrame(live, { type: "text.reset", hook: taken });
    const msg = { ...msgs.at(-1), content: "I have not.", live: false };
    render(<ChatActivity msg={msg} />);
    expect(screen.getByRole("button", { name: /written again: A change that wasn't made/ })).toBeTruthy();
    cleanup();
    open(msg);
    expect(screen.getByText("Answer written again")).toBeTruthy();
    cleanup();

    open(scaffoldHistory([{ turn: { prompt: "x", final: "y", outcome: "ok", tools: [], hooks: [taken] } }]).at(-1));
    expect(screen.getByText("Answer written again")).toBeTruthy();
  });

  it("tells an operator which hook broke and leads to it, and anyone else that a check did", () => {
    const hook = { hook: "own-1", title: "Ketchup stays", point: "before-call", tool: "remove_server" };
    const msg = reduceTurnFrame(live, { type: "turn.error", code: "interrupted", message: "The hook broke", hook }).at(-1);
    const hooks = { onOpen: vi.fn() };
    const onContinue = vi.fn();
    const { rerender } = render(<ChatMessage msg={{ ...msg, live: false }} onContinue={onContinue} hooks={hooks} />);
    expect(screen.getByText("Remove server was not run")).toBeTruthy();
    expect(screen.getByText("“Ketchup stays” broke.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Fix" }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(hooks.onOpen).toHaveBeenCalledWith("own-1");
    expect(onContinue).toHaveBeenCalled();

    rerender(<ChatMessage msg={{ ...msg, live: false }} onContinue={onContinue} />);
    expect(screen.queryByRole("button", { name: "Fix" })).toBeNull();
    expect(screen.getByText(/A check of the assistant broke/)).toBeTruthy();
  });
});
