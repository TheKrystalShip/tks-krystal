import React from "react";
import { List, ListRow, Skeleton, Toggle } from "@thekrystalship/krystal";
import { Tile } from "./AssistantMemoryEditor.jsx";
import { pastStanding } from "../chat/past.js";

// AssistantPast — the switch of the search of the person's past conversations with this assistant, the last group of the Memory page:
// what it can search and since when, how far it has read when it is still reading, and off. Switching it off empties the search at once;
// on again, the assistant reads what is stored while nobody uses it.
//
// An assistant with no such search refuses the read (404), and nothing is drawn.

// While the assistant reads what is stored, the row follows it.
const READING_MS = 10000;

const sentence = (e, fallback) => (e && (e.userMessage || e.message)) || fallback;

/**
 * @param {object} props
 * @param {import("../chat/types.js").AssistantClient} props.client The assistant's client; its pastConversations call reads the switch and switchPastConversations flips it.
 */
function AssistantPast({ client }) {
  const [past, setPast] = React.useState(/** @type {import("../chat/types.js").PastConversations | null} */ (null));
  const [error, setError] = React.useState(/** @type {string | null} */ (null));
  const [none, setNone] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  const read = React.useCallback((live) => client.pastConversations().then(
    (now) => { if (live()) { setPast(now); setError(null); } },
    (e) => {
      if (!live()) return;
      if (e && e.status === 404) setNone(true);
      else setError(sentence(e, "Couldn't read whether past conversations are searched."));
    }), [client]);

  React.useEffect(() => {
    let live = true;
    setPast(null);
    setNone(false);
    read(() => live);
    return () => { live = false; };
  }, [read]);

  const reading = !!past && !!past.reading && !busy;
  React.useEffect(() => {
    if (!reading) return undefined;
    let live = true;
    const timer = setInterval(() => read(() => live), READING_MS);
    return () => { live = false; clearInterval(timer); };
  }, [reading, read]);

  const flip = (on) => {
    setBusy(true);
    setError(null);
    client.switchPastConversations(on).then(setPast, (e) => setError(sentence(e, "Couldn't switch that."))).finally(() => setBusy(false));
  };

  if (none) return null;
  return (
    <List title="Past conversations" note="· found when a message needs them">
      <ListRow className="k-assistant-memory__row" lead={<Tile icon="messages-square" />} title="Search past conversations"
        sub={error || (past ? pastStanding(past) : <Skeleton w="50%" h={10} />)}
        actions={past ? <Toggle on={past.on} label="Search past conversations" disabled={busy} onChange={flip} /> : undefined} />
    </List>
  );
}

export { AssistantPast };
