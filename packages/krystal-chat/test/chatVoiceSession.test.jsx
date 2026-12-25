import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Chat } from "@thekrystalship/krystal-chat";
import { conversationsKey } from "../src/chat/conversation.js";
import { armAudio } from "../src/chat/spokenReply.js";

// The microphone is the listener's: what the chat hands it is what is under test, and the test speaks through it.
let listener;
vi.mock("../src/lib/handsFree.js", async (original) => ({
  ...(await original()),
  useHandsFree: (options) => { listener = options; return { state: options.enabled ? "listening" : "off", level: () => 0, echoCancelled: false }; },
}));
// A browser that lets the choice's press arm the audio.
vi.mock("../src/chat/spokenReply.js", async (original) => ({ ...(await original()), armAudio: vi.fn(() => Promise.resolve(true)) }));

afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); });
beforeEach(() => { listener = null; });

const session = (extra = {}) => ({
  sessionId: "s1", conversationId: "c1", opener: "button", openedAt: "2026-12-15T10:00:00Z",
  speak: false, speechFormat: "wav", commands: [], ...extra,
});

// An assistant that hears and speaks, and offers the voice session. `say` never answers, so nothing plays.
function client(extra = {}) {
  let push = () => {};
  const impl = {
    health: () => Promise.resolve({ status: "ok", registered: true }),
    speech: () => Promise.resolve({ hear: true, speak: true }),
    conversations: vi.fn(() => Promise.resolve([])),
    commands: vi.fn(() => Promise.resolve([])),
    turns: vi.fn(() => Promise.resolve([])),
    inbox: vi.fn(() => Promise.resolve([])),
    say: vi.fn(() => new Promise(() => {})),
    turn: vi.fn(() => Promise.resolve()),
    openVoice: vi.fn((body) => Promise.resolve(session({ conversationId: body.conversationId, opener: body.opener, speak: body.speak }))),
    closeVoice: vi.fn(() => Promise.resolve(null)),
    voiceAlive: vi.fn(() => Promise.resolve(null)),
    follow: vi.fn(() => new Promise(() => {})),
    voice: vi.fn(() => Promise.resolve(null)),
    utterance: vi.fn(() => Promise.resolve({ utteranceId: "u1", heard: "hello", became: "turn", turnId: "t1" })),
    events: ({ onEvent }) => { push = onEvent; onEvent({ type: "hello" }); return new Promise(() => {}); },
    streamId: () => null,
    ...extra,
  };
  const proxy = new Proxy(impl, {
    get: (target, prop) => (prop === "emit" ? (e) => act(() => push(e))
      : prop in target ? target[prop] : prop === "declines" || prop === "then" ? undefined : () => new Promise(() => {})),
  });
  return proxy;
}

const draw = (c, props = {}, who) => {
  if (who) localStorage.setItem("krystal:chat:who-talks:p", who);
  localStorage.setItem(conversationsKey("p", "a"), JSON.stringify([{
    id: "c1", title: "Servers", hostId: "a", loaded: true,
    messages: [
      { role: "user", content: "how is terraria", ts: 1 },
      { role: "assistant", content: "Terraria is up.", turnId: "t0", ts: 2 },
      { role: "user", content: "and valheim", ts: 3 },
      { role: "assistant", content: "Valheim is down.", turnId: "t1", ts: 4 },
    ],
  }]));
  return render(<Chat docked user={{ userId: "p" }} assistantHost={{ id: "a", name: "Assistant" }} clientFor={() => c} authed {...props} />);
};

const openOptions = async () => {
  fireEvent.click(await screen.findByRole("button", { name: /^Chat options/ }));
  return screen.findByRole("radiogroup", { name: "Who talks" }).catch(() => screen.findByRole("radio", { name: "We both type" }));
};
const choose = async (label) => {
  if (!screen.queryByRole("radio", { name: label })) await openOptions();
  await act(async () => { fireEvent.click(screen.getByRole("radio", { name: label })); });
};
const bar = () => screen.queryByRole("group", { name: "Voice session" });
const said = (c, outcome) => {
  c.utterance.mockResolvedValueOnce({ utteranceId: "u" + Math.random(), heard: "x", ...outcome });
  return act(async () => { await listener.session.onUtterance(new ArrayBuffer(8)); });
};

describe("Chat's options for who talks", () => {
  it("hold Thinking and one choice of four, and nothing else about voice", async () => {
    draw(client());
    await openOptions();
    expect(screen.getByRole("switch", { name: "Thinking" })).toBeTruthy();
    expect(screen.getAllByRole("radio").map((r) => r.textContent)).toEqual(["We both type", "I type, you talk", "I talk, you type", "We both talk"]);
    expect(screen.getByRole("radio", { name: "We both type" }).getAttribute("aria-checked")).toBe("true");
    for (const name of ["Read aloud", "Hands-free", "Voice session"]) expect(screen.queryByRole("switch", { name })).toBeNull();
    expect(screen.queryByRole("radio", { name: "Pause it" })).toBeNull();
  });

  it("offer a talking mode only where the assistant hears", async () => {
    draw(client({ speech: () => Promise.resolve({ hear: false, speak: true }) }));
    await openOptions();
    await waitFor(() => expect(screen.getByRole("radio", { name: "I talk, you type" }).disabled).toBe(true));
    expect(screen.getByRole("radio", { name: "We both talk" }).disabled).toBe(true);
    expect(screen.getByRole("radio", { name: "I type, you talk" }).disabled).toBe(false);
    cleanup();
    draw(client({ openVoice: undefined }));
    await openOptions();
    await waitFor(() => expect(screen.getByRole("radio", { name: "We both talk" }).disabled).toBe(true));
  });

  it("close once a choice is made", async () => {
    draw(client());
    await choose("I talk, you type");
    await waitFor(() => expect(screen.queryByRole("radio", { name: "We both type" })).toBeNull());
  });

  it("keep the choice for the person", async () => {
    draw(client());
    await choose("I type, you talk");
    expect(localStorage.getItem("krystal:chat:who-talks:p")).toBe("you-talk");
    await openOptions();
    expect(screen.getByRole("radio", { name: "I type, you talk" }).getAttribute("aria-checked")).toBe("true");
  });
});

describe("Chat's voice session", () => {
  it("opens at once on choosing We both talk: the bar replaces the composer, listening, and the bubble stands", async () => {
    const c = client();
    const { container } = draw(c);
    await choose("We both talk");
    await waitFor(() => expect(c.openVoice).toHaveBeenCalledWith(expect.objectContaining({ conversationId: "c1", opener: "button", speak: true })));
    await waitFor(() => expect(bar()).not.toBeNull());
    expect(screen.getByRole("status").textContent).toBe("Listening");
    expect(listener.session.open).toBe(true);
    expect(listener.enabled).toBe(true);
    expect(container.querySelector("textarea")).toBeNull();
    await waitFor(() => expect(container.querySelector(".k-chat-presence")).not.toBeNull());
  });

  it("opens a session that does not speak on choosing I talk, you type, with no bubble", async () => {
    const c = client();
    const { container } = draw(c);
    await choose("I talk, you type");
    await waitFor(() => expect(c.openVoice).toHaveBeenCalledWith(expect.objectContaining({ speak: false })));
    await waitFor(() => expect(bar()).not.toBeNull());
    expect(container.querySelector(".k-chat-presence")).toBeNull();
  });

  it("opens nothing by itself on a later visit: Talk stands in Send's place while the field is empty", async () => {
    const c = client();
    draw(c, {}, "both-talk");
    const talk = await screen.findByRole("button", { name: "Talk" });
    expect(c.openVoice).not.toHaveBeenCalled();
    expect(listener.enabled).toBe(false);
    fireEvent.change(document.querySelector("textarea"), { target: { value: "hello" } });
    expect(screen.queryByRole("button", { name: "Talk" })).toBeNull();
    expect(screen.getByRole("button", { name: "Send" })).toBeTruthy();
    fireEvent.change(document.querySelector("textarea"), { target: { value: "" } });
    await act(async () => { fireEvent.click(await screen.findByRole("button", { name: "Talk" })); });
    await waitFor(() => expect(bar()).not.toBeNull());
    expect(c.openVoice).toHaveBeenCalledWith(expect.objectContaining({ speak: true }));
    expect(talk).toBeTruthy();
  });

  it("opens by itself, once, in a window opened to talk", async () => {
    const c = client();
    draw(c, { talkOnOpen: true });
    await waitFor(() => expect(bar()).not.toBeNull());
    expect(c.openVoice).toHaveBeenCalledWith(expect.objectContaining({ speak: true }));
    fireEvent.click(screen.getByRole("button", { name: "End" }));
    await screen.findByRole("button", { name: "Talk" });
    expect(c.openVoice).toHaveBeenCalledTimes(1);
  });

  it("leaves Talk to press in a window opened to talk whose browser wants a press for the audio", async () => {
    let allow = () => {};
    armAudio.mockImplementationOnce(() => new Promise((resolve) => { allow = resolve; }));
    const c = client();
    draw(c, { talkOnOpen: true });
    const talk = await screen.findByRole("button", { name: "Talk" });
    expect(c.openVoice).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(talk); allow(true); });
    await waitFor(() => expect(bar()).not.toBeNull());
    expect(c.openVoice).toHaveBeenCalledTimes(1);
  });

  it("shows no Talk where nobody talks", async () => {
    draw(client(), {}, "you-talk");
    await screen.findByRole("button", { name: /^Chat options/ });
    expect(screen.queryByRole("button", { name: "Talk" })).toBeNull();
  });

  it("ends by End and keeps the mode, with Talk back in the composer", async () => {
    const c = client();
    draw(c);
    await choose("I talk, you type");
    await waitFor(() => expect(bar()).not.toBeNull());
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "End" })); });
    expect(c.closeVoice).toHaveBeenCalledTimes(1);
    expect(bar()).toBeNull();
    expect(listener.enabled).toBe(false);
    expect(await screen.findByRole("button", { name: "Talk" })).toBeTruthy();
    expect(localStorage.getItem("krystal:chat:who-talks:p")).toBe("i-talk");
  });

  it("closes a session by choosing a mode where nobody talks", async () => {
    const c = client();
    draw(c);
    await choose("We both talk");
    await waitFor(() => expect(bar()).not.toBeNull());
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Type" })); });
    await choose("We both type");
    expect(c.closeVoice).toHaveBeenCalledTimes(1);
    expect(bar()).toBeNull();
  });

  it("mutes the microphone and not the session, and unmutes", async () => {
    const c = client();
    draw(c);
    await choose("I talk, you type");
    await waitFor(() => expect(bar()).not.toBeNull());
    const mute = screen.getByRole("button", { name: "Mute" });
    expect(mute.getAttribute("aria-pressed")).toBe("false");
    await act(async () => { fireEvent.click(mute); });
    expect(screen.getByRole("status").textContent).toBe("Muted");
    expect(screen.getByRole("button", { name: "Mute" }).getAttribute("aria-pressed")).toBe("true");
    expect(listener.enabled).toBe(false);
    expect(listener.session.open).toBe(true);
    expect(c.closeVoice).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Mute" })); });
    expect(screen.getByRole("status").textContent).toBe("Listening");
    expect(listener.enabled).toBe(true);
  });

  it("mutes by voice as by the button, with the microphone open for the word that opens it", async () => {
    const c = client();
    draw(c);
    await choose("I talk, you type");
    await waitFor(() => expect(bar()).not.toBeNull());
    await said(c, { became: "mute", heard: "Mute." });
    expect(screen.getByRole("status").textContent).toBe("Muted");
    expect(screen.getByRole("button", { name: "Mute" }).getAttribute("aria-pressed")).toBe("true");
    expect(listener.enabled).toBe(true);
    await said(c, { became: "muted", heard: "" });
    expect(c.utterance).toHaveBeenLastCalledWith(expect.any(ArrayBuffer), { muted: true });
    await said(c, { became: "unmute", heard: "Unmute" });
    expect(screen.getByRole("status").textContent).toBe("Listening");
    // A press opens a session muted by voice.
    await said(c, { became: "mute", heard: "Mute." });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Mute" })); });
    expect(screen.getByRole("status").textContent).toBe("Listening");
    expect(listener.enabled).toBe(true);
  });

  it("puts the bubble in its muted pose while Mute is pressed in a session that speaks, and takes it out again", async () => {
    // The bubble's frames are driven by hand, so the pose is read under the test's own clock.
    let queue = new Map();
    let id = 0;
    let now = 0;
    vi.stubGlobal("requestAnimationFrame", (f) => { queue.set(++id, f); return id; });
    vi.stubGlobal("cancelAnimationFrame", (i) => { queue.delete(i); });
    const frames = (n) => {
      for (let i = 0; i < n; i++) {
        const due = queue;
        queue = new Map();
        now += 1000 / 60;
        act(() => { for (const f of due.values()) f(now); });
      }
    };
    try {
      const c = client();
      const { container } = draw(c);
      await choose("We both talk");
      await waitFor(() => expect(container.querySelector(".k-chat-presence")).not.toBeNull());
      const mark = () => container.querySelector(".k-chat-presence__mark");
      const bubble = () => container.querySelector(".k-chat-presence__bubble");
      frames(120);
      expect(Number(bubble().style.opacity)).toBe(1);
      expect(mark().style.opacity).toBe("");
      expect(mark().querySelector("svg.lucide-mic-off")).not.toBeNull();
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Mute" })); });
      frames(120);
      expect(Number(mark().style.opacity)).toBeCloseTo(1, 2);
      expect(Number(bubble().style.opacity)).toBeCloseTo(0.45, 2);
      expect(bubble().style.transform).toContain("scale(1.0000)");
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Mute" })); });
      frames(120);
      expect(mark().style.opacity).toBe("");
      expect(Number(bubble().style.opacity)).toBeCloseTo(1, 2);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("gives the field back with Type, the session open, and sends a line into the session", async () => {
    const c = client();
    draw(c);
    await choose("I talk, you type");
    await waitFor(() => expect(bar()).not.toBeNull());
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Type" })); });
    expect(bar()).toBeNull();
    expect(screen.getByText("Hands-free")).toBeTruthy();
    expect(listener.session.open).toBe(true);
    const field = document.querySelector("textarea");
    fireEvent.change(field, { target: { value: "check the backups" } });
    await act(async () => { fireEvent.keyDown(field, { key: "Enter" }); });
    await waitFor(() => expect(c.utterance).toHaveBeenCalledWith({ text: "check the backups" }));
    expect(c.turn).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Voice bar" })); });
    expect(bar()).not.toBeNull();
  });

  it("shows the words heard so far in the bar until the turn settles", async () => {
    const c = client();
    draw(c);
    await choose("I talk, you type");
    await waitFor(() => expect(bar()).not.toBeNull());
    await said(c, { became: "pending", heard: "and who is on", provisional: true });
    expect(screen.getByRole("status").textContent).toBe("and who is on");
    await said(c, { became: "turn", turnId: "t7" });
    expect(screen.getByRole("status").textContent).toBe("Listening");
  });

  describe("what an utterance became", () => {
    async function openSession(c, props, mode = "We both talk") {
      draw(c, props);
      await choose(mode);
      await waitFor(() => expect(bar()).not.toBeNull());
    }

    it("reads the last answer again on repeat, the one the outcome names first", async () => {
      const c = client();
      await openSession(c);
      await said(c, { became: "repeat", turnId: "t0" });
      expect(c.say).toHaveBeenLastCalledWith("Terraria is up.", expect.objectContaining({ markdown: true }));
      await said(c, { became: "repeat" });
      expect(c.say).toHaveBeenLastCalledWith("Valheim is down.", expect.objectContaining({ markdown: true }));
    });

    it("says the line the assistant gave where the session speaks", async () => {
      const c = client();
      await openSession(c);
      await said(c, { became: "turn", turnId: "t2", say: "On it." });
      expect(c.say).toHaveBeenLastCalledWith("On it.", expect.anything());
    });

    it("shows the line as text in the thread where the session does not speak", async () => {
      const c = client();
      await openSession(c, undefined, "I talk, you type");
      await said(c, { became: "unclear", say: "Yes or no?" });
      expect(await screen.findByText("Yes or no?")).toBeTruthy();
      expect(c.say).not.toHaveBeenCalled();
    });

    it("stops what the page plays on stop, and says nothing of its own", async () => {
      const c = client();
      await openSession(c);
      await said(c, { became: "repeat" });
      expect(c.say).toHaveBeenCalledTimes(1);
      await said(c, { became: "stop", turnId: "t1" });
      expect(c.say).toHaveBeenCalledTimes(1);
      expect(c.say.mock.calls[0][1].signal.aborted).toBe(true);
    });

    it("hands a command to the page's onVoiceCommand", async () => {
      const c = client();
      const onVoiceCommand = vi.fn();
      await openSession(c, { onVoiceCommand });
      await said(c, { became: "command", command: { name: "timer", args: { minutes: 5 } } });
      expect(onVoiceCommand).toHaveBeenCalledWith({ name: "timer", args: { minutes: 5 } });
    });

    it("ends the session in the page on close, and says the confirmation", async () => {
      const c = client();
      await openSession(c);
      await said(c, { became: "close", say: "Goodbye." });
      expect(bar()).toBeNull();
      expect(c.say).toHaveBeenLastCalledWith("Goodbye.", expect.anything());
      expect(listener.enabled).toBe(false);
    });

    it.each(["turn", "steer", "question", "answer", "cancel", "unclear", "empty"])(
      "asks nothing more of the page for %s", async (became) => {
        const c = client();
        const onVoiceCommand = vi.fn();
        await openSession(c, { onVoiceCommand });
        await said(c, { became, turnId: "t3" });
        expect(onVoiceCommand).not.toHaveBeenCalled();
        expect(c.say).not.toHaveBeenCalled();
        expect(bar()).not.toBeNull();
      });

    it("shows the session closed when the assistant says it is gone", async () => {
      const c = client();
      await openSession(c);
      c.utterance.mockRejectedValueOnce(Object.assign(new Error("No voice session is open."), { status: 409, envCode: "voice-closed" }));
      await act(async () => { await listener.session.onUtterance(new ArrayBuffer(8)); });
      expect(bar()).toBeNull();
    });

    it("shows a refused utterance in the words a failed send is shown in, and keeps the session open", async () => {
      const c = client();
      await openSession(c);
      c.utterance.mockRejectedValueOnce(Object.assign(new Error("x"), { status: 503, code: 503, envCode: "speech-unavailable", userMessage: "Speech is not available right now." }));
      await act(async () => { await listener.session.onUtterance(new ArrayBuffer(8)); });
      expect(await screen.findByText("Speech is not available right now.")).toBeTruthy();
      expect(bar()).not.toBeNull();
    });

    it("goes on listening while a turn runs, so speech over it can steer it", async () => {
      const c = client();
      await openSession(c);
      await c.emit({ type: "turn.started", turnId: "t5", conversationId: "c1", prompt: "and valheim" });
      await waitFor(() => expect(c.follow).toHaveBeenCalled());
      expect(listener.enabled).toBe(true);
      expect(listener.session.open).toBe(true);
    });
  });

  describe("a session another surface holds", () => {
    it("shows the words heard in it, listens to nothing, and shows no bar", async () => {
      const c = client();
      draw(c, {}, "both-talk");
      await screen.findByRole("button", { name: "Talk" });
      await c.emit({ type: "voice.opened", ...session({ sessionId: "other" }) });
      await waitFor(() => expect(listener.session.open).toBe(false));
      expect(listener.enabled).toBe(false);
      expect(bar()).toBeNull();

      await c.emit({ type: "voice.heard", utteranceId: "x1", heard: "next step", became: "command", command: { name: "next", args: {} } });
      await waitFor(() => expect(screen.getByText("“next step”")).toBeTruthy());
      await c.emit({ type: "voice.heard", utteranceId: "x2", heard: "and valheim too", became: "turn", turnId: "t9" });
      expect(screen.queryByText("“and valheim too”")).toBeNull();
    });

    it("is found already open when the chat starts, and listened to by nothing here", async () => {
      const c = client({ voice: vi.fn(() => Promise.resolve(session({ sessionId: "early" }))) });
      draw(c);
      await waitFor(() => expect(c.voice).toHaveBeenCalled());
      expect(bar()).toBeNull();
      expect(listener.enabled).toBe(false);
    });
  });
});

describe("Chat's voice session, talked over", () => {
  // A voice that plays, as the graph sees it, and the graph's controls as a record.
  let voice;
  let calls;
  beforeEach(async () => {
    const { chatAudio } = await import("../src/chat/chatAudio.js");
    calls = [];
    voice = { active: true, stop: vi.fn(() => { voice.active = false; }) };
    const off = chatAudio.register({ stop: voice.stop, active: () => voice.active });
    for (const name of ["duck", "restore"]) vi.spyOn(chatAudio, name).mockImplementation(() => { calls.push(name); });
    vi.spyOn(chatAudio, "stop").mockImplementation(() => { calls.push("stop"); voice.stop(); });
    voice.off = off;
  });
  afterEach(() => { voice.off(); });

  async function openSession(c) {
    draw(c);
    await choose("We both talk");
    await waitFor(() => expect(bar()).not.toBeNull());
  }

  it("lowers the voice at the onset, and brings it back on empty", async () => {
    const c = client();
    await openSession(c);
    await act(async () => { listener.session.onOnset(); });
    expect(calls).toEqual(["duck"]);
    await act(async () => { listener.session.onSpeechEnd(); });
    await said(c, { became: "empty" });
    expect(calls).toEqual(["duck", "restore"]);
    expect(voice.stop).not.toHaveBeenCalled();
  });

  it.each(["mute", "unmute", "muted"])("brings the voice back on %s", async (became) => {
    const c = client();
    await openSession(c);
    await act(async () => { listener.session.onOnset(); });
    await said(c, { became });
    expect(calls).toEqual(["duck", "restore"]);
  });

  it("holds the voice out of the way on pending, then stops it when the next segment became a turn", async () => {
    const c = client();
    await openSession(c);
    await act(async () => { listener.session.onOnset(); });
    await said(c, { became: "pending", provisional: true });
    expect(calls).toEqual(["duck"]);
    await said(c, { became: "turn", turnId: "t7" });
    expect(calls).toEqual(["duck", "stop"]);
  });

  it("stops the voice for a steer, and leaves a voice nobody talked over alone", async () => {
    const c = client();
    await openSession(c);
    await said(c, { became: "turn", turnId: "t8" });
    expect(calls).toEqual([]);
    await act(async () => { listener.session.onOnset(); });
    await said(c, { became: "steer", turnId: "t8" });
    expect(calls).toEqual(["duck", "stop"]);
  });

  it("stops the voice on repeat before the answer is read again", async () => {
    const c = client();
    await openSession(c);
    await act(async () => { listener.session.onOnset(); });
    await said(c, { became: "repeat" });
    expect(calls).toEqual(["duck", "stop"]);
    expect(c.say).toHaveBeenLastCalledWith("Valheim is down.", expect.objectContaining({ markdown: true }));
  });
});
