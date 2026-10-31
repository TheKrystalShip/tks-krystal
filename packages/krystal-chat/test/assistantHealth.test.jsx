import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { Chat, HEALTH_INTERVAL_MS, assistantHealthOf } from "@thekrystalship/krystal-chat";

const answering = (...answers) => {
  const health = vi.fn();
  for (const a of answers) health.mockImplementationOnce(() => (a instanceof Error ? Promise.reject(a) : Promise.resolve(a)));
  return { health };
};
const ok = { status: "ok", registered: true, profile: "h" };

afterEach(() => { cleanup(); vi.useRealTimers(); });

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
