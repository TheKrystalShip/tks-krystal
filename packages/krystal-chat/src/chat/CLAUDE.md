# packages/krystal-chat/src/chat

## An entry has two makers

A transcript is made in two places. `turn.js` makes it from a turn's messages, as they are said or out of a history another agent
tells. `scaffoldHistory` in `conversation.js` makes it from the history that our assistant's route answers. When a turn ends on
another surface, or a conversation is opened again, the second replaces the first.

So whatever an answer gains must be made in both, through a function in `entries.js` that both call. If only `turn.js` makes
it, it is there while the answer is written and gone when the conversation is read again.

**A new role** needs a branch in `ChatThread.jsx`. A role it does not know is drawn as an answer of the assistant's.

- A one-line event goes in `EVENT_ROLES` in `ChatThread.jsx`, with its words in `ChatEvent` (`ChatMessageParts.jsx`).
- An entry that stands beside an answer, such as an ask or a form, goes in `BESIDE`. There is one list in `turn.js` and one in
  `ChatThread.jsx`, and they must agree.

**A tool that the chat draws itself** goes in `isProductResult` in `entries.js`. Otherwise its result also goes to the product's
`adaptCard`, and may be drawn twice.

## The answer being written is the last entry

`turn.js` writes to the last entry, and does nothing when that is not an answer. A line added after a running answer therefore
makes the rest of that turn disappear, with no error. Put it before the live answer, as `withLines` in `useAgentWork.js` does.

## What the browser keeps

- **Kept transcripts are older than the code.** `saveConversations` writes whole messages to the browser's storage, so the chat
  meets entries that an earlier version made. When an entry's shape changes, have `loadConversations` mark such a conversation
  `stale`, which reads it again from the assistant, or drop what can no longer be drawn (`drawable`).
- **A field that means something only while the page is open goes in `PASSING`** in `conversation.js`, as `localUrl` and `told`
  are. Otherwise it is stored and read back as if it were still true.
- **Entries that only this page made are lost when the conversation is read again.** Only those marked `voiceLine` are put
  back (`keepVoiceLines`).
- **Do not keep a list under a key of the form `<word>:chat:…`.** Each time a chat mounts, `removeStrays` takes a JSON array under
  such a key for a copy of somebody's conversations and deletes it, a site's own included. Conversations are kept under
  `conversationsKey`, which names the person.

## A turn arrives twice

What happens in a turn reaches this page from the turn itself (`onMessage`) and from the person's events, which every
surface of theirs is told. An event does not say who caused a change.

- An event that would draw again what this page has drawn asks `ownActivity` first.
- An ask or a form is added with `withEntry` (`turn.js`), which adds it once whichever way it came.
- What an event only names is read again from the assistant, never patched together from the event.
- What a missed event could have changed is read again in `resyncAfterGap`. State that is kept from events and is not read
  there stays wrong after the connection was lost.

## The chat is moved, not mounted again

`AssistantSurface` moves one chat between the dock, the page and a hidden element, so that a running answer goes on. Effects do
not run again after such a move, and a browser may take the focus away without an event that React delivers. This is why typing
on a page is followed with native listeners and a repeated check of `document.activeElement`. That check is needed.

## Who owns what

- **Every sound plays through `chatAudio.js`** and is registered there with `register`. Any other sound plays on at full volume when
  the person talks over it, and does not move the bubble.
- **`quotes.js` alone reads the harness's `<quoted>` frame.** The frame is for the model, and a person never sees it.
- **`moments.js`, `rules.js` and `wakes.js` hold the chat's words** for a moment, a conversation's rules and what woke it. Use them,
  so that the card, the drawer and the list say the same.
