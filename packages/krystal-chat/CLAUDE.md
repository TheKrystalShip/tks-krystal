# packages/krystal-chat

The chat package. More rules are in `src/chat/CLAUDE.md` (the transcript), `src/lib/CLAUDE.md` (the clients) and
`styles/CLAUDE.md`. Paths that begin with `../` start at the repository's root.

**The chat speaks a contract, and its words are that contract's.** `packages/krystal-chat` is a
client of the assistant wire contract (`../kgsm-docs/reference/assistant-wire-contract.md`), which holds a conversation over the
Agent Client Protocol. A turn has no format of the chat's own: `src/chat/turn.js` folds the protocol's messages into the transcript as they are,
from the assistant and from any other agent, live and out of the history, and `src/lib/acpRead.js` alone reads what stands beside them in
`_meta` (`../kgsm-docs/systems/assistant/acp.md`). What a product makes of them is the product's: its cards, and its words
for a change and an ask, arrive through `profile` and the render slots, never as a branch here.

## A client may leave calls out

The chat is also drawn over clients that are not a site's assistant: `createAcpClient`, which `tks-code` uses, has only the
calls its agent supports. So a control is offered where the client has the call for it
(`typeof client.compact === "function"`), and is absent otherwise.

- Test for a new call before you draw what needs it. An unguarded call throws in every chat whose client lacks it.
- Never give a client a call that only fails. Its presence is what draws the control.
- `createAcpClient` adds and removes calls once it is connected, so test when you draw, and do not keep the answer.

## The build

`vite.config.js` makes two things: the modules, and the voice detector in `dist/assets/vad/` (its worker, the model, the
wasm and their notices).

- **The voice detector exists only in a build.** `src/lib/voiceActivity.js` names its files relative to `dist/`, so in the
  playground they are not found, and listening falls back to the loudness gate without a word. Try a change to the
  detector in a site that uses a built package.
- **`onnxruntime-web` is a development dependency on purpose**, because its code is bundled into the worker. A new version of it, or of
  the model, may change the notices in `licenses/`, which a site has to serve beside the wasm.
- **A module in `src/lib/` is emitted only if `src/index.js` reaches it** or `vite.config.js` lists it as an entry, though `./lib/*`
  promises every one. After adding one, run `npm run build && npm run check:exports` at the repository's root.
- **No module that `src/index.js` reaches may import `@agentclientprotocol/sdk` at its top.** `src/lib/assistantClient.js` loads the
  library with the first connection, so that a page whose chat is never opened does not download it.

## The bubble has ports

`src/chat/speakingPresence.js` is the reference for the assistant's bubble on every surface
(`../kgsm-docs/decisions/0193-the-speaking-bubble-is-the-same-on-every-surface.md`). `tks-pocket` and `tks-desktop` carry ports of it,
held to it by tests in those repositories. No test here fails when a change leaves them behind, so say that they must follow.

## Tests

- Say a turn with `src/lib/acpSays.js`, which writes the protocol's messages as the assistant does, and fold it with `play` from
  `test/play.js`. For a whole connection use `src/lib/acpStandIn.js`. Do not write the messages out by hand.
- Most fake clients in `test/` answer a call they do not define with a promise that never settles. When a test hangs after the
  chat gained a call, define that call in the test's client.
