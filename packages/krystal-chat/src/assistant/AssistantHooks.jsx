import React from "react";
import { Button, Icon, List, ListRow, Notice, SearchField, Skeleton, Toggle } from "@thekrystalship/krystal";
import { toolLabel } from "../chat/conversation.js";
import { AssistantHookEditor } from "./AssistantHookEditor.jsx";

// AssistantHooks — the operators' page of the agent's hooks, drawn by the chat in the conversation's place. A hook is a moment, a
// script and a name: the script runs at that moment of every turn, and what it decides is done. The assistant's own checks stand
// under those added, switched and never edited.
//
// Adding one is a page for each thing there is to decide: when it runs, for which tool, and the script (AssistantHookEditor).
// `view` says which stands open, and the chat's header names it (`hooksHead`) and leads back (`hooksBack`). `drafts` keeps what
// was written and not saved for as long as the chat stands, so going back loses nothing.

/**
 * Which page stands open: the list, one of the two questions a new hook is asked, or the editor, whose `name` is the hook's, absent
 * on a new one.
 * @typedef {{ page: "list" | "when" | "tool" | "editor", name?: string, title?: string, point?: string, tool?: string }} HooksView
 */

const POINTS = [
  { value: "before-call", icon: "circle-pause", label: "Before a tool", can: "It can stop the call" },
  { value: "after-call", icon: "arrow-right", label: "After a tool", can: "It can add to the result" },
  { value: "before-end", icon: "message-square", label: "Before it answers", can: "It can have the answer written again" },
];

/** When a hook runs, in words: "Before Server action". */
function momentOf(point, tool) {
  if (point === "before-end") return "Before it answers";
  return (point === "after-call" ? "After " : "Before ") + toolLabel(tool);
}

/**
 * What the chat's header says of a page.
 * @param {HooksView} view
 * @returns {{ title: string, sub?: string }}
 */
function hooksHead(view) {
  if (view.page === "when") return { title: "When does it run?" };
  if (view.page === "tool") return { title: (view.point === "after-call" ? "After" : "Before") + " which tool?" };
  if (view.page === "editor") return { title: view.title || "New hook", sub: momentOf(view.point, view.tool) };
  return { title: "Hooks" };
}

/**
 * Where Back leads from a page; null leaves the hooks.
 * @param {HooksView} view
 * @returns {HooksView | null}
 */
function hooksBack(view) {
  if (view.page === "list") return null;
  if (view.page === "when" || view.name) return { page: "list" };
  return view.page === "editor" && view.tool ? { page: "tool", point: view.point } : { page: "when" };
}

/** @param {string} iso */
function whenOf(iso) {
  const at = new Date(iso);
  const time = at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return at.toDateString() === new Date().toDateString() ? time : at.toLocaleDateString([], { day: "numeric", month: "short" }) + ", " + time;
}

const Tile = ({ icon, broken = false }) => (
  <span className={"k-assistant-memory__tile" + (broken ? " k-assistant-hooks__tile--broken" : "")}><Icon name={icon} size={16} /></span>
);

/**
 * @param {object} props
 * @param {import("../chat/types.js").AssistantClient | null} props.client The assistant's client; its `hooks` lists them. Null shows `unavailable`.
 * @param {HooksView} props.view The page that stands open.
 * @param {(view: HooksView) => void} props.onView Opens another.
 * @param {{ current: Record<string, import("./AssistantHookEditor.jsx").HookDraft> }} props.drafts What was written and not saved; the chat keeps it.
 * @param {(list: import("../chat/types.js").HookList) => void} [props.onList] Told of the list each time the assistant answers it.
 * @param {import("react").ReactNode} [props.unavailable] why there is nothing to show
 */
function AssistantHooks({ client, view, onView, drafts, onList, unavailable = null }) {
  const [list, setList] = React.useState(/** @type {import("../chat/types.js").HookList | null} */ (null));
  const [err, setErr] = React.useState(/** @type {string | null} */ (null));
  const [reads, setReads] = React.useState(0);
  const [busy, setBusy] = React.useState(false);
  const [filter, setFilter] = React.useState("");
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
  React.useEffect(() => { setFilter(""); }, [view.page]);

  if (!offered) return <div className="k-assistant-panel">{unavailable}</div>;
  if (!list) {
    return (
      <div className="k-assistant-panel">
        {err ? (
          <Notice tone="danger" action={<Button variant="outline" size="xs" onClick={() => { setErr(null); setReads((n) => n + 1); }}>Try again</Button>}>{err}</Notice>
        ) : (
          <List label="Loading">{[0, 1, 2].map((i) => <ListRow key={i} title={<Skeleton w={160} />} sub={<Skeleton w="70%" h={10} />} />)}</List>
        )}
      </div>
    );
  }

  if (view.page === "when") {
    return (
      <div className="k-assistant-panel">
        <List label="When it runs">
          {POINTS.map((p) => (
            <ListRow key={p.value} lead={<Tile icon={p.icon} />} title={p.label} sub={p.can}
              onOpen={() => onView(p.value === "before-end" ? { page: "editor", point: p.value } : { page: "tool", point: p.value })} />
          ))}
        </List>
      </div>
    );
  }

  if (view.page === "tool") {
    const needle = filter.trim().toLowerCase();
    const shown = list.tools.filter((t) => (t.name + " " + toolLabel(t.name)).toLowerCase().includes(needle));
    return (
      <div className="k-assistant-panel k-assistant-hooks">
        <SearchField value={filter} onChange={setFilter} placeholder="Filter tools" label="Filter tools" submit={false} />
        <List label="Tools">
          {shown.map((t) => (
            <ListRow key={t.name} lead={<Tile icon="wrench" />} title={toolLabel(t.name)} sub={t.name}
              onOpen={() => onView({ page: "editor", point: view.point, tool: t.name })} />
          ))}
        </List>
        {!shown.length && <Notice>No tool by that name.</Notice>}
      </div>
    );
  }

  if (view.page === "editor") {
    const hook = view.name ? list.hooks.find((h) => h.name === view.name) || null : null;
    const point = hook ? hook.point : view.point;
    const tool = hook ? hook.tool : view.tool;
    const key = view.name || [point, tool].join(" ");
    return (
      <div className="k-assistant-panel k-assistant-panel--wide">
        {view.name && !hook ? <Notice tone="warn">This hook was removed.</Notice> : (
          <AssistantHookEditor key={key} client={client} hook={hook} point={point} tool={list.tools.find((t) => t.name === tool) || null} toolName={tool}
            start={(list.starts.find((s) => s.point === point) || { script: "" }).script} draft={drafts.current[key]}
            onDraft={(draft) => { if (draft) drafts.current[key] = draft; else delete drafts.current[key]; }}
            onDone={(next) => { delete drafts.current[key]; take(next); onView({ page: "list" }); }} />
        )}
      </div>
    );
  }

  const flip = (hook, on) => {
    setBusy(true);
    setErr(null);
    client.switchHook(hook.name, on).then(
      (next) => { setBusy(false); take(next); },
      (e) => { setBusy(false); setErr((e && e.userMessage) || "Couldn't switch " + hook.title + "."); },
    );
  };
  const added = list.hooks.filter((h) => h.source !== "assistant");
  const own = list.hooks.filter((h) => h.source === "assistant");
  const row = (h) => {
    const mine = h.source !== "assistant";
    const what = mine ? momentOf(h.point, h.tool) + (drafts.current[h.name] ? " · not saved" : "") : h.description;
    return (
      <ListRow key={h.name} lead={<Tile icon={h.broken ? "alert-triangle" : mine ? "code" : "list-checks"} broken={!!h.broken} />}
        title={h.title} sub={h.broken ? "Broke at " + whenOf(h.broken.at) : mine ? what : undefined} detail={!mine && !h.broken ? what : undefined} tone={h.broken ? "danger" : undefined}
        actions={<Toggle on={h.on} label={h.title} disabled={busy} onChange={(on) => flip(h, on)} />}
        onOpen={mine ? () => onView({ page: "editor", name: h.name, title: h.title, point: h.point, tool: h.tool }) : undefined} />
    );
  };

  return (
    <div className="k-assistant-panel k-assistant-hooks">
      {err && <Notice tone="danger">{err}</Notice>}
      <List title="Added">{added.map(row)}</List>
      <List title="Built in">{own.map(row)}</List>
    </div>
  );
}

export { AssistantHooks, hooksBack, hooksHead };
