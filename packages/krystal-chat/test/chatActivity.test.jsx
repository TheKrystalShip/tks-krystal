import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { ChatActivity } from "../src/chat/ChatActivity.jsx";
import { reduceTurnFrame, scaffoldHistory } from "../src/chat/conversation.js";

const done = (extra) => ({ state: "done", values: [], summary: "", ...extra });

const finished = {
  role: "assistant",
  content: "DeepCave shares its world with MethLab.",
  startedAt: 1_000,
  endedAt: 42_000,
  tools: [
    done({ id: "1", tool: "use_skill", label: "Skill troubleshoot", skill: { name: "troubleshoot", file: null }, cls: "read" }),
    done({ id: "2", tool: "server_status", label: "Status of DeepCave", values: ["DeepCave"], cls: "read",
      outcome: "stopped since 14:02", summary: "DeepCave is stopped.\nPorts: 27015/udp.", durationMs: 300 }),
    done({ id: "3", tool: "read_file", label: "Read saves/worlds on DeepCave", values: ["saves/worlds", "DeepCave"], cls: "read",
      state: "failed", summary: "There is no folder 'saves/worlds' on DeepCave." }),
    done({ id: "4", tool: "server_console", label: "Console of DeepCave, run 0", values: ["DeepCave", "0"], cls: "read",
      outcome: "20 lines", summary: Array.from({ length: 20 }, (_, i) => "line " + (i + 1)).join("\n"), durationMs: 600 }),
    done({ id: "5", tool: "web_search", label: "Web search \"core keeper datapath\"", values: ["core keeper datapath"], cls: "search",
      outcome: "5 results", durationMs: 2100 }),
  ],
};

describe("ChatActivity", () => {
  it("folds a finished turn into the skill it followed, its calls by kind and what failed", () => {
    render(<ChatActivity msg={finished} />);
    const toggle = screen.getByRole("button", { expanded: false });
    expect(toggle.textContent).toBe("Troubleshoot · 3 reads · 1 search· 1 failed· 41s");
  });

  it("opens to one row per call, titled, with its outcome, its time, and a failure's reason", () => {
    render(<ChatActivity msg={finished} />);
    fireEvent.click(screen.getByRole("button", { expanded: false }));
    const rows = screen.getAllByRole("listitem");
    expect(rows).toHaveLength(5);
    expect(rows[0].textContent).toBe("Skill Troubleshoot");
    expect(within(rows[1]).getByText("DeepCave").tagName).toBe("B");
    expect(rows[1].textContent).toContain("· stopped since 14:02");
    expect(rows[1].textContent).toContain("0.3s");
    expect(rows[2].className).toContain("k-is-failed");
    expect(rows[2].textContent).toContain("There is no folder 'saves/worlds' on DeepCave.");
    expect(rows[4].textContent).toContain("2.1s");
  });

  it("keeps the text the model read folded, and opens it on its tail", () => {
    render(<ChatActivity msg={finished} />);
    fireEvent.click(screen.getByRole("button", { expanded: false }));
    const console_ = screen.getAllByRole("listitem")[3];
    expect(console_.querySelector("pre")).toBeNull();

    fireEvent.click(within(console_).getByRole("button", { name: "Show what it read" }));
    const shown = console_.querySelector("pre").textContent;
    expect(shown.startsWith("line 9\n")).toBe(true);
    expect(shown.endsWith("line 20")).toBe(true);

    fireEvent.click(within(console_).getByRole("button", { name: "Show all 20 lines" }));
    expect(console_.querySelector("pre").textContent.startsWith("line 1\n")).toBe(true);
  });

  it("counts a call that changes or edits something as a change", () => {
    const msg = { role: "assistant", content: "", startedAt: 1000, endedAt: 32000, tools: [
      { id: "1", tool: "server_status", label: "Status of DeepCave", values: [], cls: "read", state: "done", summary: "" },
      { id: "2", tool: "change_setting", label: "Set executable_arguments", values: [], cls: "reversible", state: "done", summary: "" },
    ] };
    render(<ChatActivity msg={msg} />);
    expect(screen.getByRole("button", { expanded: false }).textContent).toBe("Used 1 read · 1 change· 31s");
  });

  it("names the call in hand by its title while it runs", () => {
    const running = {
      role: "assistant", content: "",
      tools: [{ id: "1", tool: "web_search", label: "Web search \"datapath\"", values: ["datapath"], state: "pending", startedAt: Date.now() }],
    };
    render(<ChatActivity msg={running} />);
    expect(screen.getByRole("status").textContent).toBe("Web search \"datapath\"");
  });

  const HOLDS = "It holds a value the assistant cannot see: use $STRIPE_KEY in its place.";
  const command = "echo 'STRIPE_KEY=[secret STRIPE_KEY]' > .env";
  const refusal = { tool: "shell", title: command, summary: HOLDS, outcome: "it holds a hidden value", isError: true, refused: true };

  it.each([
    ["as it comes", () => reduceTurnFrame(
      reduceTurnFrame([{ role: "user", content: "p" }, { role: "assistant", content: "" }],
        { type: "tool.started", callId: "k1", tool: "shell", title: command, arguments: { command } }),
      { type: "tool.failed", callId: "k1", text: HOLDS, ...refusal })],
    ["from the history", () => scaffoldHistory([{ kind: "turn", turn: { prompt: "p", final: "", outcome: "ok", tools: [refusal] } }])],
  ])("says a refused command was not run, and why, %s", (_, messages) => {
    render(<ChatActivity msg={{ ...messages().find((m) => m.role === "assistant"), startedAt: 1_000, endedAt: 2_000 }} />);
    fireEvent.click(screen.getByRole("button", { expanded: false }));
    const row = screen.getByRole("listitem");
    expect(row.textContent).toContain("Not run: " + command + " · it holds a hidden value");
    expect(row.className).toContain("k-is-failed");
  });

  it("sets the mark of a hidden value apart from the text around it", () => {
    const text = "DATABASE=shop\nSTRIPE_KEY=[secret STRIPE_KEY]\nPORT=5432\nLIST=[secret]";
    render(<ChatActivity msg={{ role: "assistant", content: "It uses 5432.", startedAt: 1_000, endedAt: 2_000,
      tools: [done({ id: "1", tool: "shell", label: "cat .env", outcome: "4 lines", summary: text })] }} />);
    fireEvent.click(screen.getByRole("button", { expanded: false }));
    fireEvent.click(screen.getByRole("button", { name: "Show what it read" }));
    const block = screen.getByRole("listitem").querySelector("pre");
    expect(block.textContent).toBe(text);
    expect([...block.children].map((c) => c.textContent)).toEqual(["[secret STRIPE_KEY]"]);
  });
});
