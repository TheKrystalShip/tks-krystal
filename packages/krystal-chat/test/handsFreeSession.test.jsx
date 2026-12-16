import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createUtteranceListener, useHandsFree } from "../src/lib/handsFree.js";

const RATE = 16000;
const loud = (ms) => new Int16Array((ms * RATE) / 1000).fill(3000);
const quiet = (ms) => new Int16Array((ms * RATE) / 1000);

describe("createUtteranceListener", () => {
  function rig(limits) {
    let now = 0;
    const utterances = [];
    const states = [];
    const listener = createUtteranceListener({
      now: () => now, limits,
      onUtterance: (pcm) => utterances.push(pcm),
      onState: (s) => states.push(s),
    });
    const feed = (block) => {
      for (let i = 0; i < block.length; i += 1600) {
        listener.append(block.subarray(i, i + 1600));
        now += 100;
        listener.tick();
      }
    };
    return { listener, utterances, states, feed };
  }

  it("cuts an utterance from just before the first loud moment to the quiet after it", () => {
    const r = rig();
    r.feed(quiet(2000));
    r.feed(loud(1000));
    expect(r.utterances).toEqual([]);
    expect(r.listener.capturing).toBe(true);
    r.feed(quiet(700));
    expect(r.utterances.length).toBe(1);
    const ms = (r.utterances[0].length * 1000) / RATE;
    // The lead before it, the speech, and the quiet that ended it; never the two seconds of room before.
    expect(ms).toBeGreaterThanOrEqual(1000);
    expect(ms).toBeLessThan(2200);
    expect(r.states).toEqual(["capturing", "listening"]);
  });

  it("does not end an utterance on a pause shorter than the quiet", () => {
    const r = rig();
    r.feed(loud(500));
    r.feed(quiet(400));
    r.feed(loud(500));
    r.feed(quiet(700));
    expect(r.utterances.length).toBe(1);
  });

  it("lets an utterance run far past the trigger's eight seconds, to its own ceiling", () => {
    const r = rig();
    r.feed(loud(12000));
    expect(r.utterances).toEqual([]);
    r.feed(loud(20000));
    expect(r.utterances.length).toBe(1);
    expect((r.utterances[0].length * 1000) / RATE).toBeLessThanOrEqual(30000 + 100);
    expect((r.utterances[0].length * 1000) / RATE).toBeGreaterThanOrEqual(30000);
  });

  it("drops a click that holds less loud audio than a word", () => {
    const r = rig();
    r.feed(loud(100));
    r.feed(quiet(900));
    expect(r.utterances).toEqual([]);
  });

  it("forgets what it heard when reset, as while the assistant speaks", () => {
    const r = rig();
    r.feed(loud(1000));
    r.listener.reset();
    r.feed(quiet(900));
    expect(r.utterances).toEqual([]);
    expect(r.listener.capturing).toBe(false);
  });
});

// A microphone the test speaks into: the audio context hands its processor to the page, which the test drives.
let processor;
let mic;
beforeEach(() => {
  processor = null;
  mic = { stop: vi.fn() };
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
    value: { getUserMedia: () => Promise.resolve({ getTracks: () => [mic], getAudioTracks: () => [{ getSettings: () => ({ echoCancellation: false }) }] }) },
  });
  vi.useFakeTimers();
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const speak = async (samples) => {
  const float = Float32Array.from(samples, (v) => v / 0x8000);
  await act(async () => {
    for (let i = 0; i < float.length; i += 1600) {
      processor.onaudioprocess({ inputBuffer: { getChannelData: () => float.subarray(i, i + 1600) } });
      await vi.advanceTimersByTimeAsync(100);
    }
  });
};

const speechOptions = { hear: true, speak: true };
const fakeClient = (extra = {}) => ({
  speech: vi.fn(() => Promise.resolve(speechOptions)),
  wakeSpeech: vi.fn(() => Promise.resolve(null)),
  ...extra,
});

describe("useHandsFree with a session", () => {
  it("sends every utterance to the session once it is open, and none while it is closed", async () => {
    const client = fakeClient();
    const onUtterance = vi.fn(() => Promise.resolve(null));
    const { result, rerender } = renderHook((p) => useHandsFree(p), {
      initialProps: { client, enabled: true, session: { open: false, onUtterance } },
    });
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(result.current.state).toBe("listening");

    await speak(loud(1500));
    await speak(quiet(1000));
    expect(onUtterance).not.toHaveBeenCalled();

    rerender({ client, enabled: true, session: { open: true, onUtterance } });
    await speak(loud(1000));
    await speak(quiet(1000));
    expect(onUtterance).toHaveBeenCalledTimes(1);
    const sent = onUtterance.mock.calls[0][0];
    expect(sent).toBeInstanceOf(ArrayBuffer);
    expect(sent.byteLength).toBeGreaterThan(RATE * 2);
    expect(result.current.state).toBe("listening");
  });

  it("holds an utterance spoken while the page speaks", async () => {
    const client = fakeClient();
    const onUtterance = vi.fn(() => Promise.resolve(null));
    const { rerender } = renderHook((p) => useHandsFree(p), {
      initialProps: { client, enabled: true, paused: true, session: { open: true, onUtterance } },
    });
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    await speak(loud(1000));
    await speak(quiet(1000));
    expect(onUtterance).not.toHaveBeenCalled();
    rerender({ client, enabled: true, paused: false, session: { open: true, onUtterance } });
    await speak(loud(1000));
    await speak(quiet(1000));
    expect(onUtterance).toHaveBeenCalledTimes(1);
  });

  it("reads as reading while an utterance's answer is pending", async () => {
    const client = fakeClient();
    let answer;
    const onUtterance = vi.fn(() => new Promise((resolve) => { answer = resolve; }));
    const { result } = renderHook((p) => useHandsFree(p), {
      initialProps: { client, enabled: true, session: { open: true, onUtterance } },
    });
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    await speak(loud(1000));
    await speak(quiet(1000));
    expect(result.current.state).toBe("reading");
    await act(async () => { answer(null); });
    expect(result.current.state).toBe("listening");
  });

  it("listens on a host that hears, and is unavailable on one that cannot", async () => {
    const hears = fakeClient();
    const { result } = renderHook((p) => useHandsFree(p), {
      initialProps: { client: hears, enabled: true, session: { open: true, onUtterance: vi.fn() } },
    });
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(result.current.state).toBe("listening");
    const deaf = fakeClient({ speech: vi.fn(() => Promise.resolve({ hear: false, speak: true })) });
    const plain = renderHook((p) => useHandsFree(p), {
      initialProps: { client: deaf, enabled: true, session: { open: true, onUtterance: vi.fn() } },
    });
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(plain.result.current.state).toBe("unavailable");
  });

  it("closes the microphone when disabled, which is a mute, and listens again when enabled", async () => {
    const client = fakeClient();
    const onUtterance = vi.fn(() => Promise.resolve(null));
    const session = { open: true, onUtterance };
    const { result, rerender } = renderHook((p) => useHandsFree(p), { initialProps: { client, enabled: true, session } });
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(result.current.state).toBe("listening");
    rerender({ client, enabled: false, session });
    expect(result.current.state).toBe("off");
    rerender({ client, enabled: true, session });
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(result.current.state).toBe("listening");
  });
});
