// ChatForm — what an agent asks for in the middle of its work: words, a number, a choice, yes or no, a day, all in one form,
// or a visit to a page. It stands where the work stopped, filled in with what the agent suggests, and Answer waits until
// every field that must be is filled in and none holds a value the agent would refuse. Decline sends no values and the
// agent goes on without them. Once it is over it is one line that says how: the values, declined, or ended before an answer.
//
// `msg` is a `form` entry: `{ requestId, title, fields }` or `{ requestId, title, url }`, its state `open`, `opened` (the
// page was opened and the agent waits for what the person does there), `accept`, `decline`, `done` or `ended`. The page
// opens in a tab of its own, named by the site its address says; an address that is no web page is not opened.

import React from "react";

import { Button, DatePicker, DateTimePicker, Field, Input, OptionList, Spinner, Toggle } from "@thekrystalship/krystal";

import { ChatCard } from "./ChatCard.jsx";
import { clockOf } from "./ChatMessageParts.jsx";
import { answerWords, contentOf, isReady, problemOf, siteOf, startValues } from "./forms.js";

const MANY = 8;

function FormField({ field, value, alone, disabled, onChange, onEnter }) {
  const id = React.useId();
  const problem = problemOf(field, value);
  const label = alone ? undefined : field.label;
  const more = { label, labelId: id, aside: field.optional && !alone ? "\u00b7 optional" : undefined, hint: field.description, error: problem || undefined };
  const named = alone ? { "aria-label": field.label } : {};

  if (field.kind === "yesno") {
    return (
      <div className="k-chat-form__yesno">
        <span className="k-chat-form__words">
          <span>{field.label}</span>
          {field.description && <span className="k-chat-form__about">{field.description}</span>}
        </span>
        <Toggle on={!!value} label={field.label} disabled={disabled} onChange={onChange} />
      </div>
    );
  }
  if (field.kind === "one" || field.kind === "several") {
    return (
      <Field group {...more}>
        <OptionList size="sm" multiple={field.kind === "several"} label={field.label} disabled={disabled} collapsedAfter={MANY}
          options={(field.options || []).map((o) => ({ value: o.value, label: o.label, detail: o.description }))}
          value={value} onChange={onChange} />
      </Field>
    );
  }
  if (field.kind === "day" || field.kind === "moment") {
    const Picker = field.kind === "day" ? DatePicker : DateTimePicker;
    return (
      <Field group {...more}>
        <Picker size="sm" wide value={value} disabled={disabled} title={field.label} clearLabel="Clear" onChange={onChange}
          {...(field.kind === "day" ? { clearable: true } : {})} />
      </Field>
    );
  }
  return (
    <Field {...more}>
      <Input size="sm" wide value={value} disabled={disabled} invalid={!!problem} {...named}
        inputMode={field.kind === "number" ? (field.whole ? "numeric" : "decimal") : field.format === "email" ? "email" : field.format === "uri" ? "url" : undefined}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); onEnter(); } }} />
    </Field>
  );
}

const ENDED = {
  accept: { icon: "check", tone: "ok", sub: "Answered" },
  done: { icon: "check", tone: "ok", sub: "Done" },
  decline: { icon: "x", tone: "neutral", sub: "Declined" },
  ended: { icon: "clock", tone: "neutral", sub: "Ended before you answered" },
};

/**
 * @param {object} props
 * @param {import("./types.js").Message} props.msg The `form` entry.
 * @param {string} [props.assistantName] Who waits for the answer.
 * @param {number | null} [props.asked] A number that changes each time the person asks to see it, which brings it into view.
 * @param {(msg: import("./types.js").Message, answer: import("./types.js").FormAnswer) => unknown} [props.onAnswer] Sends the answer; it may return a promise. Absent, the form is only read.
 */
function ChatForm(props) {
  const { msg, asked = null } = props;
  const root = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  React.useEffect(() => {
    if (asked == null || !root.current) return;
    root.current.scrollIntoView({ block: "center" });
    root.current.focus({ preventScroll: true });
  }, [asked]);
  return <div ref={root} tabIndex={-1} className="k-chat-form__stand"><FormCard key={msg.requestId} {...props} /></div>;
}

/** @param {Omit<Parameters<typeof ChatForm>[0], "asked"> & { asked?: number | null }} props */
function FormCard({ msg, assistantName = "The assistant", onAnswer }) {
  const fields = msg.fields || [];
  const [values, setValues] = React.useState(() => startValues(fields));
  const [sending, setSending] = React.useState(/** @type {string | null} */ (null));
  const [failed, setFailed] = React.useState(/** @type {string | null} */ (null));
  const waits = (msg.state === "open" || msg.state === "opened") && !!onAnswer;

  if (!waits) {
    const end = ENDED[msg.state] || ENDED.ended;
    const at = msg.repliedAt != null && msg.state !== "ended" ? clockOf(msg.repliedAt) : null;
    const said = msg.state === "accept" ? answerWords(fields, msg.given) : "";
    return (
      <ChatCard className="k-chat-actcard k-chat-form" icon={end.icon} tone={/** @type {any} */ (end.tone)} title={msg.title} subMono={false}
        sub={said || [end.sub, at].filter(Boolean).join(" \u00b7 ")} />
    );
  }

  const send = async (/** @type {import("./types.js").FormAnswer} */ answer) => {
    if (sending) return;
    setSending(answer.action);
    setFailed(null);
    try {
      await onAnswer(msg, answer);
    } catch (e) {
      setFailed((e && e.userMessage) || "That didn\u2019t go through. Try again.");
    }
    setSending(null);
  };
  const decline = (
    <Button variant="ghost" size="sm" busy={sending === "decline"} disabled={!!sending} onClick={() => send({ action: "decline" })}>Decline</Button>
  );
  const why = failed && <p className="k-chat-form__failed" role="alert">{failed}</p>;

  if (msg.url) {
    const site = siteOf(msg.url);
    const opened = msg.state === "opened";
    const open = () => {
      window.open(msg.url, "_blank", "noopener,noreferrer");
      if (!opened) send({ action: "accept" });
    };
    return (
      <ChatCard className="k-chat-actcard k-chat-form" tone="accent" icon="external-link" title={msg.title} subMono={false}
        sub={!site ? "Its address cannot be opened" : opened ? "Waiting for " + site : site} action={opened ? <Spinner size={14} /> : null}>
        {why}
        <div className="k-chat-form__foot">
          {site && (
            <Button variant={opened ? "outline" : "primary"} size="sm" icon="external-link" busy={sending === "accept"} disabled={!!sending} onClick={open}>
              {opened ? "Open again" : "Open " + site}
            </Button>
          )}
          {!opened && decline}
        </div>
      </ChatCard>
    );
  }

  const ready = isReady(fields, values);
  const answer = () => { if (ready) send({ action: "accept", content: contentOf(fields, values) }); };
  const alone = fields.length === 1 && fields[0].label === msg.title;
  return (
    <ChatCard className="k-chat-actcard k-chat-form" tone="accent" icon="circle-help" title={msg.title} subMono={false}
      sub={assistantName + " is waiting for your answer"}>
      <div className="k-chat-form__fields" role="group" aria-label={msg.title}>
        {fields.map((f) => (
          <FormField key={f.name} field={f} value={values[f.name]} alone={alone} disabled={!!sending} onEnter={answer}
            onChange={(v) => setValues((all) => ({ ...all, [f.name]: v }))} />
        ))}
      </div>
      {why}
      <div className="k-chat-form__foot">
        <Button variant="primary" size="sm" busy={sending === "accept"} disabled={!ready || !!sending} onClick={answer}>Answer</Button>
        {decline}
      </div>
    </ChatCard>
  );
}

export { ChatForm };
