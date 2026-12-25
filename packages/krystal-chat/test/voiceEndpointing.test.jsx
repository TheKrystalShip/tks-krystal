import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useVoiceSession } from "../src/chat/useVoiceSession.js";
import { useHandsFree } from "../src/lib/handsFree.js";

const RATE = 16000;
const FRAME = 512;
const loud = (ms) => new Int16Array((ms * RATE) / 1000).fill(3000);
const quiet = (ms) => new Int16Array((ms * RATE) / 1000);

const ENDPOINTING = { stopMs: 200, fallbackMs: 2000 };
const session = (extra = {}) => ({
  sessionId: "s1", conversationId: "c1", opener: "button", openedAt: "2026-12-15T10:00:00Z",
  speak: true, commands: [], endpointing: ENDPOINTING, ...extra,
});

// A detector that reads loudness as a probability.
const fakeActivity = () => ({
  run: vi.fn(async (frames) => Float32Array.from({ length: frames.length / FRAME }, (_, i) => (Math.abs(frames[i * FRAME]) * 32768 > 2000 ? 0.9 : 0.05))),
  reset: vi.fn(),
  close: vi.fn(),
});

// What the assistant answers, in order, to each utterance that is sent.
function rig({ answers = [], openAnswer = () => session(), detector, options = {} } = {}) {
  const queue = [...answers];
  const client = {
    openVoice: vi.fn((body) => Promise.resolve(openAnswer(body))),
    closeVoice: vi.fn(() => Promise.resolve(null)),
    voiceAlive: vi.fn(() => Promise.resolve(null)),
    voice: vi.fn(() => Promise.resolve(null)),
    utterance: vi.fn(() => Promise.resolve(queue.shift())),
  };
  const activity = fakeActivity();
  const det = detector || { supported: () => true, load: vi.fn(() => Promise.resolve(activity)) };
  const onOutcome = vi.fn();
  const onHeard = vi.fn();
  const hook = renderHook((p) => useVoiceSession(p), {
    initialProps: { client, conversationId: "c1", prepare: () => Promise.resolve("c1"), onOutcome, onHeard, detector: det, ...options },
  });
  return { client, activity, detector: det, onOutcome, onHeard, ...hook };
}

const pcm = () => new Int16Array(RATE / 2).buffer;
const sent = (r) => r.client.utterance.mock.calls.map(([body, opts]) => (body instanceof ArrayBuffer ? { audio: true, ...(opts || {}) } : { ...body }));
const outcome = (id, became, extra = {}) => ({ utteranceId: id, heard: "so", became, ...extra });

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("useVoiceSession with endpointing", () => {
  it("asks for the assistant to judge when the detector loads, and listens with it once the assistant says it does", async () => {
    const r = rig();
    await act(async () => { await r.result.current.open({ opener: "button", speak: true }); });
    expect(r.detector.load).toHaveBeenCalledTimes(1);
    expect(r.client.openVoice).toHaveBeenCalledWith({ conversationId: "c1", opener: "button", speak: true, endpointing: "harness" });
    expect(r.result.current.mic.endpointing).toEqual(ENDPOINTING);
    expect(r.result.current.mic.activity).toBe(r.activity);
  });

  it("asks for no endpointing when the browser cannot run the detector, when it fails to load, or when the page does not ask", async () => {
    for (const r of [
      rig({ detector: { supported: () => false, load: vi.fn() } }),
      rig({ detector: { supported: () => true, load: vi.fn(() => Promise.reject(new Error("no wasm"))) } }),
      rig({ options: { endpointing: false } }),
    ]) {
      await act(async () => { await r.result.current.open({ opener: "button" }); });
      expect(r.client.openVoice.mock.calls[0][0]).not.toHaveProperty("endpointing");
      expect(r.result.current.mic.activity).toBeNull();
      expect(r.result.current.mic.endpointing).toBeNull();
    }
  });

  it("listens with no detector when the assistant gives no verdict, and lets it go", async () => {
    const r = rig({ openAnswer: () => session({ endpointing: undefined }) });
    await act(async () => { await r.result.current.open({ opener: "button" }); });
    expect(r.activity.close).toHaveBeenCalled();
    expect(r.result.current.mic.activity).toBeNull();
    expect(r.result.current.mic.endpointing).toBeNull();
  });

  it("sends a segment that follows a pending one with the utterance it carries on, and shows the words so far", async () => {
    const r = rig({ answers: [outcome("u1", "pending", { heard: "pause the", provisional: true }), outcome("u2", "turn", { heard: "pause the factorio server", turnId: "t1" })] });
    await act(async () => { await r.result.current.open({ opener: "button" }); });
    await act(async () => { await r.result.current.mic.onUtterance(pcm()); });
    await act(async () => { await r.result.current.mic.onUtterance(pcm()); });
    expect(sent(r)).toEqual([{ audio: true }, { audio: true, continues: "u1" }]);
    expect(r.onHeard.mock.calls.map(([o]) => o.became)).toEqual(["pending", "turn"]);
  });

  it("carries on a provisional turn the assistant opened, and settles it when the person stays quiet", async () => {
    const r = rig({ answers: [outcome("u1", "turn", { turnId: "t1", provisional: true }), outcome("u2", "settled", { turnId: "t1" })] });
    await act(async () => { await r.result.current.open({ opener: "button" }); });
    await act(async () => { await r.result.current.mic.onUtterance(pcm()); });
    await act(async () => { await r.result.current.mic.onQuiet(); });
    expect(sent(r)).toEqual([{ audio: true }, { continues: "u1" }]);
    expect(r.onOutcome).toHaveBeenLastCalledWith(expect.objectContaining({ became: "settled" }));
    // A settle is not words: it is not shown, and nothing is open after it.
    expect(r.onHeard.mock.calls.map(([o]) => o.became)).toEqual(["turn"]);
    await act(async () => { await r.result.current.mic.onQuiet(); });
    await act(async () => { await r.result.current.mic.onUtterance(pcm()); });
    expect(sent(r).length).toBe(3);
    expect(sent(r)[2]).toEqual({ audio: true });
  });

  it("sends no settle and no continuation after an outcome that is final, a turn opened by a verdict that was not provisional included", async () => {
    const r = rig({ answers: [outcome("u1", "turn", { turnId: "t1" }), outcome("u2", "question", { turnId: "t2" }), outcome("u3", "steer", { turnId: "t2" })] });
    await act(async () => { await r.result.current.open({ opener: "button" }); });
    await act(async () => { await r.result.current.mic.onUtterance(pcm()); });
    await act(async () => { await r.result.current.mic.onQuiet(); });
    await act(async () => { await r.result.current.mic.onUtterance(pcm()); });
    await act(async () => { await r.result.current.mic.onQuiet(); });
    await act(async () => { await r.result.current.mic.onUtterance(pcm()); });
    await act(async () => { await r.result.current.mic.onQuiet(); });
    expect(sent(r)).toEqual([{ audio: true }, { audio: true }, { audio: true }]);
  });

  it("follows each outcome's own word: a steer into a provisional turn stays open, a settle's answer closes it", async () => {
    const r = rig({ answers: [outcome("u1", "turn", { turnId: "t1", provisional: true }), outcome("u2", "steer", { turnId: "t1", provisional: true }), outcome("u3", "settled", { turnId: "t1" })] });
    await act(async () => { await r.result.current.open({ opener: "button" }); });
    await act(async () => { await r.result.current.mic.onUtterance(pcm()); });
    await act(async () => { await r.result.current.mic.onUtterance(pcm()); });
    await act(async () => { await r.result.current.mic.onQuiet(); });
    await act(async () => { await r.result.current.mic.onQuiet(); });
    expect(sent(r)).toEqual([{ audio: true }, { audio: true, continues: "u1" }, { continues: "u2" }]);
  });

  it("settles a pending utterance, and sends nothing when none is open", async () => {
    const r = rig({ answers: [outcome("u1", "pending", { provisional: true }), outcome("u2", "turn", { turnId: "t1" })] });
    await act(async () => { await r.result.current.open({ opener: "button" }); });
    await act(async () => { await r.result.current.mic.onQuiet(); });
    expect(r.client.utterance).not.toHaveBeenCalled();
    await act(async () => { await r.result.current.mic.onUtterance(pcm()); });
    await act(async () => { await r.result.current.mic.onQuiet(); });
    expect(sent(r)).toEqual([{ audio: true }, { continues: "u1" }]);
    await act(async () => { await r.result.current.mic.onQuiet(); });
    expect(sent(r).length).toBe(2);
  });

  it("keeps the utterance open through a segment that adds nothing, and ends it on stop", async () => {
    const r = rig({ answers: [outcome("u1", "turn", { turnId: "t1", provisional: true }), outcome("u2", "empty", { provisional: true }), outcome("u3", "stop", { turnId: "t1" })] });
    await act(async () => { await r.result.current.open({ opener: "button" }); });
    await act(async () => { await r.result.current.mic.onUtterance(pcm()); });
    await act(async () => { await r.result.current.mic.onUtterance(pcm()); });
    await act(async () => { await r.result.current.mic.onUtterance(pcm()); });
    await act(async () => { await r.result.current.mic.onUtterance(pcm()); });
    expect(sent(r).map((s) => s.continues)).toEqual([undefined, "u1", "u2", undefined]);
  });

  it("sends typed text as it always did: complete, with no continuation, and it ends what was open", async () => {
    const r = rig({ answers: [outcome("u1", "pending", { provisional: true }), outcome("u2", "turn", { turnId: "t1" }), outcome("u3", "turn", { turnId: "t2" })] });
    await act(async () => { await r.result.current.open({ opener: "button" }); });
    await act(async () => { await r.result.current.mic.onUtterance(pcm()); });
    await act(async () => { await r.result.current.send({ text: "next step" }); });
    expect(r.client.utterance).toHaveBeenLastCalledWith({ text: "next step" });
    await act(async () => { await r.result.current.mic.onQuiet(); });
    await act(async () => { await r.result.current.mic.onUtterance(pcm()); });
    expect(sent(r).map((s) => s.continues)).toEqual([undefined, undefined, undefined]);
  });

  it("sends whole utterances with no continuation where the assistant gives no verdict", async () => {
    const r = rig({ openAnswer: () => session({ endpointing: undefined }), answers: [outcome("u1", "turn", { turnId: "t1" }), outcome("u2", "turn", { turnId: "t2" })] });
    await act(async () => { await r.result.current.open({ opener: "button" }); });
    await act(async () => { await r.result.current.mic.onUtterance(pcm()); });
    await act(async () => { await r.result.current.mic.onQuiet(); });
    await act(async () => { await r.result.current.mic.onUtterance(pcm()); });
    expect(sent(r)).toEqual([{ audio: true }, { audio: true }]);
  });

  it("goes on without endpointing, opening the session again as it was, when the detector fails", async () => {
    const r = rig({ openAnswer: (body) => session(body.endpointing ? {} : { endpointing: undefined }), answers: [outcome("u1", "pending")] });
    await act(async () => { await r.result.current.open({ opener: "button", speak: true }); });
    await act(async () => { await r.result.current.mic.onUtterance(pcm()); });
    await act(async () => { r.result.current.mic.onActivityFailed(); });
    expect(r.client.openVoice).toHaveBeenCalledTimes(2);
    expect(r.client.openVoice.mock.calls[1][0]).toEqual({ conversationId: "c1", opener: "button", speak: true });
    expect(r.activity.close).toHaveBeenCalled();
    expect(r.result.current.mic.endpointing).toBeNull();
    expect(r.result.current.mic.activity).toBeNull();
    await act(async () => { await r.result.current.mic.onUtterance(pcm()); });
    expect(sent(r)[1]).toEqual({ audio: true });
  });

  it("keeps the session it opened in place of one when the closing of the replaced one is told", async () => {
    let opened = 0;
    const r = rig({ openAnswer: (body) => session({ sessionId: "vs" + ++opened, ...(body.endpointing ? {} : { endpointing: undefined }) }) });
    await act(async () => { await r.result.current.open({ opener: "button" }); });
    await act(async () => { r.result.current.mic.onActivityFailed(); });
    await act(async () => { r.result.current.handleEvent({ type: "voice.closed", sessionId: "vs1", reason: "moved" }); });
    expect(r.result.current.mine).toBe(true);
    expect(r.result.current.session.sessionId).toBe("vs2");
    await act(async () => { r.result.current.handleEvent({ type: "voice.closed", sessionId: "vs2", reason: "button" }); });
    expect(r.result.current.mine).toBe(false);
  });

  describe("muting", () => {
    const opened = async (answers) => {
      const r = rig({ answers });
      await act(async () => { await r.result.current.open({}); });
      return r;
    };
    const hear = (r) => act(async () => { await r.result.current.mic.onUtterance(pcm()); });

    it("by voice goes on listening, marks what it hears, tells nothing of it, and opens on unmute", async () => {
      const r = await opened([outcome("u1", "mute"), outcome("u2", "muted", { heard: "" }), outcome("u3", "unmute"), outcome("u4", "turn", { turnId: "t1" })]);
      await hear(r);
      expect(r.result.current.muted).toBe("voice");
      expect(r.result.current.mic).toMatchObject({ open: true, muted: true });
      await hear(r);
      expect(r.result.current.muted).toBe("voice");
      await hear(r);
      expect(r.result.current.muted).toBeNull();
      await hear(r);
      expect(sent(r)).toEqual([{ audio: true }, { audio: true, muted: true }, { audio: true, muted: true }, { audio: true }]);
      expect(r.onHeard.mock.calls.map(([o]) => o.became)).toEqual(["mute", "unmute", "turn"]);
    });

    it("by voice settles what was held for more words", async () => {
      const r = await opened([outcome("u1", "pending", { provisional: true }), outcome("u2", "mute", { provisional: true }), outcome("u3", "turn", { turnId: "t1" })]);
      await hear(r);
      await hear(r);
      await act(async () => {});
      expect(sent(r)).toEqual([{ audio: true }, { audio: true, continues: "u1" }, { continues: "u2" }]);
      expect(r.result.current.muted).toBe("voice");
    });

    it("marks what was said right after mute, and drops what a muted session heard once it is open", async () => {
      const r = await opened([outcome("u1", "mute"), outcome("u2", "muted", { heard: "" }), outcome("u3", "unmute")]);
      await act(async () => {
        const { mic } = r.result.current;
        await Promise.all([mic.onUtterance(pcm()), mic.onUtterance(pcm())]);
      });
      expect(sent(r)).toEqual([{ audio: true }, { audio: true, muted: true }]);
      await act(async () => {
        const { mic } = r.result.current;
        await Promise.all([mic.onUtterance(pcm()), mic.onUtterance(pcm())]);
      });
      expect(sent(r).length).toBe(3);
      expect(r.result.current.muted).toBeNull();
    });

    it("by a press stands against a late word, and a press opens either", async () => {
      const r = await opened([outcome("u1", "mute"), outcome("u2", "unmute")]);
      act(() => { r.result.current.mute(true); });
      expect(r.result.current.muted).toBe("press");
      await act(async () => { await r.result.current.send({ text: "unmute" }); });
      await act(async () => { await r.result.current.send({ text: "mute" }); });
      expect(r.result.current.muted).toBe("press");
      act(() => { r.result.current.mute(false); });
      expect(r.result.current.muted).toBeNull();
    });

    it("never marks a line the person typed, and nobody's talk raises an onset", async () => {
      const onOnset = vi.fn();
      const r = rig({ answers: [outcome("u1", "mute"), outcome("u2", "turn", { turnId: "t1" })], options: { onOnset } });
      await act(async () => { await r.result.current.open({}); });
      await hear(r);
      r.result.current.mic.onOnset();
      expect(onOnset).not.toHaveBeenCalled();
      await act(async () => { await r.result.current.send({ text: "how is terraria" }); });
      expect(sent(r)[1]).toEqual({ text: "how is terraria" });
    });

    it("tells once that what is heard while muted does not arrive", async () => {
      const onFailed = vi.fn();
      const r = rig({ answers: [outcome("u1", "mute")], options: { onFailed } });
      await act(async () => { await r.result.current.open({}); });
      await hear(r);
      r.client.utterance.mockRejectedValue(new Error("offline"));
      await hear(r);
      await hear(r);
      expect(onFailed).toHaveBeenCalledTimes(1);
    });
  });

  it("lets the detector go when the session ends", async () => {
    const r = rig();
    await act(async () => { await r.result.current.open({ opener: "button" }); });
    await act(async () => { r.result.current.close(); });
    expect(r.activity.close).toHaveBeenCalled();
  });
});

// A microphone the test speaks into.
let processor;
beforeEach(() => {
  processor = null;
  const node = () => ({ connect() {}, disconnect() {} });
  class FakeContext {
    constructor() { this.sampleRate = RATE; this.destination = node(); this.currentTime = 0; }
    createMediaStreamSource() { return node(); }
    createScriptProcessor() { processor = { ...node() }; return processor; }
    createGain() { return { ...node(), gain: { value: 1 } }; }
    createAnalyser() { return { ...node(), fftSize: 1024, getFloatTimeDomainData() {} }; }
    close() { return Promise.resolve(); }
  }
  vi.stubGlobal("AudioContext", FakeContext);
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia: () => Promise.resolve({ getTracks: () => [{ stop() {} }], getAudioTracks: () => [{ getSettings: () => ({ echoCancellation: false }) }] }) },
  });
});
afterEach(() => { vi.unstubAllGlobals(); });

const speak = async (samples) => {
  const float = Float32Array.from(samples, (v) => v / 0x8000);
  await act(async () => {
    for (let i = 0; i < float.length; i += 1600) {
      processor.onaudioprocess({ inputBuffer: { getChannelData: () => float.subarray(i, i + 1600) } });
      await vi.advanceTimersByTimeAsync(100);
    }
  });
};

describe("useHandsFree with a session that judges its own speech", () => {
  const client = () => ({
    speech: vi.fn(() => Promise.resolve({ hear: true, speak: true })),
    wakeSpeech: vi.fn(() => Promise.resolve(null)),
    transcribe: vi.fn(),
  });
  const mount = (session) => renderHook((p) => useHandsFree(p), {
    initialProps: { client: client(), enabled: true, session },
  });

  it("sends each segment at its pause, keeps listening, and tells the quiet after the fallback", async () => {
    const activity = fakeActivity();
    const onUtterance = vi.fn(() => Promise.resolve(null));
    const onQuiet = vi.fn();
    mount({ open: true, onUtterance, endpointing: ENDPOINTING, activity, onQuiet, onActivityFailed: vi.fn() });
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    await speak(loud(1000));
    await speak(quiet(400));
    expect(onUtterance).toHaveBeenCalledTimes(1);
    await speak(quiet(1000));
    expect(onQuiet).not.toHaveBeenCalled();
    await speak(loud(800));
    await speak(quiet(400));
    expect(onUtterance).toHaveBeenCalledTimes(2);
    await speak(quiet(2500));
    expect(onQuiet).toHaveBeenCalledTimes(1);
  });

  it("tells when the detector fails", async () => {
    const activity = fakeActivity();
    activity.run.mockRejectedValue(new Error("gone"));
    const onActivityFailed = vi.fn();
    mount({ open: true, onUtterance: vi.fn(), endpointing: ENDPOINTING, activity, onQuiet: vi.fn(), onActivityFailed });
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    await speak(loud(300));
    expect(onActivityFailed).toHaveBeenCalled();
  });

  it("cuts whole utterances with the loudness gate and its quiet when the session has no endpointing", async () => {
    const activity = fakeActivity();
    const onUtterance = vi.fn(() => Promise.resolve(null));
    mount({ open: true, onUtterance, endpointing: null, activity: null, onQuiet: vi.fn() });
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    await speak(loud(1000));
    await speak(quiet(300));
    expect(onUtterance).not.toHaveBeenCalled();
    await speak(quiet(500));
    expect(onUtterance).toHaveBeenCalledTimes(1);
    expect(activity.run).not.toHaveBeenCalled();
  });
});
