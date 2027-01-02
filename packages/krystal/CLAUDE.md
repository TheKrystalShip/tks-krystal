# packages/krystal

The core package. `src/` and `styles/` have rules of their own, in `src/CLAUDE.md` and `styles/CLAUDE.md`.
This page covers what runs in Node (`vite.js`, `tools/`, `bin/`, `lint/`, `sw/`) and the theme contract.

## What ships as it is written

Only `src/` is built. `styles/`, `sw/`, `tools/`, `lint/`, `bin/` and `vite.js` are published as they stand, and a
site's own Node runs them. Keep them plain JavaScript with full file extensions in their imports, because
nothing compiles them.

- **`vite.js` and `bin/krystal-icons.mjs` read `dist/lib/theme.js`, not the source.** Without a build they fail to
  load. After an edit to `src/lib/theme.js` they go on using the old list of palettes until core is built again,
  and nothing says so. The tests import `tools/` directly, so they do not show it.
- **`sw/notifications.js` and `sw/worker.js` are classic scripts.** `tools/worker.js` (`workerSource`) joins them as
  text into one `sw.js`: the configuration, the notifications script, the worker, then the site's `extend`. An
  `import` or `export` in either breaks every site's worker when the browser parses it, not when the site builds.

## Lint configs and the theme contract

Core ships `lint/eslint.js` and `lint/stylelint.js` (exported as `./eslint` and `./stylelint`, with
`eslint` and `stylelint` as optional peers), `theme-contract.json` and the `krystal-check-theme` bin
(`bin/`), which shares its palette reading and contrast measurement with `scripts/check-contrast.mjs`
through `tools/theme-css.js`. The contract's lists partition the base tokens of `tokens.css`: a token
added there is placed in one of them, and `check:contract` fails until it is. The lint configs are not
applied to this repository's own sources, where the raw elements are wrapped.

`tools/theme-css.js` reads a stylesheet with regular expressions. It knows a palette only by the selector
`[data-theme="<id>"]`, with double quotes and at most `:root` or `html` before it. A block in `tokens.css` written any
other way still works in the browser, but the contract and contrast checks and `siteIdentity` never see it.

## Adding a token

1. Give it a value in the base scopes of `styles/tokens.css`.
2. Put it in one list of `theme-contract.json`. A `required` token also needs a value in every palette.
3. Give it a group in `GROUPS` of `scripts/docs-tokens.mjs`. No `check:*` script looks at this. Without it `npm run play`,
   `build:docs`, `test:a11y` and `test:visual` stop with an error, because each generates the token page first.

A token named `--on-<x>` is an ink, and `check:contrast` measures it on the fill `--<x>`. The one exception is
`--on-accent`, whose fill is `--krystal-teal`.

## Adding a palette

1. Write its `[data-theme="<id>"]` block in `styles/tokens.css`, with every `required` token.
2. Add its entry to `THEME_OPTS` in `src/lib/theme.js`. `cvd` or `tribute` puts it in that section of the picker, and
   `shape` says in words what structure a tribute changes.
3. If it is light, add it to the `color-scheme: light` list at the end of `tokens.css`.

The checks cover the third step and the block's tokens. They do not compare the blocks with `THEME_OPTS`:

- A dark block with no entry is never offered to anybody.
- An entry with no block passes every check here and paints the base dark palette. The first error is in a site's
  build, where `siteIdentity` finds no colours for it.

How the colours themselves are chosen, and which palettes may not be retouched, is in `../kgsm-workspace/kgsm-web/src/styles/CLAUDE.md`
(from the repository's root), in its sections on the two kinds of palette, the colour-vision pack and the tribute pack. A
change to a `cvd-*` palette is measured by the script that page names, which no check here runs.

## Tests

`test/setup.js` at the root of the repository stands in for what jsdom lacks. Two of its answers decide what a test can
show: every media query is false, so a component draws its desktop form unless the test replaces `matchMedia`, and
every attached element counts as visible. Stylesheets are not loaded (`css: false` in `vitest.config.js`), so nothing about
layout or the cascade is tested by `npm test`. `src/lib/theme.js` keeps its list for the life of the module, so a test of
it calls `vi.resetModules()` and imports it again.
