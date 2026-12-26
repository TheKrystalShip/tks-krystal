// A command at work. `CommandOutput` is what it prints as it prints it: the last lines stay in view unless the person
// scrolls up, and its head counts the lines above. `ChatCommandCard` is a command that goes on after the answer: how long
// it has run, its output on a press, and Stop, which ends that command alone; ended, one dimmed line says how.

import React from "react";

import { Button, IconButton, copyText } from "@thekrystalship/krystal";

import { ChatCard } from "./ChatCard.jsx";
import { useStop } from "./ChatMonitors.jsx";
import { clockOf } from "./ChatMessageParts.jsx";
import { SecretText } from "./SecretText.jsx";
import { commandEnd, commandLine, commandRuns, spanWords } from "./shell.js";

// How often a running command is asked what else it printed, and the most characters of it the page holds.
const ASK_MS = 1000;
const HELD = 200_000;

/** The time, kept current while `on`: a card's "4 min" goes on counting. */
function useNow(on, every = 1000) {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    if (!on) return undefined;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(t);
  }, [on, every]);
  return now;
}

const lineCount = (text) => (text ? text.replace(/\n$/, "").split("\n").length : 0);

// What a command printed so far, read while it runs. `above` counts the lines that are not held.
function useOutput(command, read) {
  const [out, setOut] = React.useState({ text: "", above: 0, ready: false });
  React.useEffect(() => {
    let live = true;
    let timer = null;
    let after = 0;
    let text = "";
    let above = 0;
    const ask = () => read(command, after).then((part) => {
      if (!live) return;
      text += part.text;
      above += part.skipped || 0;
      after = part.next;
      if (text.length > HELD) {
        const cut = text.indexOf("\n", text.length - HELD) + 1 || text.length - HELD;
        above += lineCount(text.slice(0, cut));
        text = text.slice(cut);
      }
      setOut({ text, above, ready: true });
      if (part.running) timer = setTimeout(ask, ASK_MS);
    }, () => { if (live) setOut((was) => ({ ...was, ready: true })); });
    ask();
    return () => { live = false; clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one reading a command, from its start to its end
  }, [command.id, read]);
  return out;
}

/**
 * Printed text in its box: its head counts the lines above the ones in view and copies all of it.
 * @param {object} props
 * @param {string} [props.id]
 * @param {string} props.text
 * @param {number} [props.above] lines before `text` that are not held
 */
function PrintedText({ id, text, above = 0 }) {
  const box = React.useRef(/** @type {HTMLPreElement | null} */ (null));
  const atEnd = React.useRef(true);
  const [scrolled, setScrolled] = React.useState(0);
  const [copied, setCopied] = React.useState(false);
  const measure = () => {
    const el = box.current;
    if (!el) return;
    atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 8;
    const lines = lineCount(text);
    setScrolled(el.scrollHeight > 0 ? Math.round((el.scrollTop / el.scrollHeight) * lines) : 0);
  };
  React.useLayoutEffect(() => {
    const el = box.current;
    if (el && atEnd.current) el.scrollTop = el.scrollHeight;
    measure();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- measured again as the text grows
  }, [text]);
  const hidden = above + scrolled;
  return (
    <div className="k-chat-output" id={id}>
      <div className="k-chat-output__head">
        <span>{hidden > 0 ? hidden + (hidden === 1 ? " line above" : " lines above") : ""}</span>
        <IconButton icon={copied ? "check" : "copy"} label={copied ? "Copied" : "Copy the output"} variant="ghost" size="xs"
          onClick={() => copyText(text).then((ok) => { if (ok) { setCopied(true); setTimeout(() => setCopied(false), 1500); } })} />
      </div>
      <pre ref={box} className="k-chat-output__text" tabIndex={0} aria-label="Output" onScroll={measure}><SecretText text={text} /></pre>
    </div>
  );
}

/**
 * What a command prints, read for as long as this is drawn.
 * @param {object} props
 * @param {string} [props.id]
 * @param {import("./types.js").ShellCommand} props.command
 * @param {import("./types.js").ShellHandle["output"]} props.read
 */
function CommandOutput({ id, command, read }) {
  const { text, above, ready } = useOutput(command, read);
  if (!text) return <p className="k-chat-output__none" id={id}>{ready ? "Nothing printed yet" : ""}</p>;
  return <PrintedText id={id} text={text} above={above} />;
}

/**
 * Stop for one command, with why it did not work.
 * @param {object} props
 * @param {import("./types.js").ShellCommand} props.command
 * @param {(command: import("./types.js").ShellCommand) => Promise<unknown>} props.onStop
 */
function StopCommand({ command, onStop }) {
  const { busy, failed, stop } = useStop(command, onStop);
  return (
    <>
      {failed && <span className="k-chat-output__failed" role="alert">{failed}</span>}
      <Button variant="ghost" size="xs" busy={busy} aria-label={"Stop " + commandLine(command)} onClick={stop}>Stop</Button>
    </>
  );
}

/**
 * A command that goes on after the answer, as a card under it.
 * @param {object} props
 * @param {import("./types.js").ShellCommand} props.command The command as the conversation's list holds it now.
 * @param {import("./types.js").ShellHandle} [props.shell] What may be done with it; absent, the card is only read.
 */
function ChatCommandCard({ command, shell }) {
  const [shown, setShown] = React.useState(false);
  const running = commandRuns(command);
  const now = useNow(running);
  const ended = !running ? clockOf(Date.parse(command.endedAt)) : null;
  return (
    <ChatCard className="k-chat-shell" icon="square-terminal" tone={running ? "accent" : "muted"} title={<code>{commandLine(command)}</code>} subMono={false}
      sub={running ? ["Running", command.startedAt && "for " + spanWords(now - Date.parse(command.startedAt))].filter(Boolean).join(" ") : [commandEnd(command), ended].filter(Boolean).join(" \u00b7 ")}
      action={running && shell ? (
        <>
          <Button variant={shown ? "secondary" : "ghost"} size="xs" aria-expanded={shown} onClick={() => setShown((s) => !s)}>Output</Button>
          {shell.onStop && command.stoppable !== false && <StopCommand command={command} onStop={shell.onStop} />}
        </>
      ) : null}>
      {shown && shell && <div className="k-chat-shell__output"><CommandOutput command={command} read={shell.output} /></div>}
    </ChatCard>
  );
}

export { ChatCommandCard, CommandOutput, PrintedText, StopCommand, useNow };
