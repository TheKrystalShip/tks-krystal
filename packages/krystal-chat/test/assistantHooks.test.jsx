import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AssistantHooks } from "../src/assistant/AssistantHooks.jsx";
import { ChatActivity } from "../src/chat/ChatActivity.jsx";
import { ChatMessage } from "../src/chat/ChatMessage.jsx";
import { reduceTurnFrame, scaffoldHistory } from "../src/chat/conversation.js";

afterEach(() => cleanup());

const CHECK = { name: "unmade-change", title: "A change that wasn't made", description: "Catches a claim.", source: "assistant", point: "before-end", on: true };
const KETCHUP = {
  name: "own-1", title: "Ketchup stays", description: "", source: "operator", point: "before-call", on: true, does: "script",
  tools: ["remove_server"], script: "exit 0\n", timeoutSeconds: 10,
};
const BLOCK = { name: "own-2", title: "No installs", description: "", source: "operator", point: "before-call", on: true, does: "refuse", tools: ["install_server"], text: "Use the catalog." };
const LIST = {
  hooks: [CHECK, KETCHUP, BLOCK], scripts: true,
  tools: [{ name: "install_server", sample: "{}" }, {
    name: "remove_server", sample: "{\n  \"server\": \"example\"\n}", description: "Removes a server.",
    parameters: { type: "object", required: ["server"], properties: { server: { type: "string", description: "The server." }, mode: { enum: ["keep", "drop"] } } },
  }],
};

function clientOf(extra = {}, list = LIST) {
  return {
    hooks: vi.fn(() => Promise.resolve(list)),
    switchHook: vi.fn((name, on) => Promise.resolve({ ...list, hooks: list.hooks.map((h) => (h.name === name ? { ...h, on } : h)) })),
    writeHook: vi.fn(() => Promise.resolve(list)),
    removeHook: vi.fn(() => Promise.resolve({ ...list, hooks: list.hooks.filter((h) => h.name !== "own-1") })),
    tryHook: vi.fn(() => Promise.resolve({ outcome: "passed" })),
    ...extra,
  };
}

function Page({ client, start = { page: "list" }, drafts }) {
  const [view, setView] = React.useState(start);
  const own = React.useRef({});
  return (
    <>
      <button type="button" onClick={() => setView({ page: "list" })}>Back</button>
      <AssistantHooks client={client} view={view} onView={setView} drafts={drafts || own} />
    </>
  );
}

describe("the hooks page", () => {
  it("lists the assistant's checks and what was added, and undoes a switch", async () => {
    const client = clientOf();
    render(<Page client={client} />);
    expect(await screen.findByText("Script · before Remove server")).toBeTruthy();
    expect(screen.getByText("Blocks Install server")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Edit A change that wasn't made" })).toBeNull();

    fireEvent.click(screen.getByRole("switch", { name: "A change that wasn't made" }));
    await waitFor(() => expect(client.switchHook).toHaveBeenCalledWith("unmade-change", false));
    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
    await waitFor(() => expect(client.switchHook).toHaveBeenLastCalledWith("unmade-change", true));
  });

  it("writes a script for a tool, and says what it still needs until then", async () => {
    const client = clientOf();
    render(<Page client={client} />);
    fireEvent.click(await screen.findByRole("button", { name: "Write a hook" }));
    expect(screen.getByRole("button", { name: "Save" }).disabled).toBe(true);
    expect(screen.getByText("Needs a tool, a script and a name")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Tool" }));
    fireEvent.click(await screen.findByRole("checkbox", { name: "Remove server" }));
    fireEvent.change(screen.getByLabelText(/^Script/), { target: { value: "exit 2" } });
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Nothing goes" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(client.writeHook).toHaveBeenCalledWith(
      { title: "Nothing goes", does: "script", point: "before-call", tools: ["remove_server"], script: "exit 2", timeoutSeconds: 10 }, undefined));
    expect(await screen.findByText("Checks before it answers")).toBeTruthy();
  });

  it("tries a script on the tool's own arguments and shows what the assistant would read, until the script changes", async () => {
    const client = clientOf({ tryHook: vi.fn(() => Promise.resolve({ outcome: "spoke", reads: "Nothing was done." })) });
    render(<Page client={client} start={{ page: "form", name: "own-1" }} />);
    fireEvent.click(await screen.findByRole("button", { name: "Try it" }));
    await waitFor(() => expect(client.tryHook).toHaveBeenCalledWith(expect.objectContaining({ tool: "remove_server", arguments: LIST.tools[1].sample })));
    expect(await screen.findByText("Nothing was done.")).toBeTruthy();
    expect(client.writeHook).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/^Script/), { target: { value: "exit 1" } });
    await waitFor(() => expect(screen.queryByText("Nothing was done.")).toBeNull());
  });

  it("shows what the script reads for a call, each argument and the schema", async () => {
    render(<Page client={clientOf()} start={{ page: "form", name: "own-1" }} />);
    const reads = JSON.parse((await screen.findByLabelText("What the script reads for Remove server")).textContent);
    expect(reads).toMatchObject({ hook_event_name: "PreToolUse", tool_name: "remove_server", tool_input: { server: "example" } });
    expect(screen.getByText("The server.")).toBeTruthy();
    expect(screen.getByText('"keep" | "drop"').parentElement.textContent).toContain("may be absent");

    fireEvent.click(screen.getByRole("radio", { name: "After a tool" }));
    expect(screen.getByLabelText("What the script reads for Remove server").textContent).toContain("tool_response");
    fireEvent.click(screen.getByRole("radio", { name: "Before it answers" }));
    expect(screen.getByLabelText("What the script reads").textContent).toContain("last_assistant_message");
    fireEvent.click(screen.getByRole("radio", { name: "Block" }));
    expect(screen.queryByLabelText(/What the script reads/)).toBeNull();
  });

  it("says that a script broke when it was tried", async () => {
    const client = clientOf({ tryHook: vi.fn(() => Promise.resolve({ outcome: "broke", reason: "its script ended with exit code 1." })) });
    render(<Page client={client} start={{ page: "form", name: "own-1" }} />);
    fireEvent.click(await screen.findByRole("button", { name: "Try it" }));
    expect(await screen.findByText(/ended with exit code 1\. In a conversation this stops the work/)).toBeTruthy();
    expect(screen.getByText("It broke when tried")).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/^Script/), { target: { value: "exit 0 # mended" } });
    expect(screen.getByText("Not tried since it changed")).toBeTruthy();
  });

  it("asks for no tool before the answer, and offers no script where the host runs none", async () => {
    const client = clientOf();
    const { unmount } = render(<Page client={client} start={{ page: "form", name: null }} />);
    fireEvent.click(await screen.findByRole("radio", { name: "Before it answers" }));
    expect(screen.queryByRole("button", { name: "Tool" })).toBeNull();
    unmount();

    render(<Page client={clientOf({}, { ...LIST, scripts: false })} start={{ page: "form", name: null }} />);
    expect(await screen.findByRole("radio", { name: "Block" })).toBeTruthy();
    expect(screen.queryByRole("radio", { name: "Script" })).toBeNull();
  });

  it("keeps what was written when the form is left, and drops it on Cancel", async () => {
    render(<Page client={clientOf()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Edit Ketchup stays" }));
    fireEvent.change(screen.getByLabelText(/^Script/), { target: { value: "exit 3" } });
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByText("Changes not saved")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Edit Ketchup stays" }));
    expect(screen.getByLabelText(/^Script/).value).toBe("exit 3");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByText("Changes not saved")).toBeNull();
  });

  it("asks before removing one", async () => {
    const client = clientOf();
    render(<Page client={client} start={{ page: "form", name: "own-1" }} />);
    fireEvent.click(await screen.findByRole("button", { name: "Remove" }));
    const dialog = await screen.findByRole("dialog", { name: "Remove Ketchup stays?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(client.removeHook).toHaveBeenCalledWith("own-1"));
    await waitFor(() => expect(screen.queryByText("Ketchup stays")).toBeNull());
  });

  it("shows a tool that is gone and saves nothing until it is taken out", async () => {
    const client = clientOf({}, { ...LIST, tools: [LIST.tools[0]] });
    render(<Page client={client} start={{ page: "form", name: "own-1" }} />);
    expect(await screen.findByText("Remove server · gone")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Save" }).disabled).toBe(true);
  });

  it("shows how a hook broke, on its row and in its form", async () => {
    const broken = { ...KETCHUP, broken: { hook: "own-1", title: "Ketchup stays", point: "before-call", reason: "jq is missing.", at: "2026-12-23T20:42:00Z" } };
    render(<Page client={clientOf({}, { ...LIST, hooks: [broken] })} />);
    expect(await screen.findByText(/^Broke at .*jq is missing\.$/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Edit Ketchup stays" }));
    expect(screen.getByText("jq is missing.")).toBeTruthy();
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

    const kept = scaffoldHistory([{ turn: { prompt: "Remove Ketchup", final: "It stays.", outcome: "ok", tools: [{ tool: "remove_server", summary: "Nothing was done.", isError: true, hook: { ...answered, answer: "held" } }], hooks: [answered] } }]);
    open(kept.at(-1));
    expect(screen.getByText(/reminder: Ketchup stays/)).toBeTruthy();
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

  it("tells an operator which hook broke and why, and anyone else that a check did", () => {
    const hook = { hook: "own-1", title: "Ketchup stays", point: "before-call", tool: "remove_server" };
    const msg = reduceTurnFrame(live, { type: "turn.error", code: "interrupted", message: "The hook broke", hook }).at(-1);
    const hooks = { onOpen: vi.fn(), reasonOf: () => "jq is missing." };
    const onContinue = vi.fn();
    const { rerender } = render(<ChatMessage msg={{ ...msg, live: false }} onContinue={onContinue} hooks={hooks} />);
    expect(screen.getByText("Remove server was not run")).toBeTruthy();
    expect(screen.getByText("“Ketchup stays” broke: jq is missing.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open the hook" }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(hooks.onOpen).toHaveBeenCalledWith("own-1");
    expect(onContinue).toHaveBeenCalled();

    rerender(<ChatMessage msg={{ ...msg, live: false }} onContinue={onContinue} />);
    expect(screen.queryByText(/jq is missing/)).toBeNull();
    expect(screen.getByText(/A check of the assistant broke/)).toBeTruthy();
  });
});
