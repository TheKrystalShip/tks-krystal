import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ChatCommandCard } from "../src/chat/ChatShell.jsx";
import { ChatChangesDock } from "../src/chat/ChatChanges.jsx";
import { ChatThread } from "../src/chat/ChatThread.jsx";
import { commandEnd, commandLine, commandOf, mergeCommands, spanWords } from "../src/chat/shell.js";

afterEach(() => { cleanup(); vi.useRealTimers(); });

const AT = "2026-12-13T20:00:00Z";
const RUNNING = { id: "s1", callId: "t1", command: "npm test", startedAt: AT };
const SERVER = { id: "s2", callId: "t2", command: "npm run dev", background: true, startedAt: AT };
const ENDED = { ...SERVER, endedAt: "2026-12-13T20:31:00Z", end: "exited", exitCode: 1 };

const handle = (commands, extra = {}) => ({
  commands, output: vi.fn(() => Promise.resolve({ text: "42 tests pass\n", next: 14, running: false })), onStop: vi.fn(() => Promise.resolve()), ...extra,
});

describe("a command in words", () => {
  it("says how long it has run and how it ended", () => {
    expect([42_000, 240_000, 7_500_000].map(spanWords)).toEqual(["42 s", "4 min", "2 h 5 min"]);
    expect(commandEnd(RUNNING)).toBeNull();
    expect(commandEnd(ENDED)).toBe("Ended · exit 1");
    expect(commandEnd({ ...ENDED, end: "stopped-by-person" })).toBe("Stopped by you");
    expect(commandLine({ ...RUNNING, command: "cd app\nnpm test" })).toBe("cd app …");
  });

  it("belongs to the call that ran it, by the id its frames or the history carry", () => {
    expect(commandOf([RUNNING], { id: "t1" })).toBe(RUNNING);
    expect(commandOf([RUNNING], { id: 7, callId: "t1" })).toBe(RUNNING);
    expect(commandOf([RUNNING], { id: "t9" })).toBeUndefined();
  });

  it("keeps one that ended in view when the listing lets go of it", () => {
    const over = { ...RUNNING, endedAt: AT, end: "exited", exitCode: 0 };
    expect(mergeCommands([over, RUNNING], [SERVER])).toEqual([over, SERVER]);
  });
});

describe("a command's card", () => {
  it("shows what it prints when asked, and stops it alone", async () => {
    const shell = handle([SERVER]);
    render(<ChatCommandCard command={SERVER} shell={shell} />);
    expect(shell.output).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Output" }));
    expect((await screen.findByLabelText("Output", { selector: "pre" })).textContent).toContain("42 tests pass");
    fireEvent.click(screen.getByRole("button", { name: "Stop npm run dev" }));
    await waitFor(() => expect(shell.onStop).toHaveBeenCalledWith(SERVER));
  });

  it("reads on from where it stopped reading, for as long as the command runs", async () => {
    vi.useFakeTimers();
    const output = vi.fn()
      .mockResolvedValueOnce({ text: "one\n", next: 4, running: true })
      .mockResolvedValueOnce({ text: "two\n", next: 8, running: false });
    render(<ChatCommandCard command={SERVER} shell={handle([SERVER], { output })} />);
    fireEvent.click(screen.getByRole("button", { name: "Output" }));
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(output.mock.calls.map((c) => c[1])).toEqual([0, 4]);
    expect(screen.getByLabelText("Output", { selector: "pre" }).textContent).toBe("one\ntwo\n");
  });

  it("offers nothing once it ended", () => {
    render(<ChatCommandCard command={ENDED} shell={handle([ENDED])} />);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(screen.getByText(/^Ended · exit 1/)).toBeTruthy();
  });
});

describe("a command among the turns", () => {
  const row = (more) => ({ id: "t1", tool: "shell", label: "npm test", values: [], state: "done", summary: "", ...more });
  const thread = (tool, shell, live) => render(<ChatThread shell={shell} messages={[
    { role: "user", content: "run it", ts: 1 }, { role: "assistant", content: live ? "" : "Done.", ts: 2, live, tools: [tool] },
  ]} />);

  it("can be stopped from its line while the assistant waits for it", async () => {
    const shell = handle([RUNNING]);
    thread(row({ state: "pending", summary: undefined, startedAt: Date.now() }), shell, true);
    if (!screen.queryByRole("button", { name: "Stop npm test" })) fireEvent.click(screen.getByRole("button", { name: /npm test/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Stop npm test" }));
    await waitFor(() => expect(shell.onStop).toHaveBeenCalledWith(RUNNING));
  });

  it("the person stopped is not a failure", () => {
    thread(row({ state: "failed" }), handle([{ ...RUNNING, endedAt: AT, end: "stopped-by-person" }]));
    expect(screen.queryByText(/failed/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /1 tool/ }));
    expect(screen.getByText(/stopped by you/)).toBeTruthy();
  });

  it("that goes on after the answer has its card under it", () => {
    thread(row({ id: "t2", label: "npm run dev" }), handle([SERVER]));
    expect(screen.getByRole("button", { name: "Stop npm run dev" })).toBeTruthy();
  });
});

describe("the drawer", () => {
  const dock = (props) => render(<ChatChangesDock changes={[]} onKeep={() => {}} onUndo={() => {}} open onOpenChange={() => {}} {...props} />);

  it("lists what still runs, by its kind", () => {
    const sub = { id: "k1", parentId: "c1", description: "Look elsewhere", state: "working", step: 4 };
    dock({ running: { commands: [SERVER], shell: handle([SERVER]), subagents: [sub], handle: { current: (s) => s, onOpen: () => {}, onStop: () => Promise.resolve() } } });
    expect(screen.getByText("Commands")).toBeTruthy();
    expect(screen.getByText("Sub-agents")).toBeTruthy();
    expect(screen.getByText("Look elsewhere")).toBeTruthy();
  });

  it("says a question waits, and leads to it", () => {
    const onShow = vi.fn();
    const form = { role: "form", requestId: "f1", title: "Set up the staging deploy", state: "open", fields: [] };
    dock({ forms: { waiting: [form], onShow } });
    expect(screen.getAllByText("1 question").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Show" }));
    expect(onShow).toHaveBeenCalledWith(form);
  });
});
