# packages/krystal/src

## What is public

- **Every file in `lib/` is public**, whether or not `index.js` names it: `./lib/*` is an export of the package, and
  the build makes each file an entry. Removing or renaming one is a major version.
- A hook or component that `index.js` does not export is private, `useOverlay`, `useSheetPull` and `useNear` among them.
- **The `//` comment above a component is published.** `scripts/docs-props.mjs` takes the block of three or more lines
  that names the export most often and shows it on the component's documentation page. Write it for the person
  who uses the component. The `@property` descriptions fill the props table on the same page.

## Panels and dialogs

Use what exists instead of placing or closing a panel by hand:

- `useModalBehaviour` (through `Modal`, `Dialog` and `Drawer`) makes a modal.
- `useOverlay` makes a panel that a press outside or Escape closes: `Popover`, `Menu` and `Combobox`.
- `useDockDrag` moves a panel that grows upward under a finger, and `useSheetPull` pulls a sheet away.
- `useScrollTrack` is the sideways row of `Rail` and `Shelf`.

What they expect of each other is not visible in any one of them:

- **One Escape closes one layer.** Popovers and menus listen on `document`. Modals and spatial focus listen on `window`,
  which hears the key later, and skip a key that is already `defaultPrevented`. A new panel that closes on Escape
  must listen no later than `document`, skip a handled key and call `preventDefault()`. Otherwise the same press
  also closes the dialog around it. `Tooltip` leaves the key unhandled on purpose, because nobody opened the tip.
- **A panel portaled to `body` carries `data-inert-exempt`.** The topmost modal makes every other child of `body` inert,
  and works that out again each time a modal opens or closes. A panel without the attribute can turn inert while it is
  on screen: it is still drawn, but it takes no press and no focus.
- **A control that only closes carries `data-modal-dismiss`**, so a dialog does not put focus on it as it opens. Focus
  there would show the control's tooltip over a dialog nobody has touched. `data-autofocus` names where focus goes.
- **An overlay needs `role="dialog"`, `role="menu"` or `aria-modal="true"`.** `lib/spatialFocus.js` finds overlays by these
  alone. Without one, a television's arrows walk through the page behind it.

## Phones and televisions

- **A phone is 768px wide or narrower.** Use `usePhone`. `Dock` and `useEdgeSwipe` hold the same number themselves, and so
  do the media queries in `../styles/`. Script and stylesheet that disagree draw half of each layout.
- **A row that scrolls sideways carries `data-hswipe`.** `useEdgeSwipe` otherwise takes a swipe that starts near the
  screen's edge and opens the sidebar.
- **On a television the arrows belong to spatial focus.** A component that moves between its own parts with the
  arrows asks `onTelevision()` and leaves them alone, as `Tabs` and `RadioGroup` do. Otherwise focus cannot leave it, and
  moving through it changes the choice.

## Failures that show nothing

- **An icon name that Lucide does not have draws an empty box.** The console warning is there only when the package runs
  from source, as in the playground. The build removes it, so a site never sees it.
- **How long a toast stays is written twice.** `components/Toasts.jsx` holds the timer. `TIMEOUT` in `lib/toasts.js` decides only
  whether a toast stays until it is dismissed, so changing a number there changes nothing on screen.
- **Two durations are repeated in a stylesheet.** `FADE_MS` of `lib/splash.js` is also in `../styles/splash.css`, and
  `POWER_ON_MS` of `components/Live.jsx` is also in `../styles/live.css`. Change both.
- **A component that clones its child reads the child's ref with `elementRef` and joins it with `mergeRefs`**
  (`lib/refs.js`). React 19 keeps the ref in another place than React 18. The package allows both, but this repository
  installs 18, so no test here shows a break on 19.

## Modules that load without a page

Node loads `lib/theme.js`, through `../vite.js`, and sites import `lib/` modules in tests that have no document. Reading
`window`, `document` or `localStorage` while a module loads needs a `typeof window` guard. A `try` is not enough for
`localStorage`: Node has one of its own and prints a warning when it is read. `lib/router.js` keeps to this by reading
the address in `createRouter`, not as it loads.
