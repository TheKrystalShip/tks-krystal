import React from "react";

// useConversationStream — hold the assistant's `GET /events` open, so a conversation open on two
// surfaces agrees with itself without either polling the other.
//
// `client` is the assistant's client (`createAssistantClient`, or a site's own with the same
// methods): `events` is what this reads. `clientKey` names which assistant that is, and changing it
// re-opens the stream; a client object rebuilt on every render does not.
//
// Two things this owns that the client deliberately does not:
//
//  - **Reconnection.** A stream ends for ordinary reasons (a proxy idle timeout, a sleeping laptop, a
//    dropped network) and the fix is always to open another. Backoff is exponential and capped, so an
//    assistant that is down is retried patiently rather than hammered.
//  - **The resync after a gap.** Nothing was buffered while the stream was down, so a reopened stream
//    knows nothing about what it missed. `onResync` fires on every opening that follows an earlier
//    attempt, one that opened or one that failed — never on a first attempt that opens at once, where the
//    caller has just read the list anyway — and re-reading the listing is what closes the gap. This is why
//    the events themselves need no delivery guarantee.
//  - **A tab that slept.** A stream held by a page that was frozen is dead whether or not its request ever
//    settles, so when the page becomes visible again the stream is let go and opened afresh, at once.

const FIRST_RETRY_MS = 1000;
const MAX_RETRY_MS = 30000;

/**
 * Holds the assistant's event stream open, reconnecting with backoff.
 * @param {object} options
 * @param {Pick<import("./types.js").AssistantClient, "events"> | null} options.client The assistant client whose `events` opens the stream.
 * @param {string | null} options.clientKey names which assistant; changing it re-opens the stream
 * @param {boolean} options.enabled Whether the stream runs; false closes it.
 * @param {(event: import("./types.js").AssistantEvent) => void} options.onEvent Called with every event the stream delivers.
 * @param {() => void} [options.onResync] fires on every opening that follows an earlier attempt
 */
function useConversationStream({ client, clientKey, enabled, onEvent, onResync }) {
  // Held in refs so a changed callback never tears the stream down and reconnects: the identity of
  // `onEvent` changes on most renders, and a reconnect per render would be a reconnect storm.
  const eventRef = React.useRef(onEvent);
  const resyncRef = React.useRef(onResync);
  const clientRef = React.useRef(client);
  eventRef.current = onEvent;
  resyncRef.current = onResync;
  clientRef.current = client;

  React.useEffect(() => {
    if (!clientKey || !enabled) return undefined;

    let stopped = false;
    let timer = null;
    let controller = null;
    let attempt = 0;
    let gap = false;         // has an attempt come and gone, so that the next opening may follow a gap?
    let hurry = false;       // the page came back: reopen without waiting
    let wake = null;         // ends the wait between attempts, while there is one

    const run = async () => {
      while (!stopped) {
        controller = new AbortController();
        let opened = false;
        const c = clientRef.current;
        try {
          await c.events({
            signal: controller.signal,
            onEvent: (evt) => {
              if (!evt || !evt.type) return;
              if (!opened) {
                opened = true;
                attempt = 0;                       // a stream that spoke is a stream that works
                if (gap && resyncRef.current) resyncRef.current();
                gap = false;
              }
              // The first event is the client's own report that the stream opened; it says nothing of a conversation.
              if (evt.type === "hello") return;
              if (eventRef.current) eventRef.current(evt);
            },
          });
        } catch {
          // An abort is this effect being cleaned up; anything else is an assistant we could not
          // reach. Both end the same way — the loop below decides whether to try again.
        }
        if (stopped) return;
        gap = true;

        // Ending is not a failure, so a stream that ran and stopped retries promptly; one that never
        // opened backs off, because the assistant is the thing that is not answering.
        const wait = opened ? FIRST_RETRY_MS : Math.min(FIRST_RETRY_MS * 2 ** attempt++, MAX_RETRY_MS);
        if (hurry) { hurry = false; continue; }
        await new Promise((resolve) => { wake = resolve; timer = setTimeout(resolve, wait); });
        wake = null;
      }
    };

    const returned = () => {
      if (document.visibilityState !== "visible" || !controller) return;
      if (wake) { wake(); return; }
      hurry = true;
      controller.abort();
    };
    document.addEventListener("visibilitychange", returned);

    run();
    return () => {
      document.removeEventListener("visibilitychange", returned);
      stopped = true;
      if (timer) clearTimeout(timer);
      if (controller) controller.abort();
    };
  }, [clientKey, enabled]);
}

export { useConversationStream };
