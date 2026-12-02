import React from "react";
import { IconButton } from "./Button.jsx";
import { Kbd } from "./Kbd.jsx";
import { useReducedMotion } from "../hooks/useCarousel.js";

// Story — a sequence of slides shown one at a time over the whole box it is given, with a segment per
// slide across the top: the slides before the shown one full, the shown one filling over its
// `seconds`, the ones after it empty. Each slide moves on to the next when its time runs out; the last
// one stays, and `onEnd` is called once when its time runs out.
//
// The story fills its box: a site gives it a box with a height, such as a fixed layer over the whole
// viewport. In a narrow box (a phone held upright) the slide is the whole box, its content one column.
// In a wide one (a desktop, a television) the slide is the whole box laid out on its side: the backdrop
// across all of it, the content in a column on the left with the footer under it, the slide's `aside`
// on the right, a Previous and a Next button at the box's edges and the keys along its foot
// (styles/story.css). The `aside` is drawn in the wide layout alone.
//
// A slide's `backdrop` is drawn behind it under a scrim; a slide without one is the palette's surface.
// Over a backdrop the progress, the top bar, the content and the aside read in the on-art ink, light in
// every palette; the footer keeps the page's palette, so a control there brings its own surface (a
// secondary or primary Button).
//
// Moving through it:
// - a tap or click on the left third of the slide goes back, anywhere else goes forward. Going back
//   from the first slide starts its time over;
// - pressing and holding the slide holds the story still until it is let go, and is not a tap;
// - a press on anything that acts by itself inside the slide (a link, a button, a field, a label,
//   `role="button"`, or anything marked `data-story-interactive`) is that element's alone;
// - ArrowRight and ArrowLeft move (what a television's remote sends), Space holds or resumes the story,
//   Escape calls `onClose`, wherever focus is inside the story;
// - a swipe down on a touch screen calls `onClose`.
//
// The story holds still while the page is hidden and while `paused`. Nothing moves on by itself when
// `autoAdvance` is false or the person's system asks for reduced motion: the shown segment is drawn
// full and the person moves with taps and keys, and the pause button is not drawn.
//
// The root is a region named by `label` (`aria-roledescription="story"`), each slide a group named by
// its own `label` (`aria-roledescription="slide"`), and a polite status says "Slide 2 of 5: <label>"
// as the shown slide changes. Focus moves to the story when it mounts, and back to it when the element
// that had focus inside it goes away with its slide.

/** How long a press is held before it holds the story still, in milliseconds. */
const HOLD_MS = 250;
/** How far a press may travel and still be a tap, in pixels. */
const TAP_SLOP = 10;
/** How far down a touch travels, and how much more down than across, to close the story. */
const SWIPE_PX = 64;
const SWIPE_RATIO = 1.5;
const DEFAULT_SECONDS = 7;

/** What acts by itself inside a slide: a press on it is never the story's. */
const INTERACTIVE = 'a, button, input, label, select, textarea, [role="button"], [data-story-interactive]';
/** What keeps the arrow keys and Space to itself. */
const TYPING = 'input, select, textarea, [contenteditable="true"]';

/**
 * @typedef {object} StorySlide
 * @property {string} id A key for the slide, unique in the story.
 * @property {string} label The slide's accessible name, announced as it is shown.
 * @property {import("react").ReactNode} content What the slide shows, in its content column.
 * @property {string} [backdrop] An image URL drawn behind the slide under a scrim; without one the slide is the palette's surface.
 * @property {number} [seconds] How long the slide is shown before the story moves on; 7 by default.
 * @property {import("react").ReactNode} [footer] A node at the slide's foot, such as a Share button; it keeps the page's palette over a backdrop.
 * @property {import("react").ReactNode} [aside] What stands on the right of the slide in the wide layout, such as a poster; not drawn in the narrow one.
 */
/**
 * @typedef {object} StoryOwnProps
 * @property {StorySlide[]} slides The slides, in order.
 * @property {string} label The story's accessible name.
 * @property {import("react").ReactNode} [title] A node at the left of the top bar.
 * @property {number} [index] The slide shown, for a story the site moves; with `onIndex`.
 * @property {(index: number) => void} [onIndex] Called with the slide to show next, by a tap, a key, a button or the slide's time running out.
 * @property {number} [initialIndex] The slide shown first when `index` is not given; 0 by default.
 * @property {() => void} [onClose] Called by the close button, Escape and a swipe down on a touch screen. Without it no close button is drawn.
 * @property {() => void} [onEnd] Called once when the last slide's time runs out.
 * @property {boolean} [paused] Holds the story still, for a site that holds it; with `onPausedChange`.
 * @property {(paused: boolean) => void} [onPausedChange] Called by the pause button and Space with the state asked for.
 * @property {boolean} [autoAdvance] Whether a slide moves on by itself when its time runs out; true by default.
 * @property {string} [className] Class name added to the root element.
 * @typedef {StoryOwnProps & Omit<import("react").ComponentPropsWithoutRef<"section">, keyof StoryOwnProps>} StoryProps
 */

/**
 * @param {number} i
 * @param {number} count
 */
const clamp = (i, count) => Math.min(Math.max(0, i), Math.max(0, count - 1));

/**
 * Whether `target` is, or is inside, an element of `root` that acts by itself.
 * @param {EventTarget | null} target
 * @param {HTMLElement | null} root
 * @param {string} selector
 */
function within(target, root, selector) {
  const el = target instanceof Element ? target.closest(selector) : null;
  return !!el && !!root && root.contains(el) && el !== root;
}

/** @param {StoryProps} props */
function Story({
  slides, label, title, index, onIndex, initialIndex = 0, onClose, onEnd, paused, onPausedChange,
  autoAdvance = true, className, ...rest
}) {
  const count = slides.length;
  const root = React.useRef(/** @type {HTMLElement | null} */ (null));
  const [own, setOwn] = React.useState(() => clamp(initialIndex, count));
  const current = clamp(index ?? own, count);
  const slide = slides[current];

  const [ownPaused, setOwnPaused] = React.useState(false);
  const isPaused = paused ?? ownPaused;
  const [held, setHeld] = React.useState(false);
  const [hidden, setHidden] = React.useState(() => typeof document !== "undefined" && document.hidden);
  const reduced = useReducedMotion();
  const autoplay = autoAdvance && !reduced && count > 0;
  const running = autoplay && !isPaused && !held && !hidden;

  // The site's callbacks as of the last render, so the timer and the handlers never hold a stale one.
  const calls = React.useRef({ onIndex, onEnd, onClose, onPausedChange });
  calls.current = { onIndex, onEnd, onClose, onPausedChange };

  // `epoch` changes whenever the shown slide's time starts over; `left` is what remains of it.
  const [epoch, setEpoch] = React.useState(0);
  const left = React.useRef(0);
  const ended = React.useRef(false);
  const refocus = React.useRef(false);
  const ms = Math.max(0, (slide?.seconds ?? DEFAULT_SECONDS) * 1000);

  const go = React.useCallback((/** @type {number} */ i) => {
    const next = clamp(i, count);
    if (next === current) {
      if (i < current) setEpoch((e) => e + 1);
      return;
    }
    refocus.current = !!root.current && root.current.contains(document.activeElement);
    if (index == null) setOwn(next);
    calls.current.onIndex?.(next);
  }, [count, current, index]);

  const setPaused = (/** @type {boolean} */ next) => {
    if (paused == null) setOwnPaused(next);
    calls.current.onPausedChange?.(next);
  };

  React.useEffect(() => {
    root.current?.focus({ preventScroll: true });
  }, []);

  React.useEffect(() => {
    const change = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", change);
    return () => document.removeEventListener("visibilitychange", change);
  }, []);

  // A slide that went away with the element focused in it hands focus back to the story, so its keys
  // keep working.
  React.useEffect(() => {
    if (!refocus.current) return;
    refocus.current = false;
    const el = root.current;
    const active = /** @type {HTMLButtonElement | null} */ (document.activeElement);
    if (el && (!el.contains(active) || active?.disabled)) el.focus({ preventScroll: true });
  }, [current]);

  // Declared before the timer, so a new slide's time is set before the timer reads it.
  React.useEffect(() => {
    left.current = ms;
    ended.current = false;
  }, [current, epoch, ms]);

  // What remained of the slide's time when the story was held is what it waits once it moves again.
  React.useEffect(() => {
    if (!running || ended.current) return undefined;
    const budget = left.current;
    const began = Date.now();
    const timer = setTimeout(() => {
      left.current = 0;
      if (current < count - 1) go(current + 1);
      else {
        ended.current = true;
        calls.current.onEnd?.();
      }
    }, budget);
    return () => {
      clearTimeout(timer);
      if (!ended.current) left.current = Math.max(0, budget - (Date.now() - began));
    };
  }, [running, current, epoch, count, go]);

  // A press: held long enough it holds the story still; let go after a swipe down on a touch screen
  // it closes the story. Either way the click that follows is not a tap.
  const press = React.useRef(/** @type {{ x: number, y: number, touch: boolean, held: boolean, timer: ReturnType<typeof setTimeout> | undefined } | null} */ (null));
  const swallow = React.useRef(false);

  const release = () => {
    const p = press.current;
    press.current = null;
    if (p) clearTimeout(p.timer);
    setHeld(false);
    return p;
  };

  /** @param {import("react").PointerEvent<HTMLDivElement>} e */
  const onPointerDown = (e) => {
    swallow.current = false;
    if (e.button || within(e.target, root.current, INTERACTIVE)) return;
    if (press.current) clearTimeout(press.current.timer);
    /** @type {{ x: number, y: number, touch: boolean, held: boolean, timer: ReturnType<typeof setTimeout> | undefined }} */
    const p = { x: e.clientX, y: e.clientY, touch: e.pointerType === "touch", held: false, timer: undefined };
    p.timer = setTimeout(() => {
      p.held = true;
      setHeld(true);
    }, HOLD_MS);
    press.current = p;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* a pointer already gone */ }
  };

  /** @param {import("react").PointerEvent<HTMLDivElement>} e */
  const onPointerUp = (e) => {
    const p = release();
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    if (p.held || Math.hypot(dx, dy) > TAP_SLOP) swallow.current = true;
    if (p.touch && dy >= SWIPE_PX && dy >= SWIPE_RATIO * Math.abs(dx)) calls.current.onClose?.();
  };

  /** @param {import("react").MouseEvent<HTMLDivElement>} e */
  const onClick = (e) => {
    if (swallow.current) {
      swallow.current = false;
      return;
    }
    if (within(e.target, root.current, INTERACTIVE)) return;
    const box = e.currentTarget.getBoundingClientRect();
    go(e.clientX < box.left + box.width / 3 ? current - 1 : current + 1);
  };

  /** @param {import("react").KeyboardEvent<HTMLElement>} e */
  const onKeyDown = (e) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    const typing = within(e.target, root.current, TYPING);
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      if (typing) return;
      e.preventDefault();
      go(current + (e.key === "ArrowRight" ? 1 : -1));
    } else if (e.key === " ") {
      if (!autoplay || within(e.target, root.current, INTERACTIVE)) return;
      e.preventDefault();
      setPaused(!isPaused);
    } else if (e.key === "Escape" && onClose) {
      e.preventDefault();
      onClose();
    }
  };

  if (!slide) return null;
  const art = !!slide.backdrop;
  const cls = "k-story" + (art ? " k-story--art" : "") + (autoplay ? " k-story--auto" : "")
    + (running ? "" : " k-is-held") + (className ? " " + className : "");

  return (
    <section {...rest} ref={root} className={cls} aria-label={label} aria-roledescription="story" tabIndex={-1}
      onKeyDown={onKeyDown} data-theme={undefined}>
      <div className="k-story__view">
        <IconButton className="k-story__control k-story__step k-story__step--prev" variant="ghost" size="lg"
          icon="chevron-left" label="Previous slide" disabled={current === 0} onClick={() => go(current - 1)} />
        <div className="k-story__frame" onClick={onClick} onPointerDown={onPointerDown} onPointerUp={onPointerUp}
          onPointerCancel={release} onContextMenu={(e) => { if (press.current) e.preventDefault(); }}>
          {art && <img className="k-story__backdrop" src={slide.backdrop} alt="" decoding="async" />}
          {art && <div className="k-story__scrim" />}
          <div className="k-story__progress" aria-hidden="true">
            {slides.map((s, i) => (
              <span key={s.id} className={"k-story__seg" + (i < current ? " k-is-done" : i === current ? " k-is-current" : "")}>
                <span key={i === current ? current + "/" + epoch : "still"} className="k-story__fill"
                  style={i === current && autoplay ? { animationDuration: ms + "ms" } : undefined} />
              </span>
            ))}
          </div>
          <div className="k-story__bar">
            <div className="k-story__title">{title}</div>
            {autoplay && (
              <IconButton className="k-story__control" variant="ghost" icon={isPaused ? "play" : "pause"}
                label={isPaused ? "Play" : "Pause"} onClick={() => setPaused(!isPaused)} />
            )}
            {onClose && <IconButton className="k-story__control" variant="ghost" icon="x" label="Close" onClick={onClose} />}
          </div>
          <div key={slide.id} className="k-story__slide" role="group" aria-roledescription="slide" aria-label={slide.label}>
            <div className="k-story__content">{slide.content}</div>
            {slide.footer && <div className="k-story__footer">{slide.footer}</div>}
            {slide.aside && <div className="k-story__aside">{slide.aside}</div>}
          </div>
        </div>
        <IconButton className="k-story__control k-story__step k-story__step--next" variant="ghost" size="lg"
          icon="chevron-right" label="Next slide" disabled={current === count - 1} onClick={() => go(current + 1)} />
        <p className="k-story__hint">
          <span><Kbd size="sm">←</Kbd> <Kbd size="sm">→</Kbd> Move</span>
          {autoplay && <span><Kbd size="sm">Space</Kbd> Pause</span>}
          {onClose && <span><Kbd size="sm">Esc</Kbd> Close</span>}
        </p>
      </div>
      <div className="k-story__status" role="status">{`Slide ${current + 1} of ${count}: ${slide.label}`}</div>
    </section>
  );
}

export { Story };
export default Story;
