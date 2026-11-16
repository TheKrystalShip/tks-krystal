// check-theme-authority.mjs — the person's palette is the authority. Nothing in either package picks a
// palette for a surface or re-values what a palette defines:
//
//   1. no source sets `data-theme`, or takes a prop that picks a palette (`theme`, `palette`);
//   2. no rule outside `styles/tokens.css` gives a value to a custom property the theme contract lists
//      (nor to the `--krystal-*`, `--r-*` and `--edge*` families), unless it is a `[data-theme="<id>"]`
//      block, which is a palette.
//
// A rule may hand a token an `--art-*` value (`--fg-1: var(--art-fg-1)`): the art tokens are the palette's own
// ink for text over a photograph, which is how the hero's art zone and an on-art verdict read.
//
// The one exception is the preview module, ThemePicker.jsx: ThemePicker's `k-theme-mini` and ThemeChips each
// show a palette, so each carries the `data-theme` of the palette it shows. `lib/theme.js` is the owner of `<html data-theme>`.
//
//   npm run check:theme-authority
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { isArtInk, isThemeToken } from "../packages/krystal/lint/theme-tokens.js";

const PREVIEW = "packages/krystal/src/components/ThemePicker.jsx";
const OWNER = "packages/krystal/src/lib/theme.js";
const PALETTE_SHEET = "packages/krystal/styles/tokens.css";
const PALETTE_BLOCK = /^(?::root|html)?\[data-theme=(?:"[^"]+"|'[^']+')\](?:\[data-[\w-]+\])*$/;

const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
  d.name === "node_modules" || d.name === "dist" ? [] : d.isDirectory() ? walk(join(dir, d.name)) : [join(dir, d.name)]);

const strip = (css) => css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));

/** Problems in one source file; `name` is its path from the repository root. */
export function sourceProblems(name, text) {
  if (name === OWNER || name === PREVIEW) return [];
  const out = [];
  text.split("\n").forEach((line, i) => {
    if (/data-theme|\.dataset\.theme/.test(line.replaceAll("data-theme={undefined}", ""))) out.push(`${name}:${i + 1}: sets or reads a palette on an element; the page's <html data-theme> is the only palette`);
    if (/@property\s+\{[^}]*\}\s+\[?(?:theme|palette)\]?\b/.test(line)) out.push(`${name}:${i + 1}: a prop that picks a palette`);
  });
  return out;
}

/** Problems in one stylesheet. */
export function styleProblems(name, css) {
  if (name === PALETTE_SHEET) return [];
  const out = [];
  const text = strip(css);
  for (const rule of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = rule[1].split(",").map((s) => s.trim());
    if (selectors.every((s) => PALETTE_BLOCK.test(s))) continue;
    const line = text.slice(0, rule.index + rule[0].indexOf("{")).split("\n").length;
    for (const [, prop, value] of rule[2].matchAll(/(?:^|[;\s])(--[\w-]+)\s*:\s*([^;]*)/g)) {
      if (isThemeToken(prop) && !isArtInk(value)) out.push(`${name}:${line}: \`${rule[1].trim()}\` re-values ${prop}, which belongs to the palette`);
    }
  }
  return out;
}

export function check(root) {
  const problems = [];
  for (const file of walk(join(root, "packages"))) {
    const name = relative(root, file);
    if (/\/src\/.*\.(js|jsx)$/.test(name)) problems.push(...sourceProblems(name, readFileSync(file, "utf8")));
    else if (/\/styles\/.*\.css$/.test(name)) problems.push(...styleProblems(name, readFileSync(file, "utf8")));
  }
  return problems;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const problems = check(new URL("..", import.meta.url).pathname);
  if (problems.length) {
    for (const p of problems) console.error(p);
    process.exit(1);
  }
  console.log("the person's palette is the only one: no surface picks or re-values it");
}
