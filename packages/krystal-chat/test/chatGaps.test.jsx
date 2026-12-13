import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Chat, ChatAsk, AssistantEvents, AssistantProfile, AssistantSchedules } from "@thekrystalship/krystal-chat";
import { createAssistantClient } from "@thekrystalship/krystal-chat/lib/assistantClient";
import { ChatThread } from "../src/chat/ChatThread.jsx";
import { ChatEventSubscriptionCard } from "../src/chat/ChatEventSubscriptions.jsx";
import { ChatScheduleCard } from "../src/chat/ChatSchedules.jsx";
import { conversationsKey, markHeld, reduceTurnFrame, scaffoldHistory, settleAsk } from "../src/chat/conversation.js";
import { scheduleNotes, schedulePaused, scheduleLine } from "../src/chat/schedules.js";

afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals(); });

const refusal = (status, envCode, userMessage) => Object.assign(new Error("x"), { code: status, status, envCode, userMessage });

function client(extra = {}) {
  let emit = null;
  const impl = {
    health: () => Promise.resolve({ status: "ok", registered: true }),
    conversations: vi.fn(() => Promise.resolve([])),
    commands: vi.fn(() => Promise.resolve([])),
    turns: vi.fn(() => Promise.resolve([])),
    inbox: vi.fn(() => Promise.resolve([])),
    events: ({ onEvent }) => { emit = onEvent; onEvent({ type: "hello" }); return new Promise(() => {}); },
    ...extra,
  };
  const proxy = new Proxy(impl, {
    get: (target, prop) => (prop in target ? target[prop] : prop === "declines" || prop === "then" ? undefined : () => new Promise(() => {})),
  });
  return { c: proxy, emit: (frame) => act(() => { emit(frame); }) };
}

const HOST = { id: "a", name: "Assistant" };
const draw = (c, messages, props = {}) => {
  localStorage.setItem(conversationsKey("p", "a"), JSON.stringify([{ id: "c1", title: "Servers", hostId: "a", loaded: true, messages }]));
  return render(<Chat docked user={{ userId: "p" }} assistantHost={HOST} clientFor={() => c} authed {...props} />);
};

// The chat sends the words a site hands it, as a hand-off does.
function Site({ c, text, ...props }) {
  const [handoff, setHandoff] = React.useState({ text });
  return <Chat docked user={{ userId: "p" }} assistantHost={HOST} clientFor={() => c} authed
    handoff={handoff} onHandoff={() => setHandoff(null)} {...props} />;
}

describe("a failed send", () => {
  it("shows the assistant's own sentence before any wording of the status", async () => {
    const { c } = client({ turn: vi.fn(() => Promise.reject(refusal(503, "assistant-unavailable", "The model is being loaded; try again in a minute."))) });
    render(<Site c={c} text="hi" />);
    expect(await screen.findByText("The model is being loaded; try again in a minute.")).toBeTruthy();
    expect(screen.queryByText(/currently unavailable/)).toBeNull();
  });

  it("words the status itself only when the response held no sentence", async () => {
    const { c } = client({ turn: vi.fn(() => Promise.reject(refusal(502, null, ""))) });
    render(<Site c={c} text="hi" />);
    expect(await screen.findByText(/Couldn.t reach Assistant/)).toBeTruthy();
  });

  it("gives a refusal of the person's access words of its own when the response held none", async () => {
    const { c } = client({ turn: vi.fn(() => Promise.reject(refusal(403, "not-entitled", ""))) });
    render(<Site c={c} text="hi" />);
    expect(await screen.findByText(/Your account doesn.t include Assistant/)).toBeTruthy();
  });

  it("offers Sign in again when the grant has ended", async () => {
    const onSignIn = vi.fn();
    const { c } = client({ turn: vi.fn(() => Promise.reject(refusal(409, "grant-ended", "Sign in again to let the assistant act for you."))) });
    render(<Site c={c} text="hi" onSignIn={onSignIn} />);
    await screen.findByText("Sign in again to let the assistant act for you.");
    fireEvent.click(screen.getByRole("button", { name: "Sign in again" }));
    expect(onSignIn).toHaveBeenCalled();
  });
});

describe("an answer to an ask that fails", () => {
  const msg = { role: "ask", requestId: "r1", tool: "stop_server", title: "Stop Valheim", state: "open" };

  it("says why on the card and leaves it answerable", async () => {
    const onReply = vi.fn(() => Promise.reject(refusal(409, "queue-full", "Too many answers are waiting.")));
    render(<ChatAsk msg={msg} open onReply={onReply} />);
    fireEvent.click(screen.getByRole("button", { name: "Allow once" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Too many answers are waiting.");
    expect(screen.getByRole("button", { name: "Allow once" }).hasAttribute("disabled")).toBe(false);
  });

  it("offers Sign in again on a refusal that says the grant ended", async () => {
    const onSignIn = vi.fn();
    render(<ChatAsk msg={msg} open onSignIn={onSignIn} onReply={() => Promise.reject(refusal(409, "grant-ended", "Sign in again."))} />);
    fireEvent.click(screen.getByRole("button", { name: "Allow once" }));
    fireEvent.click(await screen.findByRole("button", { name: "Sign in again" }));
    expect(onSignIn).toHaveBeenCalled();
  });

  it("settles as answered elsewhere when the assistant holds no such ask", async () => {
    const reply = vi.fn(() => Promise.reject(refusal(404, "permission-unknown", "Nothing waits on that.")));
    const { c } = client({ turn: vi.fn((_b, { onEvent }) => new Promise(() => {
      onEvent({ type: "turn.admitted", turnId: "t7", conversationId: "x" });
      onEvent({ type: "permission.asked", request: { callId: "c1", requestId: "r1", tool: "stop_server", permission: "stop_server", patterns: [], always: [], title: "Stop Valheim" } });
    })), reply });
    render(<Site c={c} text="stop valheim" />);
    fireEvent.click(await screen.findByRole("button", { name: "Allow once" }));
    expect(await screen.findByText("Answered on another device")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Allow once" })).toBeNull();
  });

  it("settles an open ask as answered elsewhere", () => {
    expect(settleAsk([msg], "r1", "elsewhere")[0].state).toBe("elsewhere");
  });
});

describe("a re-asked ask", () => {
  it("says that what it will do changed since the person answered", () => {
    render(<ChatAsk msg={{ role: "ask", requestId: "r1", tool: "t", title: "Stop Valheim", state: "open", reasked: true }} open onReply={() => {}} />);
    expect(screen.getByText("What this will do changed since you answered, so it asks again.")).toBeTruthy();
  });

  it("is carried from the frame's request", () => {
    const out = reduceTurnFrame([{ role: "assistant", content: "" }], {
      type: "permission.asked", request: { requestId: "r1", tool: "t", title: "T", reasked: true },
    });
    expect(out[0].reasked).toBe(true);
  });
});

describe("questions in the history", () => {
  const QUESTION = { question: "Which world?", header: "World", multiple: false, custom: true, options: [{ label: "Overworld" }, { label: "Nether" }] };
  const entry = (tools) => ({ kind: "turn", createdAt: "2026-12-01T10:00:02Z", startedAt: "2026-12-01T10:00:00Z", recordId: 5,
    turn: { prompt: "back it up", final: "", outcome: "ok", tools } });

  it("draws a question for any tool whose entry carries questions", () => {
    const out = scaffoldHistory([entry([{ tool: "backup_world", title: "Back up a world", summary: "Asked", questions: [QUESTION] }])]);
    const asked = out.find((m) => m.role === "question");
    expect(asked.state).toBe("open");
    expect(asked.questions[0]).toMatchObject({ question: "Which world?", header: "World" });
    expect(out.find((m) => m.role === "assistant").tools.map((t) => t.tool)).toEqual(["backup_world"]);
  });

  it("still draws the assistant's own ask_question from its arguments, with no tool row", () => {
    const out = scaffoldHistory([entry([{ tool: "ask_question", arguments: { questions: [QUESTION] } }])]);
    expect(out.find((m) => m.role === "question").questions).toHaveLength(1);
    expect(out.some((m) => m.role === "assistant")).toBe(false);
  });
});

describe("a change or an edit decided elsewhere", () => {
  const change = { role: "command", cmdId: "k1", verb: "edit", subject: "Valheim", target: "server.cfg", summary: "Players up to 20.", token: "h1",
    kind: "change", edits: [{ path: "server.cfg", before: "a", after: "b" }], state: "proposed", conversationId: undefined };

  it("shows the assistant's sentence and reads the conversation again, drawing the card as decided", async () => {
    let reads = 0;
    const conversation = vi.fn(() => {
      reads += 1;
      return Promise.resolve({ id: "c1", think: false, entries: [{ kind: "turn", createdAt: "2026-12-01T10:00:02Z", recordId: 5, turn: {
        prompt: "edit it", final: "Done.", outcome: "ok",
        tools: [{ tool: "edit_file", summary: "Edited", confirmation: { handle: "h1", kind: "change", verb: "edit", subject: "Valheim", target: "server.cfg",
          summary: "Players up to 20.", edits: change.edits, resolution: { status: "kept", result: "Kept on another device." } } }],
      } }] });
    });
    const { c } = client({
      confirm: vi.fn(() => Promise.reject(refusal(409, "confirmation-handled", "Somebody already decided this change."))),
      conversation,
    });
    draw(c, [{ role: "user", content: "edit it", ts: 1 }, { role: "assistant", content: "Done.", ts: 2 }, change]);
    const keep = await screen.findAllByRole("button", { name: /^Keep/ });
    fireEvent.click(keep[0]);
    await waitFor(() => expect(c.confirm).toHaveBeenCalled());
    await waitFor(() => expect(reads).toBeGreaterThan(0));
    await waitFor(() => expect(screen.queryAllByRole("button", { name: /^Keep/ })).toHaveLength(0));
  });
});

describe("a suspended schedule", () => {
  const PAUSED = {
    id: "s1", conversationId: "c1", title: "Morning check", prompt: "Check every server", when: "Every day at 8:00 AM", kind: "cron", zone: "UTC",
    nextAt: "2020-01-02T08:00:00Z", createdAt: "2026-12-01T10:00:00Z",
    runs: [{ due: "2020-01-02T08:00:00Z", at: "2020-01-02T08:00:01Z", outcome: "suspended", detail: "your sign-in has ended" }],
  };

  it("is paused, and its past next time is not shown", () => {
    expect(schedulePaused(PAUSED)).toBe(true);
    expect(scheduleLine(PAUSED)).toBe("Every day at 8:00 AM · paused");
  });

  it("is told in a quiet line", () => {
    const [note] = scheduleNotes([PAUSED]);
    expect(note).toMatchObject({ icon: "pause", alert: true, text: "Morning check is paused: your sign-in has ended" });
  });

  it("draws a Paused row on its card with Sign in again", () => {
    const onSignIn = vi.fn();
    render(<ChatScheduleCard schedule={PAUSED} onSignIn={onSignIn} />);
    expect(screen.getByText("Paused")).toBeTruthy();
    expect(screen.queryByText(/next /)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Sign in again" }));
    expect(onSignIn).toHaveBeenCalled();
  });

  it("is a Paused row in the Schedules view", async () => {
    const onSignIn = vi.fn();
    const client = { schedules: () => Promise.resolve([PAUSED]), removeSchedule: () => Promise.resolve(null) };
    render(<AssistantSchedules client={client} onSignIn={onSignIn} />);
    expect(await screen.findByText(/^Paused: your sign-in has ended/)).toBeTruthy();
    expect(screen.queryByText(/next /)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Sign in again" }));
    expect(onSignIn).toHaveBeenCalled();
  });
});

describe("event subscriptions", () => {
  const STOPS = {
    id: "e1", conversationId: "c1", event: "instance.stopped", eventTitle: "Instance stopped", title: "Terraria stops",
    filter: "instance is Terraria", arguments: {}, delivery: "poll", createdAt: "2026-12-01T10:00:00Z",
    runs: [{ at: "2026-12-01T20:00:00Z", outcome: "woke" }],
  };
  const OWN = { ...STOPS, id: "e2", conversationId: undefined, title: "Any stop", filter: "any instance", runs: [{ at: "2026-12-01T21:00:00Z", outcome: "opened" }] };

  it("lists every subscription in the Events view, those without a conversation too, and removes one", async () => {
    const removeEventSubscription = vi.fn(() => Promise.resolve(null));
    const client = { eventSubscriptions: vi.fn(() => Promise.resolve([STOPS, OWN])), removeEventSubscription };
    render(<AssistantEvents client={client} titleOf={() => "Servers"} onOpenConversation={() => {}} />);
    expect(await screen.findByText("Terraria stops")).toBeTruthy();
    expect(screen.getByText("Any stop")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Open" })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Remove Any stop" }));
    await waitFor(() => expect(removeEventSubscription).toHaveBeenCalledWith("e2"));
    await waitFor(() => expect(screen.queryByText("Any stop")).toBeNull());
  });

  it("is opened from the options menu, and read again when events.updated names no conversation", async () => {
    const eventSubscriptions = vi.fn(() => Promise.resolve([STOPS]));
    // A host that offers monitors lists them in the Events entry's place; this one offers none.
    const { c, emit } = client({
      eventSubscriptions, conversationEventSubscriptions: vi.fn(() => Promise.resolve([STOPS])), removeEventSubscription: vi.fn(() => Promise.resolve(null)),
      monitors: undefined, stopMonitor: undefined,
    });
    draw(c, [{ role: "user", content: "hi", ts: 1 }, { role: "assistant", content: "Hello.", ts: 2 }]);
    fireEvent.click(await screen.findByRole("button", { name: "Options" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Events" }));
    await screen.findByText("Terraria stops");
    expect(eventSubscriptions).toHaveBeenCalledTimes(1);
    emit({ type: "events.updated", subscriptions: [OWN] });
    await waitFor(() => expect(eventSubscriptions).toHaveBeenCalledTimes(2));
  });

  it("is counted in a tag in the header, which opens each with its last run", async () => {
    const { c } = client({
      conversationEventSubscriptions: vi.fn(() => Promise.resolve([STOPS])), removeEventSubscription: vi.fn(() => Promise.resolve(null)),
    });
    draw(c, [{ role: "user", content: "hi", ts: 1 }, { role: "assistant", content: "Hello.", ts: 2 }]);
    fireEvent.click(await screen.findByRole("button", { name: "1 event" }));
    expect(await screen.findByText(/woke the conversation/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Remove Terraria stops" }));
    await waitFor(() => expect(c.removeEventSubscription).toHaveBeenCalledWith("e1"));
  });

  it("says its last run on the card, and a paused one offers Sign in again", () => {
    const onSignIn = vi.fn();
    render(<ChatEventSubscriptionCard subscription={{ ...STOPS, suspended: "your sign-in has ended" }} onSignIn={onSignIn} />);
    expect(screen.getByText("Last run")).toBeTruthy();
    expect(screen.getByText(/^woke the conversation/)).toBeTruthy();
    expect(screen.getByText("Paused")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Sign in again" }));
    expect(onSignIn).toHaveBeenCalled();
  });
});

describe("quiet hours", () => {
  const source = { kind: "schedule", id: "s1", title: "Morning check" };
  const AT = "2099-01-02T08:00:00Z";

  it("holds the notice of an unattended answer from turn.ended's notifyAfter", async () => {
    const { c, emit } = client();
    draw(c, [{ role: "user", content: "wake", source, ts: 1 }, { role: "assistant", content: "Terraria is down.", unattended: true, source, ts: 2 }]);
    await screen.findByText("Terraria is down.");
    emit({ type: "turn.ended", turnId: "t1", conversationId: "c1", outcome: "ok", notifyAfter: AT });
    expect(await screen.findByText(/^Held until /)).toBeTruthy();
  });

  it("holds only an unattended answer, and never a silent one", () => {
    const attended = [{ role: "user", content: "hi" }, { role: "assistant", content: "hello" }];
    expect(markHeld(attended, AT)).toBe(attended);
    const quiet = [{ role: "assistant", content: "[SILENT]", unattended: true, silent: true }];
    expect(markHeld(quiet, AT)).toBe(quiet);
  });

  it("says on an ask when its notification is held until", () => {
    const out = reduceTurnFrame([{ role: "assistant", content: "" }], {
      type: "permission.asked", notifyAfter: AT, request: { requestId: "r1", tool: "t", title: "Stop Valheim" },
    });
    render(<ChatAsk msg={out[0]} open onReply={() => {}} />);
    expect(screen.getByText(/^Held until /)).toBeTruthy();
  });
});

describe("continuing and resuming", () => {
  const cut = [{ role: "user", content: "back it up", ts: 1 }, { role: "assistant", content: "Started.", ts: 2, ended: "cutoff", errorText: "the phone did not answer", turnId: 4 }];

  it("continues a cut-off answer as a turn with no prompt, and draws no message of the person's", async () => {
    const turn = vi.fn((_b, { onEvent }) => { onEvent({ type: "turn.final", text: "Done.", outcome: "ok" }); return Promise.resolve(); });
    const { c } = client({ turn });
    draw(c, cut);
    fireEvent.click(await screen.findByRole("button", { name: "Continue" }));
    await waitFor(() => expect(turn).toHaveBeenCalled());
    const [body] = turn.mock.calls[0];
    expect(body).toMatchObject({ conversationId: "c1", continue: true });
    expect(body.prompt).toBeUndefined();
    expect(body.resume).toBeUndefined();
    await screen.findByText("Done.");
    expect(document.querySelectorAll(".k-chat-turn--user")).toHaveLength(1);
  });

  it("resumes an unfinished answer as the same turn", async () => {
    const turn = vi.fn(() => Promise.resolve());
    const { c } = client({ turn });
    draw(c, [{ role: "user", content: "back it up", ts: 1 }, { role: "assistant", content: "", ts: 2, ended: "unfinished" }]);
    fireEvent.click(await screen.findByRole("button", { name: "Resume" }));
    await waitFor(() => expect(turn).toHaveBeenCalled());
    expect(turn.mock.calls[0][0]).toMatchObject({ conversationId: "c1", resume: true });
    expect(turn.mock.calls[0][0].prompt).toBeUndefined();
    expect(turn.mock.calls[0][0].continue).toBeUndefined();
  });

  it("offers Continue only on a cut-off answer, and Resume only on an unfinished one", () => {
    render(<ChatThread messages={cut} onContinue={() => {}} onResume={() => {}} />);
    expect(screen.getByRole("button", { name: "Continue" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Resume" })).toBeNull();
  });

  it("rebuilds a continuation from the history with no empty message of the person's", () => {
    const out = scaffoldHistory([
      { kind: "turn", recordId: 4, createdAt: "2026-12-01T10:00:02Z", turn: { prompt: "back it up", final: "", outcome: "interrupted" } },
      { kind: "turn", recordId: 5, createdAt: "2026-12-01T10:05:02Z", turn: { prompt: "", final: "Done.", outcome: "ok", continues: 4 } },
    ]);
    expect(out.map((m) => m.role)).toEqual(["user", "assistant", "assistant"]);
    expect(out[1].ended).toBe("cutoff");
    expect(out[2]).toMatchObject({ content: "Done.", continues: true });
  });

  it("rebuilds an unfinished turn as stopped part-way, not as a failure", () => {
    const out = scaffoldHistory([{ kind: "turn", recordId: 0, createdAt: "2026-12-01T10:00:02Z", turn: { prompt: "back it up", outcome: "unfinished" } }]);
    expect(out[1]).toMatchObject({ ended: "unfinished" });
    expect(out[1].error).toBeUndefined();
  });
});

describe("the health of one agent", () => {
  let fetchMock;
  beforeEach(() => {
    fetchMock = vi.fn(() => Promise.resolve(new Response("{\"status\":\"ok\",\"registered\":true}", { status: 200, headers: { "Content-Type": "application/json" } })));
    vi.stubGlobal("fetch", fetchMock);
  });

  it("asks ?agent=<id> when the client has an agent", async () => {
    const c = createAssistantClient({ baseUrl: "https://assistant.example", session: { fresh: () => Promise.resolve("t") }, agent: "kgsm" });
    await c.health();
    expect(fetchMock.mock.calls[0][0]).toBe("https://assistant.example/health?agent=kgsm");
  });

  it("asks plain /health with no agent", async () => {
    const c = createAssistantClient({ baseUrl: "https://assistant.example", session: { fresh: () => Promise.resolve("t") } });
    await c.health();
    expect(fetchMock.mock.calls[0][0]).toBe("https://assistant.example/health");
  });

  it("carries the sentence of a refusal and leaves it empty when the response held none", async () => {
    const c = createAssistantClient({ baseUrl: "https://assistant.example", session: { fresh: () => Promise.resolve("t") } });
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: "Your account has no assistant.", code: "not-entitled" }), { status: 403 }));
    await expect(c.conversations()).rejects.toMatchObject({ status: 403, envCode: "not-entitled", userMessage: "Your account has no assistant." });
    fetchMock.mockResolvedValueOnce(new Response("<html>bad gateway</html>", { status: 502 }));
    await expect(c.conversations()).rejects.toMatchObject({ status: 502, userMessage: "" });
  });

  it("no longer offers what the front never sends", () => {
    const c = createAssistantClient({ baseUrl: "https://assistant.example", session: { fresh: () => Promise.resolve("t") } });
    for (const gone of ["attach", "streamId", "me"]) expect(c[gone]).toBeUndefined();
  });
});

describe("a silent run while it is written", () => {
  const source = { kind: "event", id: "e1", title: "Instance stopped" };

  it("never draws [SILENT], nor the start of it, in a live answer", () => {
    for (const content of ["[SILENT]", "[SIL"]) {
      const { container, unmount } = render(<ChatThread messages={[
        { role: "user", content: "an occurrence", source, ts: 1 },
        { role: "assistant", content, unattended: true, source, live: true },
      ]} />);
      expect(container.textContent).not.toContain("SIL");
      unmount();
    }
  });

  it("draws a live answer that merely begins with a bracket once it is more than the marker", () => {
    render(<ChatThread messages={[{ role: "user", content: "hi" }, { role: "assistant", content: "[SILENTLY it went", live: true }]} />);
    // A live answer draws its arriving text as fading spans, so the words are read from the answer.
    expect(document.querySelector(".k-chat-turn__answer").textContent).toBe("[SILENTLY it went");
  });

  it("never draws it after the turn ended either, before turn.ended arrives", () => {
    const { container } = render(<ChatThread messages={[
      { role: "user", content: "an occurrence", source, ts: 1 },
      { role: "assistant", content: "[SILENT]", unattended: true, source, ts: 2 },
    ]} />);
    expect(container.textContent).not.toContain("[SILENT]");
  });
});

describe("what a person sets about themselves", () => {
  it("shows no field that stays on the device, and writes none", async () => {
    const client = {
      profile: () => Promise.resolve({
        fields: [
          { key: "name", label: "Name", type: "text", group: "core" },
          { key: "mood", label: "Mood", type: "text", deviceOnly: true },
          { key: "quiet-hours", label: "Quiet hours", type: "hours", group: "core" },
        ],
        facts: [{ key: "mood", value: "calm" }, { key: "quiet-hours", value: "22:00-08:00" }],
      }),
      writeProfileField: vi.fn(() => Promise.resolve({})), clearProfileField: vi.fn(() => Promise.resolve(null)),
    };
    render(<AssistantProfile client={client} />);
    await screen.findByText("Name");
    expect(screen.queryByText("Mood")).toBeNull();
    expect(screen.queryByDisplayValue("calm")).toBeNull();
  });

  it("draws the quiet hours as a pair of times in the basics", async () => {
    const client = {
      profile: () => Promise.resolve({
        fields: [{ key: "quiet-hours", label: "Quiet hours", type: "hours", group: "core" }],
        facts: [{ key: "quiet-hours", value: "22:00-08:00" }],
      }),
    };
    render(<AssistantProfile client={client} />);
    await screen.findByText("The basics");
    expect(screen.getByRole("group", { name: "Quiet hours" })).toBeTruthy();
    expect(screen.getByLabelText("Quiet hours, from")).toBeTruthy();
    expect(screen.getByLabelText("Quiet hours, until")).toBeTruthy();
  });
});
