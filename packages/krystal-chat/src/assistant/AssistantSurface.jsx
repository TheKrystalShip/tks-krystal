import React from "react";
import { createPortal } from "react-dom";
import { Dock, DockFab, Spinner, useDock } from "@thekrystalship/krystal";
import { HANDOFF_MS, settleAsk, settleConversation, useAskRequest, useConversationRequest } from "./assistantAsk.js";

// The assistant surface — where the one chat of a site stands.
//
// A site has one chat. It is drawn in the dock beside a page on a wide screen, and as a page of its own
// (the assistant's tab on a phone, or its route on a wide screen); it moves between them without
// remounting, so a reply that is streaming keeps streaming wherever the person goes. The surface owns
// that: the dock's state (open, width, pin, push), the dock and its launcher, the page slot, the chat
// moved between them, and the hand-off of words from other pages (`askAssistant`, `assistantAsk.js`).
// While the site is offline there is no dock and no launcher, and the page is not pushed; the dock keeps
// whether it was open, and stands where it was when the connection returns, the chat in it unremounted.
//
//   const surface = useAssistantSurface({ storageKey: "site:dock", available: signedIn, onPage: route.view === "assistant",
//     openPage: () => navigate("/assistant"), online });
//
//   <AppShell dockPush={surface.dockPush}
//     aside={<AssistantSurface surface={surface} renderChat={(frame) => <Chat {...frame} ... />} />}>
//     {route.view === "assistant" ? <AssistantPageSlot surface={surface} /> : ...}
//   </AppShell>
//
// `renderChat` is given the frame props the surface decides (`docked`, `layout`, `framed`, `showPin`,
// `pinned`, `pinDisabled`, `onTogglePin`, `onClose`, `seed`, `handoff`, `onHandoff`, `focus`) to spread onto
// the `Chat`, and adds what is the site's own.
//
// `openConversation(id)` (`assistantAsk.js`) opens a conversation by id in whichever surface holds the chat, from any page.
//
// A page opened at an address naming a conversation (`?conversation=<id>`, where the assistant's notifications
// send a tap) opens the assistant there and the chat opens that conversation; one naming a memory entry
// (`?memory=<key>`, where a reminder sends a tap) opens the chat's Memory page at that entry. The name leaves the
// address once taken.

/**
 * @typedef {object} AssistantSurfaceOptions
 * @property {string} storageKey Prefix of the dock's localStorage keys (open, width, pin).
 * @property {boolean} [available] Whether this build and this session have an assistant. Without one there is no dock, no launcher, and a request is dropped.
 * @property {boolean} [onPage] Whether the route shows the assistant's page; the dock is not drawn beside it.
 * @property {() => void} [openPage] Takes the person to the assistant's page; asked where there is no dock (a phone).
 * @property {boolean} [online] False draws no dock and no launcher and pushes nothing; the dock keeps whether it was open for when it is true again.
 * @property {boolean} [autoOpen] Opens the dock on a wide screen once there is an assistant, unless the person last closed it.
 * @property {"always" | "phone"} [framePage] Whether the chat on the assistant's page is framed (fills the area edge to edge) on every width or on a phone only.
 * @property {number} [contentFloor] Pixels the page keeps for a pinned dock to push it.
 */

/** The address parameter naming a conversation to open, as the assistant's notifications send a tap. */
const CONVERSATION_PARAM = "conversation";
const MEMORY_PARAM = "memory";

/**
 * The frame props the surface decides for the `Chat` it draws.
 * @typedef {object} AssistantFrame
 * @property {boolean} docked
 * @property {"page" | "panel"} layout
 * @property {boolean} framed
 * @property {boolean} showPin
 * @property {boolean} pinned
 * @property {boolean} pinDisabled
 * @property {() => void} onTogglePin
 * @property {(() => void) | undefined} onClose
 * @property {{ prompt: string, nonce: number } | null} seed
 * @property {import("./assistantAsk.js").AssistantRequest | null} handoff
 * @property {(request: import("./assistantAsk.js").AssistantRequest) => void} onHandoff
 * @property {{ conversationId?: string, memoryKey?: string, nonce: number } | null} focus a conversation, or a memory entry, to open, once per `nonce`
 */

/**
 * What `useAssistantSurface` answers.
 * @typedef {object} AssistantSurfaceState
 * @property {ReturnType<typeof import("@thekrystalship/krystal").useDock>} dock The dock's state: open, width, pin, push.
 * @property {boolean} docked Whether the dock is drawn beside the page.
 * @property {boolean} onPage Whether the route shows the assistant's page.
 * @property {boolean} available
 * @property {boolean} online
 * @property {boolean} kept Whether the chat has been shown once and stays mounted.
 * @property {boolean} chatShown Whether the dock or the page shows the chat now.
 * @property {AssistantFrame} frame The frame props `AssistantSurface` gives `renderChat`.
 * @property {number} dockPush Pixels a pinned, open dock takes from the page: the shell's `dockPush`.
 * @property {() => void} open Opens the assistant where this screen has it: the dock, or the page on a phone.
 * @property {HTMLElement | null} dockSlot
 * @property {(el: HTMLElement | null) => void} setDockSlot
 * @property {HTMLElement | null} pageSlot
 * @property {(el: HTMLElement | null) => void} setPageSlot
 */

/**
 * @param {AssistantSurfaceOptions} options
 * @returns {AssistantSurfaceState}
 */
function useAssistantSurface({
  storageKey, available = true, onPage: onPageRoute = false, openPage, online = true, autoOpen = false, framePage = "always", contentFloor,
}) {
  // The assistant's page shows the chat only where there is an assistant; without one the route draws
  // nothing of it, and no chat is mounted anywhere.
  const onPage = available && onPageRoute;
  const dock = useDock({ storageKey, ...(contentFloor != null ? { contentFloor } : {}) });
  const request = useAskRequest();
  const [seed, setSeed] = React.useState(/** @type {{ prompt: string, nonce: number } | null} */ (null));
  const [focus, setFocus] = React.useState(/** @type {{ conversationId?: string, memoryKey?: string, nonce: number } | null} */ (null));
  const [dockSlot, setDockSlot] = React.useState(/** @type {HTMLElement | null} */ (null));
  const [pageSlot, setPageSlot] = React.useState(/** @type {HTMLElement | null} */ (null));

  const docked = available && dock.desktop && !onPage;
  const { setOpen } = dock;

  // The dock comes back the way it was left, once there is an assistant for it to show. A phone never
  // opens it unasked: there it would cover the whole page.
  const restored = React.useRef(false);
  React.useEffect(() => {
    if (restored.current || !available || !autoOpen) return;
    restored.current = true;
    if (!dock.desktop || dock.storedOpen === "0") return;
    setOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the assistant first exists
  }, [available]);

  // An address that names a conversation or a memory entry opens the assistant at it, once there is an assistant; the
  // name is taken out of the address so a reload or a shared link does not open it again.
  React.useEffect(() => {
    if (!available || typeof window === "undefined") return;
    const url = new URL(window.location.href);
    const id = url.searchParams.get(CONVERSATION_PARAM);
    const key = id ? null : url.searchParams.get(MEMORY_PARAM);
    if (!id && !key) return;
    url.searchParams.delete(id ? CONVERSATION_PARAM : MEMORY_PARAM);
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    if (!onPage) {
      if (dock.desktop) setOpen(true);
      else if (openPage) openPage();
    }
    setFocus(id ? { conversationId: id, nonce: Date.now() } : { memoryKey: key, nonce: Date.now() });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the assistant first exists
  }, [available]);

  // `openConversation(id)` from any page opens the assistant where this screen has it, at that conversation, once. A
  // request made before there was an assistant, or too long ago to be meant, is dropped.
  const asked = useConversationRequest();
  const openedConversation = React.useRef(null);
  React.useEffect(() => {
    if (!asked || openedConversation.current === asked.nonce) return;
    openedConversation.current = asked.nonce;
    settleConversation(asked);
    if (!available || Date.now() - asked.at > HANDOFF_MS) return;
    if (!onPage) {
      if (dock.desktop) setOpen(true);
      else if (openPage) openPage();
    }
    setFocus({ conversationId: asked.conversationId, nonce: asked.nonce });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a request is opened for once, by its nonce
  }, [asked, available]);

  // A request opens the assistant where this screen has it, then waits to be taken: words to be put in
  // the composer become the seed at once, words to be sent wait for the chat (`onHandoff`) and are
  // dropped when nobody takes them in time.
  const openedFor = React.useRef(null);
  React.useEffect(() => {
    if (!request || openedFor.current === request.nonce) return undefined;
    openedFor.current = request.nonce;
    if (!available) { settleAsk(request); return undefined; }
    if (!onPage) {
      if (dock.desktop) setOpen(true);
      else if (openPage) openPage();
    }
    if (!request.send) {
      setSeed({ prompt: request.text, nonce: request.nonce });
      settleAsk(request);
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a request is opened for once, by its nonce
  }, [request]);
  const sending = request && request.send ? request : null;
  React.useEffect(() => {
    if (!sending) return undefined;
    const wait = Math.max(0, HANDOFF_MS - (Date.now() - sending.at));
    const timer = setTimeout(() => settleAsk(sending), wait);
    return () => clearTimeout(timer);
  }, [sending]);

  const chatShown = onPage || (docked && dock.open && online);
  const [kept, setKept] = React.useState(false);
  if (chatShown && !kept) setKept(true);

  const open = React.useCallback(() => {
    if (onPage || !available) return;
    if (dock.desktop) setOpen(true);
    else if (openPage) openPage();
  }, [onPage, available, dock.desktop, setOpen, openPage]);

  /** @type {AssistantFrame} */
  const frame = {
    docked: !onPage,
    layout: onPage || !dock.desktop ? "page" : "panel",
    framed: onPage && (framePage === "always" || !dock.desktop),
    showPin: !onPage && dock.desktop,
    pinned: dock.pinned,
    pinDisabled: !dock.canPush,
    onTogglePin: dock.togglePin,
    onClose: onPage ? undefined : () => setOpen(false),
    seed,
    handoff: sending,
    onHandoff: settleAsk,
    focus,
  };

  return {
    dock, docked, onPage, available, online, kept, chatShown, frame,
    dockPush: docked && online && dock.pushing ? dock.width : 0,
    open,
    dockSlot, setDockSlot, pageSlot, setPageSlot,
  };
}

/**
 * The dock, its launcher and the one chat, for the shell's `aside`.
 * @param {object} props
 * @param {AssistantSurfaceState} props.surface What `useAssistantSurface` returned.
 * @param {(frame: AssistantFrame) => import("react").ReactNode} props.renderChat Draws the site's `Chat`, spreading the frame props the surface decides onto it.
 * @param {string} [props.fabLabel] The launcher's accessible name.
 * @param {boolean} [props.launcher] False draws no launcher, on a page that has a control of its own calling `surface.open`.
 */
function AssistantSurface({ surface, renderChat, fabLabel, launcher = true }) {
  const { dock, docked, online, kept, dockSlot, pageSlot } = surface;
  const [host] = React.useState(() => {
    const el = document.createElement("div");
    el.style.display = "contents";
    return el;
  });
  const parking = React.useRef(null);

  // The chat's host moves into the slot that shows it, and into the parking element when none does.
  const slot = surface.onPage ? pageSlot : (docked && dock.open && online ? dockSlot : null);
  React.useLayoutEffect(() => {
    const to = slot || parking.current;
    if (!to || host.parentNode === to) return;
    to.appendChild(host);
  }, [slot, host, kept]);

  return (
    <>
      {docked && online && (
        <Dock dock={dock}>
          <div ref={surface.setDockSlot} style={{ display: "contents" }} />
        </Dock>
      )}
      {launcher && docked && !dock.open && online && <DockFab onClick={surface.open} label={fabLabel} />}
      <div ref={parking} hidden />
      {kept && createPortal(
        <React.Suspense fallback={<div className="k-assistant-loading"><Spinner label="Loading" /></div>}>
          {renderChat(surface.frame)}
        </React.Suspense>,
        host)}
    </>
  );
}

/**
 * The assistant's page: the area the one chat is drawn in while the route shows it. It fills the column.
 * @param {object} props
 * @param {AssistantSurfaceState} props.surface What `useAssistantSurface` returned.
 * @param {string} [props.className] Extra class on the area, for a site's wrappers to find it by.
 */
function AssistantPageSlot({ surface, className }) {
  return <div ref={surface.setPageSlot} className={"k-assistant-slot" + (className ? " " + className : "")} />;
}

export { AssistantPageSlot, AssistantSurface, useAssistantSurface };
