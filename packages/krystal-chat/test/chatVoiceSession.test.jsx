import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Chat } from "@thekrystalship/krystal-chat";
import { conversationsKey } from "../src/chat/conversation.js";

// The microphone is the listener's: what the chat hands it is what is under test, and the test speaks through it.
let listener;
vi.mock("../src/lib/handsFree.js", async (original) => ({
  ...(await original()),
  useHandsFree: (options) => { listener = options; return { state: options.client ? "listening" : "off", level: () => 0, echoCancelled: false }; },
}));

afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); });
beforeEach(() => { listener = null; });

const session = (extra = {}) => ({
  sessionId: "s1", conversationId: "c1", opener: "button", openedAt: "2026-12-15T10:00:00Z",
  speak: true, speechFormat: "wav", acknowledge: true, commands: [], ...extra,
});

// An assistant that hears, scans and speaks, and offers the voice session. `say` never answers, so nothing plays.
function client(extra = {}) {
  let push = () => {};
  const impl = {
    health: () => Promise.resolve({ status: "ok", registered: true }),
    speech: () => Promise.resolve({ hear: true, speak: true, scan: true }),
    conversations: vi.fn(() => Promise.resolve([])),
    commands: vi.fn(() => Promise.resolve([])),
    turns: vi.fn(() => Promise.resolve([])),
    inbox: vi.fn(() => Promise.resolve([])),
    say: vi.fn(() => new Promise(() => {})),
    turn: vi.fn(() => Promise.resolve()),
    openVoice: vi.fn((body) => Promise.resolve(session({ conversationId: body.conversationId, opener: body.opener }))),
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

const draw = (c, props = {}) => {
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
  return screen.findByRole("switch", { name: "Voice session" });
};
const sessionSwitch = () => screen.getByRole("switch", { name: "Voice session" });
const on = () => sessionSwitch().getAttribute("aria-checked") === "true";
const said = (c, outcome) => {
  c.utterance.mockResolvedValueOnce({ utteranceId: "u" + Math.random(), heard: "x", ...outcome });
  return act(async () => { await listener.session.onUtterance(new ArrayBuffer(8)); });
};

describe("Chat's voice session", () => {
  it("is offered where the assistant hears, beside Hands-free, and opens on the open conversation by the button", async () => {
    const c = client();
    draw(c);
    await openOptions();
    expect(screen.getByRole("switch", { name: "Hands-free" })).toBeTruthy();
    expect(on()).toBe(false);
    await act(async () => { fireEvent.click(sessionSwitch()); });
    await waitFor(() => expect(c.openVoice).toHaveBeenCalled());
    expect(c.openVoice).toHaveBeenCalledWith(expect.objectContaining({ conversationId: "c1", opener: "button", acknowledge: true }));
    await waitFor(() => expect(on()).toBe(true));
    // The listener is told the session is open, and where an utterance goes.
    expect(listener.session.open).toBe(true);
    expect(listener.client).not.toBeNull();
  });

  it("is not offered by an assistant that cannot hear, or a client without the voice calls", async () => {
    draw(client({ speech: () => Promise.resolve({ hear: false, speak: true }) }));
    fireEvent.click(await screen.findByRole("button", { name: /^Chat options/ }));
    await screen.findByRole("switch", { name: "Read aloud" });
    expect(screen.queryByRole("switch", { name: "Voice session" })).toBeNull();
    cleanup();
    draw(client({ openVoice: undefined }));
    fireEvent.click(await screen.findByRole("button", { name: /^Chat options/ }));
    await screen.findByRole("switch", { name: "Read aloud" });
    expect(screen.queryByRole("switch", { name: "Voice session" })).toBeNull();
  });

  it("closes the session by the same switch", async () => {
    const c = client();
    draw(c);
    await openOptions();
    await act(async () => { fireEvent.click(sessionSwitch()); });
    await waitFor(() => expect(on()).toBe(true));
    await act(async () => { fireEvent.click(sessionSwitch()); });
    expect(on()).toBe(false);
    expect(c.closeVoice).toHaveBeenCalledTimes(1);
    expect(listener.client).toBeNull();
  });

  it("opens by the trigger with the request as the first utterance, and sends it as a message where no session opens", async () => {
    const c = client();
    draw(c);
    fireEvent.click(await screen.findByRole("button", { name: /^Chat options/ }));
    await act(async () => { fireEvent.click(await screen.findByRole("switch", { name: "Hands-free" })); });
    await waitFor(() => expect(listener.client).not.toBeNull());
    await act(async () => { listener.onCommand("set a timer"); });
    await waitFor(() => expect(c.openVoice).toHaveBeenCalledWith(expect.objectContaining({ opener: "trigger" })));
    await waitFor(() => expect(c.utterance).toHaveBeenCalledWith({ text: "set a timer" }));
    expect(c.turn).not.toHaveBeenCalled();

    cleanup();
    const old = client({ openVoice: vi.fn(() => Promise.reject(Object.assign(new Error("HTTP 404"), { status: 404 }))) });
    draw(old);
    fireEvent.click(await screen.findByRole("button", { name: /^Chat options/ }));
    await act(async () => { fireEvent.click(await screen.findByRole("switch", { name: "Hands-free" })); });
    await waitFor(() => expect(listener.client).not.toBeNull());
    await act(async () => { listener.onCommand("set a timer"); });
    await waitFor(() => expect(old.turn).toHaveBeenCalledWith(expect.objectContaining({ prompt: "set a timer" }), expect.anything()));
  });

  describe("what an utterance became", () => {
    async function openSession(c, props) {
      draw(c, props);
      await openOptions();
      await act(async () => { fireEvent.click(sessionSwitch()); });
      await waitFor(() => expect(on()).toBe(true));
    }

    it("reads the last answer again on repeat, the one the outcome names first", async () => {
      const c = client();
      await openSession(c);
      await said(c, { became: "repeat", turnId: "t0" });
      expect(c.say).toHaveBeenLastCalledWith("Terraria is up.", expect.objectContaining({ markdown: true }));
      await said(c, { became: "repeat" });
      expect(c.say).toHaveBeenLastCalledWith("Valheim is down.", expect.objectContaining({ markdown: true }));
    });

    it("says the line the assistant gave, whatever the utterance became", async () => {
      const c = client();
      await openSession(c);
      await said(c, { became: "turn", turnId: "t2", say: "On it." });
      expect(c.say).toHaveBeenLastCalledWith("On it.", expect.anything());
      await said(c, { became: "unclear", say: "Yes or no?" });
      expect(c.say).toHaveBeenLastCalledWith("Yes or no?", expect.anything());
    });

    it("stops what the page plays on stop, and says nothing of its own", async () => {
      const c = client();
      await openSession(c);
      await said(c, { became: "repeat" });
      expect(c.say).toHaveBeenCalledTimes(1);
      await said(c, { became: "stop", turnId: "t1" });
      expect(c.say).toHaveBeenCalledTimes(1);
      const signal = c.say.mock.calls[0][1].signal;
      expect(signal.aborted).toBe(true);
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
      expect(on()).toBe(false);
      expect(c.say).toHaveBeenLastCalledWith("Goodbye.", expect.anything());
      expect(listener.client).toBeNull();
    });

    it.each(["turn", "steer", "question", "answer", "cancel", "unclear", "empty"])(
      "asks nothing more of the page for %s", async (became) => {
        const c = client();
        const onVoiceCommand = vi.fn();
        await openSession(c, { onVoiceCommand });
        await said(c, { became, turnId: "t3" });
        expect(onVoiceCommand).not.toHaveBeenCalled();
        expect(c.say).not.toHaveBeenCalled();
        expect(on()).toBe(true);
      });

    it("shows the session closed when the assistant says it is gone", async () => {
      const c = client();
      await openSession(c);
      c.utterance.mockRejectedValueOnce(Object.assign(new Error("No voice session is open."), { status: 409, envCode: "voice-closed" }));
      await act(async () => { await listener.session.onUtterance(new ArrayBuffer(8)); });
      expect(on()).toBe(false);
    });

    it("shows a refused utterance in the words a failed send is shown in, and keeps the session open", async () => {
      const c = client();
      await openSession(c);
      c.utterance.mockRejectedValueOnce(Object.assign(new Error("x"), { status: 503, code: 503, envCode: "speech-unavailable", userMessage: "Speech is not available right now." }));
      await act(async () => { await listener.session.onUtterance(new ArrayBuffer(8)); });
      expect(await screen.findByText("Speech is not available right now.")).toBeTruthy();
      expect(on()).toBe(true);
    });

    it("goes on listening while a turn runs, so speech over it can steer it", async () => {
      const c = client();
      await openSession(c);
      await c.emit({ type: "turn.started", turnId: "t5", conversationId: "c1", prompt: "and valheim" });
      await waitFor(() => expect(c.follow).toHaveBeenCalled());
      expect(listener.paused).toBe(false);
      expect(listener.session.open).toBe(true);
    });
  });

  describe("a session another surface holds", () => {
    it("shows it open and the words heard in it, listens to nothing, and shows it closed again", async () => {
      const c = client();
      draw(c);
      await openOptions();
      expect(on()).toBe(false);
      await c.emit({ type: "voice.opened", ...session({ sessionId: "other" }) });
      await waitFor(() => expect(on()).toBe(true));
      expect(listener.client).toBeNull();
      expect(listener.session.open).toBe(false);

      await c.emit({ type: "voice.heard", utteranceId: "x1", heard: "next step", became: "command", command: { name: "next", args: {} } });
      await waitFor(() => expect(screen.getByText("“next step”")).toBeTruthy());
      await c.emit({ type: "voice.heard", utteranceId: "x2", heard: "and valheim too", became: "turn", turnId: "t9" });
      expect(screen.queryByText("“and valheim too”")).toBeNull();

      await c.emit({ type: "voice.closed", reason: "spoken" });
      await waitFor(() => expect(on()).toBe(false));
    });

    it("is closed from here by the switch", async () => {
      const c = client();
      draw(c);
      await openOptions();
      await c.emit({ type: "voice.opened", ...session({ sessionId: "other" }) });
      await waitFor(() => expect(on()).toBe(true));
      await act(async () => { fireEvent.click(sessionSwitch()); });
      expect(c.closeVoice).toHaveBeenCalledTimes(1);
      expect(on()).toBe(false);
    });

    it("finds one already open when the chat starts", async () => {
      const c = client({ voice: vi.fn(() => Promise.resolve(session({ sessionId: "early" }))) });
      draw(c);
      await openOptions();
      await waitFor(() => expect(on()).toBe(true));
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
    for (const name of ["duck", "restore", "pause", "resume"]) vi.spyOn(chatAudio, name).mockImplementation(() => { calls.push(name); });
    vi.spyOn(chatAudio, "stop").mockImplementation(() => { calls.push("stop"); voice.stop(); });
    voice.off = off;
  });
  afterEach(() => { voice.off(); });

  async function openSession(c) {
    draw(c);
    await openOptions();
    await act(async () => { fireEvent.click(sessionSwitch()); });
    await waitFor(() => expect(on()).toBe(true));
  }

  it("offers the choice in the options, lowering the voice until the person chooses to pause it", async () => {
    const c = client();
    draw(c);
    await openOptions();
    const lower = screen.getByRole("radio", { name: "Lower its voice" });
    const pause = screen.getByRole("radio", { name: "Pause it" });
    expect(lower.getAttribute("aria-checked")).toBe("true");
    expect(pause.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(pause);
    expect(screen.getByRole("radio", { name: "Pause it" }).getAttribute("aria-checked")).toBe("true");
    expect(localStorage.getItem("krystal:voice:talk-over:p")).toBe("pause");
  });

  it("is not offered where there is no voice session", async () => {
    draw(client({ openVoice: undefined }));
    fireEvent.click(await screen.findByRole("button", { name: /^Chat options/ }));
    await screen.findByRole("switch", { name: "Read aloud" });
    expect(screen.queryByRole("radio", { name: "Pause it" })).toBeNull();
  });

  it("listens while a voice plays and says so to the listener, which holds where the echo is not cancelled", async () => {
    const c = client();
    await openSession(c);
    expect(listener.paused).toBe(false);
    expect(listener.playing).toBe(false);
  });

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

  it("pauses the voice at the onset when the person chose to, and stops it on stop", async () => {
    localStorage.setItem("krystal:voice:talk-over:p", "pause");
    const c = client();
    await openSession(c);
    await act(async () => { listener.session.onOnset(); });
    expect(calls).toEqual(["pause"]);
    await said(c, { became: "stop" });
    expect(calls).toEqual(["pause", "stop"]);
    expect(voice.stop).toHaveBeenCalled();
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
