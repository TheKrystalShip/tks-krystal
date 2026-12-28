import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Chat, ChatAsk } from "@thekrystalship/krystal-chat";
import { ChatThread } from "../src/chat/ChatThread.jsx";
import { scaffoldHistory } from "../src/chat/conversation.js";
import { settleAsk } from "../src/chat/entries.js";
import { assistantSays } from "../src/lib/acpSays.js";
import { play } from "./play.js";

afterEach(() => { cleanup(); localStorage.clear(); });

const says = assistantSays("t7");
const asked = (extra) => says.asked({
  callId: "c1", requestId: "r1", tool: "stop_server", permission: "stop_server",
  patterns: ["valheim"], always: ["valheim"], title: "Stop Valheim", summary: "Players on it are disconnected.", ...extra,
});

describe("an ask in the conversation", () => {




  it("that ended with its turn is not settled by an answer that comes after", () => {
    const later = [...play([asked(), says.ended()]), { role: "user", content: "and?" }];
    expect(play([says.answered("c1", { requestId: "r1", reply: "once" })], later)).toBe(later);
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

  it("begins with its edits hidden where the product folds them, and shows the whole file in an area that scrolls", () => {
    const after = Array.from({ length: 60 }, (_, i) => "line " + (i + 1)).join("\n") + "\n";
    const { container } = render(<ChatThread messages={[{ ...msg, edits: [{ path: "game.yaml", before: "", after }] }]} onReply={vi.fn()} askView={() => ({ folded: true })} />);
    const details = screen.getByRole("button", { name: "Show details" });
    expect(details.getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelector(".k-chat-diff")).toBeNull();
    expect(screen.getByRole("button", { name: "Allow once" })).toBeTruthy();

    fireEvent.click(details);
    const file = screen.getByRole("group", { name: "Changes to game.yaml" });
    expect(file.tabIndex).toBe(0);
    expect(file.textContent).toContain("line 60");
    fireEvent.click(screen.getByRole("button", { name: "Hide details" }));
    expect(container.querySelector(".k-chat-diff")).toBeNull();
  });

  it("shows its edits at once where nobody folds them", () => {
    render(<ChatAsk msg={msg} open onReply={vi.fn()} />);
    expect(screen.getByRole("group", { name: "Changes to server.cfg" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Show details" })).toBeNull();
  });

  it("has no Always allow where the ask is put every time", () => {
    const [, msg] = play([asked({ always: [] })]);
    render(<ChatAsk msg={msg} open onReply={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Allow once" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reject" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Always allow" })).toBeNull();
  });

  it("shows the command of an ask that comes whatever was allowed, and says so also where the conversation allows the others", () => {
    const push = asked({ tool: "shell", permission: "shell", patterns: ["git push origin main"], always: [], rule: "push",
      title: "Push to origin", summary: "git push origin main" });
    const messages = play([push]);
    const draw = (rules) => <ChatThread messages={messages} onReply={vi.fn()} rules={rules} />;
    const { container, rerender } = render(draw([{ permission: "shell", title: "Run commands", allowed: false }, { permission: "*", title: "", allowed: false }]));
    expect(screen.getByText("Push to origin?")).toBeTruthy();
    expect(screen.getByText("Always asks")).toBeTruthy();
    expect(container.querySelector("pre").textContent).toBe("git push origin main");
    expect(screen.queryByRole("button", { name: "Always allow" })).toBeNull();

    rerender(draw([{ permission: "shell", title: "Run commands", allowed: true }, { permission: "*", title: "", allowed: false }]));
    expect(screen.getByText("Always asks, also here")).toBeTruthy();
    rerender(draw([{ permission: "shell", title: "Run commands", allowed: false }, { permission: "*", title: "", allowed: true }]));
    expect(screen.getByText("Always asks, also here")).toBeTruthy();

    render(<ChatAsk msg={{ ...messages.find((m) => m.role === "ask"), state: "once" }} />);
    expect(screen.getByText("Push to origin")).toBeTruthy();
  });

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
      turn: vi.fn((_body, { onTaken, onMessage }) => new Promise(() => {
        emit = onMessage;
        onTaken({ turnId: "t7" });
        onMessage(asked());
      })),
      reply,
    };
    const c = new Proxy(impl, {
      get: (target, prop) => (prop in target ? target[prop] : prop === "then" ? undefined : () => new Promise(() => {})),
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
    act(() => emit(says.answered("c1", { requestId: "r1", reply: "once" })));
    expect(impl.turn).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Allowed once")).toBeTruthy();
  });

  it("names the surface an answer from another surface came from", async () => {
    let emit;
    const impl = {
      health: () => Promise.resolve({ status: "ok", registered: true }),
      conversations: vi.fn(() => Promise.resolve([])),
      commands: vi.fn(() => Promise.resolve([])),
      turn: vi.fn((_body, { onTaken, onMessage }) => new Promise(() => {
        emit = onMessage;
        onTaken({ turnId: "t7" });
        onMessage(asked());
      })),
    };
    const c = new Proxy(impl, {
      get: (target, prop) => (prop in target ? target[prop] : prop === "then" ? undefined : () => new Promise(() => {})),
    });
    function Site() {
      const [handoff, setHandoff] = React.useState({ text: "stop valheim" });
      return <Chat docked user={{ userId: "p" }} assistantHost={{ id: "a", name: "Assistant" }} clientFor={() => c} authed
        handoff={handoff} onHandoff={() => setHandoff(null)} />;
    }
    render(<Site />);
    await screen.findByRole("button", { name: "Allow once" });
    act(() => emit(says.answered("c1", { requestId: "r1", reply: "always", source: "a notification" })));
    expect(await screen.findByText("Always allowed \u00b7 from a notification")).toBeTruthy();
  });
});

describe("where an answer came from", () => {
  const ask = { role: "ask", requestId: "r1", tool: "stop_server", title: "Stop Valheim" };
  const AT = Date.parse("2026-12-01T20:20:00");
  const clock = new Date(AT).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

  it("says the surface and the moment on a closed ask, whatever the answer", () => {
    const { rerender } = render(<ChatAsk msg={{ ...ask, state: "once", answeredFrom: "Cinema", repliedAt: AT }} />);
    expect(screen.getByText("Allowed once \u00b7 from Cinema \u00b7 " + clock)).toBeTruthy();
    rerender(<ChatAsk msg={{ ...ask, state: "always", answeredFrom: "a notification" }} />);
    expect(screen.getByText("Always allowed \u00b7 from a notification")).toBeTruthy();
    rerender(<ChatAsk msg={{ ...ask, state: "reject", message: "not now", answeredFrom: "Cinema", repliedAt: AT }} />);
    expect(screen.getByText("Rejected \u00b7 from Cinema \u00b7 " + clock + " \u00b7 not now")).toBeTruthy();
  });

  it("reads as before when the answer carries none", () => {
    render(<ChatAsk msg={{ ...ask, state: "once" }} />);
    expect(screen.getByText("Allowed once")).toBeTruthy();
  });

  it("names no surface on an ask that ended or was answered elsewhere", () => {
    const { rerender } = render(<ChatAsk msg={{ ...ask, state: "ended", answeredFrom: "Cinema" }} />);
    expect(screen.getByText("Ended before you answered")).toBeTruthy();
    rerender(<ChatAsk msg={{ ...ask, state: "elsewhere", answeredFrom: "Cinema" }} />);
    expect(screen.getByText("Answered on another device")).toBeTruthy();
  });

  it("is carried from the history's record of the answer", () => {
    const request = { requestId: "r1", callId: "k1", tool: "stop_server", permission: "stop_server", patterns: [], always: [], title: "Stop Valheim" };
    const out = scaffoldHistory([{ kind: "turn", turn: { prompt: "p", final: "Stopped.", outcome: "ok",
      tools: [{ tool: "stop_server", title: "Stopped valheim", summary: "done",
        permission: { reply: "once", source: "a notification", repliedAt: "2026-12-01T20:20:00", request } }] } }]);
    expect(out.find((m) => m.role === "ask")).toMatchObject({ state: "once", answeredFrom: "a notification", repliedAt: AT });
  });

  it("is carried by what settles an open ask, and fills an ask this surface settled first", () => {
    const open = [{ ...ask, state: "open" }, { role: "assistant", content: "" }];
    const answered = says.answered("c1", { requestId: "r1", reply: "once", source: "Cinema", repliedAt: "2026-12-01T20:20:00" });
    expect(play([answered], open)[0]).toMatchObject({ state: "once", answeredFrom: "Cinema", repliedAt: AT });

    const own = settleAsk(open, "r1", "once");
    expect(own[0].answeredFrom).toBeUndefined();
    expect(play([answered], own)[0]).toMatchObject({ state: "once", answeredFrom: "Cinema" });
    expect(play([answered], settleAsk(open, "r1", "elsewhere"))[0].answeredFrom).toBeUndefined();
  });
});
