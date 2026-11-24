import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Chat, ChatAsk } from "@thekrystalship/krystal-chat";
import { reduceTurnFrame, scaffoldHistory } from "../src/chat/conversation.js";

afterEach(() => { cleanup(); localStorage.clear(); });

const asked = (extra, frame) => ({
  type: "permission.asked",
  ...frame,
  request: {
    callId: "c1", requestId: "r1", tool: "stop_server", permission: "stop_server",
    patterns: ["valheim"], always: ["valheim"], title: "Stop Valheim", summary: "Players on it are disconnected.", ...extra,
  },
});
const run = (messages, frames) => frames.reduce((m, f) => reduceTurnFrame(m, f), messages);
const live = () => [{ role: "user", content: "stop it" }, { role: "assistant", content: "" }];

describe("an ask in the conversation", () => {
  it("stands beside the turn while it streams and ahead of the answer once it is done", () => {
    const waiting = run(live(), [asked()]);
    expect(waiting.map((m) => m.role)).toEqual(["user", "ask", "assistant"]);
    expect(waiting[1]).toMatchObject({ requestId: "r1", title: "Stop Valheim", state: "open", summary: "Players on it are disconnected." });

    const done = run(waiting, [{ type: "permission.replied", requestId: "r1", reply: "once" }, { type: "turn.final", text: "Stopped." }]);
    expect(done.map((m) => m.role)).toEqual(["user", "assistant", "ask"]);
    expect(done[2].state).toBe("once");
  });

  it("is drawn once when the turn's stream and the person's event stream both tell of it", () => {
    const out = run(live(), [asked(), asked({}, { conversationId: "conv", turnId: "t9" })]);
    expect(out.filter((m) => m.role === "ask")).toHaveLength(1);
  });

  it("names the turn it waits in when the person's event stream tells of it", () => {
    const out = run(live(), [asked({}, { conversationId: "conv", turnId: "t9" })]);
    expect(out.find((m) => m.role === "ask")).toMatchObject({ requestId: "r1", waitsIn: "t9" });
  });

  it("keeps what the person wrote with a rejection, and an unanswered ask ends with its turn", () => {
    const rejected = run(live(), [asked(), { type: "permission.replied", requestId: "r1", reply: "reject", message: "not now" }]);
    expect(rejected[1]).toMatchObject({ state: "reject", message: "not now" });

    const ended = run(live(), [asked({ requestId: "r2" }), { type: "turn.final", text: "" }]);
    expect(ended.find((m) => m.role === "ask").state).toBe("ended");
  });

  it("settles from an answer that arrives after the person has said something else", () => {
    const later = [...run(live(), [asked(), { type: "turn.final", text: "" }]), { role: "user", content: "and?" }];
    // The turn ended with the ask open, so it reads as ended; an answer for an ask that is not open changes nothing.
    expect(reduceTurnFrame(later, { type: "permission.replied", requestId: "r1", reply: "once" })).toBe(later);
  });

  it("is rebuilt from a stored call, answered as it was", () => {
    const out = scaffoldHistory([{
      kind: "turn", createdAt: "2026-10-14T10:00:02Z", startedAt: "2026-10-14T10:00:00Z", recordId: 41,
      turn: {
        prompt: "stop it", final: "Stopped.", outcome: "ok",
        tools: [{ tool: "stop_server", summary: "Stopped.", permission: {
          request: { requestId: "r1", callId: "c1", tool: "stop_server", permission: "stop_server", patterns: ["valheim"], always: ["valheim"], title: "Stop Valheim" },
          reply: "always",
        } }],
      },
    }]);
    expect(out.find((m) => m.role === "ask")).toMatchObject({ requestId: "r1", title: "Stop Valheim", state: "always" });
  });
});

describe("ChatAsk", () => {
  const msg = { role: "ask", id: "c1", requestId: "r1", tool: "edit_file", title: "Edit server.cfg", state: "open",
    edits: [{ path: "server.cfg", before: "a\n", after: "b\n" }] };

  it("answers once or always with one press, and shows the diff it asks about", async () => {
    const onReply = vi.fn(() => Promise.resolve());
    render(<ChatAsk msg={msg} open onReply={onReply} />);
    expect(screen.getByRole("group", { name: "Changes to server.cfg" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Always allow" }));
    await waitFor(() => expect(onReply).toHaveBeenCalledWith(msg, "always", undefined));
  });

  it("rejects with what the assistant should do instead, or with nothing", async () => {
    const onReply = vi.fn(() => Promise.resolve());
    render(<ChatAsk msg={msg} open onReply={onReply} />);
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    fireEvent.change(screen.getByRole("textbox", { name: "What the assistant should do instead" }), { target: { value: " keep the old port " } });
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    await waitFor(() => expect(onReply).toHaveBeenCalledWith(msg, "reject", "keep the old port"));
  });

  it("stays answerable when a reply fails", async () => {
    const onReply = vi.fn(() => Promise.reject(new Error("down")));
    render(<ChatAsk msg={msg} open onReply={onReply} />);
    fireEvent.click(screen.getByRole("button", { name: "Allow once" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Allow once" }).hasAttribute("disabled")).toBe(false));
  });

  it("takes the product's words for the action, and its body above the diff", () => {
    render(<ChatAsk msg={msg} open onReply={vi.fn()} title="Change the config" sub={null} body={<p>Players go up to 20.</p>} />);
    expect(screen.getByText("Change the config")).toBeTruthy();
    expect(screen.getByText("Players go up to 20.")).toBeTruthy();
    expect(screen.queryByText("Edit server.cfg")).toBeNull();
  });

  it("is one line once answered", () => {
    render(<ChatAsk msg={{ ...msg, state: "reject", message: "not now" }} open onReply={vi.fn()} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("Rejected · not now")).toBeTruthy();
  });
});

describe("Chat answers an ask", () => {
  it("sends the answer for the turn the ask waits in, and the card follows the reply", async () => {
    let emit;
    const reply = vi.fn(() => Promise.resolve(null));
    const impl = {
      health: () => Promise.resolve({ status: "ok", registered: true }),
      conversations: vi.fn(() => Promise.resolve([])),
      commands: vi.fn(() => Promise.resolve([])),
      turn: vi.fn((_body, { onEvent }) => new Promise(() => {
        emit = onEvent;
        onEvent({ type: "turn.admitted", turnId: "t7", conversationId: "x" });
        onEvent(asked());
      })),
      reply,
    };
    const c = new Proxy(impl, {
      get: (target, prop) => (prop in target ? target[prop] : prop === "declines" || prop === "then" ? undefined : () => new Promise(() => {})),
    });
    // The site takes the words back once the chat has them, as a site's hand-off does.
    function Site() {
      const [handoff, setHandoff] = React.useState({ text: "stop valheim" });
      return <Chat docked user={{ userId: "p" }} assistantHost={{ id: "a", name: "Assistant" }} clientFor={() => c} authed
        handoff={handoff} onHandoff={() => setHandoff(null)} />;
    }
    render(<Site />);

    fireEvent.click(await screen.findByRole("button", { name: "Allow once" }));
    await waitFor(() => expect(reply).toHaveBeenCalledWith("t7", "r1", { reply: "once", message: null }));
    await screen.findByText("Allowed once");
    act(() => emit({ type: "permission.replied", requestId: "r1", reply: "once" }));
    expect(impl.turn).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Allowed once")).toBeTruthy();
  });
});
