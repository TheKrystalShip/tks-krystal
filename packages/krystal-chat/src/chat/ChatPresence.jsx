// ChatPresence.jsx — the bubble and shadow the chat shows while the assistant speaks, or waits to in a voice session.
//
// It stands at the header's lower edge and draws over the top of whatever is beneath it: the thread does
// not move. One frame loop, in this component's own effect, runs only while something is shown and writes
// to the canvas and the elements through refs, so React does not render per frame. The motion is the
// model's (`speakingPresence.js`); this file turns its state into pixels:
//   - the bubble, its glow and its ripples are one small canvas, drawn in the accent, at no more than twice
//     the CSS pixels however dense the display;
//   - the shadow is an SVG path drawn again when its depth changes by more than a pixel, and moved by a
//     `transform` for what loud words add;
//   - while muted, MicOff stands over the core as an element of its own beside the canvas, moved and scaled with the
//     bubble but not faded with it, so the glyph stays whole over the faded bubble. It is written only while shown.

import React from "react";
import { Icon } from "@thekrystalship/krystal";
import { BOX, CORE, createPresence, drawBubble, shadowBlur, shadowPath } from "./speakingPresence.js";

/** The shortest time between two drawn frames: 60 a second, with room for a display's timing. */
const MIN_FRAME_MS = 1000 / 60 - 2;
/** The same while the bubble is calm and only breathes, as it does through the silence of listening: 20 a second. */
const CALM_FRAME_MS = 1000 / 20 - 2;

const prefersReducedMotion = () =>
  typeof window !== "undefined" && typeof window.matchMedia === "function"
  && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * @typedef {object} ChatPresenceProps
 * @property {boolean} active whether the bubble is shown: a voice plays, or a session in which the assistant speaks is open. It drops in when this turns true and rests, then rises out, when it turns false
 * @property {() => number} level the loudness now, 0..1, read once per drawn frame: the voice's while one plays (the read-aloud hook's and the spoken reply's `level`); 0 rests the bubble, which breathes
 * @property {boolean} [drawnBack] whether the person is talking: the bubble draws back a little
 * @property {boolean} [muted] whether the microphone is stopped: the bubble fades to the muted pose and shows MicOff over its core. Muted holds it out of drawn back
 */

/**
 * The assistant's presence while it speaks or waits to: a bubble that moves with what is heard, and a shadow hung from the header.
 * Mount it once, directly under the header, in a container whose width is the chat's.
 * @param {ChatPresenceProps} props
 */
function ChatPresence({ active, level, drawnBack = false, muted = false }) {
  const [shown, setShown] = React.useState(false);
  const [wake, setWake] = React.useState(0);
  const model = React.useRef(/** @type {ReturnType<typeof createPresence> | null} */ (null));
  if (!model.current) model.current = createPresence();
  const levelRef = React.useRef(level);
  const root = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  const shadow = React.useRef(/** @type {SVGSVGElement | null} */ (null));
  const drop = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  const edge = React.useRef(/** @type {SVGPathElement | null} */ (null));
  const bubble = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  const canvas = React.useRef(/** @type {HTMLCanvasElement | null} */ (null));
  const mark = React.useRef(/** @type {HTMLDivElement | null} */ (null));

  React.useEffect(() => { levelRef.current = level; }, [level]);
  React.useEffect(() => { /** @type {ReturnType<typeof createPresence>} */ (model.current).drawBack(drawnBack); }, [drawnBack]);
  React.useEffect(() => { /** @type {ReturnType<typeof createPresence>} */ (model.current).mute(muted); }, [muted]);

  React.useEffect(() => {
    const m = /** @type {ReturnType<typeof createPresence>} */ (model.current);
    if (active) {
      m.start({ reduced: prefersReducedMotion() });
      setShown(true);
      setWake((n) => n + 1);
    } else {
      m.stop();
    }
  }, [active]);

  React.useEffect(() => {
    if (!shown) return undefined;
    const m = /** @type {ReturnType<typeof createPresence>} */ (model.current);
    const box = canvas.current;
    const holder = root.current;
    const ctx = box && box.getContext ? box.getContext("2d") : null;
    const dpr = Math.min(2, (typeof window !== "undefined" && window.devicePixelRatio) || 1);
    if (box && ctx) {
      box.width = Math.round(BOX * dpr);
      box.height = Math.round(BOX * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    // The accent is the bubble's own `color`, set by its sheet from the palette.
    const color = box && typeof getComputedStyle === "function" ? getComputedStyle(box).color : "";
    let width = holder ? holder.clientWidth : 0;
    let drawn = -Infinity;
    let marked = 0;
    const watch = holder && typeof ResizeObserver !== "undefined"
      ? new ResizeObserver((entries) => {
        const next = entries[0] ? entries[0].contentRect.width : width;
        if (next !== width) { width = next; drawn = -Infinity; }
      })
      : null;
    if (watch && holder) watch.observe(holder);

    const write = (s) => {
      const place = `translate3d(0, ${(s.y - BOX / 2).toFixed(2)}px, 0) scale(${s.scale.toFixed(4)})`;
      if (bubble.current) {
        bubble.current.style.transform = place;
        bubble.current.style.opacity = s.opacity.toFixed(3);
      }
      // A glyph that has faded out is left untransformed, so it holds no layer of its own while unmuted.
      if (mark.current && (s.mark > 0.001 || marked > 0.001)) {
        const on = s.mark > 0.001;
        mark.current.style.transform = on ? place : "";
        mark.current.style.opacity = on ? s.mark.toFixed(3) : "";
        marked = s.mark;
      }
      if (ctx) drawBubble(ctx, s, color);
      if (shadow.current && edge.current) {
        if (Math.abs(s.depth - drawn) > 1 || drawn === -Infinity) {
          edge.current.setAttribute("d", shadowPath(width, s.depth));
          shadow.current.style.filter = `blur(${shadowBlur(s.depth).toFixed(1)}px)`;
          drawn = s.depth;
        }
        if (drop.current) {
          drop.current.style.transform = `translate3d(0, ${(s.depth - drawn + s.levelDepth).toFixed(1)}px, 0)`;
          drop.current.style.opacity = s.depth > 1 ? "1" : "0";
        }
      }
    };

    // A display faster than 60 Hz is drawn on every other frame or so, and a calm bubble, which only
    // breathes, 20 times a second: the motion needs no more, and each drawn frame is work for the page and
    // the compositor. The level is still read every frame, so a sound ends calm at once.
    let last = null;
    let raf = 0;
    let calm = false;
    const frame = (now) => {
      const wait = calm && !((levelRef.current ? levelRef.current() : 0) > 0) ? CALM_FRAME_MS : MIN_FRAME_MS;
      if (last !== null && now - last < wait) { raf = requestAnimationFrame(frame); return; }
      const dt = last === null ? 0 : Math.min(0.05, (now - last) / 1000);
      last = now;
      const read = levelRef.current;
      const s = m.step(dt, read ? read() : 0);
      write(s);
      calm = s.calm;
      if (!s.alive) { setShown(false); return; }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      if (watch) watch.disconnect();
    };
  }, [shown, wake]);

  if (!shown) return null;
  return (
    <div className="k-chat-presence" ref={root} aria-hidden="true">
      <div className="k-chat-presence__shadow">
        <div className="k-chat-presence__drop" ref={drop}>
          <svg className="k-chat-presence__edge" ref={shadow} focusable="false">
            <path ref={edge} />
          </svg>
        </div>
      </div>
      <div className="k-chat-presence__bubble" ref={bubble} style={{ width: BOX, height: BOX }}>
        <canvas className="k-chat-presence__core" ref={canvas} width={BOX} height={BOX} />
      </div>
      <div className="k-chat-presence__mark" ref={mark} style={{ width: BOX, height: BOX }}>
        <Icon name="mic-off" size={CORE} />
      </div>
    </div>
  );
}

export { ChatPresence };
