import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Chat, ChatPlan, ChatSignIn, ChatThread } from "@thekrystalship/krystal-chat";
import { conversationsKey, scaffoldHistory } from "../src/chat/conversation.js";

afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); });

const SETTINGS = [
  { id: "mode", name: "Mode", category: "mode", type: "select", value: "ask", options: [{ value: "ask", name: "Ask before edits" }, { value: "plan", name: "Plan only" }] },
  { id: "think", name: "Thinking", category: "thought_level", type: "boolean", value: true },
  { id: "model", name: "Model", category: "model", type: "select", value: "large", options: [{ value: "large", name: "Large" }, { value: "huge", name: "Huge" }] },
];
const refusal = (userMessage) => Object.assign(new Error(userMessage), { userMessage });

function client(extra = {}) {
  let emit = null;
  const impl = {
    health: () => Promise.resolve({ status: "ok", registered: true }),
    conversations: vi.fn(() => Promise.resolve([])), commands: vi.fn(() => Promise.resolve([])),
    turns: vi.fn(() => Promise.resolve([])), inbox: vi.fn(() => Promise.resolve([])),
    events: ({ onEvent }) => { emit = onEvent; onEvent({ type: "hello" }); return new Promise(() => {}); },
    streamId: () => null, ...extra,
  };
  const c = new Proxy(impl, {
    get: (target, prop) => (prop in target ? target[prop]
      : ["then", "settings", "setSetting", "conversationShell", "answerForm", "signIn", "renameConversation", "compact"].includes(String(prop)) ? undefined : () => new Promise(() => {})),
  });
  return { c, emit: (frame) => act(() => { emit(frame); }) };
}
const draw = (c, messages = [{ role: "user", content: "fix it", ts: 1 }, { role: "assistant", content: "Fixed.", ts: 2 }], props = {}) => {
  localStorage.setItem(conversationsKey("p", "a"), JSON.stringify([{ id: "c1", title: "Fix the dates", hostId: "a", loaded: true, messages }]));
  return render(<Chat docked user={{ userId: "p" }} assistantHost={{ id: "a", name: "Assistant" }} clientFor={() => c} authed {...props} />);
};

describe("the settings an agent names", () => {
  const withSettings = () => {
    let settings = SETTINGS;
    return client({
      settings: vi.fn(() => Promise.resolve(settings)),
      setSetting: vi.fn((_id, settingId, value) => {
        if (value === "huge") return Promise.reject(refusal("Huge is not part of your plan"));
        settings = settings.map((s) => (s.id === settingId ? { ...s, value } : s));
        return Promise.resolve(settings);
      }),
    });
  };

  it("has the mode on the composer, and says among the turns that it changed", async () => {
    const { c } = withSettings();
    draw(c);
    fireEvent.click(await screen.findByRole("button", { name: "Mode: Ask before edits" }));
    fireEvent.click(await screen.findByRole("menuitemradio", { name: "Plan only" }));
    expect(await screen.findByRole("button", { name: "Mode: Plan only" })).toBeTruthy();
    expect(c.setSetting).toHaveBeenCalledWith("c1", "mode", "plan");
    expect(screen.getByText("Mode · Plan only")).toBeTruthy();
  });

  it("says a change made during an answer between the message and the answer", async () => {
    const { c } = withSettings();
    c.turn = vi.fn(() => new Promise(() => {}));
    draw(c);
    await screen.findByRole("button", { name: "Mode: Ask before edits" });
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "and the tests" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await screen.findByRole("button", { name: "Stop the answer" });
    fireEvent.click(screen.getByRole("button", { name: "Mode: Ask before edits" }));
    fireEvent.click(await screen.findByRole("menuitemradio", { name: "Plan only" }));
    const line = await screen.findByText("Mode · Plan only");
    expect(screen.getByText("and the tests").compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("has the others in Chat options, and says why one was not changed", async () => {
    const { c } = withSettings();
    draw(c);
    await screen.findByRole("button", { name: "Mode: Ask before edits" });
    fireEvent.click(screen.getByRole("button", { name: /Chat options/ }));
    fireEvent.click(await screen.findByRole("button", { name: /^Model/ }));
    fireEvent.click(await screen.findByRole("menuitemradio", { name: "Huge" }));
    expect(await screen.findByText(/Huge is not part of your plan/)).toBeTruthy();
    expect(screen.getByRole("menuitemradio", { name: "Large" }).getAttribute("aria-checked")).toBe("true");
  });

  it("follows a change the agent made itself", async () => {
    const { c, emit } = withSettings();
    draw(c);
    await screen.findByRole("button", { name: "Mode: Ask before edits" });
    emit({ type: "conversation.settings", conversationId: "c1", settings: SETTINGS.map((s) => (s.id === "mode" ? { ...s, value: "plan" } : s)) });
    expect(screen.getByRole("button", { name: "Mode: Plan only" })).toBeTruthy();
  });

  const thinking = (value) => SETTINGS.map((s) => (s.category === "thought_level" ? { ...s, value } : s));
  it("has thinking among them and nowhere else, and says once that it was turned off on another surface", async () => {
    const { c, emit } = withSettings();
    draw(c);
    await screen.findByRole("button", { name: "Mode: Ask before edits" });
    fireEvent.click(screen.getByRole("button", { name: "Chat options: Thinking on" }));
    await screen.findByRole("switch", { name: "Thinking" });
    emit({ type: "conversation.settings", conversationId: "c1", settings: thinking(false) });
    expect(screen.getAllByRole("switch", { name: "Thinking" }).map((s) => s.getAttribute("aria-checked"))).toEqual(["false"]);
    expect(screen.getAllByText("Thinking turned off")).toHaveLength(1);
    fireEvent.click(screen.getByRole("switch", { name: "Thinking" }));
    expect(await screen.findAllByText("Thinking turned on")).toHaveLength(1);
    emit({ type: "conversation.settings", conversationId: "c1", settings: thinking(true) });
    expect(screen.getAllByText("Thinking turned on")).toHaveLength(1);
  });

  it("shows none of it where the client names none", async () => {
    draw(client().c);
    await screen.findByText("Fixed.");
    expect(screen.queryByRole("button", { name: /^Mode/ })).toBeNull();
  });
});

describe("a form in the open conversation", () => {
  it("is answered to the agent that asked, and its card says what was answered", async () => {
    const answerForm = vi.fn(() => Promise.resolve());
    const { c } = client({ answerForm });
    draw(c, [{ role: "user", content: "deploy", ts: 1 }, { role: "form", id: "f1", requestId: "f1", title: "Which name?", state: "open", fields: [{ name: "name", kind: "text", label: "Name" }] }]);
    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "staging" } });
    fireEvent.click(screen.getByRole("button", { name: "Answer" }));
    await waitFor(() => expect(answerForm).toHaveBeenCalledWith("c1", "f1", { action: "accept", content: { name: "staging" } }));
    expect(await screen.findByText("staging")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Answer" })).toBeNull();
  });
});

describe("what an agent says beside its answers", () => {
  it("is an entry of the transcript, put in as it is told", async () => {
    const { c, emit } = client();
    draw(c);
    await screen.findByText("Fixed.");
    emit({ type: "agent.word", conversationId: "c1", severity: "warning", title: "90% of the limit is used", description: "It starts again on Monday" });
    expect(screen.getByText("90% of the limit is used")).toBeTruthy();
    expect(screen.getByText("It starts again on Monday")).toBeTruthy();
  });

  it("holds a plan as a page, opened on demand", () => {
    render(<ChatPlan plan={{ planId: "p1", text: "# Move the parser\nTake it out" }} />);
    expect(screen.getByText("Move the parser")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(screen.getByRole("button", { name: "Close" }).getAttribute("aria-expanded")).toBe("true");
  });

  it("puts a picture where its answer had got to", () => {
    render(<ChatThread messages={[{ role: "assistant", content: "Before. After.", ts: 2, shown: [{ id: "a1", kind: "image", name: "after.png", replyAt: 7 }] }]} />);
    expect(screen.getByText("after.png")).toBeTruthy();
  });

  it("comes back with the history, forms and words among the turns", () => {
    const history = scaffoldHistory([
      { kind: "turn", createdAt: "2026-12-13T20:00:00Z", turn: { prompt: "deploy", messages: [
        { method: "session/update", params: { update: { sessionUpdate: "plan_update", plan: { type: "markdown", planId: "p1", content: "# Plan" } } } },
        { id: "f1", method: "elicitation/create", params: { mode: "form", message: "Which name?", requestedSchema: { properties: {} } } }, { id: "f1", result: { action: "decline" } },
        { method: "session/update", params: { update: { sessionUpdate: "state_update", state: "idle", stopReason: "end_turn" } } },
      ] } },
      { kind: "notice", createdAt: "2026-12-13T20:01:00Z", word: { severity: "info", title: "A new version is ready" } },
    ]);
    const messages = Array.isArray(history) ? history : history.messages;
    expect(messages.map((m) => m.role)).toEqual(["user", "assistant", "form", "word"]);
    expect(messages[1].plan.text).toBe("# Plan");
    expect(messages[2].state).toBe("decline");
  });
});

describe("naming a conversation", () => {
  const listed = () => client({
    conversations: vi.fn(() => Promise.resolve([{ id: "c1", title: "Fix the dates", lastActivityAt: "2026-12-13T20:00:00Z" }])),
    conversation: vi.fn(() => new Promise(() => {})), renameConversation: vi.fn(() => Promise.resolve({ title: "Date parser" })),
  });
  const page = (c) => draw(c, undefined, { docked: false });
  const begin = async () => {
    fireEvent.click((await screen.findAllByRole("button", { name: "Rename Fix the dates" }))[0]);
    return screen.findByLabelText("Name of Fix the dates");
  };

  it("keeps the name the agent kept, which may be shorter than the one written", async () => {
    const { c } = listed();
    page(c);
    const field = await begin();
    fireEvent.change(field, { target: { value: "Date parser, all of it" } });
    fireEvent.keyDown(field, { key: "Enter" });
    await waitFor(() => expect(c.renameConversation).toHaveBeenCalledWith("c1", "Date parser, all of it"));
    expect((await screen.findAllByText("Date parser")).length).toBeGreaterThan(0);
  });

  it("leaves it as it was on Escape, and does not save a blank one", async () => {
    const { c } = listed();
    page(c);
    const field = await begin();
    fireEvent.change(field, { target: { value: "  " } });
    expect(screen.getByRole("button", { name: "Save" }).disabled).toBe(true);
    fireEvent.keyDown(field, { key: "Escape" });
    expect(screen.queryByLabelText("Name of Fix the dates")).toBeNull();
    expect(c.renameConversation).not.toHaveBeenCalled();
  });
});

describe("signing in to an agent", () => {
  const two = { name: "Claude Code", methods: [{ id: "a", name: "Claude account" }, { id: "b", name: "In a terminal", command: "claude /login" }] };

  it("starts the way chosen, waits for it, and says why it did not work", async () => {
    let fail;
    const onStart = vi.fn(() => new Promise((_, reject) => { fail = reject; }));
    render(<ChatSignIn ask={two} onStart={onStart} onCancel={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Claude account" }));
    expect(onStart).toHaveBeenCalledWith("a");
    expect(within(screen.getByRole("status")).getByText("Waiting for Claude account")).toBeTruthy();
    await act(async () => { fail(refusal("the code had run out")); });
    expect(screen.getByRole("alert").textContent).toBe("Not signed in: the code had run out");
  });

  it("shows the command of a way that is a terminal's, and starts it on Continue", () => {
    const onStart = vi.fn(() => new Promise(() => {}));
    render(<ChatSignIn ask={two} onStart={onStart} />);
    fireEvent.click(screen.getByRole("button", { name: "In a terminal" }));
    expect(onStart).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue("claude /login")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(onStart).toHaveBeenCalledWith("b");
  });

  it("takes the place of the chat while the agent asks for it", async () => {
    const ask = two;
    const { c } = client({ signIn: { asked: () => ask, subscribe: () => () => {}, start: () => new Promise(() => {}), cancel: () => {} } });
    draw(c);
    expect(await screen.findByRole("group", { name: "Sign in to Claude Code" })).toBeTruthy();
  });
});

describe("a page a way of signing in asks for", () => {
  it("is opened by the person, who then waits on", () => {
    const opened = vi.spyOn(window, "open").mockReturnValue(null);
    const open = vi.fn();
    const ask = { name: "Claude Code", methods: [{ id: "a", name: "Claude account" }] };
    const { rerender } = render(<ChatSignIn ask={ask} onStart={() => new Promise(() => {})} />);
    fireEvent.click(screen.getByRole("button", { name: "Claude account" }));
    rerender(<ChatSignIn ask={{ ...ask, page: { url: "https://claude.ai/login", open } }} onStart={() => new Promise(() => {})} />);
    fireEvent.click(screen.getByRole("button", { name: "Open claude.ai" }));
    expect(opened).toHaveBeenCalledWith("https://claude.ai/login", "_blank", "noopener,noreferrer");
    expect(open).toHaveBeenCalled();
  });
});
