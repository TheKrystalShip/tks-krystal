import React from "react";
import {
  Button, Checkbox, ConfirmDialog, Disclosure, Field, Icon, IconButton, Input, Notice, Popover, RadioGroup, SearchField, Textarea,
} from "@thekrystalship/krystal";
import { toolLabel } from "../chat/conversation.js";

// AssistantHookForm — one hook added by an operator, written or changed in the list's place (AssistantHooks): what it does,
// when it runs, the tools it is for, and its script or its words. The chat's header above it names the hook and leads back.
//
// A script is tried here before it is saved, on a call or an answer the operator writes: the assistant runs it for real and
// says what a turn would make of it. The call starts as the tool's own arguments, which is what the script is given to read.

const MAX_TITLE = 80;
const MAX_TEXT = 1000;
const MAX_SCRIPT = 20000;
const MAX_SECONDS = 600;

const KINDS = [
  { value: "script", label: "Script", hint: "The script checks each call or answer, and what it decides is done." },
  { value: "block", label: "Block", hint: "The tool never runs." },
  { value: "remind", label: "Reminder", hint: "The assistant reads it once and may pass over it." },
];
const POINTS = [
  { value: "before-call", label: "Before a tool" },
  { value: "after-call", label: "After a tool" },
  { value: "before-end", label: "Before it answers" },
];
// What exit 2 does at each point.
const STOPS = {
  "before-call": "the call does not run, and the assistant reads what it wrote to stderr",
  "after-call": "the assistant reads what it wrote to stderr under the result",
  "before-end": "the answer is written again, after what it wrote to stderr; twice at most, then it stands",
};

/**
 * What a script reads on its standard input at a point, whole, as JSON text.
 * @param {string} point
 * @param {import("../chat/types.js").HookTool} [tool]
 */
function inputOf(point, tool) {
  const common = { session_id: "a conversation's id", cwd: "the folder the script runs in" };
  if (point === "before-end") {
    return JSON.stringify({ ...common, hook_event_name: "Stop", last_assistant_message: "The answer, whole.", stop_hook_active: false }, null, 2);
  }
  let args = {};
  try { args = JSON.parse(tool ? tool.sample : "{}"); } catch { /* a sample that is no JSON shows none */ }
  return JSON.stringify({
    ...common, hook_event_name: point === "after-call" ? "PostToolUse" : "PreToolUse", tool_name: tool ? tool.name : "", tool_input: args,
    tool_use_id: "the call's id", ...(point === "after-call" ? { tool_response: "What the tool answered, as text." } : {}),
  }, null, 2);
}

// A property's type as a schema gives it: its words, a list's items, or the kinds it may be.
function typeOf(schema) {
  if (!schema || typeof schema !== "object") return "any";
  if (Array.isArray(schema.enum)) return schema.enum.map((v) => JSON.stringify(v)).join(" | ");
  const either = schema.anyOf || schema.oneOf;
  if (Array.isArray(either)) return either.map(typeOf).join(" | ");
  const type = Array.isArray(schema.type) ? schema.type.join(" | ") : schema.type || "any";
  return type === "array" && schema.items ? "array of " + typeOf(schema.items) : type;
}

/**
 * A hook as its form holds it.
 * @typedef {object} HookDraft
 * @property {"script" | "block" | "remind"} kind
 * @property {string} point
 * @property {string[]} tools
 * @property {string} script
 * @property {string} text
 * @property {string} title
 * @property {string} seconds
 * @property {string | null} call the call a script is tried on, once the operator wrote one; null is the tool's own sample
 * @property {string} answer the result or the answer a script is tried on
 */

/**
 * @param {import("../chat/types.js").HookInfo | null} hook
 * @param {boolean} scripts
 * @returns {HookDraft}
 */
function draftOf(hook, scripts) {
  return {
    kind: !hook ? (scripts ? "script" : "block") : hook.does === "script" ? "script" : hook.does === "refuse" ? "block" : "remind",
    point: (hook && hook.point) || "before-call",
    tools: (hook && hook.tools) || [],
    script: (hook && hook.script) || "",
    text: (hook && hook.text) || "",
    title: (hook && hook.title) || "",
    seconds: String((hook && hook.timeoutSeconds) || 10),
    call: null,
    answer: "",
  };
}

/**
 * The hook as the assistant takes it.
 * @param {HookDraft} d
 * @returns {import("../chat/types.js").HookWrite}
 */
function writeOf(d) {
  const title = d.title.trim();
  if (d.kind === "script") {
    return {
      title, does: "script", point: d.point, tools: d.point === "before-end" ? [] : d.tools, script: d.script, timeoutSeconds: Number(d.seconds),
    };
  }
  return { title, does: d.kind === "block" ? "refuse" : d.point === "after-call" ? "note" : "hold", tools: d.tools, text: d.text.trim() };
}

// What the draft still needs, in words: `what` for what it does, `all` with its name.
function missing(d, known) {
  const what = [];
  const script = d.kind === "script";
  if (!(script && d.point === "before-end")) {
    if (!d.tools.length) what.push("a tool");
    else if (d.tools.some((t) => !known.has(t))) what.push("the tools that are gone taken out");
  }
  if (script) {
    if (!d.script.trim()) what.push("a script");
    if (!/^\d+$/.test(d.seconds.trim()) || Number(d.seconds) < 1 || Number(d.seconds) > MAX_SECONDS) what.push("a time of 1 to " + MAX_SECONDS + " seconds");
  } else if (!d.text.trim()) what.push("what to say");
  return { what, all: d.title.trim() ? what : what.concat("a name") };
}

/** @param {string[]} parts */
const listed = (parts) => (parts.length < 2 ? parts.join("") : parts.slice(0, -1).join(", ") + " and " + parts[parts.length - 1]);

/**
 * The tools a hook is for, each taken out by its cross, and a list to pick more from.
 * @param {{ value: string[], tools: import("../chat/types.js").HookTool[], onChange: (next: string[]) => void }} props
 */
function ToolPicker({ value, tools, onChange }) {
  const [filter, setFilter] = React.useState("");
  const needle = filter.trim().toLowerCase();
  const shown = tools.filter((t) => !needle || (t.name + " " + toolLabel(t.name)).toLowerCase().includes(needle));
  const known = new Set(tools.map((t) => t.name));
  return (
    <div className="k-assistant-hooks__tools">
      {value.map((name) => (
        <span key={name} className={"k-assistant-hooks__tool" + (known.has(name) ? "" : " k-assistant-hooks__tool--gone")}>
          {!known.has(name) && <Icon name="alert-triangle" size={13} />}
          {toolLabel(name) + (known.has(name) ? "" : " · gone")}
          <IconButton icon="x" size="xs" variant="ghost" label={"Take out " + toolLabel(name)} onClick={() => onChange(value.filter((t) => t !== name))} />
        </span>
      ))}
      <Popover label="Tools" placement="bottom-start" onOpenChange={(open) => { if (!open) setFilter(""); }}
        trigger={<Button variant="outline" size="sm" icon="plus">Tool</Button>}>
        <div className="k-assistant-hooks__pick">
          <SearchField value={filter} onChange={setFilter} placeholder="Filter tools" label="Filter tools" submit={false} />
          <div className="k-assistant-hooks__options">
            {shown.map((t) => (
              <Checkbox key={t.name} checked={value.includes(t.name)}
                onChange={(on) => onChange(on ? value.concat(t.name) : value.filter((n) => n !== t.name))}>
                {toolLabel(t.name)}
              </Checkbox>
            ))}
            {shown.length === 0 && <span className="k-assistant-hooks__none">No tool by that name</span>}
          </div>
        </div>
      </Popover>
    </div>
  );
}

/**
 * What a call of a tool looks like to the script: the JSON it reads, each argument, and the schema as the assistant has it.
 * @param {{ tool: import("../chat/types.js").HookTool, point: string, open: boolean }} props
 */
function CallShape({ tool, point, open }) {
  const schema = tool.parameters || {};
  const required = new Set(schema.required || []);
  const args = Object.entries(schema.properties || {});
  return (
    <Disclosure summary={"A call of " + toolLabel(tool.name)} aside={<code className="k-assistant-hooks__code">{tool.name}</code>} level={4} defaultOpen={open}>
      <div className="k-assistant-hooks__shape">
        <span className="k-assistant-hooks__none">The script reads</span>
        <pre className="k-assistant-hooks__json" tabIndex={0} aria-label={"What the script reads for " + toolLabel(tool.name)}>{inputOf(point, tool)}</pre>
        {args.length === 0 ? <span className="k-assistant-hooks__none">This tool takes no arguments.</span> : (
          <dl className="k-assistant-hooks__args">
            {args.map(([name, prop]) => (
              <div key={name}>
                <dt>
                  <code className="k-assistant-hooks__code">{name}</code>
                  <span className="k-assistant-hooks__type">{typeOf(prop)}</span>
                  {!required.has(name) && <span className="k-assistant-hooks__none">may be absent</span>}
                </dt>
                {prop && prop.description && <dd>{prop.description}</dd>}
              </div>
            ))}
          </dl>
        )}
        <Disclosure summary="JSON Schema" variant="plain" level={5}>
          <pre className="k-assistant-hooks__json" tabIndex={0} aria-label={"The schema of " + toolLabel(tool.name)}>{JSON.stringify(schema, null, 2)}</pre>
        </Disclosure>
      </div>
    </Disclosure>
  );
}

// What a try came to, in the words of the point it was tried at.
function Tried({ tried, point }) {
  if (tried.outcome === "broke") {
    return <Notice tone="warn" title="The script broke">{tried.reason + " In a conversation this stops the work."}</Notice>;
  }
  if (tried.outcome === "passed") {
    return <Notice tone="ok">{point === "before-call" ? "It lets this call run." : point === "after-call" ? "It has nothing to add." : "It lets this answer stand."}</Notice>;
  }
  return (
    <Notice tone="info" icon="ban" block
      title={point === "before-call" ? "It stops this call" : point === "after-call" ? "It adds to this result" : "It has this answer written again"}>
      <span>The assistant reads:</span>
      <pre className="k-assistant-hooks__reads">{tried.reads}</pre>
    </Notice>
  );
}

/**
 * @param {object} props
 * @param {import("../chat/types.js").AssistantClient} props.client
 * @param {HookDraft} props.draft
 * @param {(part: Partial<HookDraft>) => void} props.onChange
 * @param {import("../chat/types.js").HookTool[]} props.tools
 * @param {string[]} props.needs what the hook still needs before it can be tried
 * @param {(outcome: "passed" | "spoke" | "broke") => void} props.onTried
 */
function TryIt({ client, draft, onChange, tools, needs, onTried }) {
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState(/** @type {string | null} */ (null));
  const [tried, setTried] = React.useState(/** @type {import("../chat/types.js").HookTried | null} */ (null));
  const [on, setOn] = React.useState(draft.tools[0]);
  const tool = draft.tools.includes(on) ? on : draft.tools[0];
  const ofCall = draft.point !== "before-end";
  const sample = (tools.find((t) => t.name === tool) || { sample: "{}" }).sample;
  const call = draft.call === null ? sample : draft.call;

  // An outcome is of the script, the tool and the call it was tried with: a change of any makes it say nothing.
  React.useEffect(() => { setTried(null); setErr(null); }, [draft.script, draft.point, draft.answer, tool, call]);

  const run = () => {
    setBusy(true);
    setErr(null);
    setTried(null);
    client.tryHook({
      hook: writeOf(draft), ...(ofCall ? { tool, arguments: call } : {}), ...(draft.point === "before-call" ? {} : { text: draft.answer }),
    }).then(
      (answer) => { setBusy(false); setTried(answer); onTried(answer.outcome); },
      (e) => { setBusy(false); setErr((e && e.userMessage) || "Couldn't try it."); },
    );
  };

  return (
    <section className="k-assistant-hooks__try" aria-label="Try it">
      {ofCall && draft.tools.length > 1 && (
        <RadioGroup variant="segmented" size="sm" label="The tool to try it on" value={tool} onChange={(next) => { setOn(next); onChange({ call: null }); }}
          options={draft.tools.map((t) => ({ value: t, label: toolLabel(t) }))} />
      )}
      {ofCall && (
        <Field label="Try it on" aside="tool_input">
          <Textarea mono rows={Math.min(8, Math.max(3, call.split("\n").length))} value={call} spellCheck={false} onChange={(e) => onChange({ call: e.target.value })} />
        </Field>
      )}
      {draft.point !== "before-call" && (
        <Field label={ofCall ? "What it answered" : "An answer"} aside={ofCall ? "tool_response" : "last_assistant_message"}>
          <Textarea mono={ofCall} rows={3} value={draft.answer} onChange={(e) => onChange({ answer: e.target.value })} />
        </Field>
      )}
      <div className="k-assistant-hooks__run">
        <Button variant="outline" icon="play" busy={busy} disabled={busy || needs.length > 0 || (!ofCall && !draft.answer.trim())} onClick={run}>Try it</Button>
        <span className="k-assistant-hooks__none">{needs.length ? "Needs " + listed(needs) : !ofCall && !draft.answer.trim() ? "Needs an answer to try it on" : "Runs the script now, for real"}</span>
      </div>
      <div role="status">
        {err && <Notice tone="danger">{err}</Notice>}
        {tried && <Tried tried={tried} point={draft.point} />}
      </div>
    </section>
  );
}

/**
 * @param {object} props
 * @param {import("../chat/types.js").AssistantClient} props.client The assistant's client: its `writeHook`, `removeHook` and `tryHook`.
 * @param {import("../chat/types.js").HookInfo | null} props.hook The hook as the list holds it; null writes a new one.
 * @param {boolean} props.scripts Whether the assistant's host runs scripts; without, a script is not offered.
 * @param {import("../chat/types.js").HookTool[]} props.tools The tools a hook may be for.
 * @param {HookDraft} [props.draft] What was written before and not saved.
 * @param {(draft: HookDraft | null) => void} props.onDraft Told of every change; null once the form holds what is saved.
 * @param {(list: import("../chat/types.js").HookList) => void} props.onDone Called with the list after the hook is saved or removed.
 * @param {() => void} props.onCancel Leaves the form and drops what was written.
 */
function AssistantHookForm({ client, hook, scripts, tools, draft: kept, onDraft, onDone, onCancel }) {
  const [draft, setDraft] = React.useState(() => kept || draftOf(hook, scripts));
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState(/** @type {string | null} */ (null));
  const [removing, setRemoving] = React.useState(false);
  // How the script did when it was last tried as it stands; null since a change of it.
  const [tried, setTried] = React.useState(/** @type {string | null} */ (null));

  const change = (part) => {
    const next = { ...draft, ...part };
    if (next.script !== draft.script || next.point !== draft.point || next.tools !== draft.tools) setTried(null);
    setDraft(next);
    onDraft(JSON.stringify(writeOf(next)) === JSON.stringify(writeOf(draftOf(hook, scripts))) ? null : next);
  };
  const save = () => {
    setBusy(true);
    setErr(null);
    client.writeHook(writeOf(draft), hook ? hook.name : undefined)
      .then(onDone, (e) => { setBusy(false); setErr((e && e.userMessage) || "Couldn't save it."); });
  };

  const isScript = draft.kind === "script";
  const known = new Set(tools.map((t) => t.name));
  const needs = missing(draft, known);
  const kinds = scripts ? KINDS : KINDS.filter((k) => k.value !== "script");
  const changed = !hook || draft.script !== (hook.script || "") || draft.point !== hook.point;
  const untried = !isScript || needs.all.length ? "" : tried === "broke" ? "It broke when tried" : !tried && changed ? "Not tried since it changed" : "";
  const kind = KINDS.find((k) => k.value === draft.kind);
  // A reminder has no point before the answer.
  const pickKind = (next) => change({ kind: next, ...(next !== "script" && draft.point === "before-end" ? { point: "before-call" } : {}) });

  return (
    <form className="k-assistant-hooks__form" onSubmit={(e) => { e.preventDefault(); if (!busy && !needs.all.length) save(); }}>
      {hook && hook.broken && <Notice tone="danger" title="It broke, and stops the work until it is mended or turned off">{hook.broken.reason}</Notice>}
      <Field group label="What it does" hint={kind && kind.hint}>
        <RadioGroup variant="segmented" fill label="What it does" value={draft.kind} onChange={pickKind} options={kinds.map(({ value, label }) => ({ value, label }))} />
      </Field>
      {draft.kind !== "block" && (
        <Field group label="When">
          <RadioGroup variant="segmented" fill label="When" value={draft.point} onChange={(point) => change({ point })}
            options={isScript ? POINTS : POINTS.slice(0, 2)} />
        </Field>
      )}
      {!(isScript && draft.point === "before-end") && (
        <Field group label="For">
          <ToolPicker value={draft.tools} tools={tools} onChange={(next) => change({ tools: next })} />
        </Field>
      )}
      {isScript && draft.point === "before-end" && (
        <Field group label="The script reads">
          <pre className="k-assistant-hooks__json" tabIndex={0} aria-label="What the script reads">{inputOf(draft.point)}</pre>
        </Field>
      )}
      {isScript && draft.point !== "before-end" && tools.filter((t) => draft.tools.includes(t.name)).map((t, i) => (
        <CallShape key={t.name} tool={t} point={draft.point} open={i === 0} />
      ))}
      {isScript ? (
        <>
          <Field label="Script" aside={draft.script.length.toLocaleString("en-US") + " / " + MAX_SCRIPT.toLocaleString("en-US")}>
            <Textarea mono rows={10} maxLength={MAX_SCRIPT} value={draft.script} spellCheck={false} autoCapitalize="off" autoCorrect="off"
              onChange={(e) => change({ script: e.target.value })} />
          </Field>
          <dl className="k-assistant-hooks__ends">
            <dt>exit 0</dt><dd>{draft.point === "before-end" ? "the answer stands" : draft.point === "after-call" ? "nothing is added" : "the call runs"}</dd>
            <dt>exit 2</dt><dd>{STOPS[draft.point]}</dd>
            <dt>other</dt><dd>the hook broke: the work stops there, for everyone</dd>
          </dl>
        </>
      ) : (
        <Field label="What the assistant is told" aside={draft.text.length.toLocaleString("en-US") + " / " + MAX_TEXT.toLocaleString("en-US")}>
          <Textarea rows={3} maxLength={MAX_TEXT} value={draft.text} onChange={(e) => change({ text: e.target.value })} />
        </Field>
      )}
      <div className="k-assistant-hooks__pair">
        <Field label="Name"><Input wide maxLength={MAX_TITLE} value={draft.title} onChange={(e) => change({ title: e.target.value })} /></Field>
        {isScript && (
          <Field label="Time"><Input narrow align="end" inputMode="numeric" suffix="seconds" value={draft.seconds} onChange={(e) => change({ seconds: e.target.value })} /></Field>
        )}
      </div>
      {isScript && <TryIt client={client} draft={draft} onChange={change} tools={tools} needs={needs.what} onTried={setTried} />}
      {err && <Notice tone="danger">{err}</Notice>}
      <div className="k-assistant-hooks__foot">
        {hook && <Button variant="ghost" tone="danger" icon="trash-2" disabled={busy} onClick={() => setRemoving(true)}>Remove</Button>}
        <span className="k-assistant-hooks__why">{needs.all.length ? "Needs " + listed(needs.all) : untried}</span>
        <Button variant="ghost" disabled={busy} onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="primary" busy={busy} disabled={busy || needs.all.length > 0}>Save</Button>
      </div>
      {removing && (
        <ConfirmDialog tone="danger" icon="trash-2" title={"Remove " + hook.title + "?"} confirm="Remove" onClose={() => setRemoving(false)}
          onConfirm={() => client.removeHook(hook.name).then(onDone)}>
          {(hook.does === "script" ? "Its script is deleted." : "It is gone for everyone.") + " Turning it off keeps it."}
        </ConfirmDialog>
      )}
    </form>
  );
}

export { AssistantHookForm };
