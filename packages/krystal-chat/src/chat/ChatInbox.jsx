// What the conversation's inbox holds, where the person reads it. A message sent while the assistant works waits for
// the answer by default: it stands below the running answer, where it will be answered, dimmed, with a line under it
// that sends it now, has it wait again, or cancels it. The changes dock lists the same messages in its Messages section
// (ChatChanges.jsx), so either place changes the one inbox row. Once delivered, a message leaves both: a steer is drawn
// within the answer it reached, and a queued message becomes the message its own turn answers.
//
// `inputs` are the inbox's rows (`PendingInput`), oldest first; `onSendNow`, `onWait` and `onCancel` take an input id.
// While a run nobody started works (`unattended`), a waiting message waits for that run and then runs as the person. A
// wake that waits (`source`) is drawn as its source's message, "Monitor · {title}", not as the person's. A sub-agent's report
// is told with the others that wait, and is neither sent now nor skipped.

import { Button, Icon, IconButton } from "@thekrystalship/krystal";
import { renderMarkdown } from "./markdown.jsx";
import { ChatWakeSource } from "./ChatWakeSource.jsx";

/**
 * Whether a held message can be cancelled: any but a sub-agent's report, which the assistant always hears.
 * @param {import("./types.js").PendingInput} input
 */
function canCancel(input) {
  return !(input.source && input.source.kind === "subagent-report");
}

/**
 * Whether a held message can be sent now: a steer is text, so one with files waits for a turn of its own, as a
 * sub-agent's report does.
 * @param {import("./types.js").PendingInput} input
 */
function canSteer(input) {
  return !input.attachments && canCancel(input);
}

/**
 * What cancelling a held message is called: a wake is skipped.
 * @param {import("./types.js").PendingInput} input
 */
function cancelLabel(input) {
  return input.source ? "Skip this wake" : "Cancel this message";
}

/**
 * What the line under a held message says it is doing.
 * @param {import("./types.js").PendingInput} input
 * @param {boolean} [unattended] whether the running turn is one nobody started
 */
function heldWords(input, unattended = false) {
  if (input.delivery === "steer") return "Sending now, after its next step";
  return unattended ? "Waits for this run, then runs as you" : "Waits for this answer";
}

/**
 * One held message, drawn as the person's below the running answer.
 * @param {object} props
 * @param {import("./types.js").PendingInput} props.input
 * @param {(inputId: string) => void} [props.onSendNow]
 * @param {(inputId: string) => void} [props.onWait]
 * @param {(inputId: string) => void} [props.onCancel]
 * @param {boolean} [props.unattended] the running turn is one nobody started
 * @param {string} [props.parentTitle] on a sub-agent's own conversation, the title of the conversation that started it
 */
function ChatWaitingMessage({ input, onSendNow, onWait, onCancel, unattended, parentTitle }) {
  const steering = input.delivery === "steer";
  return (
    <div className={"k-chat-turn k-chat-turn--held" + (input.source ? "" : " k-chat-turn--user")}>
      {input.source
        ? <ChatWakeSource source={input.source} text={input.text} held parentTitle={parentTitle} />
        : <div className="k-chat-turn__bubble"><div className="k-chat-turn__said">{renderMarkdown(input.text)}</div></div>}
      <div className="k-chat-turn__held" role="status">
        <Icon name={steering ? "corner-down-right" : "clock"} size={12} strokeWidth={2} />
        <span>{heldWords(input, unattended) + (input.attachments ? " · " + input.attachments + (input.attachments === 1 ? " file" : " files") : "")}</span>
        {!steering && canSteer(input) && onSendNow && (
          <Button variant="ghost" size="xs" onClick={() => onSendNow(input.inputId)}>Send now</Button>
        )}
        {steering && onWait && (
          <Button variant="ghost" size="xs" onClick={() => onWait(input.inputId)}>Wait for the answer</Button>
        )}
        {onCancel && canCancel(input) && (
          <IconButton icon="x" label={cancelLabel(input)} variant="ghost" size="xs" onClick={() => onCancel(input.inputId)} />
        )}
      </div>
    </div>
  );
}

/**
 * Every message the inbox holds, oldest first.
 * @param {object} props
 * @param {import("./types.js").PendingInput[]} props.inputs
 * @param {(inputId: string) => void} [props.onSendNow]
 * @param {(inputId: string) => void} [props.onWait]
 * @param {(inputId: string) => void} [props.onCancel]
 * @param {boolean} [props.unattended] the running turn is one nobody started
 * @param {string} [props.parentTitle] on a sub-agent's own conversation, the title of the conversation that started it
 */
function ChatWaiting({ inputs, onSendNow, onWait, onCancel, unattended, parentTitle }) {
  if (!inputs.length) return null;
  return (
    <>
      {inputs.map((input) => (
        <ChatWaitingMessage key={input.inputId} input={input} onSendNow={onSendNow} onWait={onWait} onCancel={onCancel}
          unattended={unattended} parentTitle={parentTitle} />
      ))}
    </>
  );
}

export { ChatWaiting, canCancel, canSteer, cancelLabel, heldWords };
