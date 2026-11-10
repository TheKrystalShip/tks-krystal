import React from "react";
import { Icon } from "./Icon.jsx";
import { swallowClick } from "../hooks/useDockDrag.js";
import { buzz, HAPTIC } from "../lib/haptics.js";

// SortableList — a list whose rows the person puts in order. The list is controlled: it draws `items`
// in the order given and never changes that order itself. One move is reported to `onMove` when it
// lands, and the site writes the new order back into `items`.
//
// Each row is an `li` with a handle leading it (`k-sortable__handle`, the grip) and the site's row
// (`renderItem`) after it. Only the handle starts a drag, so the rest of the row keeps its own click and
// a finger scrolling the list starts nothing. The handle holds `touch-action: none`, so a drag on it
// never scrolls the page.
//
// Dragging: a press on the handle that travels SLOP lifts the row. It follows the pointer, a line
// (`k-sortable__line`) marks the gap it will land in, and the nearest scrolling ancestor (the list
// itself, a sheet, a panel or the page) scrolls while the pointer is within EDGE of its edge, faster
// the closer. Let go, the row's new place is reported; Escape or a cancelled pointer puts nothing
// anywhere.
//
// Move mode is the same move without a pointer: the handle's Enter or Space, or a row's `startMove`
// (handed to `renderItem`, for a menu entry on a television), lifts the row where it stands. Up and
// Down carry it one place each, the row drawn in its new place while the list's order stays the site's;
// Enter or Space drops it and reports the move; Escape, which a television's Back sends, returns it to
// where it started and reports nothing. The arrows, Enter and Escape are taken for the whole page for
// as long as the row is lifted, so spatial focus does not walk away from it. A press outside the row
// returns it too. On a television the handle is not drawn; the lifted row carries the outline and the
// chevrons mark in its place.
//
// A screen reader hears a status line as a row is lifted, carried, dropped or returned; `messages`
// words it. The handle is named by `handleLabel`.

const SLOP = 6; // px a press travels before it is a drag rather than a tap
const EDGE = 56; // px from a scroller's edge within which a drag scrolls it...
const SCROLL_MAX = 18; // ...at most this many px a frame, at the edge itself

const defaultId = (/** @type {any} */ item) => item.id;
const keyIn = (/** @type {string} */ key) => key === "ArrowUp" || key === "ArrowDown" || key === "ArrowLeft" || key === "ArrowRight";

/** @type {Required<SortableMessages>} */
const MESSAGES = {
  lifted: (name, position, total) => `${name}, picked up, position ${position} of ${total}`,
  moved: (name, position, total) => `${name}, position ${position} of ${total}`,
  dropped: (name, position, total) => `${name} moved to position ${position} of ${total}`,
  cancelled: (name, position, total) => `${name} back at position ${position} of ${total}`,
};

/** The nearest ancestor of `node` (the node included) that scrolls vertically, or null for the page. */
function scrollerOf(/** @type {HTMLElement | null} */ node) {
  for (let el = node; el && el !== document.body; el = el.parentElement) {
    const { overflowY } = getComputedStyle(el);
    if ((overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay") && el.scrollHeight > el.clientHeight) return el;
  }
  return null;
}

const scrolled = (/** @type {HTMLElement | null} */ scroller) => (scroller ? scroller.scrollTop : window.scrollY);

/** How far a drag at `y` scrolls this frame: negative toward the top, positive toward the bottom. */
function pace(/** @type {HTMLElement | null} */ scroller, /** @type {number} */ y) {
  const box = scroller ? scroller.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
  const top = Math.max(0, box.top), bottom = Math.min(window.innerHeight, box.bottom);
  if (y < top + EDGE) return -SCROLL_MAX * Math.min(1, (top + EDGE - y) / EDGE);
  if (y > bottom - EDGE) return SCROLL_MAX * Math.min(1, (y - (bottom - EDGE)) / EDGE);
  return 0;
}

/**
 * @typedef {object} SortableMessages What a screen reader is told, each from the row's name, its
 *   1-based position and the number of rows.
 * @property {(name: string, position: number, total: number) => string} [lifted] A row was lifted.
 * @property {(name: string, position: number, total: number) => string} [moved] Move mode carried a row to a place.
 * @property {(name: string, position: number, total: number) => string} [dropped] A row landed.
 * @property {(name: string, position: number, total: number) => string} [cancelled] A lifted row went back.
 */
/**
 * @template T
 * @typedef {object} SortableMove One move, reported once as it lands.
 * @property {string | number} id The moved row's id.
 * @property {T} item The moved item.
 * @property {number} from Its index before the move.
 * @property {number} to Its index in the list once moved.
 * @property {string | number | null} afterId The id of the row it now follows, or null when it is first.
 */
/**
 * @template T
 * @typedef {object} SortableRowState
 * @property {number} index The row's place as drawn, which is its place in Move mode's preview.
 * @property {boolean} lifted A pointer holds the row.
 * @property {boolean} moving Move mode holds the row.
 * @property {() => void} startMove Lifts the row into Move mode; a menu entry's action.
 */
/**
 * @template T
 * @typedef {object} SortableListOwnProps
 * @property {T[]} items The rows' items, in the order they are drawn.
 * @property {(item: T) => string | number} [getId] The item's id, which keys its row; `item.id` by default.
 * @property {(item: T, state: SortableRowState<T>) => import("react").ReactNode} renderItem The row after the handle.
 * @property {(move: SortableMove<T>) => void} onMove Called once as a row lands in another place; the site writes the order back into `items`.
 * @property {string} label The list's accessible name.
 * @property {(item: T) => string} itemLabel The row's name, for the handle and what a screen reader is told.
 * @property {(name: string) => string} [handleLabel] The handle's accessible name from the row's name; "Move NAME" by default.
 * @property {SortableMessages} [messages] What a screen reader is told; English by default.
 * @property {boolean} [disabled] Draws the handles inert and starts no move.
 * @property {string} [className] Class name added to the root element.
 */
/**
 * @template T
 * @typedef {SortableListOwnProps<T> & Omit<import("react").ComponentPropsWithoutRef<"ul">, keyof SortableListOwnProps<T>>} SortableListProps
 */

/**
 * @template T
 * @param {SortableListProps<T>} props
 */
function SortableList({
  items, getId = defaultId, renderItem, onMove, label, itemLabel, handleLabel, messages, disabled = false, className, ...rest
}) {
  const say = { ...MESSAGES, ...messages };
  const ids = items.map(getId);
  const list = React.useRef(/** @type {HTMLUListElement | null} */ (null));
  const nodes = React.useRef(/** @type {Map<string | number, HTMLElement>} */ (new Map()));
  const grab = React.useRef(/** @type {any} */ (null));
  const frame = React.useRef(0);
  const focus = React.useRef(/** @type {Element | null} */ (null));
  const keyed = React.useRef(/** @type {string | null} */ (null));
  const [status, setStatus] = React.useState("");
  const [drag, setDrag] = React.useState(/** @type {{ id: string | number, from: number, to: number, line: number } | null} */ (null));
  const [carry, setCarry] = React.useState(/** @type {{ id: string | number, from: number, to: number } | null} */ (null));

  const latest = React.useRef({ items, ids, onMove, itemLabel, say, drag, carry });
  latest.current = { items, ids, onMove, itemLabel, say, drag, carry };

  const nameOf = (/** @type {string | number} */ id) => {
    const at = latest.current.ids.indexOf(id);
    return at < 0 ? String(id) : latest.current.itemLabel(latest.current.items[at]);
  };
  const report = (/** @type {string | number} */ id, /** @type {number} */ from, /** @type {number} */ to) => {
    const { ids: now, items: its } = latest.current;
    const rest = now.filter((x) => x !== id);
    latest.current.onMove({ id, item: its[from], from, to, afterId: to === 0 ? null : rest[to - 1] });
  };

  // A row that leaves the items ends the move that holds it.
  React.useEffect(() => {
    if (carry && !ids.includes(carry.id)) setCarry(null);
    if (drag && !ids.includes(drag.id)) abandon();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items]);

  // The order as drawn: Move mode's preview puts the carried row in its new place.
  const order = React.useMemo(() => {
    if (!carry) return items;
    const at = ids.indexOf(carry.id);
    if (at < 0) return items;
    const without = items.filter((_, i) => i !== at);
    without.splice(carry.to, 0, items[at]);
    return without;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, carry]);

  // The pointer drag.
  const others = (/** @type {string | number} */ id) => latest.current.ids.filter((x) => x !== id).map((x) => nodes.current.get(x)).filter(Boolean);
  const stop = () => {
    cancelAnimationFrame(frame.current);
    const g = grab.current;
    grab.current = null;
    if (g && g.node) { g.node.style.transform = ""; g.node.style.transition = ""; }
    return g;
  };
  function abandon() {
    const g = stop();
    if (g && g.lifted) setDrag(null);
  }
  const follow = (/** @type {any} */ g) => {
    const delta = g.y - g.startY;
    // The row stays inside the list's own box: carried past it, it would lengthen what its scroller
    // scrolls, and the edge scroll would chase it into empty space.
    const shift = Math.min(g.below, Math.max(-g.above, delta + (scrolled(g.scroller) - g.scroll)));
    g.node.style.transform = `translateY(${shift}px)`;
    const centre = g.centre + delta;
    const rest = others(g.id);
    let to = 0;
    for (const n of rest) { const r = n.getBoundingClientRect(); if ((r.top + r.bottom) / 2 < centre) to++; }
    let line = 0;
    if (rest.length) {
      const box = /** @type {HTMLElement} */ (list.current).getBoundingClientRect();
      const first = to < rest.length ? rest[to].getBoundingClientRect().top : rest[rest.length - 1].getBoundingClientRect().bottom;
      const at = to > 0 && to < rest.length ? (rest[to - 1].getBoundingClientRect().bottom + first) / 2 : first;
      line = at - box.top - /** @type {HTMLElement} */ (list.current).clientTop + /** @type {HTMLElement} */ (list.current).scrollTop;
    }
    setDrag((d) => (d && d.to === to && d.line === line ? d : d && { ...d, to, line }));
  };
  const tick = () => {
    const g = grab.current;
    if (!g || !g.lifted) return;
    const step = pace(g.scroller, g.y);
    if (step) {
      if (g.scroller) g.scroller.scrollTop += step; else window.scrollBy(0, step);
      follow(g);
    }
    frame.current = requestAnimationFrame(tick);
  };

  const onDown = (/** @type {string | number} */ id) => (/** @type {import("react").PointerEvent<HTMLElement>} */ e) => {
    if (disabled || carry || e.button > 0 || !e.isPrimary) return;
    const node = nodes.current.get(id);
    if (!node) return;
    const box = node.getBoundingClientRect();
    const bounds = /** @type {HTMLElement} */ (list.current).getBoundingClientRect();
    grab.current = {
      id, pointer: e.pointerId, node, startX: e.clientX, startY: e.clientY, y: e.clientY, lifted: false,
      centre: (box.top + box.bottom) / 2, scroller: scrollerOf(list.current), scroll: 0,
      above: Math.max(0, box.top - bounds.top), below: Math.max(0, bounds.bottom - box.bottom),
    };
    grab.current.scroll = scrolled(grab.current.scroller);
  };
  const onMovePointer = (/** @type {import("react").PointerEvent<HTMLElement>} */ e) => {
    const g = grab.current;
    if (!g || g.pointer !== e.pointerId) return;
    g.y = e.clientY;
    if (!g.lifted) {
      if (Math.abs(e.clientY - g.startY) < SLOP && Math.abs(e.clientX - g.startX) < SLOP) return;
      g.lifted = true;
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* a pointer that is gone has nothing to capture */ }
      const from = latest.current.ids.indexOf(g.id);
      setDrag({ id: g.id, from, to: from, line: 0 });
      buzz(HAPTIC.HEAVY);
      setStatus(latest.current.say.lifted(nameOf(g.id), from + 1, latest.current.ids.length));
      frame.current = requestAnimationFrame(tick);
    }
    follow(g);
  };
  const onEnd = (/** @type {boolean} */ cancelled) => (/** @type {import("react").PointerEvent<HTMLElement>} */ e) => {
    const g = grab.current;
    if (!g || g.pointer !== e.pointerId) return;
    if (!g.lifted) { grab.current = null; return; }
    const d = latest.current.drag;
    stop();
    swallowClick();
    setDrag(null);
    if (cancelled || !d) return;
    const { say: words, ids: now } = latest.current;
    if (d.to === d.from) { setStatus(words.cancelled(nameOf(d.id), d.from + 1, now.length)); return; }
    buzz(HAPTIC.TICK);
    setStatus(words.dropped(nameOf(d.id), d.to + 1, now.length));
    report(d.id, d.from, d.to);
  };

  const dragId = drag ? drag.id : null;
  React.useEffect(() => {
    if (dragId == null) return undefined;
    const onKey = (/** @type {KeyboardEvent} */ e) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      const d = latest.current.drag;
      abandon();
      if (d) setStatus(latest.current.say.cancelled(nameOf(d.id), d.from + 1, latest.current.ids.length));
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
    // The handler reads `latest`, so the one of any render is the same.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dragId]);

  // Move mode.
  const startMove = (/** @type {string | number} */ id) => {
    if (disabled || latest.current.carry || grab.current) return;
    const from = latest.current.ids.indexOf(id);
    if (from < 0) return;
    const el = nodes.current.get(id);
    if (el && !el.contains(document.activeElement)) /** @type {HTMLElement} */ (el).focus({ preventScroll: true });
    focus.current = document.activeElement;
    setCarry({ id, from, to: from });
    buzz(HAPTIC.HEAVY);
    setStatus(latest.current.say.lifted(nameOf(id), from + 1, latest.current.ids.length));
  };
  const carryId = carry ? carry.id : null;
  React.useEffect(() => {
    if (carryId == null) return undefined;
    const end = (/** @type {boolean} */ drop) => {
      const c = latest.current.carry;
      if (!c) return;
      const total = latest.current.ids.length;
      setCarry(null);
      if (drop && c.to !== c.from) {
        buzz(HAPTIC.TICK);
        setStatus(latest.current.say.dropped(nameOf(c.id), c.to + 1, total));
        report(c.id, c.from, c.to);
      } else {
        setStatus(drop ? latest.current.say.dropped(nameOf(c.id), c.from + 1, total) : latest.current.say.cancelled(nameOf(c.id), c.from + 1, total));
      }
    };
    const onKey = (/** @type {KeyboardEvent} */ e) => {
      const c = latest.current.carry;
      if (!c || e.ctrlKey || e.metaKey || e.altKey) return;
      const total = latest.current.ids.length;
      if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        const to = Math.min(total - 1, Math.max(0, c.to + (e.key === "ArrowUp" ? -1 : 1)));
        if (to !== c.to) {
          setCarry({ ...c, to });
          buzz(HAPTIC.TICK);
          setStatus(latest.current.say.moved(nameOf(c.id), to + 1, total));
        }
      } else if (e.key === "Enter" || e.key === " ") {
        if (e.repeat) { e.preventDefault(); e.stopPropagation(); return; }
        keyed.current = e.key;
        end(true);
      } else if (e.key === "Escape") {
        end(false);
      } else if (!keyIn(e.key)) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
    };
    // The key that dropped a row also ends on the handle it was pressed on, as a click that would lift the row again.
    const onKeyUp = (/** @type {KeyboardEvent} */ e) => {
      if (keyed.current === e.key) { keyed.current = null; e.preventDefault(); e.stopPropagation(); }
    };
    const onPress = (/** @type {Event} */ e) => {
      const el = nodes.current.get(carryId);
      if (!(e.target instanceof Node) || !el || !el.contains(e.target)) end(false);
    };
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("keyup", onKeyUp, true);
    document.addEventListener("pointerdown", onPress, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("keyup", onKeyUp, true);
      document.removeEventListener("pointerdown", onPress, true);
    };
    // The handlers read `latest`, so the ones of any render are the same.
  }, [carryId]);

  // The carried row stays focused and in view as it changes place, which moves its node.
  React.useLayoutEffect(() => {
    if (!carry) return;
    const el = nodes.current.get(carry.id);
    const held = focus.current;
    if (held instanceof HTMLElement && held.isConnected && document.activeElement !== held) held.focus({ preventScroll: true });
    if (el && typeof el.scrollIntoView === "function") el.scrollIntoView({ block: "nearest" });
  }, [carry]);

  React.useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const total = ids.length;
  return (
    <>
      <ul {...rest} ref={list} aria-label={label} className={"k-sortable" + (drag ? " k-is-dragging" : "") + (carry ? " k-is-carrying" : "") + (className ? " " + className : "")}>
        {order.map((item, index) => {
          const id = getId(item);
          const name = itemLabel(item);
          const lifted = drag != null && drag.id === id;
          const moving = carry != null && carry.id === id;
          return (
            <li key={id} ref={(node) => { if (node) nodes.current.set(id, node); else nodes.current.delete(id); }}
              tabIndex={-1}
              className={"k-sortable__item" + (lifted ? " k-is-lifted" : "") + (moving ? " k-is-moving" : "")}>
              <button type="button" className="k-sortable__handle" aria-label={handleLabel ? handleLabel(name) : `Move ${name}`}
                aria-pressed={moving || lifted} disabled={disabled}
                onPointerDown={onDown(id)} onPointerMove={onMovePointer}
                onPointerUp={onEnd(false)} onPointerCancel={onEnd(true)}
                onContextMenu={(e) => e.preventDefault()}
                onClick={(e) => { if (e.detail === 0) startMove(id); }}>
                <Icon name={moving ? "chevrons-up-down" : "grip-vertical"} size={18} />
              </button>
              <div className="k-sortable__body">
                {renderItem(item, { index, lifted, moving, startMove: () => startMove(id) })}
              </div>
            </li>
          );
        })}
        {drag && total > 1 && <li role="presentation" aria-hidden="true" className="k-sortable__line" style={{ top: drag.line }} />}
      </ul>
      <div className="k-sortable__status" role="status" aria-live="polite">{status}</div>
    </>
  );
}

export { SortableList };
