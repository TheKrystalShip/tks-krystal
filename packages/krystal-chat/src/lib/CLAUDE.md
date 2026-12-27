# packages/krystal-chat/src/lib

## Where a call goes

- `assistantClient.js` is a site's client. It holds what happens in a conversation, over the Agent Client Protocol.
- `acpPerson.js` names the methods of our own that the protocol has none for, and keeps how things stand with the person.
- `assistantRoutes.js` holds every call that is one request: the history, the lists, the pages, the speech, the pictures.
- `acpClient.js` is the client of any other agent. Nothing in it knows our assistant.
- `acpRead.js` is the only module that knows the names in `_meta`.

Both clients answer the type `AssistantClient` in `../chat/types.js`. What the protocol has a message for is that message. What happens
in a conversation or to the person, and has none, is a method of our own, whose name begins with `_`; only what is read or kept is a route.

A conversation's settings are read by opening it (`session/resume`), which is also what has a later change of them told here.

## A new field of a message

Name it in `TERMS` in `assistantClient.js` as well as in `TurnRequest`. Beside the words, the files and the ids, the client sends
only the fields listed there and drops any other without an error. The assistant reads no field of a product's own, so
`turnExtras` can give only these.

## What an error says

The chat decides what to do from the fields of the error:

- **Once a turn has begun, no `code` means that the connection was lost.** The turn still runs at the assistant, so the chat reads
  the conversation again and follows it (`sendLive` in `../chat/Chat.jsx`). If the error for a lost connection carried a `code`, the
  chat would draw a running answer as failed.
- `code` and `status` mean the assistant refused. `envCode` is its own word for why, and the chat acts on that.
- `userMessage` is shown to the person as it stands. Leave it empty when the assistant said nothing, and the chat words the
  status itself.

## Sent once, or sent again

`json` in `assistantRoutes.js` renews a refused bearer and sends the request again. `jsonOnce` never does. Use `jsonOnce` for a
call that would do its work twice, such as one that creates a branch or a picture, or runs a command that may be a toggle. A message
is safe to send again, because the assistant knows it by its `idempotencyKey`.

## The stand-ins are public

Sites use `acpStandIn.js` and `acpSays.js` in their own tests, so a change in them is a change in the package's interface. They must
say what the assistant says; `../kgsm-docs/systems/assistant/acp.md` (from the repository's root) is the authority. When the
client begins to use another method of the protocol, give the stand-in an answer for it. Until then it refuses the method, and
the tests of every site that reaches it fail.
