// The streaming answer's fade-in: text that has just arrived goes from transparent to full, the leading edge soft.
//
// What the answer grew by in one render is a run. A run is cut into up to PIECES pieces (none shorter than MIN_PIECE characters); each piece is a span that
// plays one opacity animation, and the pieces start one after another left to right, so the edge of the text is a
// ramp. Only opacity moves, so the browser composites it without layout or paint. A run's spans exist for SETTLE_MS
// and are then drawn as plain text again, so the DOM keeps no spans of finished text and nothing runs once the
// last run has settled. Only the answer's last block fades; the text a fade state meets when it is first used is
// taken as already arrived unless the answer is live.

import React from "react";

const PIECES = 6;
// A run is cut only as finely as this many characters a piece: a word arriving on its own is one element, and the
// words that follow each other are the ramp.
const MIN_PIECE = 10;
// Fade and sweep, as fractions of the theme's slow duration (`--d-slow`): a piece plays one duration, and the last
// piece starts SWEEP of a duration after the first.
const SWEEP = 0.4;
// How long a run's spans stay: the slow duration at its longest in any palette, plus the sweep, plus a margin.
const SETTLE_MS = 400;

const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

function prefersReducedMotion() {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * The arrival state of one answer: its runs, in characters of the last block's drawn text.
 */
class Arrivals {
  constructor() {
    this.runs = [];
    this.block = -1;
    this.length = 0;
    this.text = null;
    this.nextId = 0;
    this.wasLive = false;
  }

  /** The last block is block `block` of `text`, `total` drawn characters long, as of `at`. */
  note(block, total, text, at, live) {
    const first = this.text === null;
    const appended = first || text.startsWith(this.text);
    let from = this.length;
    if (first) {
      from = live ? 0 : total;
    } else if (block !== this.block) {
      this.runs = [];
      from = appended ? 0 : total;
    }
    this.block = block;
    // Text arrives in an answer being written, or as the end of one that has just been (its final text); the words of an
    // answer that was drawn empty and is replaced by a recorded one were never written here.
    const arriving = appended && (live || (this.wasLive && !!this.text));
    if (total > from) {
      if (arriving) this.runs.push({ id: this.nextId++, start: from, end: total, at });
    } else if (total < from) {
      this.runs = this.runs.filter((r) => r.start < total);
      for (const r of this.runs) if (r.end > total) r.end = total;
    }
    this.length = total;
    this.text = text;
    this.wasLive = live;
    this.runs = this.runs.filter((r) => at - r.at < SETTLE_MS);
  }

  /** Milliseconds until the last run settles, or null when none is left. */
  settlesIn(at) {
    let last = null;
    for (const r of this.runs) {
      const left = r.at + SETTLE_MS - at;
      if (last === null || left > last) last = left;
    }
    return last;
  }
}

function pieceSpan(run, piece, pieces, from, to, str, base) {
  return (
    <span key={"f" + run.id + "." + piece + "@" + from} className="k-chat-fade"
      style={{ animationDelay: "calc(var(--d-slow) * " + ((SWEEP * piece) / pieces).toFixed(3) + ")" }}>
      {str.slice(from - base, to - base)}
    </span>
  );
}

/** Walks the last block's text nodes in order: counting them, then drawing them with the runs' pieces as spans. */
class Painter {
  constructor(arrivals) {
    this.arrivals = arrivals;
    this.position = 0;
    this.counting = true;
    this.pieces = [];
  }

  /** Switches from counting to drawing, with the pieces of the runs now standing. */
  draw() {
    this.position = 0;
    this.counting = false;
    this.pieces = [];
    for (const run of this.arrivals.runs) {
      const size = run.end - run.start;
      const count = Math.max(1, Math.min(PIECES, Math.floor(size / MIN_PIECE)));
      for (let p = 0; p < count; p++) {
        const from = run.start + Math.floor((size * p) / count);
        const to = run.start + Math.floor((size * (p + 1)) / count);
        if (to > from) this.pieces.push({ run, p, count, from, to });
      }
    }
  }

  text(str) {
    const base = this.position;
    const end = base + str.length;
    this.position = end;
    if (this.counting || !this.pieces.length) return str;
    const out = [];
    let at = base;
    for (const piece of this.pieces) {
      if (piece.to <= base || piece.from >= end) continue;
      const from = Math.max(piece.from, base);
      const to = Math.min(piece.to, end);
      if (from > at) out.push(str.slice(at - base, from - base));
      out.push(pieceSpan(piece.run, piece.p, piece.count, from, to, str, base));
      at = to;
    }
    if (!out.length) return str;
    if (at < end) out.push(str.slice(at - base));
    return out;
  }
}

/**
 * The fade of one answer. the result is what `renderMarkdown` takes, or null when motion is reduced;
 * the hook re-renders the answer once when the last run settles, so its spans are replaced by plain text.
 * @param {string} text the answer as drawn
 * @param {boolean} live whether the answer is still being written
 */
function useArrivalFade(text, live) {
  const ref = React.useRef(null);
  if (ref.current === null) ref.current = new Arrivals();
  const arrivals = ref.current;
  const [, settle] = React.useReducer((n) => n + 1, 0);
  const reduced = React.useMemo(prefersReducedMotion, []);

  React.useEffect(() => {
    const left = arrivals.settlesIn(now());
    if (left === null) return undefined;
    const timer = setTimeout(settle, Math.max(left, 0) + 10);
    return () => clearTimeout(timer);
  });

  if (reduced) return null;
  return {
    /** Counts the last block's drawn text through `count`, which walks the block with a painter, then returns the painter set to draw. */
    measure(block, count) {
      const painter = new Painter(arrivals);
      count(painter);
      arrivals.note(block, painter.position, text, now(), live);
      painter.draw();
      return painter;
    },
  };
}

export { useArrivalFade };
