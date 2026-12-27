import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { ChatThread } from "../src/chat/ChatThread.jsx";
import { scaffoldHistory } from "../src/chat/conversation.js";
import { assistantSays } from "../src/lib/acpSays.js";
import { play } from "./play.js";

const says = assistantSays("t1");

describe("what the harness tells about a turn's course", () => {
  it("places a message steered in while the reply was written after the part already written", () => {
    const msgs = play([
      says.wrote("Terraria has 3 players."), says.received("in1", "and factorio too", "m2"), says.wrote("\n\nSunday Factory has 6."), says.ended({ recordId: 7, outcome: "ok" }),
    ]);

    const { container } = render(<ChatThread messages={msgs} />);
    const said = [...container.querySelectorAll(".k-chat-turn__answer, .k-chat-turn--steer")].map((n) => n.textContent);
    expect(said).toEqual(["Terraria has 3 players.", "and factorio too", "Sunday Factory has 6."]);
  });

  it("reads a stored steer's place in the reply, a stop gate and a resume from the record", () => {
    const out = scaffoldHistory([{ kind: "turn", turn: {
      prompt: "p", final: "One.\n\nTwo.", outcome: "ok", tools: [{ tool: "server_status", summary: "up" }],
      steers: [{ text: "and two", at: "2026-12-01T10:00:00Z", after: 1, replyAt: 4 }],
      gates: [{ gate: "todo", open: ["Restart Ketchup"], after: 1, at: "2026-12-01T10:00:00Z" }],
      resumes: [{ after: 0, at: "2026-12-01T10:00:00Z" }],
    } }]);
    const bubble = out.find((m) => m.role === "assistant");
    expect(bubble.steers[0].replyAt).toBe(4);

    render(<ChatThread messages={out} />);
    fireEvent.click(screen.getByRole("button", { expanded: false }));
    const rows = screen.getAllByRole("listitem").map((r) => r.textContent);
    expect(rows[0]).toBe("Picked up where it left off after the assistant restarted");
    expect(rows[2]).toBe("Went on: 1 item on its list was still open · Restart Ketchup");
  });


  it("draws no verify gate from the record", () => {
    const stored = scaffoldHistory([{ kind: "turn", turn: {
      prompt: "p", final: "Done.", outcome: "ok", tools: [{ tool: "server_status", summary: "up" }],
      gates: [{ gate: "verify", open: [], after: 1, at: "2026-12-01T10:00:00Z" }],
    } }]);
    expect(stored.find((m) => m.role === "assistant").gates).toBeUndefined();
  });

  it("closes an answer that stopped itself with a line that offers to carry on", () => {
    const onContinue = vi.fn();
    const msgs = play([says.wrote("I stopped: the same call kept failing."), says.ended({ recordId: 3, outcome: "capHit" })]);
    render(<ChatThread messages={msgs} onCarryOn={onContinue} />);

    const line = screen.getByText("Stopped itself").parentElement;
    fireEvent.click(within(line).getByRole("button", { name: "Continue" }));
    expect(onContinue).toHaveBeenCalled();
  });

  it("closes a stopped answer as the person's act, and a cut-off one with its reason", () => {
    const stopped = play([says.stopped()]);
    expect(stopped[1]).toMatchObject({ ended: "stopped" });
    expect(stopped[1].error).toBeUndefined();

    const cut = play([says.broke("interrupted", "your phone did not answer")]);
    render(<ChatThread messages={[...stopped, ...cut.slice(1)]} />);
    expect(screen.getByText("You stopped it")).toBeTruthy();
    expect(screen.getByText("Cut off: your phone did not answer")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
