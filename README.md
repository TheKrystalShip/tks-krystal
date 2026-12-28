# tks-krystal

The Krystal design system, as two npm packages in one workspace:

- `@thekrystalship/krystal` — React components, hooks, stores, stylesheets, fonts and themes.
- `@thekrystalship/krystal-chat` — the assistant chat, the assistant's settings pages and
  `createAssistantClient`, built on `@thekrystalship/krystal`.

Every TheKrystalShip web surface is built from them; `../kgsm-docs/systems/design-system/README.md` lists the
consumers. The two packages share one version, one
`CHANGELOG.md` and one `v<version>` tag.

## Using it

The package is published to GitHub Packages. A consuming repo maps the scope in its own `.npmrc`:

```
@thekrystalship:registry=https://npm.pkg.github.com
```

```js
import "@thekrystalship/krystal/styles.css";
import { Button } from "@thekrystalship/krystal";
```

`npm run play` serves the documentation: a page per component with its live examples, props, keys and
screen-reader behaviour, the token reference, and the guides. The guides are `docs/getting-started.md`
(install, imports, the cascade layers, the lint configs, adding a palette) and
`docs/migrating-to-tks-krystal.md`.

## What is in it

`@thekrystalship/krystal`:

| Kind | Exports |
|---|---|
| The frame | `AppShell`, `Sidebar`, `SidebarGroup`, `NavItem` (`badge`, `tone`, and `compact` with an `aside` node for the sub-rows under a group: the icon on a tile, a smaller label, the tile alone on the rail), `SidebarAccount` (the person's avatar and name, opening the account menu every site shares: Profile, Settings, Account (the sign-in provider's site, in a new tab), the site's own `items`, a rule and Sign out), `PersonArea` (Profile or Settings drawn from the site's `person` table: header, tabs, the active tab's page), `definePerson`, `checkPerson`, `personPlaces`, `placesLit` and `activeTab` (the table, its rules, and the router places it adds), `MobileNavToggle`, `TabDock` (the phone's bar of five tabs that grows into a sheet of every page, the four free slots the person's to choose), `DockHandle` (the angled tab on the top edge of a dock that grows upward, TabDock's and the chat's changes dock's), `useDockDrag` (the drag that moves it, and the remote dock's), `useStoredFlag`, `useEdgeSwipe` |
| The dock | `Dock`, `DockFab`, `useDock` |
| Banners | `Hero` (`cinematic`, or `variant="card"`: the bordered veil card), and the parts its content is drawn from: `HeroStatus`, `HeroBody`, `HeroHeading`, `HeroName`, `HeroTags`, `HeroTag` (`glass`, `verbatim`, `icon`), `HeroBar`, `HeroGroup`, `HeroDivider`, `HeroNote` (a line on the art), `HeroButton` |
| The footer | `Footer` (brand block, link groups, bar), `GithubMark` |
| Cards and lists | `BriefCard` (with `BriefList`, `BriefItem` (a row: `tone`, `icon`, `title`, `escalated` for a row that needs a person, `controls` at its end, `detail`, `action`, a button with `onClick` or a link with `href`), `BriefEmpty` and `FactList` for its body), `ShowcaseCard` (key art, three facts, a status and an action, with optional round `tools` on the art, a `ribbon` hanging from its top edge for keeping the thing, an `eyebrow` above the name saying what kind of thing it is, and along its foot a `progress` bar or one short bar per part in `segments`), `PosterCard` (a title with no frame: the poster with a `badge`, a `corner` chip, a `ribbon`, `tools` and a `progress` bar or `segments`, and under it the name that opens it, a line of `facts` and a `status`; `action` is a play button over the poster on a desktop pointer's hover and on focus), `CollectionTile` (a set of titles as a link: `fan` draws three posters fanned beside its mark and name, `strip` its posters in order, numbered, and with `total` and `watched` follows somebody through it; it fills its slot at a fixed shape and takes a TvCard's focus on a television), `Review` (one person's rating out of `max` with their words: an avatar and name, a line of `when`, an edited mark and `context`, the rating, a body `clamp`ed with `moreLabel`, `concealed` words behind a Disclosure, the author's `actions`, a `subject` above it for a list read away from what is reviewed, `mine` for the reader's own, and `onOpen` making the whole review one button, as a card in a row or on a television), `RatingSummary` (the mean of many ratings out of `max`, `countLabel` for how many, `emptyLabel` with none, `inline` as one row, and the site's `action`), `Rail`, `Shelf` (a titled section on the page whose items stand in one row that scrolls sideways: a heading, a `sub` line, borderless arrows on a desktop pointer and an `action` opposite such as View all, a `controls` row, `perView` items in view, an `empty` node), `Pagination`, `Breadcrumbs` (a one-line trail of real links that ellipsizes at phone width; the site computes the `items`, `onNavigate` lets a single-page site take a plain click), `SubTabs`, `ReadyList` (the seats of a room and how each stands: `ready`, `waiting` with what its person is `doing`, `absent` or `open`; `host`, `you`, `marks`, `action` and `onOpen` on a seat), `QrCode` (a text of up to 213 bytes as a QR code, dark on light in every palette, named by `label`, no wider than `max`), `TurnOrder` (who acts in what order, entries and group members by `id`, `current`, `onOpen(id, groupId)`, a `sub` that opens apart through `onOpenSub`, a `panel` under a row, a null `figure` for who has not rolled, and a `strip` for a phone's head), `Bands` (things in a few named distances from a `subject`, each item with a `stated` figure, `dim`, `chips` and `onOpen(itemId, bandId)`), `TreeList` (records that grow from one another, a line on one spine and a branch indented under its parent; `nodes` of `id`, `row` and `children`), `Steps` (where somebody is in a sequence they can move around in: a numbered `rail` with each step's label and detail, or `dots`), `SearchField` (a large pill: icon, input and a submit button in one frame, a `form` that calls `onSubmit(value)`), `FilterDrawer` (the filters of whatever a page shows, from its `sections`, in a SearchField's `filters` slot), `Toolbar` (+ `ToolbarSearch`, `ToolbarFilters`, `ToolbarSort`, `ToolbarButton`, `ToolbarCount`, `ToolbarSpacer`, `useFilters`) |
| Slides | `useCarousel` (one of several slides at a time, turning by itself on an interval: held still under a mouse, under keyboard focus, on a hidden page and while `paused`, never turning by itself under reduced motion, its time started over by a key or a press in it, and turned by a swipe), `CarouselPager` (a mark a slide, the shown one filling over the slide's time; `indicator` for a television, where the marks are not focused), `Story` (slides shown one at a time over the whole box, a segment per slide filling over its `seconds`: the whole box on a phone, a 9:16 frame over the blurred `backdrop` on a desktop or a television; taps, a held press, the arrow keys, Space and Escape, `index` and `onIndex` or `initialIndex`, `paused`, `autoAdvance`, `onEnd` and `onClose`) |
| Labels | `Pill` (a count, a state or a kind as a small non-interactive label), `Kbd` (a key, or a chord with `keys`, in mono) |
| Layout | `Stack` (a column), `Cluster` (a wrapping row), `Grid` (columns of a `min` width, or `cols`), `Container` (the centred page column, `size` sm to xl or full); each takes `gap` as a spacing step or `xs` to `xl`, and `as` |
| Lists | `List`, `ListRow` (a framed list of rows with a lead, pills, an aside and actions), `SortableList` (a controlled list put in order by a handle, a drag or Move mode) |
| Data | `Table` (a real table with sortable headers, rows that open, row actions and a card per row at phone width), `sortRows`, `StatTile` and `StatTiles` (one measured figure, and the grid of them), `Card` (a framed surface with a head, a foot and an optional open target), `DataState` (draws loading, failed, empty or loaded from what the site says), `Live` (a region powered down while what it shows cannot be reached) |
| Sign-in screens | `CardScreen` (the centred card on the page background), `CopyField` (a read-only value with a copy button) |
| Sign-in | `ProviderMark`, `providerLabel`, `ProviderButton` (a provider's mark and name, and a button carrying them) |
| Forms | `useForm` (values, per-field rules and async `validate`, dirty and submitting state, server field errors from a returned or thrown `{ errors, message }`), `Form`, `FormScope`, `FormField`, `FormError`, `FormSubmit` |
| Choices | `Tabs`, `TabList`, `Tab`, `TabPanel` (in-page panels behind a row of tabs), `RadioGroup` (a small single choice, inline or stacked, or a palette of swatches), `ColorInput` (the native colour picker as a round swatch), `Slider` (one number along a line), `Disclosure` and `Accordion` (a summary that opens its content, and a group of them) |
| Controls | `Button` (`variant="bare"` draws no fill, border, padding or height, only a button's behaviour and focus ring, for a control the site's own class shapes), `IconButton`, `Spinner`, `Toggle`, `Verdict` (frameless Dislike and Like, and Love after them with `love`: `value` -1, 1, 2, 0 or unknown, `onChange(next)`, pressing the lit option gives 0), `Input`, `PasswordInput`, `Textarea`, `Checkbox`, `Field`, `Select`, `Combobox`, `OptionList`, `DateTimePicker` and `DatePicker` (a field that opens a picker: a Popover on a desktop, a bottom Drawer on a phone), `Calendar` (a month to pick a day from), `TimeGrid` (times of day as buttons, from the next step after now), `TimeInput` (a 24-hour time typed as two spin buttons), `Meter`, `Pips` (a small count lit out of a few, spoken as one image: "label: n of max"; `tone`, `size`, `spent`), `Stepper` (a whole number changed by amounts, controlled through `onChange(next)` and bounded by `min` and `max`; `quick` amounts, `typed` as a numeric field, `size="sm"` for a count in a form), `SegmentBar` (one segment per thing in a tone, for a count of a few things rather than a share of a whole), `TaskList` (items each standing as pending, active, done or skipped, told apart by mark and by words, with the standing spoken to a screen reader), `StatusDot` (a lit dot in a tone, always named by `label`; `pulse` for live, `caption` for the age or state beside it) |
| Page furniture | `PageHeader`, `Notice` (`title` a strong first line in the tone's colour over the message in the body's; `block` stacks its children in a full-width text column), `EmptyState`, `ErrorBoundary` |
| Settings furniture | `SettingsSection`, `SettingsRow` (`value` and `mono` draw a read-only figure in the control's place, `mark` a picture in the icon's, and `rows` stand under a row that opens), `ThemePicker`, `ThemeChips` (one palette as four chips painted by its own tokens, `of` naming it, for a list row that names a theme) |
| Overlays | `Dialog`, `ConfirmDialog`, `FormDialog` (a dialog that is a `useForm` handle's form), `Drawer` (a modal sheet from the `bottom`, `right` or `left` edge, with Dialog's props, a drag handle, touch pull-to-dismiss, and `back`, `action`, `contained`, `role` and `theme` for a menu over a frame; `useDrawerOpen()` says whether one is open), `Modal`, `Popover`, `Tooltip`, `SelectionToolbar` (commands over the text a person has selected inside an element), `Menu` (+ `MenuItem`, `MenuCheckboxItem`, `MenuRadioGroup`, `MenuRadioItem`, `MenuGroup`, `MenuSeparator`), `ReversablePortal`, `usePortalPopover`, `useModalBehaviour` |
| Page patterns | `ListPage` (heading, toolbar, rows, table or grid, pager and the loading, failed and empty states, from the site's data and flags), `DetailPage` (crumbs, a head or a Hero, tabs, an aside column and the whole-page loading, failed and not-found states), `SettingsPage` (sections of rows, a side nav that becomes a select at phone width, and a save bar that follows a form's dirty state), `SignInScreen` (the sign-in card: providers, a username and password form on the form layer, a refusal and a foot) |
| Loading | `Skeleton` (one shimmering placeholder block, laid out by the site in the footprint its content will take; still under reduced motion) |
| Feeds | `useFollowTail` (keeps a scrolling feed pinned to its bottom while the reader is there, counts what arrives while they are parked) |
| Telling a person | `Toasts` and `toast` (the outcome of what a person just did: a live stack, no history), `NotificationTray`, `NotificationList`, `NotificationSettings`, `createNotificationsClient`, `createNotificationInbox` (what a person is told, kept by the product's server) |
| The splash | `holdSplash` (keeps the splash up until the function it hands back is called), `settleSplash` (lets it go a frame after a commit nothing holds it through), `SPLASH_CAP_MS` |
| Marks | `Icon` (Lucide, by kebab-case name, plus the package's own `thumbs-up-double`), `Avatar` (an image or initials, with a status dot), `AccountAvatar`, `AssistantFabIcon` |
| State and helpers | `createStore`/`useStore`, `createRouter` and `createPathParser` (the History-API router a path-addressed site shares), `themeStore` (`set` chooses a palette; `preview(id)` paints one on the page without choosing it and `preview(null)` paints the chosen one back) + `THEME_OPTS` + `registerThemes` + `themeConfig`, `buzz` + `HAPTIC` + `hapticsStore` + `useHaptics` (the phone's vibration and the one preference that turns it off), `copyText`, `pushBrowser`, `fmtRelative`, and `lib/datetime` (the local date, time and moment keys the date controls read and write, and `nextStep`) |

`@thekrystalship/krystal-chat`:

| Kind | Exports |
|---|---|
| The assistant chat | `Chat`, `createAssistantClient`, `useAssistantSurface`, `AssistantSurface`, `AssistantPageSlot`, `askAssistant` and `openConversation` (the dock, the launcher and the one chat moved between dock and page, and the hand-off from any page), `usePersonEvents`, `ChatCard` (the card a product draws for a call's result, in the call's row, or under an answer; `href` makes it a link and `art` gives it a thumbnail) with `ChatCardRows`, `ChatCardRow` and `ConfidenceBadge`, the parts it is drawn from (`ChatThread`, `ChatMessage`, `ChatEvidence` (the column of cards under an answer), `ChatActivity`, `ChatAsk` (an action a running call asks the person to allow: Allow once, Always allow or Reject with feedback; the profile's `ask` may give its `title`, `sub`, `body` and `icon`), `AssistantPermissions` (what the person always allows and what the assistant asks about, the chat's Permissions page), `AssistantProfile` (what the person set about themselves, the chat's About you page), `AssistantMonitors` (every monitor of the person's, the chat's Monitors page), `AssistantMemory` (what the assistant remembers of the person, the chat's Memory page), `AssistantPast` (the switch of the search of past conversations, on that page), `ChatPastCards` (the conversations an answer drew on, under it), `ChatMonitorCard`, `ChatQuietNote`, `ChatSilentNote` and `ChatWakeSource` (a monitor's card, what happened without waking the model, unattended runs with nothing to tell, and the message of a wake), `ChatChange` (a change or an edit whose call has no row in its answer, as a row of its own; one whose call has a row is drawn on it by `ChatActivity`, with its counts, how it ended and its diff), `ChatChangesDock` (the drawer, the one thing over the composer: the conversation's held messages, the todo list, the changes and pictures still undecided, with Keep all and Undo all or Discard all, and the conversation's own rules), `ConversationStatus` (what a conversation is doing, as a list says it), `ChatPictureCard`, `ChatPictureTile`, `ChatImageForm`, `ChatChangeDiff`, `ChatBranchMarker` (where a branch and its original part), `ChatEvent`, `ChatEventRow`, `ChatDaySeparator`, `MarkdownTextarea`, `ChatVoiceBar`, …), the voice session (`useVoiceSession`, `useHandsFree`, `useWhoTalks`, `createUtteranceListener`, `openMicrophone`, …) and the conversation functions (`applyMessage`, `scaffoldHistory`, `mergeServerConversations`, …) |
| The assistant's pages | `AssistantPage` (the reading-measure column a page about the assistant stands in), `AssistantChatsPage` |

Core stylesheets: `styles/tokens.css` (every colour, type, spacing, radius and motion token, every
theme, and the Inter / JetBrains Mono faces), `styles/motion.css` (shared keyframes),
`styles/scrollbar.css` (the scrollbar every scrollable surface draws), `styles/controls.css` (the
basic controls, below), `styles/page.css` (the page furniture), `styles/dialog.css`, and one sheet
per component family. `assets/tks-mark.png` is the brand mark. The chat package's sheets are `styles/chat*.css`
and `styles/assistant-pages.css`.

## The controls

Every push button, field, switch and spinner on a site is one of these, so a control looks and
behaves the same wherever it is drawn. Buttons, fields and selects share one height ladder, so a field
and the button beside it sit on one line:

| Size | xs | sm | md | lg | xl |
|---|---|---|---|---|---|
| `Button`, `IconButton` | 26 | 30 | 34 | 38 | 46 |
| `Input`, `Select`, `TimeInput`, `DateTimePicker`, `DatePicker` | | 30 | 34 | 38 | |

`md` is the default, and a phone raises it to a 40px touch target.

```jsx
<Button variant="primary" icon="save" busy={saving} onClick={save}>{saving ? "Saving…" : "Save"}</Button>
<Button variant="outline" onClick={close}>Cancel</Button>
<Button href="/account" iconRight="external-link">Manage account</Button>
<IconButton icon="trash-2" label="Delete" tone="danger" armed={armed} onClick={trigger} />

<Field label="Port" aside="optional" hint="Players connect on this.">
  <Input type="number" mono wide suffix="udp" value={port} onChange={(e) => setPort(e.target.value)} />
</Field>
<Checkbox checked={agree} onChange={setAgree}>I understand</Checkbox>
<Toggle on={enabled} onChange={setEnabled} label="Enabled" />
<Spinner label="Loading" />
```

`Button` variants say how loud an action is: `primary`, `secondary` (the default), `outline`, `ghost`,
`accent`, `danger`, `warning` and `link`. `tone` (`danger`, `warning`, `success`) colours a neutral
button's hover by the consequence of pressing it; `busy` swaps its icon for a spinner and holds it;
`pressed` makes it a two-state button; `armed` marks a confirm-first button waiting for its second
press; `href` renders a link that looks like one. `IconButton` is the square form, and its `label` is
its accessible name and tooltip. `Input` takes `prefix` and `suffix` words inside its frame.

### Choosing from a list, and how full something is

```jsx
<OptionList label="Quality" value={quality} onChange={setQuality}
  options={[
    { value: "1080p", label: "1080p", aside: "1.04 GB" },
    { value: "720p", label: "720p", aside: "512 MB" },
    { value: "480p", label: "480p", aside: "236 MB" },
  ]} />

<OptionList multiple label="Subtitles" value={subs} onChange={setSubs}
  options={languages.map((l) => ({ value: l.code, label: l.name, detail: l.kind, aside: l.size }))}
  collapsedAfter={2} moreLabel={(n) => n + " more languages"} />

<OptionList variant="segmented" label="Quality" value={quality} onChange={setQuality} options={…} />

<Meter label="Storage" segments={[
  { value: used, tone: "neutral", label: "Used" },
  { value: incoming, tone: "accent", label: "This download" },
]} max={capacity} start="This device" end="23.4 GB free" />
<Meter label="Downloaded" value={34} />

<Field label="Password" hint="Eight characters or more.">
  <PasswordInput ref={passwordRef} value={pw} onChange={(e) => setPw(e.target.value)} />
  <Meter label="Password strength" max={4} valueText={words[score]}
    segments={[0, 1, 2, 3].map((i) => ({ value: 1, tone: i < score ? "accent" : "neutral" }))} />
</Field>

<ProviderButton provider="discord" brand wide>Continue with Discord</ProviderButton>
<ProviderButton provider="github">{providerLabel("github")}</ProviderButton>
<ProviderButton provider="google" busy>Signing in</ProviderButton>
```

`OptionList` is a group of full-width rows, each a real radio or checkbox inside its label, so the
whole row is the target and a radio group moves with the arrow keys. Without `multiple` it is a
single choice (`value` is the chosen value, the chosen row tinted with the accent); with it,
checkboxes (`value` and what `onChange` receives are the array of chosen values, in `options`
order). An option is `{ value, label, detail, aside, disabled }`: `detail` follows the label in a
quieter tone, `aside` ends the row in monospace. `size` is `md` (52px rows) or `sm` (44px, raised to
48px on a phone). `collapsedAfter` shows that many rows and ends the group with a row revealing the
rest, worded by `moreLabel(hiddenCount)`; a chosen option past the cut stays shown. `variant="segmented"`
lays a short single choice side by side, each label over its `aside`.

`Meter` is a 6px bar. `value` (of `max`, 100 by default) is one accent fill and a progressbar;
`segments` (`{ value, tone, label }`, `tone` one of neutral, accent, success, warn, danger) are parts
laid end to end, a meter whose spoken value names each part unless `valueText` gives one, and a part
above zero is never drawn narrower than a sliver. `start` and `end` are a monospace caption under it.

```jsx
<TaskList aria-label="Plan" items={[
  { label: "Read the console", status: "done" },
  { label: "Check the config", status: "active" },
  { label: "Restart it", status: "pending" },
  { label: "Clear the cache", status: "skipped" },
]} />
<SegmentBar label="Plan" valueText="1 of 4 done"
  segments={[{ tone: "success" }, { tone: "accent" }, {}, { tone: "neutral" }]} />
```

`TaskList` draws one row per item, the mark and the words together: pending is an empty ring, active a
spinner on a tinted row with its words semibold, done a check with the words one step down, skipped a dash
with the words struck. Each row speaks its standing ahead of its words (`labels` re-words it); `size="sm"`
is the compact row. `SegmentBar` is a 4px bar with a segment per entry, `tone` one of success, accent,
neutral or empty; it is a progressbar whose value is the count of success segments.

`Tabs` switches panels that share one place in a page: `Tab`s in a `TabList`, a `TabPanel` per `value`,
the chosen value held by `Tabs` (`value` and `onChange`, or `defaultValue`). It follows the WAI-ARIA
tabs pattern: roving tabindex, arrow keys that move and choose (`activation="manual"` moves focus
only), Home and End. `variant` is `underline` or `segmented`; a `Tab` takes an `icon` and a `count`
drawn as a `Pill`; a row wider than its column scrolls with the chosen tab in view. A panel is
unmounted while hidden unless it has `keepMounted`. `Tabs` never navigates: tabs that are links
between pages are `SubTabs` (a link strip, a native select on a phone) or `TabDock`.

```jsx
<Tabs defaultValue="overview">
  <TabList label="Sections">
    <Tab value="overview" icon="info">Overview</Tab>
    <Tab value="alerts" count={alerts.length}>Alerts</Tab>
  </TabList>
  <TabPanel value="overview">…</TabPanel>
  <TabPanel value="alerts">…</TabPanel>
</Tabs>
```

`RadioGroup` is the compact single choice: `options` (`{ value, label, icon, title, disabled }`), `value`
and `onChange`, `orientation` (`horizontal` or `vertical`), `size` (`sm` or `md`) and `variant`
(`radio` draws a dot before each label, `segmented` one framed strip with the chosen option filled,
`swatch` a round disc of each option's `color`, named by its `label`, with `picker` adding a `ColorInput`
after them for a colour outside the palette). `ColorInput` is the browser's colour picker as a round swatch.
It follows the WAI-ARIA radio group pattern: one tab stop on the chosen option, arrow keys that move
to the next enabled option and choose it. Use it for a few short labels beside other controls;
`OptionList` is the choice that is a field of its own, with full-width rows, a `detail` and an `aside`.

```jsx
<RadioGroup label="Quality" value={quality} onChange={setQuality}
  options={[{ value: "auto", label: "Auto" }, { value: "720", label: "720p" }]} />
<RadioGroup variant="segmented" size="sm" label="View" value={view} onChange={setView}
  options={[{ value: "list", label: "List", icon: "list" }, { value: "grid", label: "Grid", icon: "layout-grid" }]} />
```

`SearchField` is the field a page opens with, whose answer waits for a press (`ToolbarSearch` is the small
live filter): `value`, `onChange(value)`, `onSubmit(value)`, `placeholder`, `icon`, `submitLabel`, `actions`
before the submit, `inputProps` (spread onto the inner `<input>`: `data-*`, `inputMode`), `filters` (a
`FilterDrawer`, in the icon's place), and `size` `lg` or `xl`.

```jsx
<SearchField value={draft} onChange={setDraft} onSubmit={run} placeholder="Any movie or show" size="xl" />
```

`FilterDrawer` is the filters of whatever a page shows, in a SearchField's `filters` slot: an icon button
counting the picks, and a drawer across the field's width over the page, open while somebody picks and
closed by a press outside it, the search, Escape or a television's Back (`ref.current.back()`, which says
whether it used the key); `onOpenChange(open)` tells the page each opening and closing. The dimming is
drawn in the field's parent, under the field, so the two share any stacking context a page sets them in.
On a television an option's cell is as wide as the section's longest name. The page builds `sections` from what it can show and keeps `values`; each
change arrives as the next whole `values`. A section is `{ id, label, kind }` with `kind` one of `one`
(exactly one option, starting on `base`), `optional`, `many`, `toggle` (its `option`, with an optional
`note`, starting on `base`, off by default, and counting only away from it; `offOption` words its chip
when it is off and its `base` is on), `range` (`min`, `max`, `step`, `any`, `format`, `chip`), `tokens` (`placeholder`) and `sort` (the
order of what the page shows, one of its `options`, starting on `base`); a list kind and a sort take
`options` as `{ value, label }`. A sort is no filter: the button never counts it, it is never a chip and
Clear all leaves it, and it is drawn first, its orders one to a line with a ring on the one in force. A
desktop draws columns, a phone folding sections, a page marked `data-tv` a rail of sections beside the
controls of the one it is on. Its words are props:
`label`, `clearLabel`, `doneLabel`, `anyLabel`, `countLabel(n)`, `removeLabel(label)`.

```jsx
<SearchField size="xl" value={q} onChange={setQ} onSubmit={run} placeholder="Any movie or show"
  filters={<FilterDrawer sections={sections} values={values} onChange={setValues} />} />
```

`Slider` picks one number along a line (`min`, `max`, `step`, `value` and `onChange`, or `defaultValue`)
and follows the WAI-ARIA slider pattern: arrows move by `step`, PageUp and PageDown by a tenth of the
range, Home and End to the ends; on a page marked `data-tv` only Left and Right move the thumb, and
Up and Down are left to spatial focus. A press or drag by mouse, pen or finger moves the thumb, and the page
still scrolls vertically under a finger. `onChangeEnd` receives the final value when a drag is let go
or a key is pressed, for a value too costly to apply on every move. `format(value)` words the value for
`aria-valuetext` and for `showValue`; `marks` draws ticks (numbers, or `{ value, label }`).

```jsx
<Slider label="Volume" value={volume} onChange={setVolume} onChangeEnd={save} format={(v) => v + "%"} showValue />
<Slider label="Memory" min={4} max={32} step={4} value={gb} onChange={setGb}
  marks={[{ value: 4, label: "4" }, { value: 32, label: "32" }]} />
```

`Disclosure` is a summary button, inside a heading of `level`, that shows or hides its content
(`open` and `onOpenChange`, or `defaultOpen`); `summary` is any node, with an `icon` before it and an
`aside` at the row's end. `Accordion` groups Disclosures named by `value`: `type="single"` keeps one
open (`collapsible={false}` keeps it from closing), `type="multiple"` any number. Both follow the
WAI-ARIA disclosure and accordion patterns, and an Accordion's summaries move with Up, Down, Home and
End. The height animates, and does not under reduced motion; closed content stays mounted but out of
the tab order. `variant` is `framed` (a bordered card, one bordered group in an Accordion) or `plain`
(a section head with a rule).

```jsx
<Disclosure summary="Advanced" icon="settings" aside={<Pill size="sm">3</Pill>}>…</Disclosure>
<Accordion type="multiple" value={open} onChange={setOpen}>
  <Disclosure value="network" summary="Network">…</Disclosure>
  <Disclosure value="storage" summary="Storage">…</Disclosure>
</Accordion>
```

`PasswordInput` is an `Input` whose suffix is a ghost `IconButton` (eye, eye-off) that shows or hides
what is typed; `revealLabel` is its accessible name in each state (`["Show password", "Hide
password"]`). Every `Input` prop reaches the input (`size`, `invalid`, `autoComplete`, …) and the ref
reaches it too. How strong a password is stays the site's rule; a `Meter` of four segments draws it.

`ProviderMark` draws a sign-in provider's logo (`discord`, `github`, `google`, `microsoft`; any other
name gets a neutral `log-in` icon) at `size` px, and `providerLabel(provider)` is its name in a
sentence (an unknown provider is its own label). `ProviderButton` is a `Button` with the mark as its
icon and the caller's words as its label; every `Button` prop applies. `brand` fills it with the
provider's colour, through the tokens `--brand-<provider>` and `--on-brand-<provider>`, the same in
every theme; without `brand` it is the neutral button, so several providers sit side by side in a
grid. `busy` swaps the mark for the spinner.

`Pill` is the label every badge is drawn with: `tone` neutral (default), accent, info, ok, warn,
danger or muted; `size` md or sm; `icon` or `dot` (`"live"` for a running thing) before the text.
`NavItem`, `SubTabs`, `TabDock`, `ShowcaseCard` and `BriefCard` draw their count or badge through it
and keep their own class names, so a site's rule on `.k-nav-item__badge--warn` still lands.

```jsx
<Pill tone="warn">3</Pill>
<Pill tone="muted" icon="lock">Locked</Pill>
<Pill tone="ok" dot="live" size="sm">Running</Pill>
```

`List` is a `ul` with the frame and a hairline between rows; a `List` with no rows draws nothing, so
an `EmptyState` stands in. `ListRow` is its `li`: `lead` (an `AccountAvatar`, an `Icon` in a tile),
`title`, `sub`, `meta` (`Pill`s), `aside` (monospace, quiet) and `actions` (`Button`s, `IconButton`s).
With `onOpen` the title is a button, with `href` a link, and its hit area covers the whole row, so
`actions` stay separate targets and a press anywhere else on the row opens it. `selected` tints the row
with the accent, `disabled` dims it and blocks opening, `tone` (accent, ok, info, warn, danger) draws a
thin leading edge. `wrapTitle` lets the title wrap over several lines instead of ellipsizing, with the
`aside` at the top right (an event line); `actionsBelow` puts the actions on their own line at phone width, a field among them taking the width the buttons leave; `as="div"` makes the row stand outside a `List`. At phone width `meta` and `aside` wrap under the title. `data-*` props reach the `li`.

```jsx
<List label="People">
  <ListRow lead={<AccountAvatar user={user} size={32} />} title={user.name} sub={user.handle}
    meta={<Pill size="sm" tone="info">Operator</Pill>} onOpen={() => open(user)}
    actions={<IconButton variant="ghost" icon="trash-2" label="Remove" onClick={() => remove(user)} />} />
</List>
```

`SortableList` is a list the person puts in order. It is controlled: `items` is drawn in the order given and
`onMove({ id, item, from, to, afterId })` is called once as a row lands, for the site to write back into
`items`. Each row is an `li` with a handle leading it and the site's row (`renderItem(item, state)`) after
it; only the handle starts a drag, so the row keeps its click, and a drag near the edge of the nearest
scrolling ancestor (the list, a sheet, a panel, the page) scrolls it. Move mode is the same move without a
pointer: the handle's Enter, or `state.startMove()` from a menu entry, lifts the row; Up and Down carry it,
Enter drops it, Escape (a television's Back) returns it. `itemLabel` names a row for the handle and the status
line a screen reader hears, `messages` and `handleLabel` word them. On a television the handle is not drawn.

```jsx
<SortableList label="Queue" items={queue} itemLabel={(e) => e.title} onMove={(m) => setQueue(reorder(queue, m))}
  renderItem={(e, { startMove }) => <ListRow as="div" title={e.title} actions={<Button onClick={startMove}>Move</Button>} />} />
```

`DataState` draws a read's state and fetches nothing: `loading` draws the `skeleton` the site passes (or
a few Skeleton lines), `error` a danger Notice with a Retry button when `onRetry` is given, an empty
`data` array (or `isEmpty`) the `empty` node or an EmptyState from `emptyTitle` and `emptyBody`, and
otherwise `children`, a node or a function of `data`.

```jsx
<DataState loading={q.loading} error={q.error} onRetry={q.retry} data={q.data}
  emptyTitle="No people yet" emptyAction={<Button onClick={invite}>Invite</Button>}>
  {(people) => <List>{people.map(…)}</List>}
</DataState>
```

`Table` takes `columns` (`key`, `header`, `render`, `width`, `align`, `sortable`, `sortValue`, `mono`,
`hideBelow`, `interactive`) and `rows`. Sorting is controlled through `sort` and `onSortChange`, and
`sortRows(rows, columns, sort)` orders data a site holds whole, null values last. `onRowOpen` (or
`rowHref`) makes the first column's content the row's open control with a hit area over the whole row;
`rowActions` and `interactive` cells stay separate targets. `loading`, `error` and an empty `rows` draw
through `DataState`. At phone width each row is a card with its header as an inline label.

```jsx
<Table label="People" rows={people} rowKey={(p) => p.id} sort={sort} onSortChange={setSort}
  columns={[
    { key: "name", header: "Name", sortable: true },
    { key: "seen", header: "Last seen", sortable: true, mono: true, hideBelow: "tablet" },
    { key: "role", header: "Role", render: (p) => <Pill>{p.role}</Pill> },
  ]}
  onRowOpen={open} rowActions={(p) => <IconButton variant="ghost" icon="trash-2" label="Remove" onClick={() => remove(p)} />} />
```

`ListPage` lays out a page of records and fetches nothing: `title`, `sub` and `actions` make the heading
(or `header` is a node of the site's own), `toolbar` is usually a `Toolbar`, and `items` are drawn by
`layout`: `list` (each `renderItem` result inside a `List`, so a `ListRow`), `grid` (a `Grid` with `gridMin`
wide columns) or `table` (`columns`, and `table` for the rest of Table's props). `children` replace the
body for a shape of the site's own. `loading`, `error` with `onRetry`, and an empty list draw through
`DataState` (`emptyTitle`, `emptyBody`, `emptyIcon`, `emptyAction`) under a heading and toolbar that stay.
`page` (zero-based), `pageCount` and `onPageChange` draw the pager, with `total` and `pageSize` for its summary.

```jsx
<ListPage title="Accounts" sub="Everyone who can sign in." actions={<Button variant="primary">Add</Button>}
  toolbar={<Toolbar><ToolbarSearch value={q} onChange={setQ} /></Toolbar>}
  items={accounts} renderItem={(a) => <ListRow key={a.id} title={a.name} onOpen={() => open(a)} />}
  loading={!data} error={error} onRetry={reload} emptyTitle="No accounts"
  page={page} pageCount={pages} onPageChange={setPage} total={total} pageSize={50} unit="accounts" />
```

`DetailPage` is the page about one record. `crumbs` are Breadcrumbs items; the header is a `hero` node or a
plain head from `title`, `sub`, `meta` (pills) and `actions`. `tabs` (`value`, `label`, `icon`, `count`)
with `value` and `onChange` choose a section, and `tabsKind` says what they are: `sections` (the default)
are in-page panels drawn as `Tabs`, with `renderTab(value)` or `TabPanel` children for the bodies;
`routes` are pages of their own, drawn as `SubTabs` (a select at phone width), for a site whose router
owns the choice. `tabsExtra` sits at the end of the tab row, `aside` is a second column that stacks under
the body at phone width, and `loading`, `error` and `isEmpty` replace the page under the crumbs.

```jsx
<DetailPage crumbs={crumbs} onNavigate={go} title={host.name} sub="Running" meta={<Pill tone="ok">Up</Pill>}
  actions={<Button variant="primary">Restart</Button>}
  tabs={[{ value: "overview", label: "Overview" }, { value: "alerts", label: "Alerts", count: 3 }]}
  value={tab} onChange={setTab} renderTab={(t) => <Panel name={t} />} aside={<Card title="Connect">…</Card>}
  loading={!host} error={error} onRetry={reload} />
```

`SettingsPage` is a column of sections. `sections` are `{ id, title, icon, description, action, rows, content }`
(`rows` are SettingsRow props with the controls in `control`; `content` replaces them), and `children` take
sections of the site's own composition. With more than `navFrom` sections (four) a nav is drawn: sticky at
wide widths, a select at phone width, scrolling to the section and moving focus into it. Pass `form`, a
`useForm` handle, and the page is a `Form` over it, with a save bar that appears while `form.isDirty`:
Save submits, Revert resets. Without a form, `dirty`, `saving`, `onSave` and `onRevert` drive the same bar.

```jsx
<SettingsPage title="Settings" form={form}
  sections={[
    { id: "profile", title: "Profile", icon: "user", content: <FormField name="display" label="Name" /> },
    { id: "theme", title: "Appearance", icon: "palette", rows: [{ icon: "palette", title: "Theme", control: <ThemePicker /> }] },
  ]} />
```

`SignInScreen` is the sign-in card on `CardScreen` and signs nobody in: `onProvider(provider)` and
`onSubmit(values)` are the site's. `providers` are ids (one is a full-width button in the provider's colour,
several an even grid named for their provider), `busyProvider` marks the one being left for, and `password`
draws a `username` and `password` form over the form layer whose `onSubmit` may return `{ message }` or
`{ errors }` for a refusal. `tabs` with `tab` and `onTab` switch sign in and register, `extraFields` and
`passwordAside` add to the form, `error` is a refusal about the whole card, and `children` follow under a
rule for what is a site's own (a device code).

```jsx
<SignInScreen mark={mark} wordmark="The Krystal Ship" tagline="Sign in."
  providers={context.providers} onProvider={(p) => leaveFor(p)} busyProvider={leaving}
  password passwordAside={<Button variant="link" size="xs" onClick={forgot}>Forgot?</Button>}
  onSubmit={async (v) => { const r = await post(v); if (!r.ok) return { message: r.error }; }}
  error={unreachable} foot={<>Signing in to <b>{client}</b></>} />
```

`StatTile` is one figure: `label`, `value`, `unit`, `delta`, `sub`, `tone`, an optional `icon` and a
`spark` node under the figure. A `null` value draws "—", read as "unknown", never 0. `StatTiles` is the
responsive grid (`min` is the narrowest tile). `Card` frames anything: `title`, `sub`, `icon`,
`actions`, `foot`, `padding`, `tone`, and `onOpen` or `href` to make the whole card open. `Avatar`
takes `src` or the initials of `name` (letters only: "Claude (agent)" draws "CA"), a `size` (xs to xl), a `shape` and a `status` dot.

```jsx
<StatTiles>
  <StatTile icon="users" label="Online" value={count} sub="of 40 seats" tone="info" />
  <StatTile label="Backup age" value={age} unit="h" tone={age > 24 ? "danger" : "ok"} />
</StatTiles>
<Card title="Release" sub="Stable channel" actions={<Button size="sm">Publish</Button>} foot="Updated today">…</Card>
<Avatar src={user.photo} name={user.name} size="lg" status="ok" statusLabel="Online" />
```

`CardScreen` is the centred card on the page background that sign-in, the wait for approval and a
site's signed-out screens stand on: `mark` (an image URL), `wordmark` and `tagline` above the card,
`foot` under it, `width` `sm` (400px, default) or `md` (520px). It fills the viewport, pads for the
safe areas, and renders no `style` attribute, so a static document under a style-refusing policy can
use its classes (`k-cardscreen`, `k-cardscreen__card`, `__brand`, `__mark`, `__wordmark`,
`__tagline`, `__foot`). Set `--k-cardscreen-height` on an ancestor to size it to a box other than the
viewport. `CopyField` is a read-only `Input` (monospace unless `mono={false}`) whose suffix button
copies the value and shows a check for a moment; `label` names the button, `onCopied(value)` runs
after a copy that worked, every other prop is `Input`'s.

```jsx
<CardScreen mark={mark} wordmark="TheKrystalShip" tagline="Sign in to continue" foot={<a href="/register">Register</a>}>
  <Field label="Password"><PasswordInput wide /></Field>
  <Button variant="primary" size="lg" wide>Sign in</Button>
  <ProviderButton provider="discord" brand wide size="lg">Continue with Discord</ProviderButton>
</CardScreen>
<CopyField value={token} onCopied={() => toast("Copied")} />
```

## Forms

`useForm` holds a form's state and `Form` with its bound fields draws it. Fields are bound by `name`;
a control's own props (`type`, `autoComplete`, `options`, `rows`) go on the `FormField`. Errors show
on the first submit and clear as the value is fixed (`mode` moves the first showing to blur, to blur
then change, or to change). A failed submit puts focus on the first invalid field.

```jsx
function SignIn({ signIn }) {
  const form = useForm({
    defaultValues: { username: "", password: "" },
    rules: {
      username: { required: "Enter your username" },
      password: { required: "Enter your password" },
    },
    // A refusal returns { errors: { field: "text" }, message: "text" } or throws an error carrying
    // them; a thrown error without `errors` shows its message as the form error.
    onSubmit: async (values) => {
      const r = await signIn(values);
      if (!r.ok) return { message: r.error };
    },
  });
  return (
    <Form form={form}>
      <FormField name="username" label="Username" autoComplete="username" />
      <FormField name="password" label="Password" control="password" />
      <FormSubmit busyLabel="Signing in…" wide>Sign in</FormSubmit>
    </Form>
  );
}
```

`control` is `input` (the default), `password`, `textarea`, `select`, `checkbox`, `toggle` or `options`,
or a function receiving `{ value, onChange, onBlur, invalid, describedBy }` for a custom control. The
form-level error draws above the fields; `<FormError />` places it elsewhere. A dialog that is itself
the form element wraps in `<FormScope form={form}>` and passes `onSubmit={form.submit}`. `FormSubmit`
is busy while submitting, and with `requireDirty` waits for a change. `form.values`, `isDirty`,
`isSubmitting`, `errors`, `setValue` and `reset` serve what a site draws around the fields.

## Pages and dialogs

```jsx
<PageHeader title="Settings" actions={<Button icon="plus">New</Button>} />
<Notice tone="danger">{error}</Notice>

<EmptyState page tone="warn" icon="user-x" title="No access"
  actions={<Button variant="outline" icon="log-out" onClick={signOut}>Sign out</Button>}>
  <p>This account holds nothing here.</p>
</EmptyState>

<ErrorBoundary>
  <App />
</ErrorBoundary>

<Dialog title="Edit this memory" icon="brain" sub="You wrote this one." size="xl" fill
  onClose={close} canClose={!saving}
  foot={<><Button variant="outline" onClick={close}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>
  <Field label="Summary"><Input wide value={summary} onChange={…} /></Field>
</Dialog>

<ConfirmDialog title="Remove this client?" icon="trash-2" tone="danger" confirm="Remove client"
  busyLabel="Removing…" onClose={close}
  onConfirm={async () => { const r = await remove(); if (!r.ok) return { refusal: r.message }; }}>
  <p>Anything signed in through it stops working.</p>
</ConfirmDialog>
```

```jsx
<BriefCard icon="bell" title="Needs a look" count={alerts.length}>
  {alerts.length === 0
    ? <BriefEmpty icon="circle-check" title="No active alerts" body="Everything is running clean." />
    : <BriefList>{alerts.map((a) => <BriefItem key={a.id} tone="warn" icon="alert-triangle" title={a.title} detail={a.detail} action="Look" onClick={() => open(a)} />)}</BriefList>}
</BriefCard>
<BriefCard><BriefList>{/* no title: no header */}</BriefList></BriefCard>
<BriefCard icon="info" title="Unit"><FactList rows={[{ label: "State", value: "active", tone: "ok" }, { label: "Unit", value: name, mono: true }]} /></BriefCard>
```

```jsx
const feed = useRef(null);
const tail = useFollowTail(feed, { threshold: 80, deps: [messages] });
// on arrival while parked: tail.onContentChange(1)
<div ref={feed} onScroll={tail.onScroll}>{rows}</div>
{!tail.atBottom && <Button onClick={tail.scrollToBottom}>{tail.unread} new</Button>}
```

```jsx
<StatusDot tone="ok" pulse label="Live" caption="live" />
<StatusDot tone="danger" label="No signal" caption="3m ago" />
<StatusDot tone="neutral" label="Offline" caption="Offline" captionSide="end" />
```

`ConfirmDialog` asks before a change that is hard to take back: a `Dialog` with the consequence as
its children and a cancel and a confirm button (`tone="danger"` draws the confirm as a danger
Button). `onConfirm` returns a promise: resolving to nothing closes the dialog through `onClose`,
resolving to `{ refusal }` or rejecting draws that text in a `Notice` and keeps it open. While it
is pending the confirm is busy and the dialog cannot be dismissed.

`FormDialog` is a `Dialog` that is the form of a `useForm` handle: its children are `FormField`s,
Enter submits, the foot is Cancel and a `FormSubmit` (`submit` words it, `busyLabel` words the busy
state, or `submit` is a node of the site's own), and nothing dismisses it while a submission runs.
The form's refusal stands at the top of the body, or `notice` draws a node of the site's own there.

```jsx
<FormDialog form={form} title="Add an account" icon="user-plus" onClose={close} submit="Create" busyLabel="Creating…">
  <FormField name="username" label="Username" control="input" />
</FormDialog>
```

`Notice` is a line a page says about itself, in a `tone` of info, ok, warn or danger. `EmptyState`
is what a place shows when it has nothing else to; with `page` it is the whole screen, on a card,
for a site with nothing else to draw. `ErrorBoundary` catches what throws while its children
render and shows `fallback` (a node, or `(reset, error) => node`), or without one a whole-screen
crash with a reload. `Modal` is the overlay primitive: a portaled scrim whose content is a dialog. Focus moves into it
(the `data-autofocus` or `autoFocus` element, else the first focusable, else the sheet) and Tab stays
inside it; focus returns to the opener on close; every other child of `<body>` is `inert` while it is
the topmost modal (a body child marked `data-inert-exempt` stays live, as the toast region does);
Escape and a press on the scrim close it unless `canClose` is false. Open modals stack, so Escape closes
only the topmost, and the chat's history sheet and picture viewer behave the same way. `Dialog` is a
framed sheet on `Modal`: `size` is md (520px), lg (720px) or xl
(960px), `fill` gives it a definite height for a body that sizes itself to its container, `as="form"`
with `onSubmit` makes the sheet a form, and `art` draws a banner above the head. `fullscreen` is
the pop-out: the sheet fills the viewport inside a safe-area inset (edge to edge on a phone) and keeps
its head and close button; the body scrolls, or with `fill` too it clips so a feed, chart or editor
inside it takes the room and scrolls itself.

### Variants, states and tokens

A site places and shapes a component through its props and tokens, never through the package's `.k-`
classes (the Stylelint config reports them). What the components offer beyond their basics:

- **`BriefCard`**: `value` (a figure in the head), `wrapHead`, `fill` (the card fills its row's height),
  `revealPin` (the pin shows while the card is hovered or focused), and the tokens `--k-brief-head-padding`
  and `--k-brief-head-gap`. **`BriefItem`**: `disabled`, `controls` with `controlsBelow`. **`SettingsRow`**:
  `controlsBelow`. At phone width the controls take a line of their own, indented to the label; a `wide`
  `Input`, a `Select` or a `fill` `RadioGroup` takes the line and everything else keeps its size.
- **`Input`**: `narrow` (a number's width) and `align="end"`. **`Button`**: `grow`. **`RadioGroup`**: `fill`.
  **`Disclosure`**: `flush`, and a summary that lays its children out in a row. **`EmptyState`**: `spin`.
  **`StatusDot`**: `size` as a number. **`Avatar`**: `imagePosition`. **`ChatCardRows`**: `flush`.
- **`NavItem`**: `disabled` (powered off, as a `Live` region off). **`StatTile`**: `emphasis` (the hairline on every tone), `stale`, `tone="off"`, `wrapSub`, `deltaEnd`.
  **`Meter`**: `stale`.
- **`Rail`**: `perView` (a count, or stops keyed by the rail's own width), `className`, `style`; `--rail-per-view`
  set on the rail or an ancestor is the default.
- **`Shelf`**: `perView` (a count, or stops keyed by the shelf's own width); `--k-shelf-per-view` set on the
  shelf or an ancestor is the default, 4.3 and 2.2 once the shelf itself is under 560px wide.
  `--k-shelf-bleed` is how far the row runs past the shelf's sides; in an AppShell's main column at
  phone width it is the page gutter, so the row scrolls to the screen's edge.
- **`Dialog`**, **`ConfirmDialog`**, **`FormDialog`**: `sheet` (full screen at phone width), `artOverlap`, `footLayout` (`row`, `stack`, `pair`),
  and a function as `children` that receives `{ fullscreen }`. **`Drawer`**: `footLayout`; no children draws
  no body.
- **`HeroButton`**: `iconTone`, `armed`. **`ShowcaseCard`**: `corner.tone` and `corner.mono`, `compactFacts` (under 210px wide the facts drop their icons), the token
  `--k-showcase-progress-track`. **`SubTabs`** and **`TabDock`**: a `disabled` item; `SubTabs` `fill`.
  **`ToolbarFilters`**: `framed`, `compact` (`true` or `"phone"`), `className`.
- **`AppShell`**: `mainClassName`; `--k-app-bottom-inset` (room a site keeps along the bottom, above the phone tab bar or under a
  card in a wide screen's corner, that the page, the dock and the toasts leave and the assistant's launcher stands above), `--k-toasts-bottom` and `--k-toasts-top`; `body[data-chat-typing]` while
  somebody writes in a chat that is the page. **`Sidebar`**: `data-collapsed` on its root when collapsed,
  and `useSidebarCollapsed()`.
- **`TvSpotlight`**: `titleSize`, `overviewLines`; **`TvCard`**: `dimmed`, and `data-tv-dim` on any ancestor
  dims every card under it. A `fieldset:disabled` dims radios and a card's controls as it dims buttons.

### Layout, keys and drawers

`AppShell`'s main column owns the page's side gutter, equal on both sides: 24px, 16px at 768px and
narrower, 12px at 480px and narrower. A page column inside it sets a max width and no inline padding, and
reads the gutter as `var(--k-page-gutter)`; a `Container` there adds none of its own, and outside the
frame a `Container` pads by 32px, 16px and 12px at the same widths.

```jsx
<Container size="lg" as="main">
  <Stack gap="lg">
    <Cluster gap={2} justify="between">
      <h1>Library</h1>
      <span>Press <Kbd keys={["Ctrl", "K"]} /> to search</span>
    </Cluster>
    <Grid min={260} gap={4}>{cards}</Grid>
  </Stack>
</Container>

{narrow
  ? <Drawer title="Download" onClose={close} foot={<Button onClick={go}>Save</Button>}>{body}</Drawer>
  : <Dialog title="Download" onClose={close} foot={<Button onClick={go}>Save</Button>}>{body}</Dialog>}
```

`gap` is a step of the spacing scale (`--s-N`) or a name for one (`xs` 1, `sm` 2, `md` 4, `lg` 6, `xl` 8).
A `Drawer` takes `side="right"` or `"left"` for a panel at the screen's edge; on touch its head is
the grip a pull toward the edge closes it by. `back` (`{label, onClick}`) puts a back button before the
title for a menu nested in another, `action` sits after the title, and `head` replaces the whole title
row. `contained` draws the sheet and its scrim inside the nearest positioned ancestor instead of over
the viewport, for menus that belong to a frame such as a video player; it still holds focus and closes
on Escape or a press on the scrim, and the rest of the page stays live. `role="menu"` is for a sheet
whose body is a list of items. A sheet always
draws in the palette the person chose (`<html data-theme>`): it takes no palette of its own, and a
`data-theme` passed to it, to a `DockHandle`, a `Menu`, a `Popover` or a dialog is dropped.

## Panels that float

`Popover` is a non-modal panel anchored to a trigger, for content that is more than a list of
commands: a filter form, a notification list. It is the non-modal dialog pattern. `trigger` is one
element, which the Popover clones with its ref, `aria-expanded`, `aria-controls` and a toggling click;
without one the caller controls `open` and `onOpenChange` and names the element in `anchorRef`.
`title` is the heading and the accessible name (`label` names a panel with no heading), `placement` is
the preferred side, and `children` may be a function receiving `{ close }`. Focus moves into the panel
on open; Escape (marked handled, so a dialog around it stays open) closes it and returns focus to the
trigger, and so does Tab past either end of the panel. A press outside closes it. Every floating
panel is portaled to the body and placed by Floating UI.

```jsx
<Popover trigger={<Button variant="outline" icon="sliders-horizontal">Filters</Button>} title="Filters">
  {({ close }) => (<><FilterForm /><Button onClick={close}>Done</Button></>)}
</Popover>
```

`Tooltip` is a text label for a control: `<Tooltip label="Delete"><IconButton … /></Tooltip>`. It shows
when a mouse or pen rests on the child (after `delay`) and when the child takes keyboard focus, never
for a touch, and hides on leave, blur, a press and Escape. It leaves Escape to the layer around it, so
the one press also closes the dialog it stands in. The child is cloned with `aria-describedby` while the tip shows; the tip is text only
and never a pointer target. `IconButton` draws its `label` through it.

`Menu` is a list of commands opened from a button (the menu button pattern): `trigger` is the button,
the children are `MenuItem` (`icon`, `onSelect`, `disabled`, `tone="danger"`, `shortcut`, `aside`),
`MenuCheckboxItem` (`checked`, `onCheckedChange`), `MenuRadioGroup` (`value`, `onChange`) of
`MenuRadioItem`s (`value`), `MenuGroup` (`label`) and `MenuSeparator`. The arrows move with wrap,
Home and End jump, a typed letter moves to the next label starting with it, Enter and Space select
and close (a checkbox item stays open; `closeOnSelect` overrides; `event.preventDefault()` in
`onSelect` keeps it open), Escape closes and returns focus to the trigger. `header` draws a line of
context above the items and `matchWidth` makes the panel at least as wide as the trigger. The sidebar's
account menu and the toolbar's sort menu are Menus.

```jsx
<Menu trigger={<Button variant="outline">Actions</Button>}>
  <MenuItem icon="pencil" shortcut="R" onSelect={rename}>Rename</MenuItem>
  <MenuSeparator />
  <MenuItem icon="trash-2" tone="danger" onSelect={remove}>Delete</MenuItem>
</Menu>
```

`Combobox` is a text field that filters a list and picks one (the editable combobox with a listbox
popup). `options` are `{ value, label, detail, disabled }` (`label` is a string, shown in the field once
chosen); `value` and `onChange(value, option)` hold the choice. A site that searches a server owns the
text with `inputValue` and `onInputChange`, passes the matches back as `options`, and sets
`filter={false}`; `loading` shows a spinner, `empty` words the no-match line. The input keeps focus
and names the highlighted option with `aria-activedescendant`; ArrowDown and ArrowUp move it, Enter
picks, Escape closes then clears. It takes `Input`'s `size`, `invalid`, `wide` and `className`.

```jsx
<Field label="Game">
  <Combobox wide options={games} value={game} onChange={setGame} placeholder="Choose a game" />
</Field>
```

## Telling a person

A **toast** is the outcome of what the person just did: `toast.success`, `toast.info`, `toast.error`
and `toast.fromError(err, title)`, drawn by one `<Toasts />` per surface. An error stays until it is
dismissed, a repeat folds into a count, and nothing is kept once a card is gone.

A **notification** is something the person is told, kept by the product's server for a year and pushed
to their devices. Every product serves one route shape (`/notifications`, `/push/...`) and the
design system draws it:

- `createNotificationsClient({ request })` is the calls of those routes over the site's own signed-in
  `request(method, path, body)` with its route prefix applied: `list({ before })`, `markRead(ids?)`,
  `kinds()`, `preferences()`, `setPreferences(map)`, `pushKey()`, `subscribe(subscription)`,
  `unsubscribe(endpoint)` and `devices()`. Each answers the route's reply.
- `createNotificationInbox(client, { everyMs })` answers `{ useInbox(), watch(), refresh(), markRead(ids?),
  loadMore(), store }`. `useInbox()` is `{ unread, items, more, kinds, error }`, read on an interval (a
  minute by default) and whenever the page is shown again, and a mark shows at once.
- `NotificationTray` is the opener and the list it opens, beside the sidebar on a wide screen and in a
  `Drawer` on a phone, or at any width with `drawer`, with *Mark all read* in its head. With no `trigger` it draws
  the opener itself: a sidebar `NavItem` (`triggerVariant="icon"` is a ghost `IconButton` with a dot while
  something is unread) that is a button with `aria-haspopup="dialog"`, `aria-expanded`, a name carrying the count
  ("Notifications, 3 unread") and a tooltip. A site that draws its own passes `trigger`, given
  `{ open, toggle, unread, label, triggerProps }`, and spreads `triggerProps` onto it; `onOpen(item)` is called after the tray closes, and `footer` (a node, or a
  function of `{ close }`) is drawn under the rows.
- `NotificationList` is the rows alone: an icon in a square toned by the row's kind, the line, a second
  line, how long ago, the words of its link and a mark while unread, under a heading for each day.
  A kind's icon and tone come from the product (`kinds`); `kindStyles` overrides them by kind id.
  `items` null is a list being read, `error` draws a failed read, an empty list says "Nothing yet.", and
  `footer` is a slot under the rows. A row opens when `canOpen(item)` allows (one with a `url` by
  default) and calls `onOpen(item)`.
- `NotificationSettings` is a section of a switch for each kind the product lets the person switch off,
  this browser's push on or off over `lib/pushBrowser`, and how many devices receive pushes. Push is on
  for a server when the browser has a subscription whose endpoint the server lists. Switching it on
  registers the browser's existing subscription when its key is the server's, and replaces it only when
  the key differs; switching it off removes only that server's registration and leaves the subscription,
  which the site's other servers may use. In an app on the TKS shell the row is the phone's, `lib/pushBrowser` asks the
  app (`TksShell.push`, bridge 6), and a person who refused is led to the phone's settings.

```jsx
const client = createNotificationsClient({ request: (method, path, body) => api(method, "/api" + path, body) });
const inbox = createNotificationInbox(client);

<NotificationTray inbox={inbox} onOpen={(n) => navigate(n.url)}
  footer={({ close }) => <Button variant="ghost" size="sm" icon="settings-2"
    onClick={() => { close(); navigate("/settings/notifications"); }}>Notification settings</Button>} />

<NotificationSettings client={client} />
```

The service-worker half is `sw/notifications.js`, a classic worker script that defines
`self.krystalNotifications`; the site's worker (below) carries it, and a site never writes the push
handlers.

A push payload is `{ title, body, url?, tag, actions?, data? }`. A tap opens or focuses `url` in a window
of the site; a button (`actions: [{ id, title, url }]`) posts to its `url`, the product's anonymous
`POST /push/actions/{handle}`, and the worker shows the `message` it answers as a follow-up under the
same `tag`. `styles/notifications.css` draws the list and the tray.

## The service worker

A site writes no worker. `serviceWorker()` (`@thekrystalship/krystal/vite`, Node only) writes the site's
`sw.js` from the finished build, and `registerServiceWorker()` registers it:

```js
// vite.config.js
plugins: [react(), serviceWorker({ push: { title: "Cinema" } }), siteIdentity(identity)]
// main.jsx
registerServiceWorker();                      // or registerServiceWorker({ skip: inActivity })
```

The worker satisfies the browser's installability criteria and holds the whole build, so the installed
app opens and gets around with no connection:

- **It allowlists.** Only page loads and the files the build wrote are answered from a cache; every
  other request (an API, media, another origin) reaches the network untouched, and nothing the origin
  serves beyond the build is ever kept. The worker owns the origin's Cache Storage: activating drops
  every cache that is not its own.
- **It holds one whole build.** The plugin lists every file the build wrote (the index as the base path)
  under a version that is a hash of their names and content. The worker fetches them all, past the HTTP
  cache, into a cache named by that version and installs only when every one arrived.
- **A page load goes to the network first**, and what the network answers goes through as it came: a
  redirect, a 401 or a 404 page, a file opened by a link (an app's package). The build's index answers only
  when the network fails or answers a 5xx (a gateway's for a server that is down), and with `offline` set
  and the index missing, the offline page. The cached index is never replaced by a page load.
- **A push** is shown through `self.krystalNotifications` with the site's `push` marks, and a tap opens
  the page it names. A notification the page draws through the worker's registration is opened by the
  same tap handler.

Options: `skip` (files of the build the worker does not hold, such as `config.json`; an entry ending in `/`
is a directory), `offline` (a file of the build kept in a cache of its own, left out of the list),
`push` (`title` when the payload has none, `icon` and `badge`, defaulting to `icons/icon-192.png`),
`extend` (a classic script of the site's own, relative to the Vite root, appended after the worker; it
adds listeners and reads `self.krystalWorker`, `{ cache, built(pathname), shell() }`) and `cachePrefix`.
The worker, source maps, `splash/` and every `.wasm` and `.onnx` file are never held. The plugin also puts
`<meta name="krystal-service-worker">` in the index, which `registerServiceWorker()` reads: under the dev
server there is no worker and nothing registers. `skip: true` registers nothing on a surface that runs
inside another app's frame. Registration waits for `load` and a failure is swallowed.

## A site's identity

A site has a name and a mark: a Lucide glyph, given as the paths of its 24-unit viewBox in the site's
`identity.js`. The mark is always the same tile, the glyph stroked in the palette's accent
(`--krystal-teal`) on the accent's tint (`--krystal-teal-dim`) over the canvas, so it is drawn in
every palette with nothing copied out of a stylesheet.

```js
// identity.js
import "./src/themes.js";   // the registration and configuration the bundle runs, when the site has any
export default {
  mark: ["M17 21a1 1 0 0 0 1-1v-5.35…", "M6 17h12", { d: "M16 7.5a.5.5 0 1 0 1 0…", fill: true }],
  palettes: ["src/themes.css"],   // the site's own [data-theme] sheets
  android: "../android/res",      // the app on the TKS shell, when there is one
  androidPalettes: true,          // its launcher icon follows the palette its page shows
  tv: "../tv/res",                // the television app, when there is one
  name: "Galley",                 // the site's name, which the television banner spells out
};
```

`siteIdentity(identity)`, the Vite plugin beside `serviceWorker()`, gives every page of the site:

- **`krystal-boot.js`**, the first element of the head. It puts the stored theme, or the site's default,
  on `<html>`, and from then on keeps the tab's icon, `theme-color` and the splash in whichever palette
  `data-theme` names, a theme picked included. A browser that follows a changed icon redraws the tab.
- **The splash**: `krystal-splash.css` and the tile on the canvas as the body's first child, drawn only
  when the boot script has run, so a page read without script shows what it carries. It stays until
  the site lets it go: the site calls `settleSplash()` from an effect at its root, and a screen still
  waiting for what it shows calls `holdSplash()` (a data hook holding it while the first answer is
  out covers most pages). It goes at `SPLASH_CAP_MS` whatever holds it.
- **The artwork links**: the favicon, the home-screen icons and a launch image per iPhone and iPad.

All of it is files under the site's `base`, so a page under a policy with no inline script or style
runs it. The fixed artwork comes from `krystal-icons` (needs `rsvg-convert`), run by hand, its output
committed: the icons, maskable icon and launch images under `public/`, and with `android` the launcher
icon (glyph, ground and the themed-icon layer), all in the site's default palette. With
`androidPalettes` it also writes a launcher icon per palette the site offers (`icon_<palette>`, and
`icon_default` naming the default's), which the TKS shell makes a launcher entry each and switches to
the palette the page shows when the app leaves the screen. With `tv` it writes the television app's
artwork as Android TV's icon guidelines ask: an adaptive launcher icon with no monochrome layer
(`mipmap-anydpi-v26/icon.xml`, a television draws no themed icons), the tile at 160 and 320 px
(`mipmap-xhdpi` and `mipmap-xxxhdpi/icon.png`) for a television older than adaptive icons, and the
banner beside it (`mipmap-*/banner.png`, 320×180 and 640×360): the tile above `name`, set in Inter,
which the banner needs installed as a system font. The app's manifest names `@mipmap/icon` and
`@mipmap/banner`.

```json
{ "scripts": { "icons": "krystal-icons" } }
```

## A site offline

A site's pages load with no connection: the service worker holds the build. What a page cannot have is
what only the API answers, and the page says so by powering that down, never by writing it. The flag
the page reads is the site's own, kept true by `@thekrystalship/auth-client/connectivity`.

- **`Live`** wraps a region whose content needs the API: `<Live on={online}>`. Off, the region stays in
  place dimmed and greyed, it cannot be pressed or focused (`inert`), and its animations hold still, so a
  skeleton waiting for an answer that cannot come stops shimmering. Back on, it flickers to life once (a
  fade under reduced motion). A screen reader is told `label` ("Offline" by default). A figure kept from
  before is a `StatTile` with `stale` inside it.
- **A place that needs the API** is a `NavItem` with `disabled` in the sidebar and a `TabDock` item with
  `disabled` on the phone: powered off with its badge, never lit as the current page, and it cannot be
  pressed.
- **The assistant's dock** is not drawn while the surface is offline (`useAssistantSurface({ online })`),
  and comes back as it was.
- **What the device keeps stays lit**: a downloaded film, a recipe kept for offline, the settings the
  browser stores. The difference between lit and dark is the whole message.

```jsx
const online = useOnline(connectivity);   // @thekrystalship/auth-client/react
<NavItem icon="compass" label="Discover" disabled={!online} onClick={…} />
<Live on={online}><Shelf title="For you">…</Shelf></Live>
```

## The router

`createRouter({ parse, canonical, home })` is the History-API router a site whose pages are paths shares.
A site calls it once, at module level, and exports what it returns: `navigate(to, { replace })`,
`goBack(fallback)`, `useRoute()` and `linkProps(to)`.

- **The site owns its pages.** `parse(href)` returns the site's route object, and it must carry `href`.
  `createPathParser(routes)` builds a `parse` from a table of `{ view, pattern, public }` entries, a
  `:name` segment a parameter, and returns `{ view, params, public, path, href, query }`; a path no
  pattern owns is `notfound`, public, and keeps the address as typed. A site whose addresses need more
  (a canonical spelling, a category, a tab) writes its own `parse`.
- **`canonical(href)` is the one spelling of an address.** An address with another canonical spelling is
  rewritten to it on load, on Back and on `navigate`, without a history entry. It defaults to the address
  as given.
- **`useRoute()` is the parsed route and the visit.** It adds `entry`, the history entry's id, and
  `move`, how the page was arrived at: `load`, `push`, `replace` or `pop`. One address arrived at twice
  is two visits, so a site keys scroll memory and transitions by `entry` and `move`.
- **`goBack(fallback)`** goes back only through an entry this page pushed, so it never leaves the site;
  a page opened directly replaces itself with `fallback`, which defaults to `home`.
- **`linkProps(to)`** is an anchor's `href` and a click that navigates in place; a modified click or one
  something else handled is left to the browser.

```js
import { createPathParser, createRouter } from "@thekrystalship/krystal";

const parse = createPathParser([{ view: "home", pattern: "/" }, { view: "item", pattern: "/items/:id" }]);
export const { navigate, goBack, useRoute, linkProps } = createRouter({ parse, home: "/" });
```

## The frame

A site is a sidebar beside a scrolling main column, with a dock that slides in from the right (a site with
the assistant chat uses `useAssistantSurface` and `AssistantSurface` of the chat package for the dock, its
launcher and the chat, below):

```jsx
const [collapsed, setCollapsed] = useStoredFlag("site:sidebar:collapsed");
const [drawerOpen, setDrawerOpen] = React.useState(false);
const dock = useDock({ storageKey: "site:dock" });
useEdgeSwipe(drawerOpen, setDrawerOpen, dock.open, dock.setOpen);

<AppShell
  collapsed={collapsed}
  drawerOpen={drawerOpen}
  onDrawer={setDrawerOpen}
  dockPush={dock.pushing ? dock.width : 0}
  sidebar={
    <Sidebar mark="/mark.png" wordmark="Site" open={drawerOpen}
      collapsed={dock.desktop && collapsed} onToggleCollapse={() => setCollapsed(c => !c)}
      top={<label className="k-sidebar__search">…</label>}
      closeNav
      foot={<>
        <SidebarAccount user={user} collapsed={dock.desktop && collapsed}
          onProfile={…} onSettings={…} onSignOut={…} />
      </>}>
      <SidebarGroup>
        <NavItem icon="home" label="Home" active onClick={…} />
      </SidebarGroup>
      <SidebarGroup label="More">
        <NavItem icon="clock" label="Leaving soon" badge={3} tone="warn" onClick={…} />
      </SidebarGroup>
    </Sidebar>
  }
  aside={<>
    <Dock dock={dock}>{dock.open && <Chat />}</Dock>
    {!dock.open && <DockFab onClick={() => dock.setOpen(true)} />}
  </>}>
  <Page />
</AppShell>
```

Wide screens collapse the sidebar to an icon rail; phones get it as a drawer, opened by the
left-edge handle or a swipe. A pinned dock pushes the page over while the page keeps
`contentFloor` pixels (1000 by default) and floats over it otherwise.

A site can give phones a bar of tabs along the bottom edge instead of the drawer, by passing
`tabBar`, which takes a `TabDock`. On a phone the sidebar, its handle and the dock's launcher are
then not drawn, the main column scrolls clear of the bar, and an open dock ends above it, so the bar
stays the way out of it; the site opens the dock from a tab of its own. Wide screens keep the
sidebar and draw no bar.

The bar holds five tabs: Home in the middle, always, and four free slots the person fills with any
page. A drag from anywhere on the bar grows it upward into a sheet of every page of the site, in the
site's sections, five tiles to a row; the sheet follows the finger and settles open or closed by
distance or flick, and a drag down on its head, or on its body scrolled to the top, closes it. A tap
on the handle toggles the sheet, and a long-press on a tab (or Edit in the sheet's head) enters edit
mode, where a tap on a free slot chooses it and a tap on a page puts that page there, swapping with
the page it replaces. The dock knows nothing of routers, accounts or storage: the site hands it its
pages and a setter, and keeps the person's choice wherever it keeps its preferences.

```jsx
<AppShell
  …
  tabBar={
    <TabDock
      home={{ id: "home", icon: "house", label: "Home", active: page === "home", onClick: … }}
      sections={[
        { id: "watch", label: "Watch", items: [
          { id: "home", icon: "house", label: "Home", active: page === "home", onClick: … },
          { id: "movies", icon: "film", label: "Movies", active: page === "movies", onClick: … },
          { id: "me", icon: "user", label: "Me", badge: 2, tone: "warn", active: page === "me", onClick: … },
        ] },
      ]}
      slots={saved}
      defaultSlots={["movies", "discover", "assistant", "me"]}
      onSlotsChange={(ids) => save(ids)} />
  }>
```

An id in `slots` that no section holds, a repeated id or a missing entry takes that position's
default; a default no section holds leaves the slot empty. `open` and `onOpenChange` control the
sheet; without them the dock keeps its own state. While the sheet is drawn, `document.body` carries
`data-tabdock-open`, so a site can give way to it. `strings` carries every word the dock draws.

`useDockDrag` is the drag on its own: one height a finger moves between closed and open, with a 0 to
1 progress (`--dock-p` on the panel and its scrim), the slop, the commit by distance or flick, the
overdrag, the settle, the pull-down from a scrolled body's top, the long-press and the vibration.
The caller reports the heights at rest through `measure`. `DockHandle` is the handle such a panel
hangs from its top edge, lit while the panel carries `k-is-held`; its parent is positioned.

`styles/tabbar.css` sits after `dock.css` and `footer.css`, whose phone rules it adjusts;
`styles/dockhandle.css` and then `styles/tabdock.css` follow it.

## On a television

A site drawn on a television, driven by a remote, sets `data-tv` on its root element. Focus then
lifts what it is on: a card grows and rises on `--shadow-lift` with a hairline and `--glow-accent`
while the other cards in its row dim, at once rather than over a transition, and a `Button`, a place in the bar or anything marked `k-tv-pill`
turns into a light pill with dark ink. Anything else focusable takes the hairline and the light. A
primary button's ink is dark on the accent, and `Rail` and `Shelf` draw no scroll arrows, since a row scrolls to
whatever takes focus in it.

The parts a television page is built from, in `components/Tv.jsx`:

- `TvBar` — the strip across the top: `mark`, `name`, `items` (`{id, label, active, href, onClick}`,
  the active one `aria-current`) and `actions` at its right, among them `TvBarButton`s (an icon, or
  `children` such as an avatar, and a `dot`). `hidden` slides it away.
- `TvBackdrop` — artwork behind the page, at its right, fading into the canvas; a new `src` is loaded
  before it fades in over the last. `size` is `tall`, `short` or `page`.
- `TvSpotlight` — `eyebrow`, `title`, `meta`, `overview` (clamped), `credit` (a quiet line, a `b` inside it the name), `actions` and `children`; `size`
  `lg` opens a page and `md` sits above a row, its name on one line.
- `TvHeading` — `eyebrow`, `title`, `count`, `icon` and a `lead` (an avatar); `size` `sm` is a row's label and `lg` names a page of cards.
- `TvRow` — a `TvHeading` with `icon`, `title` and `count` (none without a title), a `lead` node under it, then its cards (`trackClassName` styles the track) and `end`, running past the
  right margin; it is a `data-tv-row`, which a site's navigator can place on a line.
- `TvCard` — a picture that is a link, `poster` or `wide`, with `progress` and a `badge`; every
  other prop reaches the link. A card off the screen is skipped (`content-visibility: auto`) until it
  nears it, so a page of rows styles and paints only what shows. `TvTile` ends a row: an icon over a few words, the cards' size.

`--tv-margin-x` and `--tv-margin-y` are the margins a television may crop, and the card sizes are
tokens beside them. `styles/tv.css` comes after everything whose focus it overrides.

Moving focus with the remote's arrows is `lib/spatialFocus` (`createSpatialFocus`, or `useSpatialFocus`
while a component is mounted): it takes the arrow keys, Enter and Escape for the document and moves
focus to the drawn, focusable element that scores best in the arrow's direction, by geometry alone.
It traps focus in the topmost `role="dialog"`, `role="menu"` or `aria-modal` element and hands it back
when that goes, remembers the last element of each sideways-scrolling row and the control each page was
left on, keeps a slider's Left and Right and a text field's caret, and picks up the nearest element
when the focused one is removed. A page marks `data-tv-initial` on the control focus starts on,
`data-tv-column` on a column that clips instead of scrolling, `data-tv-line` and `data-tv-row` to hold
the focused row on one line of a column, `data-tv-top` on what takes the column back to its top, and
`data-tv-preparing` on `main` while the next page is built out of sight. The site gives it the keys the
remote has that never reach a page: `onBack` and `onMenu` answer whether the page used the key.

```jsx
const spatial = useSpatialFocus({ onBack: () => history.back() || true });
// or, outside React: const spatial = createSpatialFocus({ pageKey: () => location.href }); spatial.start();
// spatial.follow(() => spatial.recall(main) || spatial.initialIn(main)) puts focus on a page that was shown.
```

## The assistant chat

`@thekrystalship/krystal-chat` holds it. `Chat` is a conversation with one assistant over the assistant wire contract
(`kgsm-docs/reference/assistant-wire-contract.md`): turns told over the Agent Client Protocol, proposed actions
confirmed or declined by their handle, questions the assistant asks answered as the next turn, the
conversation list kept in step with the assistant's, pictures and text files attached to
a message, and a read-only review of somebody else's conversation. It holds no credential and knows no product:

```jsx
const client = createAssistantClient({ baseUrl: "https://assistant.example", session });

<Chat
  user={{ userId: account.id, name: account.name }}
  docked
  assistantHost={{ id: "cinema", name: "Cinema", title: "the cinema's assistant" }}
  clientFor={() => client}
  authed={signedIn}
  suggestions={["What's leaving this week?", "Find me something like Heat"]}
  profile={cinemaProfile}
  renderCallCard={(card, api) => <EvidenceCard card={card} />}
  renderCards={(msg, api) => <FilmCards cards={msg.cards} />} />
```

The window is drawn in three shapes: text in the column, a card, and a one-line event row. Your
messages are bubbles on the right; an answer is text on the left, its name shown once per run. The
assistant's work — thinking, the tools it used, a long tool's own steps — is one Activity line above
the answer (`ChatActivity`), live while it runs and a closed summary with its duration after; it also lists the todo
gate that sent the reply back and the turn picking up after a restart. A call whose result the product draws as a card
carries the card mark beside its chevron and opens to that card, so a turn's evidence stays in its calls rather than
under the answer; the braces in the card's head show the raw result in its place (the structured result as the tool
returned it, then the text the model read), with Card to go back and Copy. Nothing in the list opens on its own. An answer that did not simply finish closes on
one line: you stopped it, it was cut off, or it stopped itself, with Continue. One drawer stands over the composer
(`ChatChangesDock`): a bar joined to the box's top edge that counts what it holds and opens to a sheet with a section
for each kind. Its Messages are the conversation's inbox: a message sent while the assistant works waits for the
answer, drawn below it with Send now, and Send now steers it into the running answer, where it is drawn as your
message at the point it reached. Its To do is the assistant's todo list, its own tool, `todowrite`: the newest result
in the conversation, live or loaded, closed to the count and the item in progress, finished once every item is
completed or cancelled and gone when the assistant clears it. Its Changes and Pictures wait on your decision. Its
Rules here are the conversation's own rules (`conversationRules`, `setConversationRule`), one switch per permission the
product asks about and one for every ask in the conversation, applied as they are switched and followed across surfaces
(`conversation.rules`); the composer's Rules here button opens the drawer at them, the bar counts the ones allowed
("2 rules here", "Every ask allowed here"), and a client without the two calls offers neither. A call the rules let run
says "allowed here" on its row, an answer nobody started (a monitor's wake) carries one "On its own" tag at
its head, and a message sent while such a run works "Waits for this run, then runs as you". A conversation's monitors
(`monitors`, `conversationMonitors`, `stopMonitor`, followed on `monitors.updated`) are drawn where they matter: the
monitor a `monitor` call made is a card under its answer (`ChatMonitorCard`: what it watches and until when, what its last
check showed, Stop, or how it ended); the drawer's Watching section holds the standing ones, each with Stop; one that was
stopped is a quiet line among the turns by its time (`ChatQuietNote`). Work a tool began that goes on by itself is followed by
the assistant unasked, and stands among them with how it stands and Stop following, which ends the following and leaves the
work going; and the options menu's Monitors page
(`AssistantMonitors`) lists every one the person holds across conversations, each opening its conversation. A client
without the calls draws none of it. A wake opens with its source's message, the source's kind and title over it ("Monitor
· {title}"), rather than a bubble of yours (`ChatWakeSource`): the data it quotes is shown as text, and its answer says
what started it. A wake that joins several occurrences (`times`) says how many ("Monitor · {title} · 10 times"), quotes the first
five with the rest behind a press ("5 more"), and says how many the assistant was not given ("14 more were counted, not read").
A wake for followed work opens with the work's name and one line for each piece it tells of: the first line of
what the product's server wrote, so that line is a sentence a person can read ("Remove noise finished"), and what is under it is the
assistant's alone. Unattended runs that replied `[SILENT]` (`silent` on `turn.ended` and on the history turn) are no turn at
all: consecutive ones are one quiet line that counts them (`ChatSilentNote`), and none marks the conversation
unread. A conversation's sub-agents
(`subagent` calls, the conversation's `subagents`, followed on `subagents.updated`) are drawn where they matter: the call is a
row of the answer's activity line ("Asked a sub-agent: the prompt", "Asked Backups again: the prompt", and a call refused at
the cap "Could not ask a sub-agent" with its reason), and the sub-agent it started is a card under it that reads live
(`ChatSubagentCard`: working with its step, waiting on you with the ask's title, reported, stopped itself when a limit ended its
run ("Stopped itself after 20 steps", "Stopped itself, repeating one call"), failed with why, stopped, working
again after a follow-up; Open for its own conversation, Stop while it runs). An ask a sub-agent waits on is drawn in the
parent as "{description} asks" over the ask card (`ChatSubagentAsk`) and answered on the ask's own route. Sub-agents that work at
the same time are answered together: while others work, the card of one that is done says "Finished · waits for Updates", or
"waits for 2 others", and its report is neither in the drawer nor in the thread. A report that waits for a running answer alone is listed as a wake is, with
no Send now and no Skip, since the assistant always hears it. The reports are then the parent's next input: one
alone is "Report from {description}" with how its run ended where it did not end with its answer, and what you told the
sub-agent above its whole text (`ChatSubagentSource`); several are one message, "3 reports", a row each that opens to the same.
Commands left in the background that ended are drawn the same way, several as rows under "2 commands". A sub-agent's own conversation names its parent over the title with a Sub-agent tag and a way back,
quotes its task as "From the assistant in {parent}", says how it ended as a quiet line, and offers "Message this sub-agent";
the conversation list nests each under its parent with its state, and a parent's row counts the ones that work. A memory
review's entry is one event line, "Remembered 3 things and forgot 1 from this conversation", whose Review opens the lines
with their sources and a Forget on each remembered one (`ChatReview`, through the `review` handle of `ChatThread`); a memory
line the assistant saved shows its source ("From your message at 8:04 PM") on the memory page. An answer that drew on
another conversation of the person's (`past` on `turn.final` and on the history turn) has a card for each under it
(`ChatPastCards`): its title, the day and the start of what was said, or "Deleted since". Pressed, it opens that conversation at
that turn, ringed until the person scrolls, under a header that names the conversation that asked, with the way back to it, and the
day. The search is a step of the answer's work, "Looked through past conversations", whether the harness made it (`past.found`) or
the assistant (`search_conversations`). Its switch ends the Memory page (`AssistantPast`, through the client's `pastConversations`
and `switchPastConversations`) and is all of that page for an assistant that keeps no memory; an entry whose source the assistant
does not know (`pastMayHold`) says between the two presses of Forget that a past conversation may still hold it. The
notification of an unattended run or
an ask can be held for the person's quiet hours (`notifyAfter` on `turn.ended` and `permission.asked`); the answer or
the ask says "Held until 08:00", in the person's zone. Where the assistant says the person's grant has ended (a refused
send or answer, `grant-ended`), the chat offers *Sign in again* when `Chat` is
given `onSignIn`, which takes the person through the site's own sign-in; without it those only say so. Each
`todowrite` call is a single row in the Activity list with its outcome ("2 of 4 done"),
opening to that call's list. A consumer changes nothing: it is drawn because the tool is named `todowrite`. The
answer's markdown covers headings, lists, tables, links, quotes and code blocks with a copy button. The answer being written fades in as it arrives (its last block, opacity only, settled text drawn
as plain text again; reduced motion shows it at once).
An action a running call asks the person to allow (`session/request_permission`) is a
card beside its turn (`ChatAsk`) with its summary and the diff of what it would edit: Allow once, Always
allow, or Reject with what the assistant should do instead, which the model reads. It settles to one line
on the answer, and reads as ended when its turn ends unanswered. Always allow saves an approval the
options menu's Permissions page (`AssistantPermissions`) lists and removes, beside what the assistant
asks about. A command that asks whatever was allowed (the ask's `rule`) shows the command, says "Always asks" ("also
here" where the conversation allows the others) and has no Always allow; the page lists those kinds, with a switch for
a push in one project. A hidden value's mark, `[secret NAME]`, stands apart from the text around it in what a call read,
and a command the assistant's service refused reads "Not run". Switches, scope changes, compaction and the assistant coming and going
are event rows (`ChatEvent`), with a day row where the date changes. The conversation's switches
(Thinking and Who talks), how full its context window is and Compact stand behind the
composer's one options button, at every width. The context row opens the Context view in the conversation's place:
the window's total (`≈ 13.0K / 34.8K`) and its percent, one stacked bar and a row per line (system prompt, product
instructions, tools, skills, memory, summary, the person's messages, replies, tool calls, images, the reply reserve and the
free space) read from `client.context(id)`, kept current while a turn runs; its colours are the `--series-*` tokens.

`profile` is how the product reads what the assistant sends: `adaptCard(result)` turns a tool's
structured result into a card. `renderCallCard(card, api)` draws that card in its call's row, the evidence of what the
call found, and returns null for a card that is not; `renderCards(msg, api)` draws, under the answer, the cards that
stand there (`msg.cards`, every card of the turn): what the answer names, or something the person acts on. The
profile's `change(msg)` names a change the person may undo, as `{ title, names }`; without it a change is named by the first
line of what the tool said it did.
Fork, edit and retry: under your message sit its time, Fork, Edit and Copy; under a finished answer Fork, Retry and
Copy, then its rating and time (a mouse finds them by hover and focus, a touch screen by a tap). Edit puts the message
in the composer (its attachments with it, the draft that was there set aside), outlines its bubble, fades what follows
and says on the composer's strip that sending rewinds it; Retry sends the answer's message again with no composer. Both
send the one turn request with `rewindThrough`, the record id of the last turn the conversation keeps (`0` for none),
hide the rewound turns until the assistant answers, and draw the sent message as Edited. A warning, "Rewind and send?"
("Retry this answer?"), lists what after the message still holds (changes, standing
monitors, sub-agents) and the answer being written, and appears only when there is something to list. Fork
creates a new conversation through `branchConversation` (`POST /conversations/{id}/branches`) and sends nothing: from
a message it holds what came before it and puts the message in the fork's composer, from an answer it holds everything
through it. A marker where the two part links one to the other ("Forked from", "Forked to", "N forks"), and the
conversation list indents a fork under its original. Fork needs a client with `branchConversation`
(`createAssistantClient` has it) and is absent in a sub-agent's conversation; `branchable(conversation)` narrows the row
to the conversations a message belongs in, and a conversation it excludes (a room's) has no row at all.

Pictures: where the client has the picture calls (`createAssistantClient` does) and the product lets the person
draw, the `+` menu of the composer holds Attach file and Generate image, and Generate image opens a form
(`ChatImageForm`: a popover over the composer, a sheet on a phone) built from `GET /images/presets`. The
assistant's `generate_image` call is drawn by the chat itself, with no `profile` or `renderCards` entry: a card
under the answer (`ChatPictureCard`) that says where the picture stands by its mark, its frame and its colour
(queued with its place, starting, drawing with a bar, drawn, kept, discarded or removed as a placeholder with
the job, and a refusal in the assistant's words) and has one button that opens the form on that job, seed
included. A job the form submitted is the person's message with the picture as a tile under it
(`ChatPictureTile`), shaped and bounded as an attached picture is. Keeping and discarding live in the changes
dock, which counts the pictures that wait on the person beside any changes and holds a row for each in its
sheet. A person the product does not let draw sees no entry; a host with no daemon answering sees it disabled.
`loadReviewPicture(hostId, conversationId, image)` reads the pictures of a transcript under review.

`renderEntry` draws transcript roles of the product's own, and `turnExtras()` gives the next turn more fields of
`TurnRequest`, such as `style`; the assistant's client sends no field of a product's own. `clientFor` is called with the assistant's id, and must be stable across renders.

`createAcpClient` (`lib/acpClient`) puts the chat in front of any agent of the Agent Client Protocol's version 2, and knows nothing of our own.

**The client.** `createAssistantClient({ baseUrl, session, agent })` is the one browser
client of an assistant, and is also a subpath (`@thekrystalship/krystal-chat/lib/assistantClient`). What happens in a conversation is on one
connection over the Agent Client Protocol: a message, its turn, what the turn asks, Stop, the conversation's settings (thinking and the model) and rules, its name and its end, and stopping a command.
`lib/acpSocket` carries it over one websocket after another, so a page goes on where it was after a lost network or a phone that slept, and what
the protocol has no word for stands in `_meta`. What happens to the person elsewhere, the hands-free session and keeping or undoing a
change are methods of our own on the same connection (`lib/acpPerson`). The history, the lists, the pages, the speech and the pictures are
the assistant's routes (`lib/assistantRoutes`). `lib/acpStandIn` plays the assistant's end in a site's own tests. `baseUrl` is the assistant's absolute origin, a
string or a function asked on every call, so a site that resolves where each assistant is throws its own
error when there is none. The assistant is a service at another origin than the site's: every request,
an upload included, is a `fetch` or `XMLHttpRequest` to that origin that names its
credential in an `Authorization` header and sends no cookie, so the assistant's CORS admits the site's
origin and that header. `session` is the site's `@thekrystalship/auth-client` session (0.2 and later; the package imports
nothing from it and needs only `fresh({ force })`), and the client does the rest. A call that may be sent
twice (a read, a delete, a memory write, a transcription, an attachment read) is sent with `fresh()` and,
refused 401, renewed once with `fresh({ force: true })` and sent again; a call that must not be (a
command, an upload) is sent once with `fresh()`, valid when it is spent. A session
with no bearer is a 401 of the client's own, `Sign in to talk to the assistant.`. A session store that is
not an auth-client session passes an object with the same `fresh`. A message carries an id, so one sent again on a new
connection is one message to the assistant; `events` tells what happens to the person, beginning each time with a `hello`, and ends with
the connection, which is how a surface that begins again knows to re-read (`usePersonEvents`); the lists the contract wraps come back as arrays; a
refusal is an Error with `status`, `envCode` and `userMessage`, the sentence the refusal's body carries (empty when the
response held none, as a gateway's error page, and the surface words the status itself). `agent` is the id of the
agent the site's assistant is; `health()` then asks `GET /health?agent=<id>`, so the standing is that agent's alone.
`request(method, path, body, opts)` reaches a route of the assistant's beside the typed calls (the notification routes
are read through it) with the same renewal. A turn may carry `resume: true` (go on with the conversation's unfinished
turn) or `continue: true` (a turn with no prompt that picks up one that was cut off); the chat sends them from the
*Resume* and *Continue* buttons under such an answer. A site with several assistants makes one client per assistant and
hands the same one to the chat on every render.

**The standing.** `client.health()` asks the assistant's own open `GET /health` (`{ status, registered,
agents }`). The chat watches it for the assistant it addresses (asked on mount, every 30 seconds and
when the tab returns; while it is unavailable, a tab in view asks after 1, 2, 4, 8 and 16 seconds first) and the header badge and the gate on sending come from that measurement alone:
connected when the answer is `ok` and `registered`, unavailable when it is anything else or none. A site
words the badge with `connectionLabels={{ checking, unavailable, none }}` and cannot pass a standing.
`assistantHealthOf(client)` is the same standing as a store (`getState().state`, `subscribe`, `watch()`),
shared by every holder, for a site that shows it elsewhere, and `useAssistantStanding(client)` its hook.

**What this browser keeps.** The chat keeps a copy of the conversation list, under a key it builds from
`user.userId` (the signed-in person's id) and `assistantHost.id`; with no `user.userId` it reads and keeps
nothing. A different person is a different copy, and a `user` that changes under a mounted chat swaps the
copy. When the chat loads it removes every stored list under a key that names no person
(`krystal:chat:conversations`, `<site>:chat:<anything>`). A site calls `forgetConversations()` when the
person signs out, which removes every copy this browser holds.

**The surface.** A site has one chat, in the dock beside a page on a wide screen and as a page of its own,
and `useAssistantSurface` and `AssistantSurface` own the way it moves between them:

```jsx
const surface = useAssistantSurface({ storageKey: "site:dock", available: signedIn && hasAssistant,
  onPage: route.view === "assistant", openPage: () => navigate("/assistant"), online });

<AppShell dockPush={surface.dockPush}
  aside={<AssistantSurface surface={surface} fabLabel="Open assistant"
    renderChat={(frame) => <Chat {...frame} user={user} assistantHost={HOST} clientFor={clientFor} authed={signedIn} />} />}>
  {route.view === "assistant" ? <AssistantPageSlot surface={surface} /> : <Page />}
</AppShell>

askAssistant("Create a blueprint for Valheim");                    // from any page: put the words in the composer
askAssistant("A film I half remember", { send: true });          // or send them at once, in a new conversation
```

`useAssistantSurface` holds the dock's state (`useDock`), which of the dock and the page shows the chat,
and the pending request; `dockPush` is what the shell pads by. `AssistantSurface` draws the dock, its
launcher (`launcher={false}` leaves it out, for a page whose own control calls `surface.open`) and the one chat, which it moves between the dock, the page's slot and a parking element
without mounting it again, so a streaming reply survives navigation; `renderChat` gets the frame props it
decides (`docked`, `layout`, `framed`, `showPin`, `pinned`, `pinDisabled`, `onTogglePin`, `onClose`, `seed`,
`handoff`, `onHandoff`) to spread onto `Chat`. `AssistantPageSlot` is the page: the area the chat is drawn
in, filling the column (`className` lets a site's wrappers find it). `available: false` draws no dock and
drops requests; `online: false` draws no dock and no launcher and pushes nothing, and the dock stands where
it was, the chat in it unremounted, when the connection returns; `autoOpen`
restores the dock on a wide screen unless it was last closed; `framePage: "phone"` frames the page chat on
a phone only. On a phone, where there is no dock, a request calls `openPage`. `askAssistant(text, { send })`
puts the words in the composer, or with `send: true` sends them as the first message of a new
conversation once the assistant answers (`Chat`'s `handoff`/`onHandoff`); a request to send that nothing
took within `HANDOFF_MS` is dropped. `openConversation(id)`, from any page, opens the assistant where this
screen has it (the dock, or the page on a phone) at that conversation, with no page load; like a request, one
nobody took within `HANDOFF_MS` is dropped.

A site's own client is the same shape, and the chat reads its members only where they are present:
`wakeSpeech()` is called when the microphone
opens, and `turns()` with `follow(turnId, { signal, onMessage })` reads the turns the person has open on any
surface. What is said of a turn is the Agent Client Protocol's own messages, as they are: `turn(body, { onTaken, onMessage, signal })`
hands them on, and `applyMessage(messages, message, profile)` folds one into a conversation. `soundOf(message)` is the
speech in one, for a surface that plays it.
A question is drawn as choices and a field for the person's own words, and the answers go out
as the next turn's `answers`.

**Who talks, and the voice session.** The chat's options hold *Thinking* and one choice, *Who talks*, kept in the browser
per person (`useWhoTalks(person)`, `WHO_TALKS`): *We both type* (the default), *I type, you talk* (answers are read aloud as
they are written), *I talk, you type* (a voice session that never speaks) and *We both talk* (a voice session that
speaks). A talking mode is offered where the assistant's speech hears (`speech()` answers `hear`) and the client has the
voice calls; the reading of answers where it speaks. Choosing a talking mode opens the session at once, the choice being the
gesture a browser needs for the microphone and the audio. On a later visit, or after End, a talking mode shows *Talk* in
Send's place while the field is empty; one press opens the session, and nothing opens a microphone by itself.

A voice session is open until the person ends it, by End or by speaking a close phrase: every utterance goes to the
assistant (`client.openVoice`, `utterance`, `voiceAlive`, `closeVoice`, `voice`), which says what it became, and the chat
acts on that. While the session is open here the composer is the voice bar (`ChatVoiceBar`): a level meter, *Listening* or
the words heard so far of a turn not yet settled, and three buttons. *Type* gives the field back while the session stays
open, with a *Hands-free* chip and a button back to the bar; Enter sends the line into the session. *Mute* stops the
microphone without ending the session, and the bar reads *Muted*. *End* closes the session and keeps the mode. *stop* stops
what the page plays, *repeat* reads the last answer again, a line the assistant says is said where the session speaks and is
a message in the thread where it does not, and a command is handed to `onVoiceCommand({ name, args })` for the page to carry
out. A request, a steer, a question or an answer is a turn the chat follows and speaks as any other. The chat keeps the
session alive every 25 s, moves it to the conversation on screen and ends it when the chat goes away. A surface of the
person's that did not open it shows the words heard in it and listens to nothing. An utterance the assistant refuses is a
notice in the conversation, and the session stays open. Where the browser applied echo cancellation to the microphone
(`getSettings().echoCancellation`), listening goes on while a voice plays and the person may talk over it; where it did
not, listening holds while a voice plays. Speech over a running turn is the assistant's to steer.

**Talking over the voice.** Where listening goes on while a voice plays, the voice detector raises an onset after about
three frames of speech, well before a segment starts, and the voice ducks: its gain falls to a fifth over about 80 ms. What
the speech became decides what follows: `stop`, `cancel`, `close`, `answer`, `turn`, `steer`, `question` and `command` stop
the voice, `repeat` stops it and reads the answer again, `empty` and `unclear` bring it back (the gain rises over about
300 ms), and `pending` keeps it ducked until the next segment decides. With no outcome within `TALK_OVER_RESTORE_MS` of the
speech ending (a cough that never became a segment) it comes back. The graph every voice plays through is `chatAudio`:
`duck()`, `restore()` and `stop()` reach everything that registered as playing (`register({ stop, active })`: a spoken
reply, an answer read aloud, a clip), `playing()` says whether anything does, and `playClip(blob)` plays a short line a page
says of its own through it, so a page's lines duck with the chat's answers. `createTalkOver` is the rule over the graph and
a timer, and `useTalkOver()` a page's handle on it (`onset`, `speechEnd`, `outcome(became)`). A page gives
`useVoiceSession` `onOnset: talk.onset` and `onSpeechEnd: talk.speechEnd`, gives `useHandsFree` `playing` where a voice
plays (listening holds for it unless `echoCancelled`, which `useHandsFree` returns), and asks `talk.outcome(outcome.became)`
of each outcome before it acts on it.

Where the assistant judges the end of a turn (the session answers `endpointing: { stopMs, fallbackMs }`, which it does when
the page asked with `endpointing: "harness"` and the speech host gives a verdict), the page only hears whether someone is
speaking. Silero VAD runs in a worker (onnxruntime-web's wasm, one thread) and cuts a segment at each `stopMs` of silence;
each segment is sent at once, carrying on the utterance the last outcome left open (`X-Voice-Continues`), and the
microphone stays open. A `pending` outcome shows the words so far and holds the utterance; a turn the assistant opened
may still be provisional, so it stays open too; after `fallbackMs` of quiet the page sends a settle (`{ continues }`),
which a provisional turn answers `settled`. A segment is cut at 30 s at the latest.

A session is muted in two ways, `useVoiceSession`'s `muted`. *Mute* said aloud (`voice`) keeps the microphone open for *unmute* alone: what it
hears is marked (`X-Voice-Muted`), the assistant reads it for that word and throws it away, and a stretch of speech goes in 2 s
pieces, one a second, so the word is read out of a room where a video plays. `mute(true)`, the person's press (`press`), says that nothing is heard, and
the page closes the microphone (`useHandsFree`'s `enabled`); `mute(false)` opens it, however it was muted. Both are drawn alike. It
outlives the session, so a page that wants the next one open says `mute(false)`.

A page asks for endpointing whenever the
browser can run the detector (`useVoiceSession`'s `endpointing: false` asks for none); where the detector cannot load, the
assistant gives no verdict, or the detector stops working mid-session, utterances are cut by the loudness gate and a quiet
of 600 ms and sent whole. The detector's worker, the Silero model and the wasm are files of the package under
`dist/assets/vad/`, named by `new URL(..., import.meta.url)` so a site's Vite build emits them beside its own files,
with their licences; they are fetched when a session first opens and are never part of the service worker's list.

The pieces are exports for a surface of its own. `useHandsFree({ client, enabled, paused, playing, session })` is the
microphone of an open session: it hands each utterance, as 16 kHz PCM, to `session.onUtterance` while `session.open` is
true, closes the microphone when `enabled` is false (the session is untouched) and returns `{ state, level, echoCancelled }`,
`level()` being the microphone's loudness now. `useVoiceSession({ client, conversationId, prepare, onOutcome, onHeard, onFailed })`
holds the session (`open({ speak })`, close, the `voice.*` events through `handleEvent`), gives the listener its
`mic`, and sends what the page already holds as text (a tapped reply, a typed line) through `send({ text })`.
`createUtteranceListener` cuts a session's utterances with a loudness gate and a quiet of 600 ms, up to
`VOICE_SESSION_LIMITS.maxUtterance`; `createSegmentListener({ vad, stopMs, fallbackMs, onSegment, onQuiet, onOnset, onSpeechEnd })` cuts a judging
session's segments from a `VoiceActivity` (`loadVoiceActivity()`, `voiceActivitySupported()`; `SEGMENT_LIMITS` holds the
thresholds, 0.5 and 0.35, and the seven frames that start a segment), and a session handed to `useHandsFree` as
`{ open, onUtterance, endpointing, activity, onQuiet, onActivityFailed, onOnset, onSpeechEnd }` is cut that way;
`openMicrophone(onPcm, onMeter, onSettings)` is the microphone as 16 kHz PCM and, through `onMeter`, its
loudness, which `micMeter` reads against the loudest moment of the last few seconds, and, through `onSettings`, whether echo cancellation was applied. The client's
`say(text, { format })` is `/speech/say`, and `createSpokenReply`, `armAudio` play what is said.

**The assistant's presence.** While the chat plays a voice (a spoken reply, or an answer read aloud from its row) and for the
whole of a session in which the assistant speaks, `Chat` mounts `ChatPresence` under its header: a bubble in the palette's
accent that rests and breathes until the assistant speaks, then moves with the voice, and a shadow hung from the header,
drawn over the thread, which does not move. It draws back a little while the person talks (`drawnBack`), and while the voice
bar's *Mute* is pressed it takes its muted pose (`muted`): the bubble at 45 % opacity, its size kept, with MicOff over the
core in the conversation's ink (`--fg-1`). Muted holds it out of drawn back. A session that does not speak shows none.
`<ChatPresence active level drawnBack muted />` takes whether it is shown, a function returning the loudness now, 0..1, read once
per drawn frame, whether the person is talking and whether the microphone is muted; `useReadAloud` returns `{ speaking, level }` and a spoken reply has
`level()`, the measure of one audio context's analyser that every voice the chat plays goes through. The shadow is cut from
`--chat-ground`, which `.k-chat-main` sets. With reduced motion asked for the bubble and shadow appear and go without moving.
The bubble is the assistant's identity when it speaks, the same on every surface. Its model, `src/chat/speakingPresence.js`, is
the reference another surface runs or ports, held to it by a parity test
(`kgsm-docs/systems/assistant/speech.md`, "The assistant's presence").

**Attachments.** A client with `attachmentLimits()`, `uploadAttachment(blob, name, { onProgress, signal })`
and `attachment(conversationId, id)` (a Promise of a Blob) lets a person attach files: `+` at the
composer's left opens a menu of two pickers, *Picture* (`image/*`, which on a phone is its photos and
camera) and *File* (any file, refused on its chip when it is neither a picture nor text); where the
assistant reads no pictures, `+` opens the file picker at once. *File* is the File System Access picker
(`showOpenFilePicker`) where the browser has it and the chat is not framed by another origin, because
Chrome on Android opens that one as the phone's file browser and an `<input type=file>` as the camera
and the photos alone; elsewhere it is the file input. A file pasted or dropped on the composer is
taken the same way. A picture is shrunk to 2048 pixels on its longer side
in the browser and written as the smaller of PNG and JPEG, under about 3 MB, and is never refused for
its size; a text file is read and counted as the assistant counts it. Each is uploaded as soon as it
is attached, as a chip with its progress, and a file the assistant could not take says why on its
chip. Sent, the message carries its pictures as thumbnails that open full size and its text files as
chips. A reviewed transcript shows its attachments through the site's
`loadReviewAttachment(hostId, conversationId, attachment)`, beside `loadTranscript`, the conversation
named as the site's review listing names it; the client's own is
`reviewAttachment(person, conversationId, attachmentId)`. The rules are `wire-contract.md` §2.2, and the
functions that prepare a file are `prepareAttachment`, `acceptFor`, `textOverLimit` and `sizeLabel`.

A site whose frame has a sidebar can keep the conversation list there: `railTarget` is the element
the list is drawn into, and the chat takes the whole width. `framed` makes the
chat fill an `AppShell`'s main column. When the site shows something other than the chat while the
list stays in view, `onShowConversation` tells it the person opened a conversation, and
`conversationShown` says whether the chat is what is on screen, so the sidebar lights the open one
only then. `listTarget` is a page of the site's own — a phone's tab of conversations — where the same
list is drawn full width, with the open conversation marked. A chat whose list
a site draws elsewhere carries no history popover in its header.

Every chat is drawn one way: on the page's background, the greeting alone in the middle of the empty
conversation, its opening suggestions as a row of chips over a one-row composer, the privacy note
under it, and the send button only once there is something to send. `layout` is where it stands.
`"panel"`, the default, is a panel beside or over a page, with a dock's window buttons and the
conversation list as a popover. `"page"` is the chat as the whole page, as a phone's tab opens it: its
conversation list is a sheet, and while the person writes the site's tab bar gives its room to the
keyboard and the composer rises above it. Give a page `framed` as well, to fill the column edge to
edge.

The header's back arrow, in every layout, leaves a conversation for the empty one, and that is how a
new conversation starts; there is no New chat button. A `docked` chat, panel or page, also carries a
hide button that collapses it into its side of the screen and calls `onClose`; a chat that is the page
itself has none.

**About you, memory, skills, tools and notifications.** The header's options menu (`⋯`), in every layout, holds *Memory*,
*About you* (where the client has `profile()`), *Skills* and *Tools* (where it has `skills()` or `tools()`) and
*Notifications* (as described below) and, with a conversation open, *Delete conversation*, which asks twice. Each
of the pages stands in the conversation's place, which is kept as it was left; the
header names what is open and its back arrow leads out.

- *About you* shows what the person set about themselves that this assistant reads, from `/profile`
  (`AssistantProfile`), where the client has `profile()`: each field with the control of its type (a line
  for text, place and date; a Select for a choice; a time, or a pair for hours; a row per entry for people,
  places and pets), grouped as the assistant groups them. Save sets each changed field with
  `PUT /profile/{key}` and clears an emptied one with `DELETE`; a value the assistant refuses stays open with
  its sentence against it, and the fields it accepted are kept.
- *Memory* shows what this assistant has written down about the person, from `/memories` with its count
  against `/memories/limits`: each memory opens in an editor in the list's place, and Forget, in the
  list or the editor, asks twice. It is the one place a person reads, corrects and forgets what the
  assistant remembers. `MemoryBodyEditor` (a component taking `{ value, onChange, path, readOnly }`,
  lazy if it likes) draws a memory's notes in place of the plain text area, and
  `memoryKeyPlaceholder` is a new memory's example name.
- *Skills* lists what the assistant knows how to do, from `/skills`: each skill by its name made
  readable and the description the assistant reads for it. A skill is used by asking for what it
  describes, so the list offers nothing to press.
- *Tools* lists what the assistant can use on the person's behalf, from `/tools`: each tool by its name
  made readable and the first sentence of its description (the rest is written for the model), with
  "Asks you to confirm first" on a tool that proposes rather than acts.
- *Notifications* lists what the assistant has told the person, with `NotificationList`, from the
  plugin's `/notifications` routes through the client's `request`. It is offered when
  `GET /notifications/kinds` answers with at least one kind; the menu entry carries the unread count and
  the `⋯` button a dot while any is unread. *Mark all read* and *Settings* head the view; a row that
  carries `data.conversationId` opens that conversation, and *Settings* turns the view to
  `NotificationSettings` (the per-kind switches and this browser's push), whose back arrow returns to
  the list.

What the assistant writes down or forgets during a turn follows that turn's answer as an event line,
"Remembered: …" or "Forgot: …", read from the memory card its `remember` or `forget` carries (wire
contract §5) live and from history alike. A memory written offers *Edit*, which opens it in the
memory view; `ChatEventRow` takes that one control as its `action`.

`slots` puts a site's own blocks in the chat's frame, by place: `start` is the empty conversation's
column, `aboveComposer` a row over the composer, `headerActions` buttons in the header and `history`
the head of the conversation list. A slot is a node or a function of the chat's handle, and any
block inside the chat reads the same handle with `useChat()`: the `layout`, whether the conversation
is `empty` and the assistant `usable`, the `conversations`, and `ask(text)` to send a turn,
`draft(text)` to leave words in the composer for the person to finish, `newChat()` and `open(id)`.
A place left empty draws the chat's own blocks, which are exported for a site composing its own:
`ChatGreeting` and `ChatSuggestionChips` (a row, each one sent), with `ChatBlock` to set a site's
block in the column. The chat fetches nothing for a block; the site's block brings its own data.

```jsx
<Chat
  slots={{
    start: (chat) => (
      <>
        <ChatGreeting />
        <ChatBlock><Alerts onPick={(alert) => chat.draft(alert.prompt)} /></ChatBlock>
      </>
    ),
  }} />
```

`ChatCard` is the card a product draws for a call's result or under an answer: an icon tile in a `tone` (neutral, accent,
ok, warn, danger, muted), a title with a `sub` line, a `confidence` mark (confirmed, likely,
possible), and `onOpen` with `openLabel` for the way to the full context, or any `action` node. Its
body is the product's, and `ChatCardRows` / `ChatCardRow` give it the one row grammar every card
shares: `label`, `value`, a `verdict` mark (ok, warn, danger, neutral) and an optional `action`;
leaving out `label` makes a full-width row. In a call's row a card carries the braces that show the raw result,
supplied by the row, so no card asks for them; a card under an answer, or one that is a link, has none.

## The assistant's pages

What a person does around the conversation — finding a conversation — is the same on every site that
hosts an assistant, so the page is here. It names no product:

```jsx
<AssistantChatsPage listRef={setListEl} />          // Chat's `listTarget`, as a page
```

The pages sit at a reading measure (`.k-assistant-page`); `styles/assistant-pages.css` draws it and
what the chat shows in the conversation's place (`.k-assistant-panel`), after `settings.css`.

## Developing

```bash
npm install          # one install at the root links both packages
npm run lint
npm run check:markdown   # the composer's highlighter emits every character exactly once
npm run check:themes     # native controls take the light scheme on exactly the light palettes
npm run check:tokens     # every var() resolves; no literal colour or radius outside tokens.css
npm run check:contrast   # every --on-* ink reads on its fill at 4.5:1 in every palette
npm run check:contract   # theme-contract.json describes tokens.css and every built-in palette
npm run check:palettes   # krystal-check-theme over the package's own tokens.css
npm run check:types      # builds core, then tsc --checkJs over both packages
npm test             # behaviour tests (Vitest, Testing Library, jsdom) in packages/*/test
npm run test:a11y    # axe over every playground section in dark and light (`npx playwright install chromium` once)
npm run test:visual -- --update   # write this machine's baselines (git-ignored), before a change to how something looks
npm run test:visual  # every section at 1280 and 390 in dark, light and a tribute, against those baselines
npm run build        # core, then the chat → packages/*/dist, one ES module per source file
npm run check:exports    # after a build: every module the exports maps promise is there
npm run check:haptics    # lib/haptics.js alone runs the phone's motor
npm run check:theme-authority   # no surface picks a palette or re-values a palette's token
npm run play -- --port 5211   # the documentation: the playground with both packages from source
npm run docs:data    # regenerate the props and token data the documentation reads
npm run build:docs   # build the documentation as a static site, to check that it compiles
```

The documentation's props tables are generated from the JSDoc beside each component, by
`scripts/docs-props.mjs` through the TypeScript compiler (`node scripts/docs-props.mjs --missing` lists
the props that have no description), and its token reference from `tokens.css` and
`theme-contract.json`. `playground/docs/pages.js` lists the pages, `playground/docs/behaviour.js`
holds each page's keyboard and screen-reader table, and `docs/*.md` are the guides.

Publishing is per package, from its directory: `npm publish -w @thekrystalship/krystal`, then
`-w @thekrystalship/krystal-chat` (each builds first through `prepack`; a published version is
permanent). `npm publish --tag dev` is a prerelease.

Iterate with prerelease versions (`0.2.0-dev.1`, `-dev.2`, …) and bump each consumer's pins to the
one it was checked against. The chat's peer on core is the same version as its own.
