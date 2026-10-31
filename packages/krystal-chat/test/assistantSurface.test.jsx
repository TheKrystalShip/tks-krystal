import React from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AssistantPageSlot, AssistantSurface, HANDOFF_MS, askAssistant, useAssistantSurface } from "@thekrystalship/krystal-chat";
import { settleAsk, useAskRequest } from "../src/assistant/assistantAsk.js";

/** The chat stands in as a component that counts its mounts and shows the frame the surface decided. */
function Probe({ frame, mounts }) {
  React.useEffect(() => { mounts.count += 1; }, [mounts]);
  return (
    <div data-testid="chat" data-layout={frame.layout} data-framed={String(frame.framed)} data-docked={String(frame.docked)}
      data-seed={frame.seed ? frame.seed.prompt : ""} data-handoff={frame.handoff ? frame.handoff.text : ""} />
  );
}

function Site({ options, mounts, unreachable, onSurface }) {
  const surface = useAssistantSurface({ storageKey: "test:dock", ...options });
  onSurface(surface);
  return (
    <div data-testid="shell" data-push={surface.dockPush}>
      <div data-testid="main">{options.onPage ? <AssistantPageSlot surface={surface} className="site-chat" /> : "a page"}</div>
      <AssistantSurface surface={surface} unreachable={unreachable}
        renderChat={(frame) => <Probe frame={frame} mounts={mounts} />} />
    </div>
  );
}

let width;
beforeEach(() => {
  localStorage.clear();
  width = 1280;
  Object.defineProperty(window, "innerWidth", { configurable: true, get: () => width });
  settleAsk(null);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  document.body.innerHTML = "";
});

function mount(options = {}, extra = {}) {
  const mounts = { count: 0 };
  let surface;
  const view = render(<Site options={{ available: true, ...options }} mounts={mounts} onSurface={(s) => { surface = s; }} {...extra} />);
  const update = (next, more = {}) => view.rerender(<Site options={{ available: true, ...options, ...next }} mounts={mounts} onSurface={(s) => { surface = s; }} {...extra} {...more} />);
  return { mounts, surface: () => surface, update, view };
}

describe("the assistant's page slot", () => {
  it("is not the reading-measure page beside the chat, so the chat takes no inset of that page's", () => {
    mount({ onPage: true });
    const slot = document.querySelector(".site-chat");
    expect(slot.classList.contains("k-assistant-slot")).toBe(true);
    expect(slot.classList.contains("k-assistant-page")).toBe(false);
  });
});

describe("the assistant surface: where the one chat stands", () => {
  it("draws the launcher and no chat until the assistant is opened", () => {
    const site = mount();
    expect(screen.getByRole("button", { name: "Open assistant" })).toBeTruthy();
    expect(screen.queryByTestId("chat")).toBeNull();
    expect(site.mounts.count).toBe(0);
  });

  it("draws nothing without an assistant", () => {
    mount({ available: false });
    expect(screen.queryByRole("button", { name: "Open assistant" })).toBeNull();
    expect(document.querySelector(".k-assistant-dock")).toBeNull();
  });

  it("mounts no chat on the assistant's page without an assistant", () => {
    const site = mount({ available: false, onPage: true });
    expect(screen.queryByTestId("chat")).toBeNull();
    expect(site.mounts.count).toBe(0);
    expect(site.surface().onPage).toBe(false);
  });

  it("opens the chat in the dock from the launcher, as a panel", () => {
    mount();
    act(() => screen.getByRole("button", { name: "Open assistant" }).click());
    const chat = screen.getByTestId("chat");
    expect(chat.closest(".k-assistant-dock")).not.toBeNull();
    expect(chat.dataset.layout).toBe("panel");
    expect(chat.dataset.framed).toBe("false");
    expect(screen.queryByRole("button", { name: "Open assistant" })).toBeNull();
  });

  it("moves the one chat between the dock and the page without mounting it again", () => {
    const site = mount();
    act(() => site.surface().dock.setOpen(true));
    expect(site.mounts.count).toBe(1);
    site.update({ onPage: true });
    const chat = screen.getByTestId("chat");
    expect(chat.closest(".site-chat.k-assistant-slot")).not.toBeNull();
    expect(chat.dataset.layout).toBe("page");
    expect(chat.dataset.framed).toBe("true");
    expect(document.querySelector(".k-assistant-dock")).toBeNull();
    site.update({ onPage: false });
    expect(screen.getByTestId("chat").closest(".k-assistant-dock")).not.toBeNull();
    expect(site.mounts.count).toBe(1);
  });

  it("keeps the chat mounted, parked, when neither shows it", () => {
    const site = mount();
    act(() => site.surface().dock.setOpen(true));
    act(() => site.surface().dock.setOpen(false));
    expect(screen.getByTestId("chat").closest("[hidden]")).not.toBeNull();
    expect(site.mounts.count).toBe(1);
  });

  it("frames the page chat on a phone only when asked to", () => {
    width = 400;
    const site = mount({ onPage: true, framePage: "phone" });
    expect(screen.getByTestId("chat").dataset.framed).toBe("true");
    width = 1280;
    act(() => window.dispatchEvent(new Event("resize")));
    expect(screen.getByTestId("chat").dataset.framed).toBe("false");
    site.update({ framePage: "always" });
    expect(screen.getByTestId("chat").dataset.framed).toBe("true");
  });

  it("says how far a pinned, open dock pushes the page", () => {
    width = 1600;
    const site = mount();
    expect(site.surface().dockPush).toBe(0);
    act(() => site.surface().dock.setOpen(true));
    act(() => site.surface().dock.setPin(true));
    expect(site.surface().dockPush).toBe(site.surface().dock.width);
  });

  it("restores an open dock on a wide screen, unless it was last closed", () => {
    mount({ autoOpen: true });
    expect(screen.getByTestId("chat")).toBeTruthy();
    cleanup();
    localStorage.setItem("test:dock:open", "0");
    mount({ autoOpen: true });
    expect(screen.queryByTestId("chat")).toBeNull();
  });

  it("never opens the dock unasked on a phone", () => {
    width = 400;
    mount({ autoOpen: true });
    expect(screen.queryByTestId("chat")).toBeNull();
  });
});

describe("the assistant surface offline", () => {
  it("hides the launcher and shows the stand-in in the open dock in the chat's place", () => {
    const site = mount({ online: false }, { unreachable: ({ close }) => <button onClick={close}>Unreachable</button> });
    expect(screen.queryByRole("button", { name: "Open assistant" })).toBeNull();
    act(() => site.surface().dock.setOpen(true));
    expect(screen.getByRole("button", { name: "Unreachable" })).toBeTruthy();
    expect(screen.queryByTestId("chat")).toBeNull();
    act(() => screen.getByRole("button", { name: "Unreachable" }).click());
    expect(site.surface().dock.open).toBe(false);
  });

  it("brings the chat back, not remounted, when the connection returns", () => {
    const site = mount({ online: true });
    act(() => site.surface().dock.setOpen(true));
    site.update({ online: false });
    expect(screen.queryByTestId("chat").closest("[hidden]")).not.toBeNull();
    site.update({ online: true });
    expect(screen.getByTestId("chat").closest(".k-assistant-dock")).not.toBeNull();
    expect(site.mounts.count).toBe(1);
  });
});

describe("the assistant's hand-off from a page", () => {
  it("opens the dock on a wide screen and puts words in the composer by default, sending nothing", () => {
    const site = mount();
    act(() => askAssistant("Create a blueprint for Valheim"));
    expect(site.surface().dock.open).toBe(true);
    const chat = screen.getByTestId("chat");
    expect(chat.dataset.seed).toBe("Create a blueprint for Valheim");
    expect(chat.dataset.handoff).toBe("");
  });

  it("hands words to be sent at once to the chat, and drops them once it takes them", () => {
    const site = mount();
    act(() => askAssistant("A film I half remember", { send: true }));
    expect(site.surface().dock.open).toBe(true);
    expect(screen.getByTestId("chat").dataset.handoff).toBe("A film I half remember");
    expect(screen.getByTestId("chat").dataset.seed).toBe("");
    act(() => site.surface().frame.onHandoff(site.surface().frame.handoff));
    expect(screen.getByTestId("chat").dataset.handoff).toBe("");
  });

  it("drops words nobody took within the hand-off window", () => {
    vi.useFakeTimers();
    mount();
    act(() => askAssistant("late", { send: true }));
    expect(screen.getByTestId("chat").dataset.handoff).toBe("late");
    act(() => vi.advanceTimersByTime(HANDOFF_MS + 1));
    expect(screen.getByTestId("chat").dataset.handoff).toBe("");
  });

  it("takes the person to the assistant's page on a phone, where there is no dock", () => {
    width = 400;
    const openPage = vi.fn();
    mount({ openPage });
    act(() => askAssistant("hello", { send: true }));
    expect(openPage).toHaveBeenCalledTimes(1);
  });

  it("opens nothing more when the page is already showing", () => {
    const openPage = vi.fn();
    const site = mount({ onPage: true, openPage });
    act(() => askAssistant("hello"));
    expect(openPage).not.toHaveBeenCalled();
    expect(site.surface().dock.open).toBe(false);
    expect(screen.getByTestId("chat").dataset.seed).toBe("hello");
  });

  it("is dropped where there is no assistant", () => {
    const seen = [];
    function Watch() { seen.push(useAskRequest()); return null; }
    const mounts = { count: 0 };
    render(<><Watch /><Site options={{ available: false }} mounts={mounts} onSurface={() => {}} /></>);
    act(() => askAssistant("nobody", { send: true }));
    expect(seen[seen.length - 1]).toBeNull();
  });

  it("gives each request its own seed, so asking twice puts words in twice", () => {
    mount();
    act(() => askAssistant("one"));
    const first = screen.getByTestId("chat").dataset.seed;
    act(() => askAssistant("two"));
    expect(first).toBe("one");
    expect(screen.getByTestId("chat").dataset.seed).toBe("two");
  });
});
