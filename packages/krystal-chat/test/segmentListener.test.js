import { describe, expect, it, vi } from "vitest";
import { createSegmentListener } from "../src/lib/segmentListener.js";

const RATE = 16000;
const FRAME = 512;
const loud = (ms) => new Int16Array((ms * RATE) / 1000).fill(3000);
const quiet = (ms) => new Int16Array((ms * RATE) / 1000);
const middling = (ms) => new Int16Array((ms * RATE) / 1000).fill(1000);
const ms = (pcm) => (pcm.length * 1000) / RATE;

// A detector that reads loudness as a probability: 3000 is certain speech, 1000 is the band between the two thresholds, 0 is silence.
const fakeVad = () => ({
  run: vi.fn(async (frames) => Float32Array.from({ length: frames.length / FRAME }, (_, i) => {
    const level = Math.abs(frames[i * FRAME]) * 32768;
    return level > 2000 ? 0.9 : level > 500 ? 0.4 : 0.05;
  })),
  reset: vi.fn(),
});

function rig(extra = {}) {
  let clock = 0;
  const segments = [];
  const states = [];
  const quiets = [];
  const cuts = [];
  const vad = fakeVad();
  const listener = createSegmentListener({
    vad, stopMs: 200, fallbackMs: 2000, now: () => clock,
    onSegment: (pcm) => { segments.push(pcm); cuts.push(clock); },
    onQuiet: () => quiets.push(clock),
    onState: (s) => states.push(s),
    ...extra,
  });
  // The microphone delivers blocks; the clock moves with the audio, as it does when listening.
  const feed = async (block) => {
    for (let i = 0; i < block.length; i += 1600) {
      listener.append(block.subarray(i, i + 1600));
      await listener.settled();
      clock += 100;
      listener.tick();
    }
  };
  const wait = (n) => { clock += n; listener.tick(); };
  return { listener, segments, cuts, states, quiets, vad, feed, wait, at: () => clock };
}

describe("createSegmentListener", () => {
  it("cuts a segment at the voice stop, keeping the lead and the stop, and hands it on at once", async () => {
    const r = rig();
    await r.feed(quiet(1000));
    await r.feed(loud(1000));
    expect(r.segments).toEqual([]);
    expect(r.listener.capturing).toBe(true);
    await r.feed(quiet(400));
    expect(r.segments.length).toBe(1);
    // Never the second of room before; the 300 ms lead, the speech and the 200 ms that ended it.
    expect(ms(r.segments[0])).toBeGreaterThanOrEqual(1400);
    expect(ms(r.segments[0])).toBeLessThan(1700);
    expect(r.states).toEqual(["capturing", "listening"]);
  });

  it("hands on what it holds so far while the person goes on, and none of it in a silence or while muted", async () => {
    const soFar = [];
    let muted = false;
    const r = rig({ onSoFar: (pcm, paused) => { if (!paused) soFar.push(ms(pcm)); }, muted: () => muted });
    await r.feed(loud(500));
    expect(soFar.length).toBe(1);
    await r.feed(loud(1500));
    expect(soFar.length).toBeGreaterThanOrEqual(4);
    expect(soFar).toEqual([...soFar].sort((a, b) => a - b));
    const told = soFar.length;
    await r.feed(quiet(400));
    muted = true;
    await r.feed(loud(1500));
    expect(soFar.length).toBe(told);
    expect(ms(r.segments[0])).toBeGreaterThan(soFar[told - 1]);
  });

  it("hands on what may be whole at the first quiet, as the start of what is cut", async () => {
    const looks = [];
    const r = rig({ onSoFar: (pcm, paused) => looks.push({ pcm, paused }) });
    await r.feed(loud(300));
    await r.feed(quiet(100));
    expect(looks.at(-1).paused).toBe(true);
    expect(r.segments).toEqual([]);
    await r.feed(quiet(300));
    const { pcm } = looks.at(-1);
    expect(looks.filter((l) => l.paused).length).toBe(1);
    expect([...r.segments[0].subarray(0, pcm.length)]).toEqual([...pcm]);
    expect(ms(r.segments[0]) - ms(pcm)).toBeLessThanOrEqual(200);
  });

  it("needs about seven frames of speech to start: a click is no segment", async () => {
    const r = rig();
    await r.feed(loud(100));
    await r.feed(quiet(1000));
    expect(r.segments).toEqual([]);
    expect(r.states).toEqual([]);
  });

  it("hands a long stretch on in short overlapping pieces while muted, and whole again once open, without what a piece carried", async () => {
    let muted = true;
    const r = rig({ muted: () => muted });
    await r.feed(quiet(500));
    await r.feed(loud(5000));
    expect(r.segments.length).toBeGreaterThanOrEqual(3);
    for (const piece of r.segments) expect(ms(piece)).toBeCloseTo(2000, -2);
    for (let i = 1; i < r.cuts.length; i++) expect(r.cuts[i] - r.cuts[i - 1]).toBeLessThanOrEqual(1100);
    const pieces = r.segments.length;
    muted = false;
    await r.feed(loud(3000));
    expect(r.segments.length).toBe(pieces);
    await r.feed(quiet(400));
    expect(r.segments.length).toBe(pieces + 1);
    // At most what followed the last piece: a second of the stretch before, the three said open, and the stop.
    expect(ms(r.segments[pieces])).toBeGreaterThanOrEqual(3000);
    expect(ms(r.segments[pieces])).toBeLessThan(4400);
  });

  it("hands a short stretch on whole while muted, and nothing for the quiet after a piece", async () => {
    const r = rig({ muted: () => true });
    await r.feed(quiet(500));
    await r.feed(loud(800));
    await r.feed(quiet(2000));
    expect(r.segments.length).toBe(1);
    expect(ms(r.segments[0])).toBeLessThan(1500);
  });

  it("does not cut on a pause shorter than the stop, and goes on in the band between the thresholds", async () => {
    const r = rig();
    await r.feed(loud(600));
    await r.feed(quiet(100));
    await r.feed(loud(600));
    await r.feed(middling(1000));
    expect(r.segments).toEqual([]);
    await r.feed(quiet(400));
    expect(r.segments.length).toBe(1);
  });

  it("keeps listening after a cut: each pause makes a segment of its own", async () => {
    const r = rig();
    await r.feed(loud(800));
    await r.feed(quiet(400));
    await r.feed(loud(800));
    await r.feed(quiet(400));
    expect(r.segments.length).toBe(2);
    expect(r.states).toEqual(["capturing", "listening", "capturing", "listening"]);
  });

  it("says the quiet once, fallbackMs after a cut, and not when speech begins before", async () => {
    const r = rig();
    await r.feed(loud(800));
    await r.feed(quiet(300));
    expect(r.segments.length).toBe(1);
    r.wait(1500);
    expect(r.quiets).toEqual([]);
    await r.feed(loud(800));
    r.wait(3000);
    expect(r.quiets).toEqual([]);
    await r.feed(quiet(300));
    expect(r.segments.length).toBe(2);
    const secondCut = r.cuts[1];
    r.wait(secondCut + 2000 - 1 - r.at());
    expect(r.quiets).toEqual([]);
    r.wait(1);
    expect(r.quiets).toEqual([secondCut + 2000]);
    r.wait(10000);
    expect(r.quiets.length).toBe(1);
  });

  it("measures the quiet on the clock, so it runs on while listening is held", async () => {
    const r = rig();
    await r.feed(loud(800));
    await r.feed(quiet(300));
    r.listener.reset();
    r.wait(2000);
    expect(r.quiets.length).toBe(1);
  });

  it("cuts a segment at the ceiling and goes on listening in a new one", async () => {
    const r = rig();
    await r.feed(loud(34000));
    expect(r.segments.length).toBe(1);
    expect(ms(r.segments[0])).toBeLessThanOrEqual(30000 + 100);
    expect(ms(r.segments[0])).toBeGreaterThanOrEqual(29900);
    await r.feed(quiet(400));
    expect(r.segments.length).toBe(2);
    expect(ms(r.segments[1])).toBeGreaterThan(3000);
  });

  it("forgets the segment in progress when reset, as while the assistant speaks", async () => {
    const r = rig();
    await r.feed(loud(1000));
    r.listener.reset();
    expect(r.vad.reset).toHaveBeenCalled();
    await r.feed(quiet(600));
    expect(r.segments).toEqual([]);
    expect(r.listener.capturing).toBe(false);
  });

  it("stops and tells when the detector fails", async () => {
    const onFailed = vi.fn();
    const r = rig({ onFailed });
    r.vad.run.mockRejectedValueOnce(new Error("gone"));
    r.listener.append(loud(100));
    await r.listener.settled();
    expect(onFailed).toHaveBeenCalledWith(expect.objectContaining({ message: "gone" }));
    await r.feed(loud(1000));
    await r.feed(quiet(400));
    expect(r.segments).toEqual([]);
  });

  describe("the onset of speech", () => {
    it("is told after about three frames of speech, well before a segment starts, and once for the stretch", async () => {
      const onOnset = vi.fn();
      const onSpeechEnd = vi.fn();
      const r = rig({ onOnset, onSpeechEnd });
      await r.feed(quiet(512));
      await r.feed(loud(200));
      expect(onOnset).toHaveBeenCalledTimes(1);
      expect(r.listener.capturing).toBe(false);
      await r.feed(loud(700));
      expect(onOnset).toHaveBeenCalledTimes(1);
      expect(r.listener.capturing).toBe(true);
      expect(onSpeechEnd).not.toHaveBeenCalled();
    });

    it("is not told for fewer frames than the onset needs", async () => {
      const onOnset = vi.fn();
      const r = rig({ onOnset });
      await r.feed(loud(32 * 2));
      await r.feed(quiet(500));
      expect(onOnset).not.toHaveBeenCalled();
    });

    it("tells the speech over when it stops short of a segment, as a cough does", async () => {
      const onOnset = vi.fn();
      const onSpeechEnd = vi.fn();
      const r = rig({ onOnset, onSpeechEnd });
      await r.feed(loud(100));
      await r.feed(quiet(500));
      expect(onOnset).toHaveBeenCalledTimes(1);
      expect(onSpeechEnd).toHaveBeenCalledTimes(1);
      expect(r.segments).toEqual([]);
    });

    it("tells the speech over when its segment is cut, before the segment is handed on, and again for the next stretch", async () => {
      const order = [];
      const r = rig({ onOnset: () => order.push("onset"), onSpeechEnd: () => order.push("end"), onSegment: () => order.push("segment") });
      await r.feed(loud(1000));
      await r.feed(quiet(400));
      await r.feed(loud(1000));
      await r.feed(quiet(400));
      expect(order).toEqual(["onset", "end", "segment", "onset", "end", "segment"]);
    });
  });
});
