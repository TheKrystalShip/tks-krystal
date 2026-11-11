// theme-tokens.js — which custom properties belong to a palette. The theme contract's lists name them
// (`theme-contract.json`: the colours, radii, edges, shadows, fonts and motion; the type scale, spacing and
// layout sizes are the same in every palette and are not a palette's to give), and the families a palette also owns (`--krystal-*`, `--r-*`, `--edge*`) are
// matched by prefix. A palette sheet is where one is given a value; nowhere else may re-value it.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const contract = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "theme-contract.json"), "utf8"));

export const THEME_TOKENS = new Set(
  [
    ...["required", "optional", "structural"].flatMap((list) => contract[list] ?? []),
    ...(contract.invariant ?? []).filter((t) => /^--(?:font-|art-)/.test(t)),
  ],
);

const FAMILY = /^--(?:krystal-|r-|edge)/;

/** @param {string} name A custom property, `--canvas` and the like. */
export const isThemeToken = (name) => THEME_TOKENS.has(name) || FAMILY.test(name);

/** The source of a regex matching a theme token as a JS object key or a CSS property. */
export const themeTokenPattern = () =>
  `^(?:${[...THEME_TOKENS].map((t) => t.replace(/[-]/g, "\\-")).join("|")}|--(?:krystal-|r-|edge)[\\w-]*)$`;

/**
 * Ink over artwork. A rule may hand a token the value of an `--art-*` token (`--fg-1: var(--art-fg-1)`):
 * the art tokens are the contract's palette-invariant ink for text over a photograph, so the value is still
 * the palette's own.
 * @param {string} value
 */
export const isArtInk = (value) => /^var\(\s*--art-[\w-]+\s*\)$/.test(value.trim());
