import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTalkOver, TALK_OVER_RESTORE_MS, useTalkOverMode } from "../src/chat/talkOver.js";

// The graph as a record of what was asked of it, with a flag a test sets for whether anything plays.
const fakeAudio = (playing = true) => {
  const calls = [];
  const audio = {
    isPlaying: playing,
    calls,
    playing: () => audio.isPlaying,
    duck: () => calls.push("duck"),
    restore: () => calls.push("restore"),
    pause: () => calls.push("pause"),
    resume: () => calls.push("resume"),
    stop: () => calls.push("stop"),
  };
  return audio;
};

// A clock a test moves: timers fire when it is advanced past them.
const fakeClock = () => {
  let now = 0;
  let next = 0;
  const pending = new Map();
  return {
    timers: {
      set: (fn, ms) => { pending.set(++next, { fn, at: now + ms }); return next; },
      clear: (id) => { pending.delete(id); },
    },
    advance(ms) {
      now += ms;
      for (const [id, t] of [...pending]) if (t.at <= now) { pending.delete(id); t.fn(); }
    },
    get waiting() { return pending.size; },
  };
};

const rig = (mode = "duck", playing = true) => {
  const audio = fakeAudio(playing);
  const clock = fakeClock();
  const talk = createTalkOver({ audio, mode: () => mode, timers: clock.timers });
  return { audio, clock, talk };
};

describe("a voice that is talked over", () => {
  it("ducks on the onset by default, and pauses when the person chose to pause it", () => {
    const ducking = rig("duck");
    ducking.talk.onset();
    expect(ducking.audio.calls).toEqual(["duck"]);
    expect(ducking.talk.engaged).toBe(true);
    const pausing = rig("pause");
    pausing.talk.onset();
    expect(pausing.audio.calls).toEqual(["pause"]);
  });

  it("does nothing on an onset while nothing plays", () => {
    const r = rig("duck", false);
    r.talk.onset();
    r.talk.speechEnd();
    expect(r.audio.calls).toEqual([]);
    expect(r.talk.engaged).toBe(false);
    expect(r.talk.outcome("stop")).toBeNull();
    expect(r.clock.waiting).toBe(0);
  });

  it("steps aside once for speech that goes on, and reads the choice when it steps aside", () => {
    let mode = "duck";
    const audio = fakeAudio();
    const talk = createTalkOver({ audio, mode: () => mode, timers: fakeClock().timers });
    talk.onset();
    mode = "pause";
    talk.onset();
    expect(audio.calls).toEqual(["duck"]);
  });

  it.each(["stop", "cancel", "close", "answer", "turn", "steer", "question", "command", "settled"])("stops it when the speech became %s", (became) => {
    const r = rig();
    r.talk.onset();
    r.talk.speechEnd();
    expect(r.talk.outcome(became)).toBe("stop");
    expect(r.audio.calls).toEqual(["duck", "stop"]);
    expect(r.talk.engaged).toBe(false);
    expect(r.clock.waiting).toBe(0);
  });

  it("stops it on repeat, for the page to read again what was asked for", () => {
    const r = rig();
    r.talk.onset();
    expect(r.talk.outcome("repeat")).toBe("stop");
    expect(r.audio.calls).toEqual(["duck", "stop"]);
  });

  it.each(["empty", "unclear"])("brings it back when the speech became %s: the gain rises, or the context resumes", (became) => {
    const ducked = rig("duck");
    ducked.talk.onset();
    expect(ducked.talk.outcome(became)).toBe("restore");
    expect(ducked.audio.calls).toEqual(["duck", "restore"]);
    const paused = rig("pause");
    paused.talk.onset();
    paused.talk.outcome(became);
    expect(paused.audio.calls).toEqual(["pause", "resume"]);
    expect(paused.talk.engaged).toBe(false);
  });

  it("keeps it out of the way on pending, and brings it back if nothing decides in time", () => {
    const r = rig();
    r.talk.onset();
    r.talk.speechEnd();
    r.clock.advance(TALK_OVER_RESTORE_MS - 1);
    expect(r.talk.outcome("pending")).toBe("hold");
    expect(r.audio.calls).toEqual(["duck"]);
    // The wait starts again from the outcome that held it.
    r.clock.advance(TALK_OVER_RESTORE_MS - 1);
    expect(r.audio.calls).toEqual(["duck"]);
    r.clock.advance(1);
    expect(r.audio.calls).toEqual(["duck", "restore"]);
    expect(r.talk.engaged).toBe(false);
  });

  it("brings it back when no outcome follows the end of the speech, as for a cough that was never a segment", () => {
    const r = rig();
    r.talk.onset();
    r.talk.speechEnd();
    r.clock.advance(TALK_OVER_RESTORE_MS - 1);
    expect(r.audio.calls).toEqual(["duck"]);
    r.clock.advance(1);
    expect(r.audio.calls).toEqual(["duck", "restore"]);
  });

  it("resumes a paused voice at the timeout", () => {
    const r = rig("pause");
    r.talk.onset();
    r.talk.speechEnd();
    r.clock.advance(TALK_OVER_RESTORE_MS);
    expect(r.audio.calls).toEqual(["pause", "resume"]);
  });

  it("does not bring it back while the person is still speaking: a new onset cancels the wait", () => {
    const r = rig();
    r.talk.onset();
    r.talk.speechEnd();
    r.clock.advance(TALK_OVER_RESTORE_MS - 100);
    r.talk.onset();
    r.clock.advance(TALK_OVER_RESTORE_MS * 2);
    expect(r.audio.calls).toEqual(["duck"]);
  });

  it("has a restore delay of a few seconds, and lets go on cancel", () => {
    expect(TALK_OVER_RESTORE_MS).toBeGreaterThanOrEqual(2000);
    expect(TALK_OVER_RESTORE_MS).toBeLessThanOrEqual(6000);
    const r = rig();
    r.talk.onset();
    r.talk.cancel();
    expect(r.audio.calls).toEqual(["duck", "restore"]);
    expect(r.talk.engaged).toBe(false);
  });
});

describe("the choice of what a voice does when talked over", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => { cleanup(); localStorage.clear(); });

  it("is to lower it until the person chooses, and is kept per person", () => {
    const { result } = renderHook(({ person }) => useTalkOverMode(person), { initialProps: { person: "ada" } });
    expect(result.current[0]).toBe("duck");
    act(() => result.current[1]("pause"));
    expect(result.current[0]).toBe("pause");
    expect(localStorage.getItem("krystal:voice:talk-over:ada")).toBe("pause");
    const again = renderHook(({ person }) => useTalkOverMode(person), { initialProps: { person: "ada" } });
    expect(again.result.current[0]).toBe("pause");
    const other = renderHook(({ person }) => useTalkOverMode(person), { initialProps: { person: "grace" } });
    expect(other.result.current[0]).toBe("duck");
  });

  it("follows the person when another signs in, and keeps nothing for nobody", () => {
    localStorage.setItem("krystal:voice:talk-over:grace", "pause");
    const { result, rerender } = renderHook(({ person }) => useTalkOverMode(person), { initialProps: { person: "ada" } });
    expect(result.current[0]).toBe("duck");
    rerender({ person: "grace" });
    expect(result.current[0]).toBe("pause");
    rerender({ person: null });
    act(() => result.current[1]("pause"));
    expect(Object.keys(localStorage)).toEqual(["krystal:voice:talk-over:grace"]);
  });

  it("reads a stored value that is neither as the default", () => {
    localStorage.setItem("krystal:voice:talk-over:ada", "loud");
    const { result } = renderHook(() => useTalkOverMode("ada"));
    expect(result.current[0]).toBe("duck");
  });
});
