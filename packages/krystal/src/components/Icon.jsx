import { useId } from "react";
import { icons } from "lucide-react";

// Icon — wraps lucide-react so call sites name icons in kebab-case, the way
// Lucide's own catalogue does (e.g. <Icon name="rotate-cw" />).
//
// lucide-react ships each icon as a PascalCase component plus an `icons` map.
// We convert the kebab name and look it up; unknown names render an empty,
// correctly-sized box so layout never jumps. A few glyphs Lucide does not draw are the
// package's own (`OWN`), drawn on Lucide's grid and line so they sit beside its icons.

// Lucide's thumbs-up, the hand and its cuff.
const THUMB = "M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z";
const CUFF = "M7 10v12";
// Each hand is drawn at SCALE, its line widened by as much, so it is as heavy as Lucide's.
const SCALE = 0.84;
const BACK = `translate(-0.4 -0.3) scale(${SCALE})`;
const FRONT = `translate(3.9 3.6) scale(${SCALE})`;
// The clear band cut around the hand in front, in widths of the line.
const GAP = 3.6;

/**
 * Two thumbs up, one behind the other: a stronger like than `thumbs-up`. The thumb behind is cut
 * clear of the one in front, so the pair stays two hands when an icon is drawn filled.
 */
function ThumbsUpDouble({ size, strokeWidth, className, style }) {
  const line = strokeWidth / SCALE;
  const mask = "k-thumbs-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round"
      className={"lucide lucide-thumbs-up-double" + (className ? " " + className : "")} style={style} aria-hidden="true">
      <mask id={mask} maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">
        <rect width="24" height="24" fill="white" stroke="none" />
        <path d={THUMB} transform={FRONT} fill="black" stroke="black" strokeWidth={line * GAP} />
      </mask>
      <g mask={`url(#${mask})`}>
        <path d={THUMB} transform={BACK} strokeWidth={line} />
        <path d={CUFF} transform={BACK} strokeWidth={line} />
      </g>
      <path d={THUMB} transform={FRONT} strokeWidth={line} />
      <path d={CUFF} transform={FRONT} strokeWidth={line} />
    </svg>
  );
}

const OWN = { "thumbs-up-double": ThumbsUpDouble };
const toPascal = (name) =>
  String(name || "")
    .split(/[-_]/)
    .filter(Boolean)
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .join("");

// Kebab names that resolve to a differently-named lucide-react component.
const ALIASES = {
  home: "House",
  "line-chart": "ChartLine",
  "loader-2": "LoaderCircle",
};

// Lucide names a glyph in a shape shape-first (`circle-x`, `triangle-alert`, `square-terminal`), and
// many call sites, including names that arrive as data, write it glyph-first (`x-circle`,
// `alert-triangle`, `check-circle-2`). A name that does not resolve is tried shape-first, its
// trailing variant number dropped.
const GLYPH_IN_SHAPE = /^(.+)-(circle|square|triangle)(?:-\d+)?$/;

/** @param {string} name */
function lookup(name) {
  if (OWN[name]) return OWN[name];
  const direct = icons[ALIASES[name] || toPascal(name)];
  if (direct) return direct;
  const m = GLYPH_IN_SHAPE.exec(String(name || ""));
  return m ? icons[toPascal(m[2] + "-" + m[1])] : undefined;
}

/**
 * @param {object} props
 * @param {string} props.name A Lucide icon name in kebab-case, or one of the package's own: `thumbs-up-double`.
 * @param {number} [props.size] Width and height in pixels.
 * @param {number} [props.strokeWidth] The glyph's line weight.
 * @param {string} [props.className] Class name added to the root element.
 * @param {import("react").CSSProperties} [props.style] Inline style on the glyph.
 */
export function Icon({ name, size = 18, strokeWidth = 1.7, className, style }) {
  const Cmp = lookup(name);
  const base = { display: "inline-flex", ...(style || {}) };
  if (!Cmp) {
    if (import.meta.env.DEV && name) console.warn(`[Icon] unknown lucide icon: "${name}"`);
    return <span className={className} style={{ ...base, width: size, height: size }} aria-hidden="true" />;
  }
  return <Cmp size={size} strokeWidth={strokeWidth} className={className} style={base} aria-hidden="true" />;
}

export default Icon;
