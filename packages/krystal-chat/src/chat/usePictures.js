import React from "react";

// useConversationPictures — the pictures the open conversation holds (`GET /conversations/{id}/images`:
// its own and those of the conversations it is branched from), kept as a map by id, and the person's
// decisions on them.
//
// The list is the authority on whether a drawn picture is still there and whether it was kept; a picture's
// course while it draws is the transcript's (pictures.js). It is read when a conversation opens and again
// when the caller says the conversation changed (`reload`), and the frames of the event stream keep it
// current between: `image.ready` adds a picture, `image.kept` marks it, `image.discarded` removes it.
//
// Keeping and discarding are the person's acts and are shown as they are made: the picture's state moves
// at once and goes back, with the assistant's refusal, when the assistant does not take the decision. A
// decision is made on the conversation that holds the picture (`image.conversationId`), which is not the
// open one for a picture a branch inherits.
//
// A client without `conversationImages` has no pictures; the map stays null and no picture is judged gone.

/**
 * @param {object} options
 * @param {Pick<import("./types.js").AssistantClient, "conversationImages" | "keepImage" | "discardImage"> | null} options.client The assistant's client; without the picture calls nothing is read.
 * @param {string | null} options.conversationId The open conversation.
 * @param {boolean} options.enabled Whether the assistant can be asked.
 * @returns {{
 *   listed: Map<string, import("./types.js").ImageInfo> | null,
 *   reload: () => void,
 *   learn: (image: import("./types.js").ImageInfo) => void,
 *   decided: (imageId: string, decision: "kept" | "discarded") => void,
 *   keep: (image: import("./types.js").ImageInfo) => Promise<boolean>,
 *   discard: (image: import("./types.js").ImageInfo) => Promise<boolean>,
 *   error: string | null,
 * }}
 */
function useConversationPictures({ client, conversationId, enabled }) {
  const [held, setHeld] = React.useState(/** @type {{ forId: string | null, map: Map<string, import("./types.js").ImageInfo> | null }} */ ({ forId: null, map: null }));
  const [error, setError] = React.useState(/** @type {string | null} */ (null));
  const clientRef = React.useRef(client);
  clientRef.current = client;
  const idRef = React.useRef(conversationId);
  idRef.current = conversationId;
  const reading = React.useRef(0);
  const able = !!(client && typeof client.conversationImages === "function");

  const reload = React.useCallback(() => {
    const c = clientRef.current;
    const id = idRef.current;
    if (!enabled || !id || !c || typeof c.conversationImages !== "function") return;
    const turn = ++reading.current;
    c.conversationImages(id).then(
      (list) => {
        if (turn !== reading.current || idRef.current !== id) return;
        setHeld({ forId: id, map: new Map(list.map((i) => [i.id, i])) });
      },
      () => { /* a list that cannot be read leaves what is held */ });
  }, [enabled]);

  React.useEffect(() => {
    setError(null);
    if (!able || !enabled || !conversationId) { setHeld({ forId: null, map: null }); return; }
    reload();
  }, [able, enabled, conversationId, reload]);

  // The map belongs to the conversation it was read for; another's is not shown while it is read.
  const listed = held.forId === conversationId ? held.map : null;

  const change = React.useCallback((/** @type {(map: Map<string, import("./types.js").ImageInfo>) => void} */ edit) => {
    setHeld((prev) => {
      if (!prev.map || prev.forId !== idRef.current) return prev;
      const map = new Map(prev.map);
      edit(map);
      return { forId: prev.forId, map };
    });
  }, []);

  const learn = React.useCallback((/** @type {import("./types.js").ImageInfo} */ image) => {
    change((map) => { if (!map.has(image.id)) map.set(image.id, image); });
  }, [change]);

  const decided = React.useCallback((/** @type {string} */ imageId, /** @type {"kept" | "discarded"} */ decision) => {
    change((map) => {
      const image = map.get(imageId);
      if (!image) return;
      if (decision === "discarded") map.delete(imageId);
      else map.set(imageId, { ...image, state: "kept", expiresAt: undefined });
    });
  }, [change]);

  const decide = React.useCallback(async (/** @type {import("./types.js").ImageInfo} */ image, /** @type {"kept" | "discarded"} */ decision) => {
    const c = clientRef.current;
    const call = c && (decision === "kept" ? c.keepImage : c.discardImage);
    if (!c || typeof call !== "function") return false;
    setError(null);
    decided(image.id, decision);
    try {
      await call.call(c, image.conversationId, image.id);
      return true;
    } catch (e) {
      change((map) => { map.set(image.id, image); });
      setError((e && /** @type {any} */ (e).userMessage) || "That didn’t go through.");
      return false;
    }
  }, [change, decided]);

  const keep = React.useCallback((/** @type {import("./types.js").ImageInfo} */ image) => decide(image, "kept"), [decide]);
  const discard = React.useCallback((/** @type {import("./types.js").ImageInfo} */ image) => decide(image, "discarded"), [decide]);

  return { listed, reload, learn, decided, keep, discard, error };
}

/**
 * The pictures of a map that wait on the person, oldest first, and those already kept.
 * @param {Map<string, import("./types.js").ImageInfo> | null} listed
 * @returns {{ undecided: import("./types.js").ImageInfo[], kept: import("./types.js").ImageInfo[] }}
 */
function sortedPictures(listed) {
  const all = listed ? [...listed.values()].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)) : [];
  return { undecided: all.filter((i) => i.state !== "kept"), kept: all.filter((i) => i.state === "kept") };
}

export { useConversationPictures, sortedPictures };
