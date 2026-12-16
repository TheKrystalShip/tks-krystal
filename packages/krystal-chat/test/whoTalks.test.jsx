import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { WHO_TALKS, assistantTalks, personTalks, useWhoTalks } from "../src/chat/whoTalks.js";

describe("the choice of who talks", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => { cleanup(); localStorage.clear(); });

  it("offers four choices, and says who talks in each", () => {
    expect(WHO_TALKS.map((w) => w.label)).toEqual(["We both type", "I type, you talk", "I talk, you type", "We both talk"]);
    expect(WHO_TALKS.map((w) => [personTalks(w.value), assistantTalks(w.value)])).toEqual([[false, false], [false, true], [true, false], [true, true]]);
  });

  it("is that we both type until the person chooses, and is kept per person", () => {
    const { result } = renderHook(({ person }) => useWhoTalks(person), { initialProps: { person: "ada" } });
    expect(result.current[0]).toBe("both-type");
    act(() => result.current[1]("i-talk"));
    expect(result.current[0]).toBe("i-talk");
    const again = renderHook(() => useWhoTalks("ada"));
    expect(again.result.current[0]).toBe("i-talk");
    const other = renderHook(() => useWhoTalks("grace"));
    expect(other.result.current[0]).toBe("both-type");
  });

  it("follows the person when another signs in, and keeps nothing for nobody", () => {
    localStorage.setItem("krystal:chat:who-talks:grace", "both-talk");
    const { result, rerender } = renderHook(({ person }) => useWhoTalks(person), { initialProps: { person: "ada" } });
    rerender({ person: "grace" });
    expect(result.current[0]).toBe("both-talk");
    rerender({ person: null });
    act(() => result.current[1]("you-talk"));
    expect(Object.keys(localStorage)).toEqual(["krystal:chat:who-talks:grace"]);
  });

  it("reads a stored value that is none of the four as the default, and drops the retired talk-over key", () => {
    localStorage.setItem("krystal:chat:who-talks:ada", "loud");
    localStorage.setItem("krystal:voice:talk-over:ada", "pause");
    const { result } = renderHook(() => useWhoTalks("ada"));
    expect(result.current[0]).toBe("both-type");
    expect(localStorage.getItem("krystal:voice:talk-over:ada")).toBeNull();
  });
});
