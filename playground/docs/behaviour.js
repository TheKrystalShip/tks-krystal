// What each interactive page documents for keyboard and screen-reader use, read from the component's
// header comment and its markup: the keys that do something, the roles and labels it sets. A page with
// no entry here is static content or draws only native elements, and shows its header comment alone.
// { keys: [[key, effect]], semantics: [line] }

export const BEHAVIOUR = {
  sortable: {
    keys: [
      ["Enter, Space (on the handle)", "Lifts the row into Move mode"],
      ["ArrowUp, ArrowDown (Move mode)", "Carry the row one place; the page's own use of the arrows is held back"],
      ["Enter, Space (Move mode)", "Drops the row and reports the move"],
      ["Escape (Move mode, or a drag)", "Puts the row back where it started and reports nothing; a television's Back sends Escape"],
    ],
    semantics: [
      "A `ul` named by `label`. The handle is a `<button>` named by `handleLabel` (\"Move NAME\") with `aria-pressed` while its row is held.",
      "A status line (`role=\"status\"`) says when a row is lifted, carried, dropped or returned, in the words of `messages`.",
      "A drag is a pointer's; Move mode is the same move for a keyboard, a screen reader and a television, through `startMove` in `renderItem`.",
    ],
  },
  button: {
    keys: [
      ["Enter, Space", "Press the button; an `href` renders a link, which Enter follows"],
      ["Tab", "Moves to the next control; a disabled or busy button is skipped"],
    ],
    semantics: [
      "A native `<button>` (`type=\"button\"` by default), or an `<a>` when `href` is set, with `aria-disabled` when it is disabled.",
      "`pressed` sets `aria-pressed`. `busy` keeps the label and swaps the icon for a spinner.",
      "An IconButton has no words, so `label` is required: it is the accessible name and the tooltip, which keyboard focus shows too.",
    ],
  },
  input: {
    keys: [
      ["Tab", "Moves into and out of the field"],
      ["Enter (PasswordInput reveal button)", "Reveals or hides what is typed; focus stays in the input"],
    ],
    semantics: [
      "Native `<input>` and `<textarea>` elements; every native attribute reaches them, `aria-*` included, and the ref reaches the element.",
      "`invalid` sets `aria-invalid`. PasswordInput's reveal button is named by `revealLabel`.",
    ],
  },
  field: {
    keys: [],
    semantics: [
      "The frame is a `<label>`, so a click on the words reaches the control without an id.",
      "`hintId` and `errorId` name the hint and the error line for the control's `aria-describedby`. A frame with `group` becomes a labelled group.",
    ],
  },
  checkbox: {
    keys: [
      ["Space", "Toggles a Checkbox or a Toggle"],
      ["Tab", "Moves to the next control"],
    ],
    semantics: [
      "Checkbox is a native checkbox inside its `<label>`. Toggle is `role=\"switch\"` with `aria-checked`, named by `label` when its words sit elsewhere.",
      "A Toggle takes effect when it is flipped, so no Save follows it.",
    ],
  },
  select: {
    keys: [["Enter, Space, arrows", "As a native `<select>`: the browser's own picker"]],
    semantics: ["A native `<select>`: value, `onChange(event)`, `disabled` and `aria-*` behave as on a plain select."],
  },
  combobox: {
    keys: [
      ["Typing", "Opens the list and moves the highlight to the first match"],
      ["ArrowDown, ArrowUp", "Move the highlight, opening the list first"],
      ["Alt+ArrowDown", "Opens the list without moving"],
      ["Enter", "Picks the highlighted option; never submits a form while the list is open"],
      ["Escape", "Closes the list, then clears the field"],
      ["Tab", "Closes the list and moves on"],
    ],
    semantics: [
      "The editable combobox with a listbox popup. The input keeps focus; the highlighted option is named by `aria-activedescendant`.",
      "Leaving the field puts the chosen option's label back in it.",
    ],
  },
  "date-time-picker": {
    keys: [
      ["Enter, Space", "On the field: open the picker, focused on the chosen day (else today, else the first day that can be picked)"],
      ["Tab", "Through the picker: the month buttons, the day, the time fields, the times, Clear and Done"],
      ["Escape", "Close the picker and leave the value as it was"],
    ],
    semantics: [
      "The field is a button with `aria-haspopup=\"dialog\"` and `aria-expanded`; a Field's label names it. The picker is a non-modal dialog (a Popover) on a desktop and a modal one (a Drawer) on a phone, named by `title`.",
      "Done hands the draft over and returns focus to the field; Escape and a press outside hand nothing over. Times outside `min` and `max` are disabled buttons.",
    ],
  },
  calendar: {
    keys: [
      ["Tab", "One stop, on the chosen day, else today, else the first day that can be picked"],
      ["ArrowLeft, ArrowRight", "The day before or after, into the next month where it leads"],
      ["ArrowUp, ArrowDown", "The same weekday a week before or after"],
      ["Home, End", "The first or last day of the week"],
      ["PageUp, PageDown", "The same day a month before or after; with Shift, a year"],
      ["Enter, Space", "Pick the focused day"],
    ],
    semantics: [
      "A `table` with `role=\"grid\"`, named by the month; the weekday headers carry the whole name in `abbr`. Each day is a button named by its whole date, in a cell that is `aria-selected` when it is the chosen day; today is `aria-current=\"date\"`.",
      "A day outside `min` and `max` is `aria-disabled` and stays focusable, so the arrows cross it.",
    ],
  },
  "time-grid": {
    keys: [
      ["Tab", "One stop, on the chosen time, else the first that can be picked"],
      ["ArrowLeft, ArrowRight", "The time before or after"],
      ["ArrowUp, ArrowDown", "The nearest time in the row above or below"],
      ["Home, End", "The first or last time"],
      ["Enter, Space", "Press the focused time"],
    ],
    semantics: [
      "A `group` named by `label`, of buttons with `aria-pressed`; a time ruled out by `min`, `max` or `disable` is a disabled button.",
    ],
  },
  "time-input": {
    keys: [
      ["Digits", "Type into the field; a full field, or a first digit that can start nothing longer, moves on to the minutes"],
      [": or .", "From the hours to the minutes"],
      ["ArrowUp, ArrowDown", "Step the field, the minutes by `minuteStep`, wrapping round the clock"],
      ["Backspace", "In empty minutes, back to the hours"],
    ],
    semantics: [
      "A `group` named by `label` holding two `spinbutton` fields named by `fieldLabels`, each with `aria-valuemin`, `aria-valuemax` and `aria-valuenow`.",
    ],
  },
  "option-list": {
    keys: [
      ["Tab", "Moves to the group; one stop on the chosen row of a single choice"],
      ["Arrows", "Move a single choice between rows"],
      ["Space", "Chooses a row, or checks one in a multiple choice"],
    ],
    semantics: [
      "Every row holds a real `<input>` inside its `<label>`, so a click on the words reaches it and a screen reader names it.",
      "A single choice is a `radiogroup` and a multiple one a `group`; `label` names it when its heading is drawn elsewhere.",
    ],
  },
  "radio-group": {
    keys: [
      ["Tab", "One stop, on the chosen option"],
      ["ArrowRight, ArrowLeft", "Next or previous option, chosen at once (ArrowDown, ArrowUp in a vertical group); the cross-axis arrows are the page's"],
      ["Arrows on a television", "Spatial focus's: they reach each option without choosing it"],
      ["Enter, Space", "Choose the focused option"],
    ],
    semantics: [
      "`role=\"radiogroup\"` of `role=\"radio\"` buttons with `aria-checked`; `label` names the group.",
      "A swatch option has no words, so its `label` is its accessible name and hover hint. The `picker`'s ColorInput is a native colour input named by `picker`, outside the arrow order.",
      "With `autoFocus`, a Dialog or any Modal opening around the group puts focus on the chosen option, or on the first enabled one with nothing chosen.",
    ],
  },
  slider: {
    keys: [
      ["ArrowRight, ArrowUp", "Up by `step`"],
      ["ArrowLeft, ArrowDown", "Down by `step`"],
      ["PageUp, PageDown", "By a tenth of the range"],
      ["Home, End", "To the ends"],
      ["ArrowUp, ArrowDown", "On a page marked `data-tv`: left to spatial focus, which moves to the control above or below"],
    ],
    semantics: [
      "`role=\"slider\"` with `aria-valuemin`, `aria-valuemax`, `aria-valuenow` and `aria-valuetext` (the words `format` returns). The thumb is the one tab stop.",
    ],
  },
  progress: {
    keys: [],
    semantics: [
      "Meter is a `role=\"progressbar\"` with `aria-valuenow` and `aria-valuetext`, named by `label`; its segments speak each part's label and share.",
      "Spinner is hidden from assistive technology unless it has a `label`, then it is a `status`. Skeleton is `aria-hidden`.",
    ],
  },
  "task-list": {
    keys: [],
    semantics: [
      "TaskList is a list whose rows speak their standing (`labels`) ahead of their words; its marks are hidden, so the standing is never colour or a glyph alone.",
      "SegmentBar is a `role=\"progressbar\"` of the success segments out of all of them, named by `label`.",
    ],
  },
  "status-dot": {
    keys: [],
    semantics: ["A `role=\"img\"` named by `label`: the state is always said in words, never by colour alone."],
  },
  tabs: {
    keys: [
      ["ArrowRight, ArrowLeft", "Move to the next or previous tab (ArrowDown, ArrowUp for a vertical list); with `activation=\"auto\"` the tab is chosen at once"],
      ["Home, End", "First and last tab"],
      ["Enter, Space", "Choose the focused tab when `activation=\"manual\"`"],
      ["Tab", "From the tab list into the chosen panel"],
      ["Arrows on a television", "Spatial focus's: they reach each tab, and OK chooses it"],
    ],
    semantics: [
      "`role=\"tablist\"` named by `label`, `role=\"tab\"` with `aria-selected` and `aria-controls`, `role=\"tabpanel\"` labelled by its tab.",
    ],
  },
  "sub-tabs": {
    keys: [["Tab, Enter, Space", "Buttons in a labelled strip; at phone width the strip is a `<select>`"]],
    semantics: ["A labelled group of buttons on a wide screen and a native select on a phone."],
  },
  disclosure: {
    keys: [
      ["Enter, Space", "Open or close the summary"],
      ["ArrowDown, ArrowUp", "Next or previous summary in an Accordion, with wrap"],
      ["Home, End", "First and last summary in an Accordion"],
    ],
    semantics: [
      "The summary is a button with `aria-expanded` and `aria-controls`; the content is a `role=\"region\"` the summary labels.",
    ],
  },
  pagination: {
    keys: [["Tab, Enter", "Each page is a button; the current one carries `aria-current`"]],
    semantics: ["A labelled navigation; `aria-current=\"page\"` on the current page. Pages are 0-indexed in props and 1-indexed in labels."],
  },
  breadcrumbs: {
    keys: [["Tab, Enter", "Every crumb but the last is a real link: middle-click and copy-link work"]],
    semantics: ["A labelled navigation; the last crumb carries `aria-current`. A string label is also the crumb's `title`."],
  },
  rail: {
    keys: [
      ["Tab", "Tabbing to an off-screen card scrolls it into view"],
      ["Shift+wheel, trackpad", "Scroll the shelf sideways"],
    ],
    semantics: ["A labelled `role=\"group\"`; the arrows are buttons that call `scrollBy`."],
  },
  "poster-card": {
    keys: [
      ["Tab", "Moves to the name, which opens the thing, then to the play button and the controls on the poster"],
      ["Enter, Space", "Opens the thing from the name; plays from the play button"],
    ],
    semantics: [
      "An `article` whose heading holds the one button that opens the thing, stretched over the whole card; the poster's controls stand above it.",
      "The play button is named by the action and the thing (\"Resume Superstore\"), shown on a desktop pointer's hover and on keyboard focus anywhere in the card.",
    ],
  },
  shelf: {
    keys: [
      ["Tab", "Tabbing to an off-screen item scrolls it into view"],
      ["Shift+wheel, trackpad, swipe", "Scroll the row sideways"],
    ],
    semantics: [
      "A `region` named by its heading; the row is a `role=\"group\"` named by the same heading.",
      "The arrows are buttons that call `scrollBy`, drawn for a desktop pointer while the row overflows; the one at the end the row stands at is disabled.",
    ],
  },
  table: {
    keys: [
      ["Tab", "Moves through sortable headers, interactive cells and row actions"],
      ["Enter, Space", "Sorts a header; opens a row that has `onRowOpen` or `rowHref`"],
    ],
    semantics: [
      "A real `<table>` with the roles stated outright (`table`, `rowgroup`, `row`, `columnheader`, `cell`) so they hold when a phone lays rows out as cards.",
      "A sortable header holds a button and carries `aria-sort`. An unknown value is drawn as an explicit dash, read aloud as \"unknown\".",
    ],
  },
  list: {
    keys: [["Tab, Enter", "A row with `onOpen` or `href` is one control; its actions are separate stops"]],
    semantics: ["`selected` marks the row's title control with `aria-current`. A disabled row blocks `onOpen`."],
  },
  card: {
    keys: [["Tab, Enter", "A card with `onOpen` or `href` opens as a whole; its `actions` are their own targets"]],
    semantics: ["The title (or `label`, when there is no head) becomes the button or link; `selected` carries `aria-current`."],
  },
  dialog: {
    keys: [
      ["Escape", "Closes the topmost dialog only, unless `canClose` is false"],
      ["Tab, Shift+Tab", "Cycle inside the dialog; focus is trapped"],
      ["Enter", "In a field of a dialog drawn `as=\"form\"`, submits it"],
    ],
    semantics: [
      "`role=\"dialog\"` with `aria-modal`, named by its `title` (or `label`). Focus moves in on open and returns to the opener on close; the page behind is inert.",
      "A press on the scrim closes it, held off by `canClose`.",
    ],
  },
  "form-dialog": {
    keys: [
      ["Enter", "In a field, submits the form"],
      ["Escape", "Cancels; held while the form is submitting"],
    ],
    semantics: ["A Dialog that is a `<form>` (`noValidate`): the handle's rules judge, the foot's Cancel and submit buttons are held while a submission runs."],
  },
  steps: {
    keys: [
      ["Tab", "Moves between the steps"],
      ["Enter, Space", "Chooses the step"],
    ],
    semantics: [
      "A `<nav>` named by `label` holding one native button per step; the current one has `aria-current=\"step\"`.",
      "A dot has no words, so it is named by its step's `label`.",
    ],
  },
  story: {
    keys: [
      ["ArrowRight, ArrowLeft", "The next or the previous slide, wherever focus is in the story; a television's remote sends them. Back from the first slide starts its time over"],
      ["Space", "Holds the story still or lets it move on; on a control inside the story, the control's own"],
      ["Escape", "Calls `onClose`"],
      ["Tap or click", "On the left third of the slide, the previous slide; anywhere else, the next. A press on a link, a button, a field, a label, `role=\"button\"` or anything marked `data-story-interactive` is that element's"],
      ["Press and hold", "Holds the story still until it is let go; a hold is not a tap"],
      ["Swipe down", "On a touch screen, calls `onClose`"],
    ],
    semantics: [
      "The root is a region named by `label` with `aria-roledescription=\"story\"`; focus moves to it when it mounts, and back to it when the element focused in a slide goes away with the slide.",
      "Each slide is a `group` named by its own `label` with `aria-roledescription=\"slide\"`; the segments are hidden from a screen reader, and a status (`role=\"status\"`) says \"Slide 2 of 5: <label>\" as the slide changes.",
      "The pause button is named Pause or Play, the close button Close and the step buttons Previous slide and Next slide. Nothing moves on by itself under reduced motion or with `autoAdvance` false, and then no pause button is drawn.",
    ],
  },
  "search-field": {
    keys: [
      ["Enter", "In the input, submits: `onSubmit` receives the text"],
      ["Tab", "Moves from the input to the actions and the submit button"],
    ],
    semantics: ["A `<form role=\"search\">`; the input is named by `label`, or the placeholder."],
  },
  "filter-drawer": {
    keys: [
      ["Enter / Space", "On the button, opens and closes the drawer; on an option, picks it or lets it go"],
      ["Escape", "Closes the drawer and returns focus to the button; on a television, Back does this through `back()`"],
      ["Enter", "In a tokens field, adds the word without submitting the search"],
      ["Tab", "Moves through the sections' options in order"],
    ],
    semantics: [
      "The button names the drawer and its count (`aria-expanded`, `aria-controls`); each option is a button with `aria-pressed`.",
      "Each section is a `group` named by its heading; a phone's folding row has `aria-expanded`, and a toggle is a `switch`.",
      "A sort's orders are buttons with `aria-pressed` like any option; the button's count and its name never include the order.",
      "It stays open while options are picked and closes on a press outside it or on the field's search.",
      "`onOpenChange(open)` tells the page each time it opens and closes; the page needs nothing else to know it is open.",
    ],
  },
  "tab-dock": {
    keys: [
      ["Enter / Space", "On the handle, opens and closes the sheet; on a tab or a tile, goes to its page, or in edit mode chooses the slot or puts the page there"],
      ["Escape", "Closes the sheet and returns focus to the handle"],
      ["Tab", "Moves through the bar, then the sheet's head and tiles while it is open"],
    ],
    semantics: [
      "The bar is a `<nav>` named by `label` holding one native button per tab; the current page's tab has `aria-current=\"page\"`, and on a page that is not on the bar no tab has it.",
      "The handle names the sheet and says whether it is open (`aria-expanded`, `aria-controls`).",
      "The sheet is a `dialog` named by its title; each section is a `group` named by its heading. Opened, focus goes to the current page's tile, else the first; closed, focus returns to the handle.",
      "In edit mode Home carries a lock named by `strings.locked` and its tile is disabled; a page on the bar carries a dot named by `strings.onBar`.",
      "A drag from the bar, a long-press on a tab and a drag down on the sheet's head are touch, pen and mouse gestures with no key of their own; the handle, Edit and the tiles do everything they do.",
      "While the sheet is drawn `document.body` carries `data-tabdock-open`.",
    ],
  },
  chat: {
    keys: [
      ["Enter / Space", "On the changes row, opens and closes the changes sheet; on an undecided change or edit in the answer, opens the sheet at it; on a decided one, shows or hides its diff"],
      ["Enter / Space", "On a report among several, shows or hides what it says; on \"5 more\" under a wake's quote, shows the rest"],
      ["Escape", "Closes the changes sheet and returns focus to the row"],
      ["Enter / Space", "On the card of a past conversation, opens it at the turn"],
    ],
    semantics: [
      "The card of a past conversation is one button named by its title, the day and what was said there; one deleted since is no control.",
      "Several reports in one message are a list, each a button (`aria-expanded`, `aria-controls`) named by how its run ended, the sub-agent and the start of what it says. A run that ended with its answer is said by its mark's name, Reported; any other also in words beside the name.",
      "The button that shows the rest of a wake's quote goes once it is pressed, and focus moves to the quote.",
      "A proposal's Confirm, Decline and Cancel are icon buttons named by their labels; Confirm is armed by its first press and runs on its second, and focus moves to Cancel while it is armed.",
      "A change in the answer is one button: undecided, it opens the changes sheet (`aria-haspopup=\"dialog\"`); decided, it shows its diff (`aria-expanded`). How it ended follows it as text, and an undo running is a `status`.",
      "The changes row names how many changes are undecided and says whether the sheet is open (`aria-expanded`, `aria-controls`); its handle is a second way to the same press, hidden from assistive technology. Keep all and Undo all are icon buttons beside it.",
      "The sheet is a `dialog` named Changes; each change is a `group` named by its title, holding its diff (a `group` named for what it edited) and its own Keep and Undo. Opened, focus goes to the change it opened at, else the first; closed, focus returns to the row.",
      "A diff's removed and added lines carry their mark's name; the line numbers are text beside them.",
    ],
  },
  "confirm-dialog": {
    keys: [["Escape", "Cancels; held while the confirmation is working"]],
    semantics: ["A Dialog: the confirm is a danger Button with the dialog's icon, and `busyLabel` replaces its label while it works."],
  },
  drawer: {
    keys: [
      ["Escape", "Closes the topmost overlay only"],
      ["Tab, Shift+Tab", "Cycle inside the sheet; focus is trapped"],
      ["Pull down (touch)", "Dismisses a bottom sheet from its handle"],
    ],
    semantics: ["`role` is `dialog` (default), `alertdialog` or `menu`; `aria-modal` is set for the dialogs only."],
  },
  popover: {
    keys: [
      ["Enter, Space", "On the trigger: toggles the panel"],
      ["Escape", "Closes it and returns focus to the trigger; an enclosing dialog stays open"],
      ["Tab past either end", "Closes it and leaves focus on the trigger"],
    ],
    semantics: [
      "The trigger carries `aria-haspopup=\"dialog\"`, `aria-expanded` and `aria-controls`; the panel is a `role=\"dialog\"` named by `label` or `title`. Focus moves to its first control on open.",
    ],
  },
  tooltip: {
    keys: [
      ["Focus", "Shows the tip"],
      ["Escape", "Hides the tip and leaves Escape to any layer around it"],
    ],
    semantics: ["`role=\"tooltip\"`, tied to its trigger by `aria-describedby` while it shows. A touch never shows it."],
  },
  "selection-toolbar": {
    keys: [
      ["Escape", "Hides the bar and clears the selection"],
      ["Tab", "Reaches the bar's buttons from the page, as a toolbar after the selection"],
    ],
    semantics: [
      "`role=\"toolbar\"` named by `label`. A press on the bar takes no focus, so the words stay selected while their command runs.",
    ],
  },
  menu: {
    keys: [
      ["Enter, Space, ArrowDown", "On the trigger: open with the first item focused"],
      ["ArrowUp", "On the trigger: open on the last item"],
      ["Arrows", "Move between items, with wrap"],
      ["Home, End", "First and last item"],
      ["A typed letter", "Next item whose label starts with what was typed"],
      ["Enter, Space", "Select the item"],
      ["Escape", "Close and return focus to the trigger"],
      ["Tab", "Close and move on from the trigger"],
    ],
    semantics: [
      "The WAI-ARIA menu button pattern: items take focus by script, so Tab never walks through them. A disabled item stays visible, is skipped by the arrows and is announced as disabled.",
    ],
  },
  toolbar: {
    keys: [["Tab", "Each control is its own stop"]],
    semantics: ["Every control is labelled; a sort direction and a filter group are named by their label."],
  },
  toasts: {
    keys: [],
    semantics: ["The stack is a live region (`aria-live`); an error toast has `role=\"alert\"` and the others `role=\"status\"`."],
  },
  notifications: {
    keys: [
      ["Enter / Space", "Opens the focused row, where it has a link"],
      ["Escape", "Closes the tray and returns focus to its opener"],
    ],
    semantics: ["A row with a link is a button; an unread row carries an \"Unread\" mark. The popover is a non-modal dialog and the phone drawer a modal one."],
  },
  notice: {
    keys: [],
    semantics: ["A danger notice has `role=\"alert\"` and is announced; the others carry no live role."],
  },
  "app-shell": {
    keys: [
      ["Tab", "Sidebar items are links or buttons; the collapsed rail keeps their labels"],
      ["Swipe from the edge (phone)", "Opens the drawer"],
    ],
    semantics: ["The sidebar and the tab bar are labelled navigations; the active item carries `aria-current`."],
  },
  "copy-field": {
    keys: [["Tab, Enter", "The copy button sits in the suffix"]],
    semantics: ["`label` names the copy button; `onCopied(value)` runs after a copy that worked."],
  },
  avatar: {
    keys: [],
    semantics: ["Hidden from assistive technology unless `label` names it; `statusLabel` says what the status dot means."],
  },
  verdict: {
    keys: [
      ["Tab", "Moves between the two options"],
      ["Enter, Space", "Presses the focused option: the next value is its own, or 0 when it is the lit one"],
    ],
    semantics: [
      "A `role=\"group\"` named by `label` holding two buttons, each `aria-pressed` while lit and named by its label (the lit form while pressed).",
      "A `value` of `undefined` is a verdict not known: both buttons are disabled and unpressed.",
    ],
  },
  review: {
    keys: [
      ["Tab, Enter", "A review with `onOpen` is one button, named by `label`; its `actions` are their own targets"],
      ["Enter, Space (on concealed words)", "Opens or closes the cover, a Disclosure"],
    ],
    semantics: [
      "An `article` by default. The rating is a `role=\"img\"` named by `ratingLabel` (\"8 out of 10\"); the drawn digits are hidden from assistive technology.",
      "Concealed words sit in a Disclosure whose summary is `concealLabel`; on a review with `onOpen` they are covered by plain text and read where opening leads.",
      "`moreLabel` is drawn only when a clamped body overflows on a review that opens, and is hidden from assistive technology: the open button says the same.",
    ],
  },
  "rating-summary": {
    keys: [],
    semantics: ["The mean is a `role=\"img\"` named by `valueLabel` (\"7.5 out of 10\"); with no ratings `emptyLabel` stands in its place."],
  },
  stepper: {
    keys: [
      ["Tab", "Moves between the minus, the field (when `typed`), the plus and the amounts"],
      ["Enter, Space", "Presses a button"],
      ["ArrowUp, ArrowDown", "In the typed field, steps the value by `step`"],
      ["Enter, blur", "In the typed field, settles what was typed: a whole number outside the range goes to the nearest bound, anything else back to the value"],
    ],
    semantics: [
      "A `role=\"group\"` named by `label`; the buttons are named \"label: less\" and \"label: more\" (`labels`), and the typed field by `label`.",
      "A button that could change nothing, because the value stands at its bound, is disabled. `onChange` always receives a number inside `min` and `max`.",
      "The typed field holds what is typed, an empty field included, and calls `onChange` only for a whole number inside the range; a number outside it marks the field `aria-invalid` until it is settled.",
    ],
  },
  pips: {
    keys: [],
    semantics: ["One `role=\"img\"` named \"label: n of max\" (the word between the numbers is `labels.of`); the pips are never read one by one, and a lit pip is never the only way the count is told."],
  },
  "tree-list": {
    keys: [["Tab", "Moves between the controls each row brings"]],
    semantics: [
      "A `role=\"group\"` named by `label`, holding nested lists: a line is one list, and a branch is a list inside the item of the record it grew from.",
      "The spine is drawn and never spoken. A record that starts a branch says in its own row what it came from, through `row(branch)`.",
    ],
  },
  "turn-order": {
    keys: [
      ["Tab", "Moves between the rows, a gauge that opens, the members and the controls under a row"],
      ["Enter, Space", "With `onOpen`, opens the entry or member; with `onOpenSub`, the gauge"],
    ],
    semantics: [
      "An ordered list; the entry acting now carries `aria-current`, and the strip's first chip does.",
      "Every callback receives the `id` the site gave; a member's also receives its group's.",
      "An entry with no figure shows a dash and says \"Not rolled\" (`labels.unrolled`) to a screen reader. A button for a gauge is named \"name: subOpens\".",
    ],
  },
  "ready-list": {
    keys: [["Tab", "Moves between the seats that open and the controls each seat brings"], ["Enter, Space", "With `onOpen` on a seat, opens it"]],
    semantics: ["A list named by `label`, a seat to an item. Every standing is said in a word of `labels`; the avatar's check and ring only repeat it."],
  },
  "qr-code": {
    keys: [],
    semantics: ["One `role=\"img\"` named by `label`. What it holds is not spoken: the page says it beside the code."],
  },
  bands: {
    keys: [["Tab, Enter", "With `onOpen`, each item is a button"]],
    semantics: ["Each band is a region named by its name; `onOpen` receives the item's `id` and the band's key. A dim item is drawn quieter and italic."],
  },
  kbd: {
    keys: [],
    semantics: ["A chord is a `kbd` of `kbd` keys, so a screen reader announces each key and the separator as text."],
  },
  "stat-tile": {
    keys: [["Tab, Enter", "A tile with `onOpen` is one button"]],
    semantics: ["An unmeasured value is drawn as an explicit dash, never a zero."],
  },
  "theme-picker": {
    keys: [["Tab, Enter", "Each theme is a button; the label sits outside the swatch and renders in the applied theme"]],
    semantics: ["The chosen theme's button carries `aria-pressed`."],
  },
  tv: {
    keys: [["Arrows, Enter", "A site's navigator moves focus between parts; `useSpatialFocus` reads where they are"]],
    semantics: ["A TvCard is a link named by `label`; every other prop reaches the link."],
  },
};
