# playground

What the playground is for, and what a new component adds to it, is in the root `CLAUDE.md`. This page is how its parts find each
other. Most mistakes here show no error.

## Adding examples

- **A file in `sections/`** has a default export that draws one `<Section>` whose `id` is the file's name. The page of every example
  (`#/all`) finds the file by itself. The accessibility and visual suites go through that page by `section[id]`, so
  examples outside a `<Section>` are tested by neither.
- **An export of `examples.jsx`** is on that page only when `BUILT_IN` in `docs/AllView.jsx` names it. Without that it appears on
  its component's page and no suite ever sees it.
- **A component's page finds its examples by key**, in `EXAMPLES` in `docs/examples.jsx`. A key in `docs/pages.js` that is not there breaks that
  page when it is opened, and neither the build nor a suite opens it.
- **A page's `group` is one of `GROUPS`** in `docs/pages.js`. A page in any other group is missing from the navigation.

An export that no page lists is shown on the page "Other exports", so an export that is missing from `docs/pages.js` is easy to overlook.

## Examples are test data

The suites compare what is drawn between runs. They fix the clock and `Math.random` (`openPlayground` in `test/playground.js`), so
those two are safe to use. Anything else that varies must be fixed in the example: a request, a timer that changes what is
shown, or an order that is not promised.

`generated/` is written by `npm run docs:data` and is not in git. Change the JSDoc or `packages/krystal/styles/tokens.css`, never the files there.
