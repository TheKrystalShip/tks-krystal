// A message that comes from a source rather than the person, such as a monitor's wake: its tile, the source's kind and
// title ("Monitor · {title}"; followed work by its title alone, or how many pieces a wake tells of) and the time, over the words of it a person reads (wakes.js). Quoted data is drawn as the
// text it is and never acted on. A wake that joins several occurrences says how many times it happened and quotes the first
// few, the rest behind a press, with how many more were counted and not read. A sub-agent's task and report are drawn as
// theirs (ChatSubagents), and several reports, or several commands that ended, as a row each (ChatReports).

import React from "react";
import { Button, Icon } from "@thekrystalship/krystal";
import { clockOf } from "./ChatMessageParts.jsx";
import { ChatReports } from "./ChatReports.jsx";
import { ChatSubagentSource } from "./ChatSubagents.jsx";
import { fromSubagent, reportsOf, sourceIcon, sourceWords, wakeWords } from "./wakes.js";

// How many occurrences of a wake that joins several are quoted before the rest is asked for.
const OCCURRENCES = 5;

/**
 * The occurrences a wake quotes, a line each where each is one line.
 * @param {object} props
 * @param {string[]} props.occurrences
 */
function Occurrences({ occurrences }) {
  const [all, setAll] = React.useState(false);
  const quote = React.useRef(/** @type {HTMLPreElement | null} */ (null));
  const hidden = all ? 0 : Math.max(0, occurrences.length - OCCURRENCES);
  const parted = occurrences.some((o) => o.includes("\n")) ? "\n\n" : "\n";
  // The button goes once pressed, so the focus it held goes to what it showed.
  React.useEffect(() => {
    if (all && quote.current) quote.current.focus();
  }, [all]);
  return (
    <>
      <pre ref={quote} tabIndex={all ? -1 : undefined} className="k-chat-source__quoted">
        {(hidden ? occurrences.slice(0, OCCURRENCES) : occurrences).join(parted)}
      </pre>
      {hidden > 0 && (
        <Button variant="ghost" size="xs" className="k-chat-source__more" onClick={() => setAll(true)}>{hidden + " more"}</Button>
      )}
    </>
  );
}

/**
 * @param {object} props
 * @param {import("./types.js").TurnSource} props.source
 * @param {string} props.text The message as the assistant received it.
 * @param {number | null} [props.at] When it arrived, epoch ms.
 * @param {boolean} [props.held] It waits in the conversation's inbox, not yet delivered.
 * @param {string} [props.parentTitle] On a sub-agent's own conversation, the title of the conversation that started it.
 */
function ChatWakeSource({ source, text, at, held = false, parentTitle }) {
  if (reportsOf(source).length > 1) return <ChatReports source={source} at={at} held={held} />;
  if (fromSubagent(source)) return <ChatSubagentSource source={source} at={at} held={held} parentTitle={parentTitle} />;
  const time = at != null ? clockOf(at) : null;
  const said = wakeWords(source, text);
  return (
    <div className={"k-chat-source" + (held ? " k-chat-source--held" : "")}>
      <span className="k-chat-source__tile"><Icon name={sourceIcon(source)} size={12} strokeWidth={2} /></span>
      <div className="k-chat-source__body">
        <span className="k-chat-source__from">{(said.works ? said.works.length + " pieces of work" : sourceWords(source)) + (time ? " · " + time : "")}</span>
        {said.occurrences ? <Occurrences occurrences={said.occurrences} />
          : said.data != null && <pre className="k-chat-source__quoted">{said.data}</pre>}
        {source.unread > 0 && (
          <span className="k-chat-source__note">{source.unread + (source.unread === 1 ? " more was counted, not read" : " more were counted, not read")}</span>
        )}
        {said.works && said.works.map((w, i) => (
          <span key={i} className="k-chat-source__text">{w.title ? <><b>{w.title}</b>{" · " + w.line}</> : w.line}</span>
        ))}
        {said.text && <span className="k-chat-source__text">{said.text}</span>}
      </div>
    </div>
  );
}

export { ChatWakeSource };
