import { describe, expect, it } from "vitest";
import { createChatAudio, LOUD } from "../src/chat/chatAudio.js";

// A context whose analyser reports `samples`, and whose clock a test moves.
function fakeContext(state = "running") {
  const ctx = {
    state,
    currentTime: 0,
    destination: { name: "speakers" },
    samples: [],
    analysers: [],
    resumed: 0,
    resume() { ctx.resumed++; ctx.state = "running"; return Promise.resolve(); },
    createAnalyser() {
      const node = {
        fftSize: 0,
        connected: null,
        connect(to) { node.connected = to; },
        getFloatTimeDomainData(into) { into.fill(0); ctx.samples.forEach((v, i) => { into[i] = v; }); },
      };
      ctx.analysers.push(node);
      return node;
    },
  };
  return ctx;
}

const square = (amplitude, n = 1024) => Array.from({ length: n }, (_, i) => (i % 2 ? amplitude : -amplitude));

describe("the chat's audio graph", () => {
  it("measures the RMS of what plays, as a share of LOUD, capped at 1", () => {
    const ctx = fakeContext();
    const audio = createChatAudio({ create: () => ctx });
    audio.route({ connect() {} });
    ctx.samples = square(LOUD / 2);
    expect(audio.level()).toBeCloseTo(0.5, 5);
    ctx.currentTime = 1;
    ctx.samples = square(1);
    expect(audio.level()).toBe(1);
    ctx.currentTime = 2;
    ctx.samples = [];
    expect(audio.level()).toBe(0);
  });

  it("answers a second read in the same frame with the same measurement", () => {
    const ctx = fakeContext();
    const audio = createChatAudio({ create: () => ctx });
    audio.route({ connect() {} });
    ctx.samples = square(LOUD / 4);
    const first = audio.level();
    ctx.samples = square(LOUD);
    expect(audio.level()).toBe(first);
    ctx.currentTime = 0.02;
    expect(audio.level()).toBe(1);
  });

  it("routes every source through the one meter into the speakers", () => {
    const ctx = fakeContext();
    const audio = createChatAudio({ create: () => ctx });
    const seen = [];
    const source = { connect: (to) => seen.push(to) };
    expect(audio.route(source)).toBe(true);
    audio.route({ connect: (to) => seen.push(to) });
    expect(ctx.analysers).toHaveLength(1);
    expect(seen[0]).toBe(ctx.analysers[0]);
    expect(seen[1]).toBe(ctx.analysers[0]);
    expect(ctx.analysers[0].connected).toBe(ctx.destination);
  });

  it("reads 0 while nothing is routed or the context is not running", () => {
    const ctx = fakeContext("suspended");
    const audio = createChatAudio({ create: () => ctx });
    expect(audio.level()).toBe(0);
    audio.route({ connect() {} });
    ctx.samples = square(1);
    expect(audio.level()).toBe(0);
  });

  it("arms by creating and resuming the context", async () => {
    const ctx = fakeContext("suspended");
    let made = 0;
    const audio = createChatAudio({ create: () => { made++; return ctx; } });
    expect(await audio.arm()).toBe(true);
    await audio.arm();
    expect(made).toBe(1);
    expect(ctx.resumed).toBe(1);
  });

  it("says no audio, and connects nothing, on a page without a context", async () => {
    const audio = createChatAudio({ create: () => null });
    expect(await audio.arm()).toBe(false);
    expect(audio.route({ connect() { throw new Error("connected"); } })).toBe(false);
    expect(audio.level()).toBe(0);
  });
});

describe("a spoken reply", () => {
  it("offers the loudness of what is heard, 0 while nothing plays", async () => {
    const { createSpokenReply } = await import("../src/chat/spokenReply.js");
    expect(createSpokenReply().level()).toBe(0);
  });
});
