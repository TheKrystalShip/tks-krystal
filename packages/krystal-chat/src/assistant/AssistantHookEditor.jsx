import React from "react";
import { Button, ConfirmDialog, Dialog, Field, Input, Notice, Tab, TabList, TabPanel, Tabs, Textarea } from "@thekrystalship/krystal";
import { toolLabel } from "../chat/conversation.js";

// AssistantHookEditor — one hook: its name, its script, and the schema of the tool it is for, as the assistant is given it. The
// schema stands beside the script where there is room for both, and in a tab of its own where there is not. Test runs the script on
// a call or an answer the operator writes, before anything is saved.

const MAX_TITLE = 80;
const MAX_SCRIPT = 20000;
// The width, in pixels, from which the script and the schema stand beside each other.
const BESIDE = 640;

/**
 * What the editor holds of a hook.
 * @typedef {{ title: string, script: string }} HookDraft
 */

/** Whether the element is wide enough for two columns, followed as it changes. */
function useBeside() {
  const ref = React.useRef(/** @type {HTMLFormElement | null} */ (null));
  const [beside, setBeside] = React.useState(false);
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const measure = () => setBeside(el.clientWidth >= BESIDE);
    measure();
    const seen = new ResizeObserver(measure);
    seen.observe(el);
    return () => seen.disconnect();
  }, []);
  return /** @type {const} */ ([ref, beside]);
}

const sentence = (words) => words.charAt(0).toUpperCase() + words.slice(1);

// What a test came to, in a line.
function Outcome({ tried, point }) {
  if (tried.outcome === "broke") return <Notice tone="warn" title="It broke">{sentence(tried.reason || "")}</Notice>;
  if (tried.outcome === "passed") {
    return <Notice tone="ok">{point === "before-call" ? "The call would run." : point === "after-call" ? "Nothing would be added." : "The answer would stand."}</Notice>;
  }
  return (
    <Notice tone={point === "after-call" ? "info" : "danger"} icon={point === "after-call" ? "plus" : point === "before-call" ? "ban" : "undo-2"}>
      {(point === "before-call" ? "Stopped: " : point === "after-call" ? "Added: " : "Written again: ") + tried.said}
    </Notice>
  );
}

/**
 * @param {object} props
 * @param {import("../chat/types.js").AssistantClient} props.client
 * @param {() => import("../chat/types.js").HookWrite} props.hook the hook as it stands in the editor
 * @param {string} props.point
 * @param {{ current: { call: string, text: string } }} props.on what it was last tested on, kept while the editor stands
 * @param {() => void} props.onClose
 */
function TestDialog({ client, hook, point, on, onClose }) {
  const [call, setCall] = React.useState(on.current.call);
  const [text, setText] = React.useState(on.current.text);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState(/** @type {string | null} */ (null));
  const [tried, setTried] = React.useState(/** @type {import("../chat/types.js").HookTried | null} */ (null));
  const ofCall = point !== "before-end";

  const run = () => {
    on.current = { call, text };
    setBusy(true);
    setErr(null);
    setTried(null);
    client.tryHook({ hook: hook(), ...(ofCall ? { arguments: call } : {}), ...(point === "before-call" ? {} : { text }) }).then(
      (answer) => { setBusy(false); setTried(answer); },
      (e) => { setBusy(false); setErr((e && e.userMessage) || "Couldn't test it."); },
    );
  };

  return (
    <Dialog title={ofCall ? "Test on a call" : "Test on an answer"} onClose={onClose}
      foot={<><Button variant="outline" onClick={onClose}>Close</Button><Button variant="primary" busy={busy} disabled={busy} onClick={run}>Run</Button></>}>
      <div className="k-assistant-hooks">
        {ofCall && <Field label="Arguments"><Textarea mono rows={5} spellCheck={false} value={call} onChange={(e) => { setCall(e.target.value); setTried(null); }} /></Field>}
        {point !== "before-call" && (
          <Field label={ofCall ? "Result" : "Answer"}><Textarea rows={3} value={text} onChange={(e) => { setText(e.target.value); setTried(null); }} /></Field>
        )}
        <div role="status">{err ? <Notice tone="danger">{err}</Notice> : tried && <Outcome tried={tried} point={point} />}</div>
      </div>
    </Dialog>
  );
}

/**
 * @param {object} props
 * @param {import("../chat/types.js").AssistantClient} props.client The assistant's client: its `writeHook`, `removeHook` and `tryHook`.
 * @param {import("../chat/types.js").HookInfo | null} props.hook The hook as the list holds it; null is a new one.
 * @param {string} props.point When it runs.
 * @param {import("../chat/types.js").HookTool | null} props.tool The tool it is for; null at the turn's end, and when the assistant has it no longer.
 * @param {string} [props.toolName] The tool's name; absent at the turn's end.
 * @param {string} props.start What a new script begins as.
 * @param {HookDraft} [props.draft] What was written before and not saved.
 * @param {(draft: HookDraft | null) => void} props.onDraft Told of every change; null once the editor holds what is saved.
 * @param {(list: import("../chat/types.js").HookList) => void} props.onDone Called with the list after the hook is saved or removed.
 */
function AssistantHookEditor({ client, hook, point, tool, toolName, start, draft, onDraft, onDone }) {
  const saved = hook ? { title: hook.title, script: hook.script || "" } : { title: "", script: start };
  const [{ title, script }, setHeld] = React.useState(draft || saved);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState(/** @type {string | null} */ (null));
  const [open, setOpen] = React.useState(/** @type {"test" | "remove" | null} */ (null));
  const testedOn = React.useRef({ call: "{}", text: "" });
  const [form, beside] = useBeside();

  const change = (part) => {
    const next = { title, script, ...part };
    setHeld(next);
    onDraft(next.title === saved.title && next.script === saved.script ? null : next);
  };
  const write = () => ({ title: title.trim(), point, ...(toolName ? { tool: toolName } : {}), script });
  const ready = !!title.trim() && !!script.trim() && !busy;
  const save = (e) => {
    e.preventDefault();
    if (!ready) return;
    setBusy(true);
    setErr(null);
    client.writeHook(write(), hook ? hook.name : undefined).then(onDone, (why) => { setBusy(false); setErr((why && why.userMessage) || "Couldn't save it."); });
  };

  const editor = (
    <Textarea mono className="k-assistant-hooks__script" aria-label="Script" rows={16} maxLength={MAX_SCRIPT} spellCheck={false} autoCapitalize="off" autoCorrect="off"
      value={script} onChange={(e) => change({ script: e.target.value })} />
  );
  const schema = toolName && (tool
    ? <pre className="k-assistant-hooks__schema" tabIndex={0} aria-label={"Schema of " + toolName}>{JSON.stringify(tool.parameters, null, 2)}</pre>
    : <Notice tone="warn">{"The assistant has no " + toolLabel(toolName) + " any longer."}</Notice>);

  return (
    <form ref={form} className="k-assistant-hooks" onSubmit={save}>
      {hook && hook.broken && <Notice tone="danger" title="It broke, and stops the work until it is fixed or off">{sentence(hook.broken.reason || "")}</Notice>}
      <Field label="Name"><Input wide maxLength={MAX_TITLE} placeholder="What people see when it acts" value={title} onChange={(e) => change({ title: e.target.value })} /></Field>
      {!schema ? <Field group label="Script">{editor}</Field> : beside ? (
        <div className="k-assistant-hooks__beside">
          <Field group label="Script">{editor}</Field>
          <Field group label={"Schema of " + toolName}>{schema}</Field>
        </div>
      ) : (
        <Tabs defaultValue="script">
          <TabList label="Script and schema"><Tab value="script">Script</Tab><Tab value="schema">Schema</Tab></TabList>
          <TabPanel value="script">{editor}</TabPanel>
          <TabPanel value="schema">{schema}</TabPanel>
        </Tabs>
      )}
      {err && <Notice tone="danger">{err}</Notice>}
      <div className="k-assistant-hooks__foot">
        {hook && <Button variant="ghost" tone="danger" disabled={busy} onClick={() => setOpen("remove")}>Remove</Button>}
        <Button variant="outline" className="k-assistant-hooks__test" disabled={busy || !script.trim()} onClick={() => setOpen("test")}>Test</Button>
        <Button type="submit" variant="primary" busy={busy} disabled={!ready}>Save</Button>
      </div>
      {open === "test" && <TestDialog client={client} hook={write} point={point} on={testedOn} onClose={() => setOpen(null)} />}
      {open === "remove" && (
        <ConfirmDialog tone="danger" title={"Remove " + hook.title + "?"} confirm="Remove" onClose={() => setOpen(null)}
          onConfirm={() => client.removeHook(hook.name).then(onDone)}>
          Its script is deleted.
        </ConfirmDialog>
      )}
    </form>
  );
}

export { AssistantHookEditor };
