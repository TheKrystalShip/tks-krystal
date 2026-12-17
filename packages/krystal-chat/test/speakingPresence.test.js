import { describe, expect, it } from "vitest";
import { bezier, bubbleField, createPresence, shadowBlur, shadowPath, BOX, EDGE, MUTED_OPACITY, POSE_EASE, REST, STEP, TOP } from "../src/chat/speakingPresence.js";

const FRAME = 1 / 60;

// Advances the model by `seconds` at 60 frames a second, with `level(t)` as the loudness heard.
function run(m, seconds, level = () => 0, from = 0) {
  const frames = Math.round(seconds * 60);
  for (let i = 0; i < frames; i++) m.step(FRAME, level(from + i * FRAME));
  return m.state;
}

// A loud burst every 0.5 s: 80 ms on, the rest silent.
const bursts = (t) => (t % 0.5 < 0.08 ? 0.9 : 0);

describe("bezier", () => {
  it("runs from 0 to 1 and is monotonic for the drop's curve", () => {
    expect(bezier(0.2, 0.8, 0.2, 1, 0)).toBe(0);
    expect(bezier(0.2, 0.8, 0.2, 1, 1)).toBe(1);
    let last = 0;
    for (let x = 0.05; x < 1; x += 0.05) {
      const y = bezier(0.2, 0.8, 0.2, 1, x);
      expect(y).toBeGreaterThanOrEqual(last);
      last = y;
    }
  });
});

describe("the bubble's life", () => {
  it("is nothing before the voice starts", () => {
    const m = createPresence();
    expect(run(m, 1).alive).toBe(false);
    expect(m.state.opacity).toBe(0);
  });

  it("drops in after 80 ms and rests 104 px below the header", () => {
    const m = createPresence();
    m.start();
    expect(run(m, 0.05).y).toBe(TOP);
    const mid = run(m, 0.25);
    expect(mid.phase).toBe("in");
    expect(mid.y).toBeGreaterThan(TOP);
    expect(mid.y).toBeLessThan(REST);
    expect(mid.scale).toBeGreaterThan(0.7);
    const done = run(m, 0.4);
    expect(done.phase).toBe("speaking");
    expect(done.y).toBeCloseTo(REST, 5);
    expect(done.opacity).toBe(1);
    expect(done.scale).toBeCloseTo(1, 5);
  });

  it("rests 220 ms after the voice ends, then rises out and goes", () => {
    const m = createPresence();
    m.start();
    run(m, 1);
    m.stop();
    expect(run(m, 0.2).y).toBeCloseTo(REST, 5);
    const rising = run(m, 0.2);
    expect(rising.y).toBeLessThan(REST);
    expect(rising.opacity).toBeLessThan(1);
    const gone = run(m, 0.5);
    expect(gone.phase).toBe("idle");
    expect(gone.opacity).toBe(0);
  });

  it("stops its loop only once the shadow has been drawn back up", () => {
    const m = createPresence();
    m.start();
    run(m, 1);
    expect(m.state.depth).toBeGreaterThan(100);
    m.stop();
    run(m, 0.7);
    expect(m.state.phase).toBe("idle");
    expect(m.state.alive).toBe(true);
    run(m, 3);
    expect(m.state.alive).toBe(false);
    expect(m.state.depth).toBe(0);
  });

  it("stays when a voice returns within the rest", () => {
    const m = createPresence();
    m.start();
    run(m, 1);
    m.stop();
    run(m, 0.1);
    m.start();
    const s = run(m, 1);
    expect(s.phase).toBe("speaking");
    expect(s.y).toBeCloseTo(REST, 5);
  });

  it("drops in again from where it is when a voice returns mid-rise", () => {
    const m = createPresence();
    m.start();
    run(m, 1);
    m.stop();
    run(m, 0.45);
    const at = m.state.y;
    expect(at).toBeLessThan(REST);
    m.start();
    expect(m.state.phase).toBe("in");
    expect(run(m, 1).y).toBeCloseTo(REST, 5);
  });
});

describe("the voice", () => {
  it("follows the level with a fast attack and a slow release", () => {
    const m = createPresence();
    m.start();
    run(m, 1);
    run(m, 0.1, () => 1);
    const up = m.state.level;
    expect(up).toBeGreaterThan(0.9);
    run(m, 0.1, () => 0);
    expect(m.state.level).toBeLessThan(up);
    expect(m.state.level).toBeGreaterThan(0.2);
  });

  it("swells the core with the level and raises the crown out of it", () => {
    const m = createPresence();
    m.start();
    run(m, 1);
    const rest = m.state.points.map((p) => Math.hypot(p.x, p.y) + p.r);
    expect(Math.max(...rest)).toBeLessThanOrEqual(m.state.coreR * 1.0001 + 0.0001);
    run(m, 1, () => 1);
    expect(m.state.coreR).toBeGreaterThan(36 * 1.15);
    const loud = m.state.points.map((p) => Math.hypot(p.x, p.y) + p.r);
    expect(Math.max(...loud)).toBeGreaterThan(m.state.coreR + 3);
    expect(m.state.glowOpacity).toBeGreaterThan(0.4);
  });

  it("breathes in a pause and not over words", () => {
    const m = createPresence();
    m.start();
    run(m, 1);
    let min = Infinity;
    let max = -Infinity;
    for (let i = 0; i < 240; i++) {
      m.step(FRAME, 0);
      min = Math.min(min, m.state.coreR);
      max = Math.max(max, m.state.coreR);
    }
    expect(max - min).toBeGreaterThan(36 * 0.05);
    m.state.level = 0;
    run(m, 2, () => 0.5);
    const loud = [];
    for (let i = 0; i < 120; i++) { m.step(FRAME, 0.5); loud.push(m.state.coreR); }
    expect(Math.max(...loud) - Math.min(...loud)).toBeLessThan(0.05);
  });

  it("sends a ripple on a stressed syllable, at most one every 350 ms and three alive", () => {
    const m = createPresence();
    m.start();
    run(m, 1);
    let births = 0;
    let before = m.state.rings.map((r) => r.opacity);
    let t = 1;
    let alive = 0;
    for (let i = 0; i < 60 * 4; i++) {
      m.step(FRAME, bursts(t));
      t += FRAME;
      m.state.rings.forEach((r, k) => { if (r.opacity > before[k] + 0.3) births++; });
      before = m.state.rings.map((r) => r.opacity);
      alive = Math.max(alive, m.state.rings.filter((r) => r.opacity > 0).length);
    }
    expect(births).toBeGreaterThan(3);
    expect(births).toBeLessThanOrEqual(Math.ceil(4 / 0.35));
    expect(alive).toBeLessThanOrEqual(3);
    for (const r of m.state.rings) {
      expect(r.scale).toBeGreaterThanOrEqual(1);
      expect(r.scale).toBeLessThanOrEqual(1.9);
      expect(r.opacity).toBeLessThanOrEqual(0.6);
    }
  });

  it("sends no ripple for a steady loudness", () => {
    const m = createPresence();
    m.start();
    run(m, 1);
    run(m, 3, () => 0.6);
    expect(m.state.rings.every((r) => r.opacity === 0 || r.scale > 1.5 || r.opacity < 0.6)).toBe(true);
    const seen = [];
    for (let i = 0; i < 120; i++) { m.step(FRAME, 0.6); seen.push(...m.state.rings.map((r) => r.opacity)); }
    expect(Math.max(...seen)).toBe(0);
  });
});

describe("the shadow", () => {
  it("sags behind the bubble and settles near its target", () => {
    const m = createPresence();
    m.start();
    run(m, 0.05);
    expect(m.state.depth).toBe(0);
    run(m, 0.3);
    expect(m.state.depth).toBeGreaterThan(0);
    run(m, 3);
    expect(m.state.depth).toBeCloseTo(0.82 * (REST + 50 + 40), 0);
  });

  it("adds what loud words ask on top of the settled depth", () => {
    const m = createPresence();
    m.start();
    run(m, 3);
    run(m, 0.5, () => 1);
    expect(m.state.levelDepth).toBeGreaterThan(7);
    expect(m.state.levelDepth).toBeLessThanOrEqual(8.2);
  });

  it("draws a bell centred on the width, deepest at the middle, with a wider blur when deeper", () => {
    const path = shadowPath(400, 100);
    expect(path.startsWith("M-40 -60L-40 0")).toBe(true);
    expect(path).toContain("L200 100.0");
    expect(path.endsWith("Z")).toBe(true);
    expect(shadowBlur(100)).toBe(12);
    expect(shadowBlur(0)).toBe(6);
  });
});

describe("reduced motion", () => {
  it("appears and goes in place, holding the rest shape", () => {
    const m = createPresence();
    m.start({ reduced: true });
    const s = run(m, 0.05, () => 1);
    expect(s.y).toBe(REST);
    expect(s.opacity).toBe(1);
    expect(s.scale).toBe(1);
    run(m, 1, () => 1);
    expect(m.state.coreR).toBe(36);
    expect(m.state.points.every((p) => Math.hypot(p.x, p.y) + p.r < 36)).toBe(true);
    expect(m.state.rings.every((r) => r.opacity === 0)).toBe(true);
    expect(m.state.glowOpacity).toBeCloseTo(0.1, 5);
    expect(m.state.levelDepth).toBe(0);
    m.stop();
    run(m, 0.2);
    expect(m.state.opacity).toBe(1);
    run(m, 0.1);
    expect(m.state.opacity).toBe(0);
    expect(m.state.alive).toBe(false);
  });
});

// The distance from the box's centre to where the field crosses its edge, walking out at `angle`.
function edgeRadius(field, angle) {
  const side = Math.floor(BOX / STEP) + 1;
  const at = (r) => {
    const x = (BOX / 2 + Math.cos(angle) * r) / STEP;
    const y = (BOX / 2 + Math.sin(angle) * r) / STEP;
    const i = Math.floor(x);
    const j = Math.floor(y);
    const fx = x - i;
    const fy = y - j;
    const v = (a, b) => field[b * side + a];
    const top = v(i, j) + (v(i + 1, j) - v(i, j)) * fx;
    const bottom = v(i, j + 1) + (v(i + 1, j + 1) - v(i, j + 1)) * fx;
    return top + (bottom - top) * fy;
  };
  let r = 0;
  while (r < BOX / 2 && at(r) > EDGE) r += 0.5;
  return r;
}

const pose = (rises) => {
  const coreR = 36;
  return {
    coreR,
    points: rises.map((rise, i) => {
      const a = (i * Math.PI * 2) / rises.length;
      const dist = coreR * 0.7 + rise;
      return { x: Math.cos(a) * dist, y: Math.sin(a) * dist, r: 9 - 0.08 * rise };
    }),
  };
};

describe("the bubble's shape", () => {
  it("is a round circle at rest, its sunk points adding nothing", () => {
    const field = bubbleField(pose([0, 0, 0, 0, 0, 0, 0]));
    const radii = Array.from({ length: 28 }, (_, k) => edgeRadius(field, (k * Math.PI * 2) / 28));
    expect(Math.max(...radii) - Math.min(...radii)).toBeLessThanOrEqual(1);
  });

  it("swells softly where a point rises, joined to the core", () => {
    const field = bubbleField(pose([12, 0, 0, 0, 0, 0, 0]));
    const toward = edgeRadius(field, 0);
    const away = edgeRadius(field, Math.PI);
    expect(toward).toBeGreaterThan(away + 3);
  });
});

describe("the bubble drawing back", () => {
  it("shrinks and fades a little while the person talks, and returns when they stop", () => {
    const m = createPresence();
    m.start({ reduced: false });
    run(m, 2);
    const rest = { scale: m.state.scale, opacity: m.state.opacity };
    m.drawBack(true);
    run(m, 1);
    expect(m.state.scale).toBeLessThan(rest.scale);
    expect(m.state.scale).toBeGreaterThan(rest.scale * 0.8);
    expect(m.state.opacity).toBeLessThan(rest.opacity);
    m.drawBack(false);
    run(m, 1);
    expect(m.state.scale).toBeCloseTo(rest.scale, 2);
    expect(m.state.opacity).toBeCloseTo(rest.opacity, 2);
  });
});

describe("the bubble muted", () => {
  it("fades to 45 % opacity at its full size, with the glyph whole over it", () => {
    const m = createPresence();
    m.start();
    run(m, 2);
    m.mute(true);
    expect(m.state.muted).toBe(true);
    run(m, 2);
    expect(MUTED_OPACITY).toBe(0.45);
    expect(m.state.opacity).toBeCloseTo(0.45, 4);
    expect(m.state.scale).toBeCloseTo(1, 5);
    expect(m.state.mark).toBeCloseTo(1, 4);
  });

  it("eases in and out with the drawn-back pose's time constant", () => {
    const m = createPresence();
    m.start();
    run(m, 2);
    m.mute(true);
    run(m, POSE_EASE);
    expect(m.state.mute).toBeCloseTo(1 - Math.exp(-1), 6);
    expect(m.state.opacity).toBeCloseTo(1 - (1 - MUTED_OPACITY) * (1 - Math.exp(-1)), 6);
    run(m, 2);
    m.mute(false);
    expect(m.state.muted).toBe(false);
    run(m, POSE_EASE);
    expect(m.state.mute).toBeCloseTo(Math.exp(-1), 2);
    run(m, 2);
    expect(m.state.opacity).toBeCloseTo(1, 4);
    expect(m.state.mark).toBeCloseTo(0, 4);
  });

  it("holds the bubble out of drawn back, and draws back again once unmuted while the person still talks", () => {
    const m = createPresence();
    m.start();
    run(m, 2);
    m.drawBack(true);
    run(m, 2);
    expect(m.state.back).toBeCloseTo(1, 4);
    m.mute(true);
    run(m, 2);
    expect(m.state.back).toBeCloseTo(0, 4);
    expect(m.state.scale).toBeCloseTo(1, 4);
    expect(m.state.opacity).toBeCloseTo(MUTED_OPACITY, 4);
    m.mute(false);
    run(m, 2);
    expect(m.state.back).toBeCloseTo(1, 4);
    expect(m.state.opacity).toBeCloseTo(0.85, 4);
  });

  it("brings its glyph in and out with the bubble's drop and rise", () => {
    const m = createPresence();
    m.mute(true);
    m.start();
    run(m, 0.05);
    expect(m.state.mark).toBe(0);
    run(m, 2);
    expect(m.state.mark).toBeCloseTo(1, 4);
    m.stop();
    run(m, 1);
    expect(m.state.mark).toBe(0);
  });

  it("takes the pose at once when reduced motion is asked for", () => {
    const m = createPresence();
    m.start({ reduced: true });
    run(m, 0.05);
    m.mute(true);
    m.step(FRAME, 0);
    expect(m.state.opacity).toBeCloseTo(MUTED_OPACITY, 10);
    expect(m.state.mark).toBe(1);
  });
});
