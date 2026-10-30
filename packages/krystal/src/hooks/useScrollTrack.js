import React from "react";
import { buzz } from "../lib/haptics.js";

// useScrollTrack — the horizontal scrolling that Rail and Shelf share. The track is a real scroll
// container, not a transform carousel: swipe on touch is native scrolling (momentum, rubber-band, no
// swipe-vs-tap ambiguity against cards that are themselves click targets), trackpad and shift-wheel
// work for free, and tabbing to an off-screen card scrolls it into view. The arrows only call
// `scrollBy`, so there is no slide index to keep and nothing can desync from what is on screen.
//
// It measures whether the track is at either end (the arrows' disabled state and which edge fades),
// whether it scrolls at all (a row that fits draws no arrows), and the root's width, against which a
// `perView` of stops resolves to the count in view.
//
// A phone ticks like a ratchet as the row scrolls: every time another item's start passes the
// track's start edge, the motor runs TICK_MS, at most once per TICK_GAP_MS so a fling is a purr and
// not a buzz. An item is at the start edge when the scroll offset reaches its own offset from the
// first item's, which is exactly where `scroll-snap-align: start` leaves it.
//
const TICK_MS = 10;
const TICK_GAP_MS = 40;

/**
 * @typedef {object} ScrollTrack
 * @property {import("react").RefObject<any>} rootRef The element, of any kind, whose width resolves `perView`'s stops.
 * @property {import("react").RefObject<HTMLDivElement>} trackRef The scroll container.
 * @property {{ start: boolean, end: boolean, scrollable: boolean }} edge Whether the track is at its start, at its end, and whether it scrolls at all.
 * @property {number | null} shown The count in view `perView` resolves to at the root's width; null when it names none.
 * @property {(dir: -1 | 1) => void} page Scrolls the track one view back (-1) or on (1).
 */
/**
 * @param {number | Record<number, number>} [perView] Cards in view: a number, or stops keyed by the root's width in pixels, each the count from that width up.
 * @param {unknown} [content] Anything that changes what the track holds; the track is measured again when it changes.
 * @param {{ haptics?: boolean }} [options] `haptics: false` keeps the phone still as the row scrolls.
 * @returns {ScrollTrack}
 */
export function useScrollTrack(perView, content, { haptics = true } = {}) {
  const trackRef = React.useRef(null);
  const rootRef = React.useRef(null);
  const ticks = React.useRef(haptics);
  ticks.current = haptics;
  const [width, setWidth] = React.useState(0);
  const [edge, setEdge] = React.useState({ start: true, end: true, scrollable: false });

  const measure = React.useCallback(() => {
    const el = trackRef.current;
    if (rootRef.current) setWidth(rootRef.current.clientWidth);
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const x = el.scrollLeft;
    const next = { start: x <= 1, end: x >= max - 1, scrollable: max > 1 };
    setEdge(prev => (prev.start === next.start && prev.end === next.end && prev.scrollable === next.scrollable) ? prev : next);
  }, []);

  React.useLayoutEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    /** Where each item starts, from the first item's start: the scroll offsets at which it is at the start edge. */
    let starts = /** @type {number[]} */ ([]);
    let at = 0;
    let last = 0;
    const slot = () => {
      let n = 0;
      while (n + 1 < starts.length && starts[n + 1] <= el.scrollLeft + 1) n += 1;
      return n;
    };
    const mark = () => {
      const items = /** @type {HTMLElement[]} */ (Array.from(el.children));
      starts = items.map((item) => item.offsetLeft - (items[0] ? items[0].offsetLeft : 0));
      at = slot();
    };
    const scrolled = () => {
      measure();
      const now = slot();
      if (now === at) return;
      at = now;
      const t = performance.now();
      if (ticks.current && t - last >= TICK_GAP_MS) { last = t; buzz(TICK_MS); }
    };
    measure();
    mark();
    el.addEventListener("scroll", scrolled, { passive: true });
    // The track's width changes with whatever sits beside it (a sidebar, a docked panel), none of
    // which resizes the window, so the track is observed rather than `resize`.
    const ro = new ResizeObserver(() => { measure(); mark(); });
    ro.observe(el);
    return () => { el.removeEventListener("scroll", scrolled); ro.disconnect(); };
  }, [measure, content]);

  const page = React.useCallback((dir) => {
    const el = trackRef.current;
    if (!el || typeof el.scrollBy !== "function") return;
    const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Just under a full view, so the card that was peeking stays in sight and the jump keeps its context.
    el.scrollBy({ left: dir * Math.max(160, el.clientWidth * 0.9), behavior: reduce ? "auto" : "smooth" });
  }, []);

  let shown = null;
  if (typeof perView === "number") shown = perView;
  else if (perView && width > 0) {
    const stops = Object.keys(perView).map(Number).filter((k) => k <= width).sort((a, b) => a - b);
    if (stops.length) shown = perView[stops[stops.length - 1]];
  }

  return { rootRef, trackRef, edge, shown, page };
}
