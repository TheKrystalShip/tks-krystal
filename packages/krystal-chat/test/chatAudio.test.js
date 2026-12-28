import { describe, expect, it, vi } from "vitest";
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
    suspended: 0,
    gains: [],
    sources: [],
    resume() { ctx.resumed++; ctx.state = "running"; return Promise.resolve(); },
    suspend() { ctx.suspended++; ctx.state = "suspended"; return Promise.resolve(); },
    // A gain whose schedule is a record: what it was told, and the value it holds now.
    createGain() {
      const calls = [];
      const param = {
        value: 1,
        calls,
        cancelScheduledValues(at) { calls.push(["cancel", at]); },
        setValueAtTime(v, at) { calls.push(["set", v, at]); param.value = v; },
        linearRampToValueAtTime(v, at) { calls.push(["ramp", v, at]); param.value = v; },
      };
      const node = { gain: param, connected: null, connect(to) { node.connected = to; } };
      ctx.gains.push(node);
      return node;
    },
    decodeAudioData: async () => ({ duration: 1 }),
    createBufferSource() {
      const node = {
        buffer: null, connected: null, started: false, stopped: false, onended: null,
        connect(to) { node.connected = to; },
        start() { node.started = true; },
        stop() { node.stopped = true; if (node.onended) node.onended(); },
      };
      ctx.sources.push(node);
      return node;
    },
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
    // Every source meets one gain, which feeds the meter, which feeds the speakers.
    expect(ctx.gains).toHaveLength(1);
    expect(seen[0]).toBe(ctx.gains[0]);
    expect(seen[1]).toBe(ctx.gains[0]);
    expect(ctx.gains[0].connected).toBe(ctx.analysers[0]);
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

describe("the chat's playback control", () => {
  const rig = (state = "running") => {
    const ctx = fakeContext(state);
    const audio = createChatAudio({ create: () => ctx });
    audio.route({ connect() {} });
    return { ctx, audio, gain: () => ctx.gains[0].gain };
  };
  const lastRamp = (gain) => [...gain.calls].reverse().find((c) => c[0] === "ramp");

  it("ducks to a fifth over about 80 ms, and restores to full over about 300 ms", () => {
    const { audio, gain, ctx } = rig();
    ctx.currentTime = 10;
    audio.duck();
    expect(lastRamp(gain())).toEqual(["ramp", 0.2, 10.08]);
    ctx.currentTime = 11;
    audio.restore();
    const [, to, at] = lastRamp(gain());
    expect(to).toBe(1);
    expect(at).toBeCloseTo(11.3, 5);
  });

  it("starts a ramp from where the gain stands, dropping the one before it", () => {
    const { audio, gain, ctx } = rig();
    audio.duck();
    gain().value = 0.6;
    ctx.currentTime = 0.04;
    audio.restore();
    const calls = gain().calls.slice(-3);
    expect(calls[0]).toEqual(["cancel", 0.04]);
    expect(calls[1]).toEqual(["set", 0.6, 0.04]);
    expect(calls[2][0]).toBe("ramp");
  });

  it("counts a registered voice as playing while it is active, and stops it", () => {
    const { audio } = rig();
    let active = true;
    let stops = 0;
    const off = audio.register({ stop: () => { stops++; active = false; }, active: () => active });
    expect(audio.playing()).toBe(true);
    audio.stop();
    expect(stops).toBe(1);
    expect(audio.playing()).toBe(false);
    off();
  });

  it("makes the graph whole when it stops: full gain", () => {
    const { audio, gain } = rig();
    audio.duck();
    gain().value = 0.2;
    audio.stop();
    expect(gain().value).toBe(1);
  });

  it("plays a clip through the graph, resolving when it ends, and ends it on stop", async () => {
    const { audio, ctx } = rig();
    let done = false;
    const played = audio.playClip(new ArrayBuffer(8)).then(() => { done = true; });
    await vi.waitFor(() => expect(ctx.sources).toHaveLength(1));
    expect(ctx.sources[0].started).toBe(true);
    expect(ctx.sources[0].connected).toBe(ctx.gains[0]);
    expect(audio.playing()).toBe(true);
    await Promise.resolve();
    expect(done).toBe(false);
    audio.stop();
    await played;
    expect(ctx.sources[0].stopped).toBe(true);
    expect(audio.playing()).toBe(false);
  });

  it("ends the clip before when another starts", async () => {
    const { audio, ctx } = rig();
    const first = audio.playClip(new ArrayBuffer(8));
    await vi.waitFor(() => expect(ctx.sources).toHaveLength(1));
    const second = audio.playClip(new ArrayBuffer(8));
    await first;
    expect(ctx.sources[0].stopped).toBe(true);
    await vi.waitFor(() => expect(ctx.sources).toHaveLength(2));
    audio.stopClip();
    await second;
  });
});

describe("the speaker", () => {
  it("is the one that was chosen, before the first sound and after", () => {
    const ctx = Object.assign(fakeContext(), { setSinkId: vi.fn(() => Promise.reject(new Error("it is gone"))) });
    const audio = createChatAudio({ create: () => /** @type {any} */ (ctx) });
    audio.speaker("headphones");
    expect(ctx.setSinkId).not.toHaveBeenCalled();
    audio.context();
    expect(ctx.setSinkId).toHaveBeenLastCalledWith("headphones");
    audio.speaker("");
    expect(ctx.setSinkId).toHaveBeenLastCalledWith("");
  });
});

describe("a spoken reply", () => {
  it("offers the loudness of what is heard, 0 while nothing plays", async () => {
    const { createSpokenReply } = await import("../src/chat/spokenReply.js");
    expect(createSpokenReply().level()).toBe(0);
  });

  it("says the words of each sentence as it begins to be heard, and not before", async () => {
    const { chatAudio } = await import("../src/chat/chatAudio.js");
    const { createSpokenReply } = await import("../src/chat/spokenReply.js");
    const sources = [];
    const ctx = {
      destination: {}, decodeAudioData: () => Promise.resolve({}),
      createBufferSource: () => { const source = { connect: () => {}, start: () => {}, stop: () => {}, onended: () => {} }; sources.push(source); return source; },
    };
    vi.spyOn(chatAudio, "context").mockReturnValue(/** @type {any} */ (ctx));
    vi.spyOn(chatAudio, "route").mockReturnValue(true);
    const heard = [];
    const reply = createSpokenReply({ onSentence: (words) => heard.push(words) });
    reply.push({ mime: "audio/wav", data: btoa("one"), sentence: "The first." });
    reply.push({ mime: "audio/wav", data: btoa("two"), sentence: "The second." });
    await vi.waitFor(() => expect(sources).toHaveLength(1));
    expect(heard).toEqual(["The first."]);
    sources[0].onended();
    await vi.waitFor(() => expect(heard).toEqual(["The first.", "The second."]));
    vi.restoreAllMocks();
  });
});
