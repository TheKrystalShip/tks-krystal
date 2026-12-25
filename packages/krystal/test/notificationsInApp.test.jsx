import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NotificationSettings, pushBrowser } from "@thekrystalship/krystal";

const KEY = "the-site-key";
const SUBSCRIPTION = { endpoint: "https://push.example/phone", keys: { p256dh: "p", auth: "a" }, key: KEY };

/** The shell's side of the bridge: it answers a request to subscribe with an event, as the app does. */
function app({ state = "ready", granted = true, subscription = null, error = null } = {}) {
  const has = { state, granted, subscription };
  window.TksShell = {
    push: vi.fn(() => JSON.stringify(has)),
    pushSubscribe: vi.fn(() => {
      if (!error) Object.assign(has, { granted: true, subscription: SUBSCRIPTION });
      window.dispatchEvent(new CustomEvent("tksshell:push", { detail: error ? { error } : { subscription: SUBSCRIPTION } }));
    }),
    pushSettings: vi.fn(),
  };
  return has;
}

const server = () => {
  const endpoints = [];
  return {
    kinds: async () => ({ kinds: [] }),
    preferences: async () => ({ kinds: {} }),
    pushKey: async () => ({ publicKey: KEY, enabled: true }),
    devices: async () => ({ endpoints: [...endpoints] }),
    subscribe: vi.fn(async ({ endpoint }) => { endpoints.push(endpoint); }),
    unsubscribe: vi.fn(async (endpoint) => { endpoints.splice(endpoints.indexOf(endpoint), 1); }),
  };
};

afterEach(() => { cleanup(); delete window.TksShell; });

describe("pushBrowser in an app on the shell", () => {
  it("answers for the app, and an app without the feature cannot", () => {
    app({ granted: false });
    expect(pushBrowser.support()).toEqual({ state: "ready", canPrompt: true, app: true });
    app({ state: "denied", granted: false });
    expect(pushBrowser.support()).toEqual({ state: "denied", canPrompt: false, app: true });
    window.TksShell = {};
    expect(pushBrowser.support()).toEqual({ state: "unsupported", canPrompt: false, app: true });
    delete window.TksShell;
    expect(pushBrowser.support().app).toBe(false);
  });

  it("counts a subscription only while the person lets the app notify them", async () => {
    app({ subscription: SUBSCRIPTION });
    expect(await pushBrowser.currentEndpoint()).toBe(SUBSCRIPTION.endpoint);
    app({ subscription: SUBSCRIPTION, granted: false });
    expect(await pushBrowser.currentEndpoint()).toBeNull();
  });

  it("says in the app's words why it did not subscribe", async () => {
    app({ granted: false, error: "The phone doesn't let this app notify you." });
    await expect(pushBrowser.acquire(KEY)).rejects.toThrow("The phone doesn't let this app notify you.");
  });
});

describe("NotificationSettings in an app on the shell", () => {
  it("switches the phone on and off", async () => {
    const user = userEvent.setup();
    app({ granted: false });
    const client = server();
    render(<NotificationSettings client={client} />);
    await user.click(await screen.findByRole("switch", { name: "Notify this phone" }));
    expect(window.TksShell.pushSubscribe).toHaveBeenCalledWith(KEY);
    expect(client.subscribe).toHaveBeenCalledWith({ endpoint: SUBSCRIPTION.endpoint, p256dh: "p", auth: "a" });
    expect(await screen.findByRole("switch", { name: "Notify this phone", checked: true })).toBeTruthy();
    await user.click(screen.getByRole("switch"));
    expect(await screen.findByRole("switch", { checked: false })).toBeTruthy();
    expect(client.unsubscribe).toHaveBeenCalledWith(SUBSCRIPTION.endpoint);
  });

  it("opens the phone's settings when it was refused, and looks again when the person comes back", async () => {
    const user = userEvent.setup();
    const has = app({ state: "denied", granted: false });
    render(<NotificationSettings client={server()} />);
    await user.click(await screen.findByRole("button", { name: "Open settings" }));
    expect(window.TksShell.pushSettings).toHaveBeenCalled();
    Object.assign(has, { state: "ready", granted: true });
    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(await screen.findByRole("switch", { name: "Notify this phone" })).toBeTruthy();
  });

  it("points at a browser when the app cannot", async () => {
    window.TksShell = {};
    render(<NotificationSettings client={server()} />);
    expect(await screen.findByText("This app can’t receive notifications")).toBeTruthy();
    expect(screen.queryByRole("switch")).toBeNull();
  });
});
