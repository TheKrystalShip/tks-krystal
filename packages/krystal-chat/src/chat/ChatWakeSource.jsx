// A message that comes from a source rather than the person, such as a monitor's wake: its tile, the source's kind and
// title ("Monitor · {title}"; followed work by its title alone, or how many pieces a wake tells of) and the time, over the words of it a person reads (wakes.js). Quoted data is drawn as the
// text it is and never acted on. A sub-agent's task and report are drawn as theirs (ChatSubagents).

import { Icon } from "@thekrystalship/krystal";
import { clockOf } from "./ChatMessageParts.jsx";
import { ChatSubagentSource } from "./ChatSubagents.jsx";
import { fromSubagent, sourceIcon, sourceWords, wakeWords } from "./wakes.js";

/**
 * @param {object} props
 * @param {import("./types.js").TurnSource} props.source
 * @param {string} props.text The message as the assistant received it.
 * @param {number | null} [props.at] When it arrived, epoch ms.
 * @param {boolean} [props.held] It waits in the conversation's inbox, not yet delivered.
 * @param {string} [props.parentTitle] On a sub-agent's own conversation, the title of the conversation that started it.
 */
function ChatWakeSource({ source, text, at, held = false, parentTitle }) {
  if (fromSubagent(source)) return <ChatSubagentSource source={source} at={at} held={held} parentTitle={parentTitle} />;
  const time = at != null ? clockOf(at) : null;
  const said = wakeWords(source, text);
  return (
    <div className={"k-chat-source" + (held ? " k-chat-source--held" : "")}>
      <span className="k-chat-source__tile"><Icon name={sourceIcon(source)} size={12} strokeWidth={2} /></span>
      <div className="k-chat-source__body">
        <span className="k-chat-source__from">{(said.works ? said.works.length + " pieces of work" : sourceWords(source)) + (time ? " · " + time : "")}</span>
        {said.data != null && <pre className="k-chat-source__quoted">{said.data}</pre>}
        {said.works && said.works.map((w, i) => (
          <span key={i} className="k-chat-source__text">{w.title ? <><b>{w.title}</b>{" · " + w.line}</> : w.line}</span>
        ))}
        {said.text && <span className="k-chat-source__text">{said.text}</span>}
      </div>
    </div>
  );
}

export { ChatWakeSource };
