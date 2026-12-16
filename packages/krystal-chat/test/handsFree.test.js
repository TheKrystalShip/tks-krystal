import { describe, expect, it } from "vitest";
import { micMeter, ticksOn } from "../src/lib/handsFree.js";

describe("ticksOn", () => {
  it("ticks as the person begins to speak and as the utterance is handed to be read", () => {
    expect(ticksOn("listening", "capturing")).toBe(true);
    expect(ticksOn("capturing", "reading")).toBe(true);
  });

  it("is quiet on the way in, on the way back to listening and on no change", () => {
    expect(ticksOn("off", "starting")).toBe(false);
    expect(ticksOn("starting", "listening")).toBe(false);
    expect(ticksOn("reading", "listening")).toBe(false);
    expect(ticksOn("capturing", "capturing")).toBe(false);
    expect(ticksOn("listening", "denied")).toBe(false);
  });
});

// An analyser that hands out a constant signal of `amp`, set between reads.
function fakeAnalyser() {
  const a = { fftSize: 64, amp: 0, getFloatTimeDomainData(out) { out.fill(a.amp); } };
  return a;
}

describe("micMeter", () => {
  it("reads 0 below the voiced gate, whatever the scale", () => {
    const analyser = fakeAnalyser();
    let now = 0;
    const read = micMeter(analyser, () => now);
    analyser.amp = 0.005;
    expect(read()).toBe(0);
  });

  it("measures against the loudest moment of the last few seconds, never below its floor", () => {
    const analyser = fakeAnalyser();
    let now = 0;
    const read = micMeter(analyser, () => now);
    analyser.amp = 0.02;
    expect(read()).toBeCloseTo(0.5, 5);
    now += 0.1; analyser.amp = 0.2;
    expect(read()).toBe(1);
    now += 0.1; analyser.amp = 0.1;
    expect(read()).toBeGreaterThan(0.45);
    expect(read()).toBeLessThan(0.55);
    now += 30; analyser.amp = 0.02;
    expect(read()).toBeCloseTo(0.5, 2);
  });

  it("shares one measurement between two reads at the same moment", () => {
    const analyser = fakeAnalyser();
    const read = micMeter(analyser, () => 1);
    analyser.amp = 0.03;
    const first = read();
    analyser.amp = 0.2;
    expect(read()).toBe(first);
  });
});
