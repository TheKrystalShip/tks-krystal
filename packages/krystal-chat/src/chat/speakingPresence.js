// speakingPresence.js — the motion of the bubble the chat shows while the assistant speaks or listens hands-free.
//
// A pure model: it owns no clock, no element and no audio. `step(dt, level)` advances it by `dt` seconds
// given the loudness heard (0..1), and fills `state` with everything the drawing needs: the bubble's pose,
// the crown's points, the ripples, the glow and the depth of the shadow. The component drives it once per
// drawn frame and writes the result to its canvas and elements.
//
// It is the reference for the bubble on every surface: another toolkit's port carries these constants and is held to
// this model by a parity test on shared level traces.
//
// Authority for the numbers: `kgsm-docs/systems/assistant/speech.md` ("The assistant's presence").

/** The bubble's box in pixels: the room the crown and the ripples take. */
const BOX = 164;
/** The core circle's radius at rest. */
const CORE = 36;
/** The bubble's centre at rest, below the header's lower edge. */
const REST = 104;
/** The bubble's centre before it drops in and after it rises out. */
const TOP = -110;
/** Seven points sit around the core's edge. */
const POINTS = 7;
const RIPPLES = 3;

const SMALL = 0.7;
const DROP_DELAY = 0.08;
const DROP = 0.48;
const REST_HOLD = 0.22;
const RISE = 0.36;

const clamp01 = (x) => Math.min(1, Math.max(0, x));

/**
 * The value of a CSS cubic-bezier easing at progress `x`.
 * @param {number} x1
 * @param {number} y1
 * @param {number} x2
 * @param {number} y2
 * @param {number} x progress, 0..1
 * @returns {number}
 */
function bezier(x1, y1, x2, y2, x) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  let u = x;
  for (let i = 0; i < 8; i++) {
    const cx = 3 * x1 * u * (1 - u) * (1 - u) + 3 * x2 * u * u * (1 - u) + u * u * u - x;
    const dx = 3 * x1 * (1 - u) * (1 - u) + 6 * (x2 - x1) * u * (1 - u) + 3 * (1 - x2) * u * u;
    if (Math.abs(dx) < 1e-6) break;
    u = clamp01(u - cx / dx);
  }
  return 3 * y1 * u * (1 - u) * (1 - u) + 3 * y2 * u * u * (1 - u) + u * u * u;
}

/** How far the bubble draws back while the person talks: its size and opacity fall by these shares. */
const BACK_SCALE = 0.14;
const BACK_OPACITY = 0.15;
/** The muted bubble's opacity: the microphone is stopped, and the bubble keeps its size. */
const MUTED_OPACITY = 0.45;
/** The time constant, in seconds, both eased poses (drawn back and muted) follow their target with. */
const POSE_EASE = 0.15;

/** A damped spring, integrated in four sub-steps so a long frame stays stable. */
function spring(o, target, stiffness, damping, dt) {
  const n = 4;
  const h = dt / n;
  for (let i = 0; i < n; i++) {
    o.v += (stiffness * (target - o.x) - damping * o.v) * h;
    o.x += o.v * h;
  }
}

/** Follows `target` with a time constant of `tau` seconds. */
const follow = (now, target, tau, dt) => now + (target - now) * (1 - Math.exp(-dt / tau));

/**
 * The model of one bubble.
 * @returns {{
 *   state: PresenceState,
 *   start: (options?: { reduced?: boolean }) => void,
 *   stop: () => void,
 *   drawBack: (on: boolean) => void,
 *   mute: (on: boolean) => void,
 *   step: (dt: number, level: number) => PresenceState,
 * }}
 */
function createPresence() {
  /** @type {PresenceState} */
  const state = {
    phase: "idle",
    alive: false,
    y: TOP,
    opacity: 0,
    scale: SMALL,
    level: 0,
    slow: 0,
    coreR: CORE,
    points: Array.from({ length: POINTS }, () => ({ x: 0, y: 0, r: 0 })),
    rings: Array.from({ length: RIPPLES }, () => ({ opacity: 0, scale: 1 })),
    glowOpacity: 0.1,
    glowScale: 1,
    back: 0,
    muted: false,
    mute: 0,
    mark: 0,
    depth: 0,
    levelDepth: 0,
    calm: false,
  };
  const crown = Array.from({ length: POINTS }, () => ({ x: 0, v: 0 }));
  const ages = Array.from({ length: RIPPLES }, () => 1);
  const bell = { x: 0, v: 0 };

  let t = 0;
  let reduced = false;
  let from = { y: TOP, opacity: 0, scale: SMALL };
  let since = 0;
  let turn = 0;
  let peak = 0;
  let armed = true;
  let backTo = 0;
  let muteTo = 0;
  let lastRipple = -1;
  let nextRipple = 0;

  const pose = () => {
    const age = t - since;
    if (state.phase === "in" || state.phase === "speaking") {
      if (reduced) return { y: REST, opacity: 1, scale: 1 };
      const p = clamp01((age - DROP_DELAY) / DROP);
      const e = bezier(0.2, 0.8, 0.2, 1, p);
      return {
        y: from.y + (REST - from.y) * e,
        opacity: from.opacity + (1 - from.opacity) * clamp01(p * 2.5),
        scale: from.scale + (1 - from.scale) * e,
      };
    }
    if (state.phase === "out") {
      if (reduced) return age < REST_HOLD ? from : { y: TOP, opacity: 0, scale: SMALL };
      const p = clamp01((age - REST_HOLD) / RISE);
      const q = bezier(0.5, 0, 0.75, 0, p);
      return {
        y: from.y + (TOP - from.y) * q,
        opacity: from.opacity * (1 - p),
        scale: from.scale + (SMALL - from.scale) * q,
      };
    }
    return { y: TOP, opacity: 0, scale: SMALL };
  };

  const ripple = () => {
    const i = nextRipple;
    ages[i] = 0;
    nextRipple = (i + 1) % RIPPLES;
    lastRipple = t;
  };

  return {
    state,

    /** The voice is about to play: the bubble drops in. A bubble still resting from the last voice stays. */
    start(options = {}) {
      reduced = !!options.reduced;
      if (state.phase === "idle" || (state.phase === "out" && t - since >= REST_HOLD)) {
        from = state.phase === "idle" ? { y: TOP, opacity: 0, scale: SMALL } : { y: state.y, opacity: state.opacity, scale: state.scale };
        state.phase = "in";
        since = t;
      } else if (state.phase === "out") {
        state.phase = "speaking";
      }
      state.alive = true;
    },

    /** Whether the person is talking: the bubble draws back a little while they do. */
    drawBack(on) { backTo = on ? 1 : 0; },

    /**
     * Whether the microphone is stopped: the bubble fades to `MUTED_OPACITY` and a surface draws MicOff over its core.
     * Muted holds the bubble out of drawn back, since a muted session hears nobody: the drawn-back share eases to 0
     * while muted, whatever `drawBack` says, and follows it again once unmuted.
     */
    mute(on) {
      muteTo = on ? 1 : 0;
      state.muted = !!on;
    },

    /** The voice ended or was stopped: the bubble rests, then rises out. */
    stop() {
      if (state.phase === "idle" || state.phase === "out") return;
      from = { y: state.y, opacity: state.opacity, scale: state.scale };
      state.phase = "out";
      since = t;
    },

    step(dt, heard) {
      t += dt;
      const raw = clamp01(heard);
      if (state.phase === "in" && t - since >= DROP_DELAY + DROP) state.phase = "speaking";
      if (state.phase === "out" && t - since >= REST_HOLD + (reduced ? 0 : RISE)) state.phase = "idle";

      const level = follow(state.level, raw, raw > state.level ? 0.03 : 0.12, dt);
      state.level = level;
      state.slow = follow(state.slow, level, 0.35, dt);

      // The visible level: a bubble that holds its rest shape moves with nothing heard.
      const live = reduced ? 0 : level;
      const breath = reduced ? 0 : 0.035 * Math.sin((Math.PI * 2 * t) / 3.8) * Math.max(0, 1 - 3 * level);
      state.coreR = CORE * (1 + breath + 0.2 * live);

      turn = reduced ? 0 : turn + dt * (0.12 + 0.25 * state.slow);
      for (let i = 0; i < POINTS; i++) {
        const wobble = 0.5 + 0.5 * Math.sin(t * (2.3 + i * 0.83) + i * 1.9) * Math.sin(t * (1.7 + i * 0.41) + i);
        spring(crown[i], live * (6 + 26 * wobble), 140, 12, dt);
        const rise = Math.max(0, crown[i].x);
        const angle = turn + (i * Math.PI * 2) / POINTS;
        const dist = state.coreR * 0.7 + rise;
        const point = state.points[i];
        point.x = Math.cos(angle) * dist;
        point.y = Math.sin(angle) * dist;
        point.r = 9 - 0.08 * rise;
      }

      // A stressed syllable is an onset: a rise of the level past the recent average, relative to the recent peak.
      peak = Math.max(level, peak * Math.exp(-dt / 1.5));
      const lift = level - state.slow;
      const threshold = 0.2 * Math.max(peak, 0.3);
      if (!reduced) {
        if (armed && lift > threshold) {
          armed = false;
          if (t - lastRipple > 0.35 || lastRipple < 0) ripple();
        } else if (!armed && lift < threshold * 0.5) {
          armed = true;
        }
      }
      for (let i = 0; i < RIPPLES; i++) {
        ages[i] = Math.min(1, ages[i] + dt / 0.9);
        state.rings[i].opacity = reduced ? 0 : (1 - ages[i]) * 0.6;
        state.rings[i].scale = 1 + ages[i] * 0.9;
      }

      state.glowOpacity = 0.1 + 0.4 * live;
      state.glowScale = 1 + 0.5 * live;

      const p = pose();
      const back = muteTo ? 0 : backTo;
      state.back = reduced ? back : follow(state.back, back, POSE_EASE, dt);
      state.mute = reduced ? muteTo : follow(state.mute, muteTo, POSE_EASE, dt);
      state.y = p.y;
      state.opacity = p.opacity * (1 - BACK_OPACITY * state.back) * (1 - (1 - MUTED_OPACITY) * state.mute);
      state.scale = p.scale * (1 - BACK_SCALE * state.back);
      state.mark = p.opacity * state.mute;

      // The shadow's depth trails the bubble on a spring; what loud words add rides on top as a plain offset.
      const on = state.phase !== "idle";
      const target = on ? Math.max(0, 0.82 * (state.y + 50 * state.scale + 40)) : 0;
      if (reduced) { bell.x = target; bell.v = 0; } else spring(bell, target, 70, 11, dt);
      state.depth = Math.max(0, bell.x);
      state.levelDepth = reduced ? 0 : 0.82 * 10 * level * Math.min(1, state.depth / 10);

      // Calm: shown and at rest, nothing heard, no ripple and no point out, the shadow still, the muted pose settled.
      // Only the breath moves, slowly enough to be drawn less often.
      state.calm = state.phase === "speaking" && level < 0.02 && Math.abs(bell.v) < 0.5 && Math.abs(state.mute - muteTo) < 0.01
        && state.rings.every((r) => r.opacity <= 0.001) && crown.every((p) => Math.abs(p.x) < 0.5 && Math.abs(p.v) < 0.5);
      state.alive = state.phase !== "idle" || state.depth > 0.5 || Math.abs(bell.v) > 0.5;
      if (!state.alive) { bell.x = 0; bell.v = 0; state.depth = 0; state.levelDepth = 0; }
      return state;
    },
  };
}

/**
 * The shadow's edge across `width` pixels: the outline of an upside-down bell of depth `depth` centred
 * on the width, `y(x) = D · exp(−((x − centre) / σ)²)`, closed above the header's edge.
 * @param {number} width
 * @param {number} depth
 * @returns {string} an SVG path
 */
function shadowPath(width, depth) {
  const centre = width / 2;
  const sigma = 60 + 0.75 * depth;
  const parts = ["M-40 -60L-40 0"];
  for (let x = -40; x <= width + 40; x += 8) {
    const g = Math.exp(-(((x - centre) / sigma) ** 2));
    parts.push("L" + x + " " + (depth * g).toFixed(1));
  }
  parts.push("L" + (width + 40) + " 0L" + (width + 40) + " -60Z");
  return parts.join("");
}

/** The shadow's blur radius in pixels at a depth. */
const shadowBlur = (depth) => 6 + 0.06 * depth;

// The bubble is one liquid shape: the core and its crown blurred together and cut at one level of the
// blur, the way a blur-and-threshold ("goo") filter merges shapes, so a rising point leaves the core on a
// soft neck and sinks back without an edge. The shape is found directly rather than filtered: each circle's
// contribution is its disc blurred by `SOFT`, read from a table, their sum is sampled on a grid across the
// box, and the outline where the sum crosses `EDGE` is traced and filled once.

/** The blur that merges the circles, in pixels. */
const SOFT = 6;
/** The level of the merged blur where the shape's edge lies. */
const EDGE = 0.43;
/** The grid the outline is traced on, in pixels. */
const STEP = 3;

// I0(x)·e^(−x), the exponentially scaled modified Bessel function (Abramowitz and Stegun 9.8.1, 9.8.2).
function besselI0e(x) {
  if (x < 3.75) {
    const t = (x / 3.75) ** 2;
    return (1 + t * (3.5156229 + t * (3.0899424 + t * (1.2067492 + t * (0.2659732 + t * (0.0360768 + t * 0.0045813)))))) * Math.exp(-x);
  }
  const t = 3.75 / x;
  return (0.39894228 + t * (0.01328592 + t * (0.00225319 + t * (-0.00157565 + t * (0.00916281 + t * (-0.02057706 + t * (0.02635537 + t * (-0.01647633 + t * 0.00392377)))))))) / Math.sqrt(x);
}

const R_MAX = 56;
const D_MAX = 96;
let blurTable = null;

// The value of a disc of radius r blurred by SOFT, at distance d from its centre:
// ∫₀ʳ (ρ/σ²)·e^(−(ρ−d)²/2σ²)·I0e(ρd/σ²) dρ, by Simpson's rule, tabulated for whole r and d.
function blurredDiscTable() {
  if (blurTable) return blurTable;
  const s2 = SOFT * SOFT;
  const table = new Float32Array((R_MAX + 1) * (D_MAX + 1));
  for (let r = 1; r <= R_MAX; r++) {
    const n = 32;
    const h = r / n;
    for (let d = 0; d <= D_MAX; d++) {
      let sum = 0;
      for (let k = 0; k <= n; k++) {
        const rho = k * h;
        const f = (rho / s2) * Math.exp(-((rho - d) ** 2) / (2 * s2)) * besselI0e((rho * d) / s2);
        sum += f * (k === 0 || k === n ? 1 : k % 2 ? 4 : 2);
      }
      table[r * (D_MAX + 1) + d] = (sum * h) / 3;
    }
  }
  blurTable = table;
  return table;
}

function blurredDisc(table, r, d) {
  if (d >= D_MAX) return 0;
  const rc = Math.min(R_MAX - 1, Math.max(1, r));
  const r0 = Math.floor(rc);
  const d0 = Math.floor(d);
  const fr = rc - r0;
  const fd = d - d0;
  const w = D_MAX + 1;
  const a = table[r0 * w + d0] + (table[r0 * w + d0 + 1] - table[r0 * w + d0]) * fd;
  const b = table[(r0 + 1) * w + d0] + (table[(r0 + 1) * w + d0 + 1] - table[(r0 + 1) * w + d0]) * fd;
  return a + (b - a) * fr;
}

const SIDE = Math.floor(BOX / STEP) + 1;
let field = null;
let crossings = null;
let links = null;

/**
 * The merged field of the core and its crown, sampled on the grid: the blurred discs' sum at each grid point.
 * @param {PresenceState} s
 * @returns {Float32Array} SIDE × SIDE values, row by row
 */
function bubbleField(s) {
  const table = blurredDiscTable();
  if (!field) field = new Float32Array(SIDE * SIDE);
  const c = BOX / 2;
  // A point counts by the share of it that stands outside the core, as the blur of the merged shape counts
  // nothing twice: a point sunk in the core leaves the circle round.
  const discs = [{ x: c, y: c, r: s.coreR, w: 1 }];
  for (const p of s.points) {
    const out = (Math.hypot(p.x, p.y) + p.r - s.coreR) / (2 * p.r);
    if (out > 0) discs.push({ x: c + p.x, y: c + p.y, r: p.r, w: Math.min(1, out) });
  }
  for (const disc of discs) { disc.reach = (disc.r + 4 * SOFT) ** 2; }
  for (let j = 0; j < SIDE; j++) {
    const y = j * STEP;
    for (let i = 0; i < SIDE; i++) {
      const x = i * STEP;
      let open = 1;
      for (const disc of discs) {
        const dx = x - disc.x;
        const dy = y - disc.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < disc.reach) open *= 1 - Math.min(1, disc.w * blurredDisc(table, disc.r, Math.sqrt(d2)));
      }
      field[j * SIDE + i] = 1 - open;
    }
  }
  return field;
}

// Marching squares: the segments a cell's corners above the edge make, as pairs of the cell's sides
// (0 top, 1 right, 2 bottom, 3 left), indexed by the corners' bits (1 top left, 2 top right, 4 bottom right, 8 bottom left).
const CASES = [[], [3, 0], [0, 1], [3, 1], [1, 2], null, [0, 2], [3, 2], [2, 3], [0, 2], null, [1, 2], [1, 3], [0, 1], [3, 0], []];

/** A computed colour (`rgb(…)` or `rgba(…)`) at another opacity. */
function withAlpha(color, alpha) {
  const m = /rgba?\(([^,]+),([^,]+),([^,)]+)/.exec(color);
  return m ? `rgba(${m[1].trim()}, ${m[2].trim()}, ${m[3].trim()}, ${alpha})` : color;
}

/** The glow's radius at rest: at its widest, 1.5 times this, it still fits the box. */
const GLOW = 54;
/** A ripple's radius as it leaves the core, before it widens. */
const RING = 36;
/** A ripple's stroke. */
const RING_WIDTH = 2;

/**
 * Draws all of the bubble into its canvas: the glow behind, the ripples, and the liquid shape on top. One
 * surface for all three keeps the compositor to a single moving layer.
 * @param {CanvasRenderingContext2D} ctx drawing in CSS pixels, the box's origin at its top left
 * @param {PresenceState} s
 * @param {string} color
 */
function drawBubble(ctx, s, color) {
  const c = BOX / 2;
  ctx.clearRect(0, 0, BOX, BOX);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;

  // The glow fades to the accent at no opacity, not to "transparent", which a canvas reads as black.
  const glowR = GLOW * s.glowScale;
  const glow = ctx.createRadialGradient(c, c, 0, c, c, glowR);
  glow.addColorStop(0, withAlpha(color, 1));
  glow.addColorStop(0.35, withAlpha(color, 0.55));
  glow.addColorStop(0.65, withAlpha(color, 0.18));
  glow.addColorStop(1, withAlpha(color, 0));
  ctx.globalAlpha = s.glowOpacity;
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(c, c, glowR, 0, Math.PI * 2);
  ctx.fill();

  ctx.lineWidth = RING_WIDTH;
  for (const ring of s.rings) {
    if (ring.opacity <= 0) continue;
    ctx.globalAlpha = ring.opacity;
    ctx.beginPath();
    ctx.arc(c, c, RING * ring.scale - RING_WIDTH / 2, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = color;
  traceBubble(ctx, s);
}

// The liquid shape: the outline where the merged field crosses its edge, traced on the grid and filled.
function traceBubble(ctx, s) {
  const f = bubbleField(s);
  const n = SIDE * SIDE * 2;
  if (!crossings) { crossings = new Float32Array(n * 2); links = new Int32Array(n * 2); }
  links.fill(-1);
  // A crossing's id: a horizontal side (i,j)–(i+1,j) is 2·(j·SIDE+i), a vertical one (i,j)–(i,j+1) is that plus 1.
  const point = (id) => {
    const k = id >> 1;
    const i = k % SIDE;
    const j = (k - i) / SIDE;
    const a = f[k];
    const b = id & 1 ? f[k + SIDE] : f[k + 1];
    const t = (EDGE - a) / (b - a);
    crossings[id * 2] = (id & 1 ? i : i + t) * STEP;
    crossings[id * 2 + 1] = (id & 1 ? j + t : j) * STEP;
  };
  const side = (i, j, e) => (e === 0 ? 2 * (j * SIDE + i) : e === 1 ? 2 * (j * SIDE + i + 1) + 1 : e === 2 ? 2 * ((j + 1) * SIDE + i) : 2 * (j * SIDE + i) + 1);
  const link = (a, b) => {
    links[a * 2 + (links[a * 2] < 0 ? 0 : 1)] = b;
    links[b * 2 + (links[b * 2] < 0 ? 0 : 1)] = a;
  };
  for (let j = 0; j < SIDE - 1; j++) {
    for (let i = 0; i < SIDE - 1; i++) {
      const tl = f[j * SIDE + i];
      const tr = f[j * SIDE + i + 1];
      const br = f[(j + 1) * SIDE + i + 1];
      const bl = f[(j + 1) * SIDE + i];
      const bits = (tl > EDGE ? 1 : 0) | (tr > EDGE ? 2 : 0) | (br > EDGE ? 4 : 0) | (bl > EDGE ? 8 : 0);
      if (bits === 0 || bits === 15) continue;
      let pairs = CASES[bits];
      if (!pairs) {
        const joined = (tl + tr + br + bl) / 4 > EDGE;
        pairs = bits === 5 ? (joined ? [3, 2, 1, 0] : [3, 0, 1, 2]) : joined ? [0, 3, 1, 2] : [0, 1, 2, 3];
      }
      for (let p = 0; p < pairs.length; p += 2) {
        const a = side(i, j, pairs[p]);
        const b = side(i, j, pairs[p + 1]);
        point(a);
        point(b);
        link(a, b);
      }
    }
  }
  ctx.beginPath();
  const seen = new Uint8Array(n);
  for (let start = 0; start < n; start++) {
    if (links[start * 2] < 0 || seen[start]) continue;
    // Each loop is drawn through the midpoints of its crossings, curving at each crossing, so the grid leaves no corners.
    const loop = [];
    let prev = -1;
    let at = start;
    while (at >= 0 && !seen[at]) {
      seen[at] = 1;
      loop.push(at);
      const next = links[at * 2] !== prev ? links[at * 2] : links[at * 2 + 1];
      prev = at;
      at = next;
    }
    if (loop.length < 3) continue;
    const x = (k) => crossings[loop[k % loop.length] * 2];
    const y = (k) => crossings[loop[k % loop.length] * 2 + 1];
    ctx.moveTo((x(0) + x(1)) / 2, (y(0) + y(1)) / 2);
    for (let k = 1; k <= loop.length; k++) ctx.quadraticCurveTo(x(k), y(k), (x(k) + x(k + 1)) / 2, (y(k) + y(k + 1)) / 2);
    ctx.closePath();
  }
  ctx.fill("evenodd");
}

/**
 * @typedef {object} PresenceState
 * @property {"idle" | "in" | "speaking" | "out"} phase
 * @property {boolean} alive whether anything is still drawn or moving; false when the frame loop can stop
 * @property {boolean} calm whether only the breath moves: shown, at rest, nothing heard
 * @property {number} y the bubble's centre below the header's lower edge, in pixels
 * @property {number} opacity
 * @property {number} scale the drop-in and rise-out scale of the whole bubble
 * @property {number} level the followed loudness, 0..1
 * @property {number} slow the slowly followed loudness
 * @property {number} coreR the core circle's radius
 * @property {{ x: number, y: number, r: number }[]} points the crown, relative to the core's centre
 * @property {{ opacity: number, scale: number }[]} rings
 * @property {number} glowOpacity
 * @property {number} glowScale
 * @property {number} back how far the bubble is drawn back while the person talks, 0..1
 * @property {boolean} muted whether the microphone is stopped, as last set by `mute`
 * @property {number} mute how far the bubble has eased into the muted pose, 0..1
 * @property {number} mark the opacity of the MicOff glyph a surface draws over the core: the pose's own opacity (the drop
 *   in and the rise out) times `mute`, so the glyph stands whole over the faded bubble and comes and goes with it
 * @property {number} depth the shadow's sprung depth in pixels
 * @property {number} levelDepth what loud words add to the shadow's depth, in pixels
 */

export { createPresence, shadowPath, shadowBlur, drawBubble, bubbleField, bezier, BOX, CORE, REST, TOP, EDGE, STEP, MUTED_OPACITY, POSE_EASE };
