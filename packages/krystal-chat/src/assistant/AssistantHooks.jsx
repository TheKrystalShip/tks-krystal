import React from "react";
import { Button, IconButton, Notice, SettingsRow, SettingsSection, Skeleton, Toggle } from "@thekrystalship/krystal";
import { toolLabel } from "../chat/conversation.js";
import { AssistantHookForm } from "./AssistantHookForm.jsx";

// AssistantHooks — the operators' page of the agent's hooks, drawn by the chat in the conversation's place: what runs at a
// fixed point of every turn, whatever the model does. The assistant's own checks are switched; the hooks added here, a
// script, a block or a reminder, are written, changed, switched and removed (AssistantHookForm).
//
// The list is the assistant's, the same for every operator, and every change answers it whole. `view` says what is open:
// the list, or a hook's form, whose name is null for a new one. `drafts` keeps what was written in a form and not saved, by
// the hook's name, for as long as the chat stands: leaving a form loses nothing, and its hook's row says so.

const KIND_ICONS = { script: "code", refuse: "ban", hold: "message-square", note: "message-square" };
const NEW = "";

/** @param {string} iso */
const dayOf = (iso) => new Date(iso).toLocaleDateString([], { day: "numeric", month: "short" });
/** @param {string} iso */
const timeOf = (iso) => {
  const at = new Date(iso);
  return (at.toDateString() === new Date().toDateString() ? "" : dayOf(iso) + ", ")
    + at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
};

/** @param {string[] | undefined} tools */
const named = (tools) => (tools || []).map((t) => toolLabel(t)).join(", ");

/**
 * Where an added hook stands in a turn and what it is, in a line.
 * @param {import("../chat/types.js").HookInfo} hook
 */
function lineOf(hook) {
  if (hook.does === "refuse") return "Blocks " + named(hook.tools);
  const kind = hook.does === "script" ? "Script" : "Reminder";
  if (hook.point === "before-end") return kind + " · before it answers";
  return kind + (hook.point === "after-call" ? " · after " : " · before ") + named(hook.tools);
}

/**
 * @param {object} props
 * @param {import("../chat/types.js").HookInfo} props.hook
 * @param {boolean} props.busy
 * @param {boolean} [props.unsaved] whether its form holds something not saved
 * @param {(on: boolean) => void} props.onSwitch
 * @param {() => void} [props.onEdit]
 */
function HookRow({ hook, busy, unsaved = false, onSwitch, onEdit }) {
  const own = hook.source === "assistant";
  const broken = hook.broken;
  return (
    <SettingsRow icon={broken ? "alert-triangle" : own ? "list-checks" : KIND_ICONS[hook.does || ""] || "code"}
      tone={broken ? "danger" : undefined} title={hook.title}
      sub={(
        <>
          {broken ? "Broke at " + timeOf(broken.at) + ": " + broken.reason
            : !hook.on ? "Off" + (hook.at ? " since " + dayOf(hook.at) : "")
            : own ? hook.description : lineOf(hook)}
          {!own && !broken && hook.on && hook.text && <span className="k-assistant-hooks__said">{hook.text}</span>}
          {unsaved && <span className="k-assistant-hooks__said">Changes not saved</span>}
        </>
      )}>
      {onEdit && <IconButton icon="pencil" size="sm" variant="ghost" label={"Edit " + hook.title} onClick={onEdit} />}
      <Toggle on={hook.on} label={hook.title} disabled={busy} onChange={onSwitch} />
    </SettingsRow>
  );
}

/**
 * @param {object} props
 * @param {import("../chat/types.js").AssistantClient | null} props.client The assistant's client; its `hooks` lists them. Null shows `unavailable`.
 * @param {{ page: "list" | "form", name?: string | null }} props.view What is open: the list, or the form of the hook `name`, null for a new one.
 * @param {(view: { page: "list" | "form", name?: string | null, title?: string }) => void} props.onView Opens another; the chat's header names it.
 * @param {{ current: Record<string, import("./AssistantHookForm.jsx").HookDraft> }} props.drafts What was written and not saved, by the hook's name; the chat keeps it while it stands.
 * @param {(list: import("../chat/types.js").HookList) => void} [props.onList] Told of the list each time the assistant answers it.
 * @param {import("react").ReactNode} [props.unavailable] why there is nothing to show
 */
function AssistantHooks({ client, view, onView, drafts, onList, unavailable = null }) {
  const [list, setList] = React.useState(/** @type {import("../chat/types.js").HookList | null} */ (null));
  const [err, setErr] = React.useState(/** @type {string | null} */ (null));
  const [reads, setReads] = React.useState(0);
  const [busy, setBusy] = React.useState(false);
  const [done, setDone] = React.useState(/** @type {{ name: string, title: string, on: boolean } | null} */ (null));
  const offered = !!client && typeof client.hooks === "function";

  const told = React.useRef(onList);
  told.current = onList;
  const take = React.useCallback((next) => {
    setList(next);
    setErr(null);
    if (told.current) told.current(next);
  }, []);

  React.useEffect(() => {
    if (!offered) return undefined;
    let live = true;
    client.hooks().then(
      (next) => { if (live) take(next); },
      (e) => { if (live) setErr((e && e.userMessage) || "Couldn't read the assistant's hooks."); },
    );
    return () => { live = false; };
  }, [client, offered, reads, take]);

  if (!offered) return <div className="k-assistant-panel">{unavailable}</div>;
  if (!list) {
    return (
      <div className="k-assistant-panel">
        {err ? (
          <Notice tone="danger" action={<Button variant="outline" size="xs" onClick={() => { setErr(null); setReads((n) => n + 1); }}>Try again</Button>}>{err}</Notice>
        ) : (
          <SettingsSection icon="list-checks" title="Checks before it answers">
            {[0, 1, 2].map((i) => <SettingsRow key={i} icon="list-checks" title={<Skeleton w={160} />} sub={<Skeleton w="70%" h={10} />} />)}
          </SettingsSection>
        )}
      </div>
    );
  }

  if (view.page === "form") {
    const hook = view.name ? list.hooks.find((h) => h.name === view.name) || null : null;
    const key = view.name || NEW;
    if (view.name && !hook) {
      return (
        <div className="k-assistant-panel">
          <Notice tone="warn" action={<Button variant="outline" size="xs" onClick={() => onView({ page: "list" })}>All hooks</Button>}>This hook was removed.</Notice>
        </div>
      );
    }
    const leave = () => { delete drafts.current[key]; onView({ page: "list" }); };
    return (
      <div className="k-assistant-panel">
        <AssistantHookForm key={key} client={client} hook={hook} scripts={list.scripts} tools={list.tools} draft={drafts.current[key]}
          onDraft={(draft) => { if (draft) drafts.current[key] = draft; else delete drafts.current[key]; }}
          onDone={(next) => { take(next); setDone(null); leave(); }} onCancel={leave} />
      </div>
    );
  }

  const flip = (hook, on) => {
    setBusy(true);
    setErr(null);
    client.switchHook(hook.name, on).then(
      (next) => { setBusy(false); take(next); setDone({ name: hook.name, title: hook.title, on }); },
      (e) => { setBusy(false); setErr((e && e.userMessage) || "Couldn't switch " + hook.title + "."); },
    );
  };
  const own = list.hooks.filter((h) => h.source === "assistant");
  const added = list.hooks.filter((h) => h.source !== "assistant");
  const on = (hooks) => hooks.filter((h) => h.on).length + " of " + hooks.length + " on";

  return (
    <div className="k-assistant-panel">
      {err && <Notice tone="danger">{err}</Notice>}
      {done && !err && (
        <Notice tone="info" action={<Button variant="ghost" size="xs" disabled={busy} onClick={() => flip(done, !done.on)}>Undo</Button>}>
          {done.title + (done.on ? " is on" : " is off") + " for everyone, from each conversation's next message."}
        </Notice>
      )}
      {own.length > 0 && (
        <SettingsSection icon="list-checks" title="Checks before it answers" meta={on(own)}>
          {own.map((h) => <HookRow key={h.name} hook={h} busy={busy} onSwitch={(next) => flip(h, next)} />)}
        </SettingsSection>
      )}
      <SettingsSection icon="code" title="Added here" meta={added.length ? on(added) : "None yet"}
        action={(
          <Button variant="outline" size="xs" icon="plus" onClick={() => onView({ page: "form", name: null })}>
            {drafts.current[NEW] ? "Go on writing" : "Write a hook"}
          </Button>
        )}>
        {added.map((h) => (
          <HookRow key={h.name} hook={h} busy={busy} unsaved={!!drafts.current[h.name]} onSwitch={(next) => flip(h, next)}
            onEdit={() => onView({ page: "form", name: h.name, title: h.title })} />
        ))}
      </SettingsSection>
    </div>
  );
}

export { AssistantHooks };
