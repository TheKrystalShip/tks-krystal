import React from "react";

// usePersonEvents — what happens to the person beside the conversation on screen, for as long as the surface is open: a turn that begins on
// another device, an ask that waits, a conversation renamed. So a conversation open on two surfaces agrees with itself.
//
// `client` is the assistant's client (`createAssistantClient`, or a site's own with the same methods), whose `events` tells it.
// `clientKey` names which assistant that is, and changing it begins anew; a client object rebuilt on every render does not.
//
// A client's `events` lasts as long as its connection does, which outlives a phone that slept or changed its network. When it ends (the
// assistant was restarted, or could not be reached) this begins it again, after ever longer while it is not answered, and `onResync`
// fires on every opening that follows an earlier attempt: nobody told of what happened in between, so what is on screen is read again.

const FIRST_RETRY_MS = 1000;
const MAX_RETRY_MS = 30000;

/**
 * Has a surface told what happens to the person, beginning again when the connection ends.
 * @param {object} options
 * @param {Pick<import("./types.js").AssistantClient, "events"> | null} options.client The assistant client whose `events` tells it.
 * @param {string | null} options.clientKey names which assistant; changing it begins anew
 * @param {boolean} options.enabled Whether the surface is told; false ends it.
 * @param {(event: import("./types.js").AssistantEvent) => void} options.onEvent Called with everything that happens.
 * @param {() => void} [options.onResync] fires on every opening that follows an earlier attempt
 */
function usePersonEvents({ client, clientKey, enabled, onEvent, onResync }) {
  // Held in refs, because the identity of the callbacks changes on most renders and none of them is a reason to begin anew.
  const latest = React.useRef({ client, onEvent, onResync });
  latest.current = { client, onEvent, onResync };

  React.useEffect(() => {
    if (!clientKey || !enabled) return undefined;

    const controller = new AbortController();
    const { signal } = controller;
    let wake = null;         // ends the wait between attempts, while there is one
    let attempt = 0;
    let gap = false;         // has an attempt come and gone, so that the next opening may follow a gap?

    const run = async () => {
      while (!signal.aborted) {
        let opened = false;
        await latest.current.client.events({
          signal,
          onEvent: (evt) => {
            if (!evt || !evt.type) return;
            if (!opened) {
              opened = true;
              attempt = 0;
              if (gap) latest.current.onResync?.();
              gap = false;
            }
            // The first event is the client's own word that it is told now; it says nothing of a conversation.
            if (evt.type !== "hello") latest.current.onEvent?.(evt);
          },
        }).catch(() => {});  // left, or not reached: the loop decides whether to try again
        if (signal.aborted) return;
        gap = true;
        const wait = opened ? FIRST_RETRY_MS : Math.min(FIRST_RETRY_MS * 2 ** attempt++, MAX_RETRY_MS);
        await new Promise((resolve) => {
          const timer = setTimeout(resolve, wait);
          wake = () => { clearTimeout(timer); resolve(undefined); };
        });
        wake = null;
      }
    };

    // Back on the screen, there is nothing to wait for.
    const returned = () => { if (document.visibilityState === "visible") wake?.(); };
    document.addEventListener("visibilitychange", returned);
    run();
    return () => {
      document.removeEventListener("visibilitychange", returned);
      controller.abort();
      wake?.();
    };
  }, [clientKey, enabled]);
}

export { usePersonEvents };
