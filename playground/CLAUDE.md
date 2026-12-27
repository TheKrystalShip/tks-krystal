# playground

What the playground is for, and what a new component adds to it, is in the root `CLAUDE.md`. This page is how its parts find each
other. `packages/krystal/test/playground.test.jsx` checks the names they use.

## Adding examples

- **A file in `sections/`** has a default export that draws one `<Section>` whose `id` is the file's name. The page of every example
  (`#/all`) finds the file by itself. The accessibility and visual suites go through that page by `section[id]`, so
  examples outside a `<Section>` are tested by neither.
- **An export of `examples.jsx`** is on that page only when `BUILT_IN` in `docs/AllView.jsx` names it. End its name in `Examples`,
  which is how the test finds one that is missing.
- **A component's page finds its examples by key**, in `EXAMPLES` in `docs/examples.jsx`. A section file needs an entry there too.
- **A page's `group` is one of `GROUPS`** in `docs/pages.js`.

An export that no page lists is shown on the page "Other exports", so an export that is missing from `docs/pages.js` is easy to overlook.

## Examples are test data

The suites compare what is drawn between runs. They fix the clock and `Math.random` (`openPlayground` in `test/playground.js`), so
those two are safe to use. Anything else that varies must be fixed in the example: a request, a timer that changes what is
shown, or an order that is not promised.

`generated/` is written by `npm run docs:data` and is not in git. Change the JSDoc or `packages/krystal/styles/tokens.css`, never the files there.
