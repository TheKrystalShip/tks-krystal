import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KEEP_ALIVE_MS, useVoiceSession } from "../src/chat/useVoiceSession.js";

const session = (extra = {}) => ({
  sessionId: "s1", conversationId: "c1", opener: "button", openedAt: "2026-12-15T10:00:00Z",
  speak: true, speechFormat: "wav", commands: [], ...extra,
});
const closed = () => Object.assign(new Error("voice-closed"), { status: 409, envCode: "voice-closed" });

function rig(clientExtra = {}, extraOptions = {}) {
  const client = {
    openVoice: vi.fn((body) => Promise.resolve(session({ conversationId: body.conversationId, opener: body.opener }))),
    closeVoice: vi.fn(() => Promise.resolve(null)),
    voiceAlive: vi.fn(() => Promise.resolve(null)),
    voice: vi.fn(() => Promise.resolve(null)),
    utterance: vi.fn(() => Promise.resolve({ utteranceId: "u1", heard: "hello", became: "turn", turnId: "t1" })),
    ...clientExtra,
  };
  const onOutcome = vi.fn();
  const onHeard = vi.fn();
  const hook = renderHook((p) => useVoiceSession(p), {
    initialProps: { client, conversationId: "c1", prepare: () => Promise.resolve("c1"), onOutcome, onHeard, ...extraOptions },
  });
  return { client, onOutcome, onHeard, options: extraOptions, ...hook };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

const settle = () => act(async () => { await vi.advanceTimersByTimeAsync(0); });

describe("useVoiceSession", () => {
  it("opens by the button on the conversation the page names, asking for speech", async () => {
    const r = rig();
    await settle();
    let opened;
    await act(async () => { opened = await r.result.current.open({ opener: "button", speak: true }); });
    expect(opened).toBe(true);
    expect(r.client.openVoice).toHaveBeenCalledWith({ conversationId: "c1", opener: "button", speak: true });
    expect(r.result.current.session.sessionId).toBe("s1");
    expect(r.result.current.mine).toBe(true);
    expect(r.result.current.mic.open).toBe(true);
    expect(r.client.utterance).not.toHaveBeenCalled();
  });

  it("opens a session that does not speak, with no utterance of its own", async () => {
    const r = rig();
    await act(async () => { await r.result.current.open({ speak: false }); });
    expect(r.client.openVoice.mock.calls[0][0]).toMatchObject({ opener: "button", speak: false });
    expect(r.client.utterance).not.toHaveBeenCalled();
  });

  it("reports that it did not open, so the caller can say so", async () => {
    const r = rig({ openVoice: vi.fn(() => Promise.reject(Object.assign(new Error("HTTP 404"), { status: 404 }))) });
    let opened;
    await act(async () => { opened = await r.result.current.open({ speak: false }); });
    expect(opened).toBe(false);
    expect(r.result.current.session).toBeNull();
    expect(r.client.utterance).not.toHaveBeenCalled();
  });

  it("sends text the page already holds (a tapped reply, a typed line) into the session, in order with the microphone", async () => {
    const r = rig();
    await act(async () => { await r.result.current.open({ opener: "button" }); });
    await act(async () => {
      r.result.current.mic.onUtterance(new ArrayBuffer(8));
      await r.result.current.send({ text: "next step" });
    });
    expect(r.client.utterance.mock.calls.map(c => c[0] instanceof ArrayBuffer ? "audio" : c[0])).toEqual(["audio", { text: "next step" }]);
    expect(r.onOutcome).toHaveBeenCalledTimes(2);
  });

  it("offers no session to a client without the voice calls", () => {
    const r = rig({ openVoice: undefined });
    expect(r.result.current.offered).toBe(false);
  });

  it.each([
    ["empty", false],
    ["turn", true], ["steer", true], ["question", true], ["answer", true],
    ["stop", true], ["repeat", true], ["cancel", true], ["command", true], ["unclear", true], ["close", true],
  ])("hands what an utterance became (%s) to the page, shown only when something was heard", async (became, shown) => {
    const r = rig({ utterance: vi.fn(() => Promise.resolve({ utteranceId: "u-" + became, heard: "words", became, say: "ok" })) });
    await act(async () => { await r.result.current.open({ opener: "button" }); });
    await act(async () => { await r.result.current.mic.onUtterance(new ArrayBuffer(8)); });
    expect(r.onOutcome).toHaveBeenCalledWith(expect.objectContaining({ became, say: "ok" }));
    expect(r.onHeard).toHaveBeenCalledTimes(shown ? 1 : 0);
  });

  it("ends the session in the page when a spoken close arrives", async () => {
    const r = rig({ utterance: vi.fn(() => Promise.resolve({ utteranceId: "u9", heard: "goodbye", became: "close", say: "Bye." })) });
    await act(async () => { await r.result.current.open({ opener: "button" }); });
    await act(async () => { await r.result.current.mic.onUtterance(new ArrayBuffer(8)); });
    expect(r.result.current.session).toBeNull();
    expect(r.result.current.mic.open).toBe(false);
    expect(r.client.closeVoice).not.toHaveBeenCalled();
  });

  it("sends utterances in order, one at a time", async () => {
    const order = [];
    let release;
    const utterance = vi.fn((input) => {
      order.push("start " + input);
      return new Promise((resolve) => {
        const done = () => { order.push("end " + input); resolve({ utteranceId: "u" + input, heard: "x", became: "turn" }); };
        if (input === "first") release = done; else done();
      });
    });
    const r = rig({ utterance });
    await act(async () => { await r.result.current.open({ opener: "button" }); });
    await act(async () => {
      r.result.current.mic.onUtterance("first");
      r.result.current.mic.onUtterance("second");
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(order).toEqual(["start first"]);
    await act(async () => { release(); await vi.advanceTimersByTimeAsync(0); });
    expect(order).toEqual(["start first", "end first", "start second", "end second"]);
  });

  it("shows the session closed on 409 voice-closed, and does not open it again", async () => {
    const r = rig({ utterance: vi.fn(() => Promise.reject(closed())) });
    await act(async () => { await r.result.current.open({ opener: "button" }); });
    await act(async () => { await r.result.current.mic.onUtterance(new ArrayBuffer(8)); });
    expect(r.result.current.session).toBeNull();
    expect(r.client.openVoice).toHaveBeenCalledTimes(1);
    expect(r.onOutcome).not.toHaveBeenCalled();
  });

  it("keeps a session open and tells the page when an utterance is refused or not delivered", async () => {
    const refusal = Object.assign(new Error("Speech is not available."), { status: 503, envCode: "speech-unavailable" });
    const r = rig({ utterance: vi.fn(() => Promise.reject(refusal)) }, { onFailed: vi.fn() });
    await act(async () => { await r.result.current.open({ opener: "button" }); });
    await act(async () => { await r.result.current.mic.onUtterance(new ArrayBuffer(8)); });
    expect(r.result.current.session).not.toBeNull();
    expect(r.result.current.mic.open).toBe(true);
    expect(r.options.onFailed).toHaveBeenCalledWith(refusal);
  });

  it("tells the assistant the page is there inside every 30 s while open, and stops once closed", async () => {
    expect(KEEP_ALIVE_MS).toBeLessThan(30000);
    const r = rig();
    await act(async () => { await r.result.current.open({ opener: "button" }); });
    expect(r.client.voiceAlive).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(KEEP_ALIVE_MS); });
    expect(r.client.voiceAlive).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(KEEP_ALIVE_MS * 2); });
    expect(r.client.voiceAlive).toHaveBeenCalledTimes(3);
    act(() => { r.result.current.close(); });
    expect(r.client.closeVoice).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(KEEP_ALIVE_MS * 3); });
    expect(r.client.voiceAlive).toHaveBeenCalledTimes(3);
  });

  it("shows the session closed when a keep-alive finds it gone", async () => {
    const r = rig({ voiceAlive: vi.fn(() => Promise.reject(closed())) });
    await act(async () => { await r.result.current.open({ opener: "button" }); });
    await act(async () => { await vi.advanceTimersByTimeAsync(KEEP_ALIVE_MS); });
    expect(r.result.current.session).toBeNull();
  });

  it("finds out by a refresh that the assistant has its session no more, and keeps one that stands", async () => {
    const r = rig();
    await act(async () => { await r.result.current.open({ speak: true }); });
    r.client.voice.mockResolvedValue(r.result.current.session);
    await act(async () => { r.result.current.refresh(); });
    expect(r.result.current.mine).toBe(true);
    r.client.voice.mockResolvedValue(null);
    await act(async () => { r.result.current.refresh(); });
    expect(r.result.current.mine).toBe(false);
    expect(r.result.current.session).toBeNull();
  });

  it("moves the session to the conversation the page shows next", async () => {
    const r = rig();
    await act(async () => { await r.result.current.open({ opener: "button", speak: true }); });
    r.rerender({ client: r.client, conversationId: "c2", prepare: () => Promise.resolve("c2"), onOutcome: r.onOutcome, onHeard: r.onHeard });
    await settle();
    expect(r.client.openVoice).toHaveBeenLastCalledWith(expect.objectContaining({ conversationId: "c2", opener: "button", speak: true }));
    expect(r.result.current.session.conversationId).toBe("c2");
    expect(r.result.current.mine).toBe(true);
  });

  it("ends the session this page holds when the page goes away", async () => {
    const r = rig();
    await act(async () => { await r.result.current.open({ opener: "button" }); });
    r.unmount();
    expect(r.client.closeVoice).toHaveBeenCalledTimes(1);
  });

  describe("another surface of the person's", () => {
    it("is shown when it opens a session, never listened to, never kept alive from here", async () => {
      const r = rig();
      await settle();
      act(() => { r.result.current.handleEvent({ type: "voice.opened", ...session({ sessionId: "other" }) }); });
      expect(r.result.current.session.sessionId).toBe("other");
      expect(r.result.current.mine).toBe(false);
      expect(r.result.current.mic.open).toBe(false);
      await act(async () => { await vi.advanceTimersByTimeAsync(KEEP_ALIVE_MS * 2); });
      expect(r.client.voiceAlive).not.toHaveBeenCalled();
    });

    it("is read when this page starts after it", async () => {
      const r = rig({ voice: vi.fn(() => Promise.resolve(session({ sessionId: "early" }))) });
      await settle();
      expect(r.result.current.session.sessionId).toBe("early");
      expect(r.result.current.mine).toBe(false);
    });

    it("ends the session here whatever the reason it closed", async () => {
      for (const reason of ["button", "spoken", "moved", "gone"]) {
        const r = rig();
        await act(async () => { await r.result.current.open({ opener: "button" }); });
        act(() => { r.result.current.handleEvent({ type: "voice.closed", reason }); });
        expect(r.result.current.session).toBeNull();
        r.unmount();
      }
    });

    it("keeps this page's session when the event that opened it comes back, and loses it when another opens one", async () => {
      const r = rig();
      await act(async () => { await r.result.current.open({ opener: "button" }); });
      act(() => { r.result.current.handleEvent({ type: "voice.opened", ...session() }); });
      expect(r.result.current.mine).toBe(true);
      act(() => { r.result.current.handleEvent({ type: "voice.closed", reason: "moved" }); });
      act(() => { r.result.current.handleEvent({ type: "voice.opened", ...session({ sessionId: "s2" }) }); });
      expect(r.result.current.mine).toBe(false);
      expect(r.result.current.session.sessionId).toBe("s2");
    });

    it("shows what was heard once, whether the call or the stream said it first", async () => {
      const outcome = { utteranceId: "u1", heard: "next step", became: "command", command: { name: "next", args: {} } };
      const r = rig({ utterance: vi.fn(() => Promise.resolve({ ...outcome, say: "Next." })) });
      await act(async () => { await r.result.current.open({ opener: "button" }); });
      await act(async () => { await r.result.current.mic.onUtterance(new ArrayBuffer(8)); });
      act(() => { r.result.current.handleEvent({ type: "voice.heard", ...outcome }); });
      expect(r.onHeard).toHaveBeenCalledTimes(1);

      const other = rig();
      await settle();
      act(() => { other.result.current.handleEvent({ type: "voice.heard", ...outcome }); });
      expect(other.onHeard).toHaveBeenCalledWith(expect.objectContaining({ heard: "next step", became: "command" }));
      expect(other.onOutcome).not.toHaveBeenCalled();
    });

    it("reads a frame that carries its payload under `session` or `outcome` as well", async () => {
      const r = rig();
      await settle();
      act(() => { r.result.current.handleEvent({ type: "voice.opened", session: session({ sessionId: "nested" }) }); });
      expect(r.result.current.session.sessionId).toBe("nested");
      act(() => { r.result.current.handleEvent({ type: "voice.heard", outcome: { utteranceId: "n1", heard: "stop", became: "stop" } }); });
      expect(r.onHeard).toHaveBeenCalledTimes(1);
    });

    it("leaves every other frame to the chat", async () => {
      const r = rig();
      await settle();
      expect(r.result.current.handleEvent({ type: "turn.started" })).toBe(false);
      expect(r.result.current.handleEvent({ type: "voice.opened", ...session() })).toBe(true);
    });
  });
});
