import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openMicrophone, useHandsFree } from "../src/lib/handsFree.js";

const RATE = 16000;
const FRAME = 512;
const loud = (ms) => new Int16Array((ms * RATE) / 1000).fill(3000);
const quiet = (ms) => new Int16Array((ms * RATE) / 1000);
const ENDPOINTING = { stopMs: 200, fallbackMs: 2000 };

// A voice detector that reads loudness as a probability.
const fakeActivity = () => ({
  run: vi.fn(async (frames) => Float32Array.from({ length: frames.length / FRAME }, (_, i) => (Math.abs(frames[i * FRAME]) * 32768 > 2000 ? 0.9 : 0.05))),
  reset: vi.fn(),
  close: vi.fn(),
});

// A microphone the test speaks into, whose track reports what the browser applied.
let processor;
let applied;
beforeEach(() => {
  processor = null;
  applied = { echoCancellation: true };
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
    value: {
      getUserMedia: () => Promise.resolve({
        getTracks: () => [{ stop() {} }],
        getAudioTracks: () => [{ getSettings: () => applied }],
      }),
    },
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

const client = () => ({
  speech: vi.fn(() => Promise.resolve({ hear: true, speak: true })),
  wakeSpeech: vi.fn(() => Promise.resolve(null)),
  transcribe: vi.fn(),
});

function mount({ playing }) {
  const onUtterance = vi.fn(() => Promise.resolve(null));
  const onOnset = vi.fn();
  const onSpeechEnd = vi.fn();
  const session = { open: true, onUtterance, endpointing: ENDPOINTING, activity: fakeActivity(), onQuiet: vi.fn(), onOnset, onSpeechEnd };
  const speech = client();
  const hook = renderHook((p) => useHandsFree(p), {
    initialProps: { client: speech, enabled: true, playing, session },
  });
  hook.client = speech;
  const props = (playing) => ({ client: hook.client, enabled: true, playing, session });
  return { ...hook, onUtterance, onOnset, onSpeechEnd, props };
}

describe("listening while the assistant's voice plays", () => {
  it("tells whether the browser applied echo cancellation to the microphone", async () => {
    const on = mount({ playing: false });
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(on.result.current.echoCancelled).toBe(true);
    on.unmount();
    applied = { echoCancellation: false };
    const off = mount({ playing: false });
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(off.result.current.echoCancelled).toBe(false);
  });

  it("tells a microphone whose track says nothing of echo cancellation as one without it", async () => {
    applied = {};
    const r = mount({ playing: false });
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(r.result.current.echoCancelled).toBe(false);
  });

  it("goes on listening while a voice plays when the echo is cancelled: the onset, the segment and its end are told", async () => {
    const r = mount({ playing: true });
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    await speak(quiet(300));
    await speak(loud(1000));
    expect(r.onOnset).toHaveBeenCalledTimes(1);
    await speak(quiet(400));
    expect(r.onSpeechEnd).toHaveBeenCalledTimes(1);
    expect(r.onUtterance).toHaveBeenCalledTimes(1);
  });

  it("holds while a voice plays where the echo is not cancelled, and listens again when it stops", async () => {
    applied = { echoCancellation: false };
    const r = mount({ playing: true });
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    await speak(loud(1000));
    await speak(quiet(400));
    expect(r.onOnset).not.toHaveBeenCalled();
    expect(r.onUtterance).not.toHaveBeenCalled();
    r.rerender(r.props(false));
    await speak(loud(1000));
    await speak(quiet(400));
    expect(r.onOnset).toHaveBeenCalledTimes(1);
    expect(r.onUtterance).toHaveBeenCalledTimes(1);
  });

  it("holds for a page's own pause whatever the echo", async () => {
    const onUtterance = vi.fn(() => Promise.resolve(null));
    const onOnset = vi.fn();
    const r = renderHook((p) => useHandsFree(p), {
      initialProps: {
        client: client(), enabled: true, paused: true, onCommand: vi.fn(),
        session: { open: true, onUtterance, endpointing: ENDPOINTING, activity: fakeActivity(), onQuiet: vi.fn(), onOnset },
      },
    });
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    await speak(loud(1000));
    await speak(quiet(400));
    expect(onOnset).not.toHaveBeenCalled();
    expect(onUtterance).not.toHaveBeenCalled();
    r.unmount();
  });
});

describe("the words as they are spoken", () => {
  it("are told while a segment goes on, one look at a time, and not once it is cut", async () => {
    const speech = client();
    const looks = [];
    speech.transcribe.mockImplementation((_pcm, opts) => new Promise((answer) => { looks.push({ opts, answer }); }));
    const onWords = vi.fn();
    const session = { open: true, onUtterance: vi.fn(() => Promise.resolve(null)), endpointing: ENDPOINTING, activity: fakeActivity(), onQuiet: vi.fn() };
    const r = renderHook((p) => useHandsFree(p), { initialProps: { client: speech, enabled: true, playing: false, session, onWords } });
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });

    await speak(loud(1500));
    expect(looks.length).toBe(1);
    expect(looks[0].opts.ifIdle).toBe(true);
    await act(async () => { looks[0].answer({ text: "Tell Marta" }); await vi.advanceTimersByTimeAsync(0); });
    expect(onWords.mock.calls).toEqual([["Tell Marta"]]);

    await speak(loud(1000));
    expect(looks.length).toBe(2);
    await speak(quiet(400));
    // The pause takes the place of the look under way, as a reading that counts, and the cut leaves it to finish.
    expect(looks.length).toBe(3);
    expect(looks[1].opts.signal.aborted).toBe(true);
    expect(looks[2].opts).toEqual({});
    expect(session.onUtterance).toHaveBeenCalledTimes(1);
    await act(async () => { looks[1].answer({ text: "Tell Marta that" }); looks[2].answer({ text: "Tell Marta that it works." }); await vi.advanceTimersByTimeAsync(0); });
    expect(onWords).toHaveBeenCalledTimes(1);
    r.unmount();
  });
});

describe("openMicrophone", () => {
  it("reports what the browser applied to the track", async () => {
    const seen = vi.fn();
    const close = await openMicrophone(() => {}, undefined, seen);
    expect(seen).toHaveBeenCalledWith({ echoCancellation: true });
    close();
  });

  it("asks for the microphone it is told, and takes another when that one is gone", async () => {
    const asked = vi.spyOn(navigator.mediaDevices, "getUserMedia");
    (await openMicrophone(() => {}))();
    expect(asked.mock.lastCall[0].audio).not.toHaveProperty("deviceId");
    (await openMicrophone(() => {}, undefined, undefined, "yeti"))();
    expect(asked.mock.lastCall[0].audio).toMatchObject({ deviceId: { ideal: "yeti" }, echoCancellation: true });
  });
});
