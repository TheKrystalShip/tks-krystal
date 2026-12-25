import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { Chat, HEALTH_INTERVAL_MS, assistantHealthOf } from "@thekrystalship/krystal-chat";

const answering = (...answers) => {
  const health = vi.fn();
  for (const a of answers) health.mockImplementationOnce(() => (a instanceof Error ? Promise.reject(a) : Promise.resolve(a)));
  return { health };
};
const ok = { status: "ok", registered: true, profile: "h" };

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });

describe("the standing of an assistant", () => {
  beforeEach(() => vi.useFakeTimers());

  it("is checking until the first answer, then connected when the profile is registered", async () => {
    const client = answering(ok);
    const standing = assistantHealthOf(client);
    expect(standing.getState().state).toBe("checking");
    const stop = standing.watch();
    expect(standing.getState().state).toBe("checking");
    await vi.advanceTimersByTimeAsync(0);
    expect(standing.getState().state).toBe("connected");
    stop();
  });

  it("is unavailable when the assistant does not answer, answers unregistered, or answers anything but ok", async () => {
    for (const answer of [new Error("down"), { status: "ok", registered: false }, { status: "starting", registered: true }, null]) {
      const standing = assistantHealthOf(answering(answer));
      const stop = standing.watch();
      await vi.advanceTimersByTimeAsync(0);
      expect(standing.getState().state).toBe("unavailable");
      stop();
    }
  });

  it("asks again on the cadence and on the tab coming back into view, and follows what it learns", async () => {
    const client = answering(ok, new Error("down"), ok, ok);
    const standing = assistantHealthOf(client);
    const stop = standing.watch();
    await vi.advanceTimersByTimeAsync(0);
    expect(standing.getState().state).toBe("connected");
    await vi.advanceTimersByTimeAsync(HEALTH_INTERVAL_MS);
    expect(client.health).toHaveBeenCalledTimes(2);
    expect(standing.getState().state).toBe("unavailable");
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(0);
    expect(client.health).toHaveBeenCalledTimes(3);
    expect(standing.getState().state).toBe("connected");
    stop();
  });

  it("is one question and one timer however many watch, and stops with the last", async () => {
    const client = answering(ok, ok, ok);
    const standing = assistantHealthOf(client);
    expect(assistantHealthOf(client)).toBe(standing);
    const first = standing.watch();
    const second = standing.watch();
    await vi.advanceTimersByTimeAsync(0);
    expect(client.health).toHaveBeenCalledTimes(1);
    first();
    first();
    await vi.advanceTimersByTimeAsync(HEALTH_INTERVAL_MS);
    expect(client.health).toHaveBeenCalledTimes(2);
    second();
    expect(standing.getState().state).toBe("checking");
    await vi.advanceTimersByTimeAsync(HEALTH_INTERVAL_MS * 3);
    expect(client.health).toHaveBeenCalledTimes(2);
  });

  // An assistant that is down until `up.value` turns true, with the seconds at which it was asked.
  const downUntilUp = () => {
    const up = { value: false };
    const start = Date.now();
    const at = [];
    const health = () => { at.push((Date.now() - start) / 1000); return up.value ? Promise.resolve(ok) : Promise.reject(new Error("down")); };
    return { client: { health }, up, at };
  };
  const see = (state) => {
    vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
    document.dispatchEvent(new Event("visibilitychange"));
  };

  it("asks again after 1, 2, 4, 8 and 16 seconds while unavailable, then on the cadence, and on the cadence once it is back", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const { client, up, at } = downUntilUp();
    const standing = assistantHealthOf(client);
    const stop = standing.watch();
    await vi.advanceTimersByTimeAsync(91_000);
    expect(at).toEqual([0, 1, 3, 7, 15, 31, 61, 91]);
    up.value = true;
    await vi.advanceTimersByTimeAsync(30_000);
    expect(standing.getState().state).toBe("connected");
    await vi.advanceTimersByTimeAsync(59_000);
    expect(at.slice(8)).toEqual([121, 151]);
    // Down again: the waits start over.
    up.value = false;
    await vi.advanceTimersByTimeAsync(4_000);
    expect(at.slice(10)).toEqual([181, 182, 184]);
    stop();
  });

  it("cuts each wait by up to a quarter at random, and none while the assistant answers", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0.8);
    const { client, up, at } = downUntilUp();
    const stop = assistantHealthOf(client).watch();
    await vi.advanceTimersByTimeAsync(2_500);
    expect(at).toEqual([0, 0.8, 2.4]);
    up.value = true;
    await vi.advanceTimersByTimeAsync(33_200);
    expect(at.slice(3)).toEqual([5.6, 35.6]);
    stop();
  });

  it("asks on the cadence alone while the tab is hidden, and starts over when it is seen again", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const { client, at } = downUntilUp();
    const stop = assistantHealthOf(client).watch();
    await vi.advanceTimersByTimeAsync(4_000);
    expect(at).toEqual([0, 1, 3]);
    see("hidden");
    await vi.advanceTimersByTimeAsync(66_000);
    expect(at.slice(3)).toEqual([34, 64]);
    see("visible");
    await vi.advanceTimersByTimeAsync(3_000);
    expect(at.slice(5)).toEqual([70, 71, 73]);
    stop();
  });

  it("drops an answer that arrives after the last watcher left", async () => {
    let answer;
    const client = { health: vi.fn(() => new Promise((resolve) => { answer = resolve; })) };
    const standing = assistantHealthOf(client);
    const stop = standing.watch();
    stop();
    answer(ok);
    await vi.advanceTimersByTimeAsync(0);
    expect(standing.getState().state).toBe("checking");
  });
});

describe("the chat's badge", () => {
  const host = { id: "a", name: "Assistant" };
  const withHealth = (health) => new Proxy({ health }, {
    get: (target, prop) => (prop in target ? target[prop] : prop === "declines" || prop === "then" ? undefined : () => new Promise(() => {})),
  });
  const draw = (client, extra = {}) => render(
    <Chat docked user={{ userId: "p" }} assistantHost={host} clientFor={() => client} authed {...extra} />,
  );

  it("says Unavailable when /health says the harness has no profile", async () => {
    draw(withHealth(() => Promise.resolve({ status: "ok", registered: false })));
    await screen.findByText("Unavailable");
  });

  it("says Unavailable when /health cannot be reached", async () => {
    draw(withHealth(() => Promise.reject(new Error("down"))));
    await screen.findByText("Unavailable");
  });

  it("shows no badge once connected, and the site cannot pass a standing of its own", async () => {
    draw(withHealth(() => Promise.resolve(ok)), { connection: { tone: "danger", label: "Made up", usable: false } });
    await waitFor(() => expect(screen.queryByText("Connecting")).toBeNull());
    expect(screen.queryByText("Made up")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("words the badge in the site's language", async () => {
    draw(withHealth(() => Promise.reject(new Error("down"))), { connectionLabels: { checking: "Conectando", unavailable: "No disponible" } });
    await screen.findByText("No disponible");
  });

  it("says No assistant when none is addressed", () => {
    render(<Chat docked user={{ userId: "p" }} clientFor={() => withHealth(() => Promise.resolve(ok))} authed />);
    expect(screen.getByText("No assistant")).toBeTruthy();
  });
});
