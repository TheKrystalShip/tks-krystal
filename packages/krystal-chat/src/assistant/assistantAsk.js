// assistantAsk — the one hand-off to the assistant, from any page. A page asks with `askAssistant(text,
// { send })`; the assistant surface (`AssistantSurface`) opens the assistant where this screen has it (the
// dock beside the page on a wide screen, the assistant's page on a phone) and the chat takes the words:
//
//   send: false  (the default)  the words are put in the composer for the person to read and finish; nothing is sent
//   send: true   the words are sent at once as the first message of a new conversation
//
// A request waits for an assistant to take it for `HANDOFF_MS`; one nobody took is dropped, so an
// assistant opened later never sends words from long before.

import { createStore, useStore } from "@thekrystalship/krystal/lib/store";

/** How long a request to send waits for an assistant that answers to take it, in milliseconds. */
const HANDOFF_MS = 15000;

/**
 * @typedef {object} AssistantRequest
 * @property {string} text The words.
 * @property {boolean} send Whether they are sent, or put in the composer.
 * @property {number} nonce Told apart from every other request.
 * @property {number} at When it was asked, in milliseconds.
 */

const store = createStore({ request: /** @type {AssistantRequest | null} */ (null) });
let counter = 0;

/**
 * Hands `text` to the assistant.
 * @param {string} text
 * @param {{ send?: boolean }} [options] `send: true` sends it as the first message of a new conversation; otherwise it is put in the composer.
 */
function askAssistant(text, { send = false } = {}) {
  counter += 1;
  store.setState({ request: { text, send, nonce: counter, at: Date.now() } });
}

/**
 * Marks a request as taken, so nothing else takes it.
 * @param {AssistantRequest | null} request
 */
function settleAsk(request) {
  if (request && store.getState().request === request) store.setState({ request: null });
}

/** @returns {AssistantRequest | null} The request waiting to be taken. */
function useAskRequest() {
  return useStore(store, (s) => s.request);
}

export { HANDOFF_MS, askAssistant, settleAsk, useAskRequest };
