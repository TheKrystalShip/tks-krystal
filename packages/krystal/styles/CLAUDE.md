# packages/krystal/styles

The rules for colours, inks, radius, edges, scrims and `box-sizing` are in `../kgsm-workspace/kgsm-web/src/styles/CLAUDE.md` (from the
repository's root). The cascade layers are in the root `CLAUDE.md`. Adding a token or a palette is in `../CLAUDE.md`.

## A new sheet

Add it to `../styles.css`, in its place in the order. No check compares that list with this folder. A sheet left out leaves
its component unstyled in the playground and in every site. Order decides between two rules of equal weight, so a sheet
that adjusts another comes after it; its header says so ("Sits after dock.css"). `splash.css` is the one sheet that is
left out on purpose, because a page links it by itself.

## What stands over what

There is no token for stacking. The order is an agreement between the sheets, from the bottom up:

1. the page's own bars and the assistant's launcher (`dock.css`);
2. the drawer and its scrim, and the phone's tab bar;
3. the assistant's dock;
4. the open tab dock and its scrim;
5. dialogs;
6. popovers, menus, a combobox's list and the selection toolbar;
7. tooltips;
8. toasts.

The chat package's own menus and its picture viewer stand over all of these. Before choosing a `z-index`, read the
values of the neighbours in this list. Two results are easy to miss:

- **A `Drawer` is under the assistant's dock.** What a docked chat opens over the page is a `Dialog`.
- The launcher is under the drawer on purpose. Above it, it covered the drawer's buttons.

## Focus rings

`tokens.css` gives every element a ring on `:focus-visible`, as a `box-shadow` in `krystal.base`. A component sheet is in a later layer
and wins whatever its specificity. This has two effects:

- A component that sets its own `box-shadow` has no focus ring until it draws one: `box-shadow: var(--ring-focus)`.
- A bare input inside a frame that shows the focus must turn its own ring off, or two are drawn.

## Properties set from script

Read a custom property that a component sets through `style` with a fallback, `var(--k-review-clamp, none)`, or register it with
`@property`, as `tabdock.css` does for `--dock-p`. `check:tokens` here also looks in the components and accepts it with neither.
The Control Panel's check of the same kind reads stylesheets alone, and fails on the package's sheet.

A rule may give a palette's token the value of an `--art-*` token, such as `--fg-1: var(--art-fg-1)`. This is how text
over a picture stays light in every palette, and it is the one re-valuing that `check:theme-authority` allows.

## Motion

- **Durations can be zero.** Some tributes set every `--d-*` to `0ms`, and then `transitionend` never fires. Script that must
  act after a transition uses a timer.
- **No endless animation on a touch screen.** The assistant's mark and the carousel's pager hold still there. Each kept a
  phone's renderer or compositor busy for as long as it was on screen. Gate it with `@media (hover: hover)` rather than
  rewriting it: timer-driven steps and a transform over a large surface stay costly. Measure on a phone from
  `/proc/<pid>/stat` ticks of the renderer and the app, switching the animation with an injected `animation: none
  !important` (a re-render undoes a pause through `getAnimations()`).
- **On a television, focus is lit at once, by the glow alone.** No blurred shadow, no eased shadow and no opacity transition on
  a row's cards. Each was painted again on every frame, and the page stalled (`tv.css`).

## Marks on the page that a sheet reads

- `body.k-chat-typing` is set by the chat package while somebody writes in a chat that is the page. `tabbar.css` and
  `tabdock.css` then give the tab bar's room to the keyboard. It is the one class of the chat's that core reads.
- `body.k-has-drawer` is set by `Drawer`, and moves the toasts to the top.
- `:root[data-tv]` is set by the site, and turns on `tv.css`.
- The main column is the container `appmain`. A rule for a page inside the frame asks about that width and not the window's,
  because a pinned dock narrows the column and leaves the window as it is.
