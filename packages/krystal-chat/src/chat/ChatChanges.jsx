// What a change or an edit looks like in the chat (see changes.js for the two kinds). In the answer
// each is the row of the call that made it, in the turn's activity list (ChatActivity); one whose call
// has no row there is a compact row of its own (ChatChange): a pencil, what it does, what it edits, and
// how many lines go in and out; pressed while undecided it opens the changes dock at it, and once
// decided it says how it ended and opens to its diff. The dock (ChatChangesDock) stands on top of the composer while any of
// the conversation's is undecided, for as long as that lasts: collapsed, a row counting them with Keep
// all and Undo all; pulled up or tapped, a sheet of every one with its diff and its own Keep and Undo,
// the decided ones folded below with how they ended.
//
// The chat's words for a change are its own; what a change is called comes from the caller as
// `title`, with `marks`, the argument values in it (the subject, the target) drawn in bold.

import React from "react";
import { DockHandle, Icon, IconButton, Spinner, useDockDrag } from "@thekrystalship/krystal";
import { ChatDiff } from "./ChatDiff.jsx";
import { baseName, clockOf } from "./ChatMessageParts.jsx";
import { changeStanding, changeWords, editTotals, numberedDiff } from "./changes.js";

const OPEN_SHARE = 0.75; // the open sheet stands at most this share of the room above the composer

/**
 * The title with each of `marks` found in it drawn in bold.
 * @param {object} props
 * @param {string} props.title
 * @param {string[]} [props.marks]
 */
function ChangeTitle({ title, marks }) {
  const found = (marks || []).filter((m) => typeof m === "string" && m && title.includes(m));
  if (!found.length) return <>{title}</>;
  const parts = [];
  let rest = title;
  let key = 0;
  while (rest) {
    let at = -1;
    let hit = "";
    for (const m of found) {
      const i = rest.indexOf(m);
      if (i >= 0 && (at < 0 || i < at || (i === at && m.length > hit.length))) { at = i; hit = m; }
    }
    if (at < 0) { parts.push(rest); break; }
    if (at > 0) parts.push(rest.slice(0, at));
    parts.push(<b key={key++}>{hit}</b>);
    rest = rest.slice(at + hit.length);
  }
  return <>{parts}</>;
}

/**
 * Lines added and removed, as `+A −D`.
 * @param {object} props
 * @param {{ added: number, removed: number }} props.totals
 */
function ChangeCount({ totals }) {
  return (
    <span className="k-chat-change__count"
      title={totals.added + " line" + (totals.added === 1 ? "" : "s") + " added, " + totals.removed + " removed"}>
      <span className="k-chat-change__added">{"+" + totals.added}</span>
      {" "}
      <span className="k-chat-change__removed">{"−" + totals.removed}</span>
    </span>
  );
}

/**
 * One edit's diff, numbered as the file numbers its lines.
 * @param {object} props
 * @param {import("./types.js").ChangeEdit} props.edit
 */
function ChatChangeDiff({ edit }) {
  const rows = React.useMemo(() => numberedDiff(edit), [edit]);
  return <ChatDiff rows={rows} label={"Changes to " + baseName(edit.path)} numbered />;
}

/** @param {import("./types.js").Message} msg */
const pathsOf = (msg) => (msg.edits || []).map((e) => e.path).filter(Boolean).join(", ");

/**
 * What a change came to, as one line: how it ended (Kept, Undone, Applied, Discarded, or a failure with the reason), or what is being done to it with its latest step.
 * @param {object} props
 * @param {import("./types.js").Message} props.msg
 * @param {import("./types.js").ChangeStanding} props.standing
 */
function ChangeEnd({ msg, standing }) {
  if (standing === "undecided") return null;
  if (standing === "deciding") {
    return (
      <div className="k-chat-change__end k-chat-change__end--deciding" role="status">
        <Spinner size={12} />
        <span className="k-chat-change__note">{msg.progress || changeWords(msg, standing)}</span>
      </div>
    );
  }
  return (
    <div className={"k-chat-change__end k-chat-change__end--" + standing}>
      {standing === "kept" && <Icon name="check" size={12} strokeWidth={2.6} />}
      <span className="k-chat-change__state">{changeWords(msg, standing)}</span>
      {msg.outcome && <span className="k-chat-change__note">{"· " + msg.outcome}</span>}
    </div>
  );
}

/**
 * The head every change is drawn with: a pencil, its title over the paths it edited, and its line count.
 * @param {object} props
 * @param {string} props.title
 * @param {string[]} [props.marks]
 * @param {import("./types.js").Message} props.msg
 * @param {import("./types.js").ChangeStanding} props.standing
 * @param {import("react").ReactNode} [props.end] What stands at the right in place of the line count.
 */
function ChangeHead({ title, marks, msg, standing, end }) {
  const totals = editTotals(msg.edits);
  const paths = pathsOf(msg);
  return (
    <>
        <span className={"k-chat-change__pen" + (standing === "undone" ? " k-chat-change__pen--muted" : "")}>
          <Icon name={standing === "undone" ? "undo-2" : "pen-line"} size={14} strokeWidth={2} />
        </span>
        <span className="k-chat-change__titles">
          <span className="k-chat-change__title"><ChangeTitle title={title} marks={marks} /></span>
          {paths && <span className="k-chat-change__path">{paths}</span>}
        </span>
        {end !== undefined ? end : <ChangeCount totals={totals} />}
    </>
  );
}

/**
 * A change in the answer: one compact row. Undecided, pressing it opens the dock at it; decided, it says how it ended and opens to its diff.
 * @param {object} props
 * @param {import("./types.js").Message} props.msg The `command` entry whose `kind` is `change` or `edit`.
 * @param {string} props.title What was done, in a few words.
 * @param {string[]} [props.marks] The argument values in the title, drawn in bold.
 * @param {(msg: import("./types.js").Message) => void} [props.onOpen] Opens the dock at this change; absent, an undecided change opens to its diff like a decided one.
 */
function ChatChange({ msg, title, marks, onOpen }) {
  const standing = changeStanding(msg);
  const [shown, setShown] = React.useState(false);
  const head = <ChangeHead title={title} marks={marks} msg={msg} standing={standing} />;
  const edits = msg.edits || [];
  return (
    <div className={"k-chat-change k-chat-change--" + standing}>
      {standing === "undecided" && onOpen ? (
        <button type="button" className="k-chat-change__head" aria-haspopup="dialog" onClick={() => onOpen(msg)}>{head}</button>
      ) : edits.length ? (
        <button type="button" className="k-chat-change__head" aria-expanded={shown} onClick={() => setShown(!shown)}>{head}</button>
      ) : (
        <div className="k-chat-change__head">{head}</div>
      )}
      {shown && edits.map((edit, i) => <ChatChangeDiff key={i} edit={edit} />)}
      <ChangeEnd msg={msg} standing={standing} />
    </div>
  );
}

/**
 * @typedef {object} ChangesDockItem
 * @property {import("./types.js").Message} msg The change's `command` entry.
 * @property {string} title What was done, in a few words.
 * @property {string[]} [marks] The argument values in the title, drawn in bold.
 */

/**
 * The changes dock joined to the top of the composer's box: drawn while any change is undecided, gone once all are decided. It renders the scrim and then the dock, and stands directly above the box, in a positioned composer inside a positioned frame.
 * @param {object} props
 * @param {ChangesDockItem[]} props.changes Every change and edit in the conversation, oldest first.
 * @param {(msg: import("./types.js").Message) => unknown} props.onKeep Keeps one change; Keep all waits on what it returns before the next, oldest first, and stops at the first that resolves to `failed` or rejects.
 * @param {(msg: import("./types.js").Message) => unknown} props.onUndo Undoes one change; Undo all waits on what it returns before the next, newest first.
 * @param {boolean} props.open Whether the sheet is open.
 * @param {(open: boolean) => void} props.onOpenChange Called with `true` when the sheet opens and `false` when it closes.
 * @param {string | null} [props.at] The `cmdId` of the change the sheet opens at.
 */
function ChatChangesDock({ changes, onKeep, onUndo, open, onOpenChange, at }) {
  const items = changes.map((c) => ({ ...c, standing: changeStanding(c.msg) }));
  const undecided = items.filter((c) => c.standing === "undecided");
  const pending = items.some((c) => c.standing === "undecided" || c.standing === "deciding");
  React.useEffect(() => {
    if (!pending && open) onOpenChange(false);
  }, [pending, open, onOpenChange]);
  if (!pending) return null;
  return <ChangesDockPanel items={items} undecided={undecided} onKeep={onKeep} onUndo={onUndo}
    open={open} onOpenChange={onOpenChange} at={at} />;
}

/**
 * @param {object} props
 * @param {(ChangesDockItem & { standing: import("./types.js").ChangeStanding })[]} props.items
 * @param {(ChangesDockItem & { standing: import("./types.js").ChangeStanding })[]} props.undecided
 * @param {(msg: import("./types.js").Message) => unknown} props.onKeep
 * @param {(msg: import("./types.js").Message) => unknown} props.onUndo
 * @param {boolean} props.open
 * @param {(open: boolean) => void} props.onOpenChange
 * @param {string | null} [props.at]
 */
function ChangesDockPanel({ items, undecided, onKeep, onUndo, open, onOpenChange, at }) {
  const id = React.useId();
  const sheetId = id + "-sheet";
  const titleId = id + "-title";
  const bar = React.useRef(/** @type {any} */ (null));
  const summary = React.useRef(/** @type {any} */ (null));
  const returning = React.useRef(false);
  const placed = React.useRef(false);
  const content = React.useRef(/** @type {any} */ (null));
  const totals = editTotals(undecided.flatMap((c) => c.msg.edits || []));

  const drag = useDockDrag({
    open,
    onOpenChange,
    eager: false,
    // The sheet stands on the composer's top edge, where the row ends. Closed it is the row's height;
    // open, as tall as its changes, at most three quarters of the room above the composer: from the
    // row's bottom up to the top of the frame the composer stands in (the composer's positioned
    // ancestor). The scrim covers that frame down to the box, so its reach is set here too.
    measure: ({ edge }) => {
      const scrim = drag.scrim.current;
      const composer = scrim && scrim.offsetParent;
      const frame = composer && (composer.offsetParent || composer);
      if (!frame || !bar.current) return null;
      const top = frame.getBoundingClientRect().top;
      const row = bar.current.getBoundingClientRect();
      const at = composer.getBoundingClientRect().top;
      scrim.style.setProperty("--k-chat-changes-above", Math.max(0, Math.round(at - top)) + "px");
      scrim.style.setProperty("--k-chat-changes-reach", Math.max(0, Math.round(row.bottom - at)) + "px");
      const head = drag.head.current;
      return {
        shut: Math.max(edge, Math.round(row.height)),
        natural: head && content.current ? edge + head.offsetHeight + content.current.offsetHeight : null,
        cap: Math.round((row.bottom - top) * OPEN_SHARE),
      };
    },
  });
  const { measure, rest, grabbing } = drag;

  React.useLayoutEffect(() => {
    const place = () => {
      measure();
      if (!grabbing()) rest(placed.current);
      placed.current = true;
    };
    place();
    window.addEventListener("resize", place);
    const composer = drag.scrim.current && drag.scrim.current.offsetParent;
    const frame = composer && composer.offsetParent;
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(place) : null;
    if (observer) for (const node of [bar.current, composer, frame, drag.head.current, content.current]) if (node) observer.observe(node);
    return () => {
      window.removeEventListener("resize", place);
      if (observer) observer.disconnect();
    };
  }, [measure, rest, grabbing, drag.scrim, drag.head, drag.live]);

  React.useEffect(() => {
    if (!open) return undefined;
    const escape = (/** @type {KeyboardEvent} */ e) => { if (e.key === "Escape") onOpenChange(false); };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [open, onOpenChange]);

  // Opened, focus goes to the change it opened at, else the first; closed, focus that was in the sheet
  // returns to the row.
  const shown = open && drag.live;
  React.useEffect(() => {
    const sheet = drag.panel.current;
    if (!shown || !sheet) return;
    const item = (at && sheet.querySelector('[data-change="' + CSS.escape(at) + '"]')) || sheet.querySelector("[data-change]");
    if (!item) return;
    // Only the sheet's body scrolls to it; the page stays where it is.
    const body = drag.body.current;
    if (body) body.scrollTop += item.getBoundingClientRect().top - body.getBoundingClientRect().top;
    item.focus({ preventScroll: true });
  }, [shown, at, drag.panel, drag.body]);
  const wasOpen = React.useRef(open);
  if (wasOpen.current && !open) {
    const sheet = drag.panel.current;
    returning.current = Boolean(sheet && document.activeElement && sheet.contains(document.activeElement));
  }
  wasOpen.current = open;
  React.useEffect(() => {
    if (open || !returning.current) return;
    returning.current = false;
    if (summary.current) summary.current.focus({ preventScroll: true });
  }, [open]);

  // Edits of one file apply in the order they were made, so Keep all goes oldest first, one at a
  // time, and stops at the first that fails.
  const keepAll = async () => {
    for (const c of undecided) {
      let ended;
      try { ended = await onKeep(c.msg); } catch { return; }
      if (ended === "failed") return;
    }
  };
  const undoAll = async () => {
    for (const c of [...undecided].reverse()) {
      try { await onUndo(c.msg); } catch { /* each change says how its own undo went */ }
    }
  };
  const toggle = () => onOpenChange(!open);
  const count = undecided.length;
  const both = (
    <>
      <IconButton icon="check-check" label="Keep all" variant="ghost" size="lg" tone="success" disabled={!count} onClick={keepAll} />
      <IconButton icon="undo-2" label="Undo all" variant="ghost" size="lg" tone="warning" disabled={!count} onClick={undoAll} />
    </>
  );
  const decided = items.filter((c) => c.standing !== "undecided" && c.standing !== "deciding");
  const waiting = items.filter((c) => c.standing === "undecided" || c.standing === "deciding");

  // The scrim stands in the composer, over the room above it; the row and its sheet stand on the
  // composer's box.
  return (
    <>
    <div ref={drag.scrim} className={"k-chat-changes__scrim" + (open ? " k-is-open" : "")} aria-hidden="true" onClick={() => onOpenChange(false)} />
    <div className="k-chat-changes">
      <div ref={bar} className="k-chat-changes__bar" {...drag.grip}>
        <DockHandle className="k-chat-changes__handle" label="Open changes" tabIndex={-1} aria-hidden="true" onClick={toggle} />
        <button ref={summary} type="button" className="k-chat-changes__summary" aria-expanded={open} aria-controls={sheetId} onClick={toggle}>
          <span className="k-chat-change__pen"><Icon name="pen-line" size={14} strokeWidth={2} /></span>
          <span className="k-chat-changes__count">{count + " change" + (count === 1 ? "" : "s")}</span>
          <ChangeCount totals={totals} />
        </button>
        <span className="k-chat-changes__actions">{both}</span>
      </div>
      <div ref={drag.panel} id={sheetId} role={drag.live ? "dialog" : undefined} aria-labelledby={drag.live ? titleId : undefined}
        className={"k-chat-changes__sheet" + (drag.live ? "" : " k-is-idle")}>
        {drag.live && (
          <div className="k-chat-changes__pane">
            <div ref={drag.head} className="k-chat-changes__head" {...drag.grip}>
              <DockHandle className="k-chat-changes__handle" label="Close changes" onClick={toggle} />
              <span id={titleId} className="k-chat-changes__title">Changes</span>
              <span className="k-chat-changes__tally">
                {count + " undecided · "}
                <ChangeCount totals={totals} />
              </span>
              <span className="k-chat-changes__actions">{both}</span>
            </div>
            <div ref={drag.body} className="k-chat-changes__body">
              <div ref={content} className="k-chat-changes__content">
              {waiting.map((c) => (
                <div key={c.msg.cmdId} className="k-chat-changes__item" data-change={c.msg.cmdId} tabIndex={-1}
                  role="group" aria-label={c.title}>
                  <div className="k-chat-change__head">
                    <ChangeHead title={c.title} marks={c.marks} msg={c.msg} standing={c.standing} />
                  </div>
                  {(c.msg.edits || []).map((edit, i) => <ChatChangeDiff key={i} edit={edit} />)}
                  <div className="k-chat-changes__foot">
                    {c.standing === "deciding" ? (
                      <span className="k-chat-changes__note" role="status">
                        <Spinner size={12} />
                        {c.msg.progress || changeWords(c.msg, c.standing)}
                      </span>
                    ) : (
                      <>
                        {typeof c.msg.error === "string" && <span className="k-chat-changes__note k-chat-changes__note--error" role="alert">{c.msg.error}</span>}
                        <span className="k-chat-changes__actions">
                          <IconButton icon="check" label="Keep" variant="ghost" size="lg" tone="success" onClick={() => onKeep(c.msg)} />
                          <IconButton icon="undo-2" label="Undo" variant="ghost" size="lg" tone="warning" onClick={() => onUndo(c.msg)} />
                        </span>
                      </>
                    )}
                  </div>
                </div>
              ))}
              {decided.map((c) => {
                const time = clockOf(typeof c.msg.at === "number" ? c.msg.at : c.msg.at ? Date.parse(c.msg.at) || null : null);
                return (
                  <div key={c.msg.cmdId} className={"k-chat-changes__item k-chat-changes__item--done k-chat-change--" + c.standing}
                    role="group" aria-label={c.title}>
                    <div className="k-chat-change__head">
                      <ChangeHead title={c.title} marks={c.marks} msg={c.msg} standing={c.standing}
                        end={<span className="k-chat-changes__ended">{changeWords(c.msg, c.standing) + (time ? " · " + time : "")}</span>} />
                    </div>
                    {c.msg.outcome && (
                      <p className={"k-chat-changes__outcome" + (c.standing === "failed" ? " k-chat-changes__outcome--failed" : "")}>{c.msg.outcome}</p>
                    )}
                  </div>
                );
              })}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
    </>
  );
}

export { ChangeCount, ChatChange, ChatChangeDiff, ChatChangesDock };
