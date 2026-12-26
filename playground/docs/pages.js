// The documentation's page list: one page per component (or per set of parts that are used
// together), grouped the way the README's "What is in it" table groups them.
//   id        the hash route, #/<id>
//   exports   the names whose generated API the page shows, from the packages' index.js
//   summary   what it is for; versus, when to use it instead of a neighbour
//   examples  keys into docs/examples.jsx: the live examples the page draws

export const GROUPS = [
  "Controls", "Choices and navigation", "Labels and data", "Cards and lists", "Forms and page furniture",
  "Overlays", "Page patterns", "The frame", "Telling a person", "Television", "State and helpers", "The assistant chat",
];

export const PAGES = [
  // Controls
  {
    id: "button", name: "Button", group: "Controls", exports: ["Button", "IconButton"], examples: ["button", "icon-button"],
    summary: "The one push button every site draws; its variant says how loud it is, never what it does.",
    versus: "IconButton for an icon with no words. A link that should read as prose is Button variant link; a navigation to another page is an `href`.",
  },
  {
    id: "input", name: "Input, Textarea, PasswordInput", group: "Controls", exports: ["Input", "Textarea", "PasswordInput"],
    examples: ["input", "password-input"],
    summary: "Single-line and multi-line text fields in one size ladder shared with Button, with a prefix, a suffix and a mono face.",
    versus: "Field wraps one in a label, hint and error. Select and Combobox pick from options instead of typing.",
  },
  {
    id: "field", name: "Field", group: "Controls", exports: ["Field"], examples: ["field"],
    summary: "One labelled control: the label, the control, then a hint or an error.",
    versus: "FormField binds a Field to a useForm handle by name; use Field when the value lives in the site's own state.",
  },
  {
    id: "checkbox", name: "Checkbox and Toggle", group: "Controls", exports: ["Checkbox", "Toggle"], examples: ["checkbox"],
    summary: "A checkbox for one choice that is submitted with a form, and a switch for one that takes effect when it is flipped.",
    versus: "A Toggle has no Save after it; a Checkbox waits for the form. A set of exclusive choices is RadioGroup or OptionList.",
  },
  {
    id: "select", name: "Select", group: "Controls", exports: ["Select"], examples: ["select"],
    summary: "A native select drawn the same on every browser, in field, inline and chip variants.",
    versus: "Combobox when the list is long enough to filter; OptionList or RadioGroup when the choices should be visible at once.",
  },
  {
    id: "combobox", name: "Combobox", group: "Controls", exports: ["Combobox"], examples: ["combobox"],
    summary: "A text field that filters a list of options and picks one: the editable combobox with a listbox popup.",
    versus: "Select for a short fixed list. A site that searches a server passes `inputValue` and `onInputChange`.",
  },
  {
    id: "date-time-picker", name: "DateTimePicker and DatePicker", group: "Controls", exports: ["DateTimePicker", "DatePicker"], examples: ["date-time-picker"],
    summary: "A field that shows a moment or a day and opens a picker for it: a Popover on a desktop, a bottom Drawer on a phone.",
    versus: "Calendar, TimeGrid and TimeInput are the parts, for a page that lays a picker out in the open. DatePicker picks a day in one press; DateTimePicker waits for Done.",
  },
  {
    id: "calendar", name: "Calendar", group: "Controls", exports: ["Calendar"], examples: ["calendar"],
    summary: "One month as a grid of days to pick a date from, inside a range, with marked days and today ringed.",
    versus: "DatePicker puts it behind a field; use Calendar when the month stays on the page.",
  },
  {
    id: "time-grid", name: "TimeGrid", group: "Controls", exports: ["TimeGrid"], examples: ["time-grid"],
    summary: "Times of day as a grid of buttons, one or several chosen, from the next step after now when nothing else is said.",
    versus: "TimeInput for a time typed to the minute; TimeGrid for times on a step, seen at once.",
  },
  {
    id: "time-input", name: "TimeInput", group: "Controls", exports: ["TimeInput"], examples: ["time-input"],
    summary: "A time of day typed as hours and minutes on the 24-hour clock, each a spin button.",
    versus: "TimeGrid shows times on a step to press; DateTimePicker holds a TimeInput beside its Calendar.",
  },
  {
    id: "option-list", name: "OptionList", group: "Controls", exports: ["OptionList"], examples: ["option-list"],
    summary: "Choices as full-width rows in one bordered group, the whole row the hit target; single or multiple.",
    versus: "RadioGroup is the compact single choice for a handful of short labels; OptionList is the form field with detail and asides.",
  },
  {
    id: "radio-group", name: "RadioGroup", group: "Controls", exports: ["RadioGroup", "ColorInput"], examples: ["radio-group"],
    summary: "A small single choice drawn inline or stacked, each option a button with role radio.",
    versus: "OptionList for longer labels with detail; Tabs for choices that switch panels; Select for many options.",
  },
  {
    id: "slider", name: "Slider", group: "Controls", exports: ["Slider"], examples: ["slider"],
    summary: "One number picked along a line, with marks, a formatted readout and a final-value callback for a drag.",
  },
  {
    id: "progress", name: "Meter, Spinner, Skeleton", group: "Controls", exports: ["Meter", "Spinner", "Skeleton"], examples: ["meter"],
    summary: "A bar that fills to a measured value, a spinner for work with no measure, and a placeholder block for content on its way.",
    versus: "Meter when the amount is known (it can be split into segments); Spinner when it is not; Skeleton for the shape of what will arrive.",
  },
  {
    id: "stepper", name: "Stepper", group: "Controls", exports: ["Stepper"], examples: ["stepper"],
    summary: "A whole number changed by amounts: down and up by one, the amounts a site offers, or typed, inside a minimum and a maximum.",
    versus: "Slider for a value along a range picked by position; Input for a number that is a form field of its own with no steps.",
  },
  {
    id: "pips", name: "Pips", group: "Controls", exports: ["Pips"], examples: ["pips"],
    summary: "A small count lit out of a few, one mark each, spoken as one image with its label and \"n of max\".",
    versus: "SegmentBar for progress through things each in a tone of its own; Meter for a share of a whole.",
  },
  {
    id: "task-list", name: "TaskList, SegmentBar", group: "Controls", exports: ["TaskList", "SegmentBar"], examples: ["task-list"],
    summary: "A list of things to do with where each one stands, told apart by mark and by words, and a bar with one segment per thing.",
    versus: "Meter when the amount is a measured share of a whole; SegmentBar when it is a count of a few discrete things; Steps to move between steps.",
  },
  {
    id: "status-dot", name: "StatusDot", group: "Controls", exports: ["StatusDot"], examples: ["status-dot"],
    summary: "A lit dot that says a state by tone and, always, in words.",
    versus: "Pill for a label that stands on its own; StatusDot sits beside a name and can pulse for live.",
  },
  {
    id: "provider-button", name: "ProviderButton", group: "Controls", exports: ["ProviderButton", "ProviderMark", "providerLabel"], examples: ["provider-button"],
    summary: "A sign-in provider's mark and name, and a button carrying them.",
  },

  // Choices and navigation
  {
    id: "tabs", name: "Tabs", group: "Choices and navigation", exports: ["Tabs", "TabList", "Tab", "TabPanel"], examples: ["tabs"],
    summary: "In-page panels behind a row of tabs: the WAI-ARIA tabs pattern, underline or segmented.",
    versus: "SubTabs switches sections whose content the site renders itself and becomes a select at phone width; Tabs owns the panels and their ARIA wiring.",
  },
  {
    id: "steps", name: "Steps", group: "Choices and navigation", exports: ["Steps"], examples: ["steps"],
    summary: "Where somebody is in a sequence they can move around in: a numbered rail with each step's answer, or small dots.",
    versus: "Tabs when each step is a panel the package should wire; CarouselPager for slides that turn by themselves.",
  },
  {
    id: "sub-tabs", name: "SubTabs", group: "Choices and navigation", exports: ["SubTabs"], examples: ["sub-tabs"],
    summary: "The in-page section switcher: a button strip on a wide screen and a select on a phone.",
    versus: "Tabs when the package should render the panels.",
  },
  {
    id: "breadcrumbs", name: "Breadcrumbs", group: "Choices and navigation", exports: ["Breadcrumbs"], examples: ["breadcrumbs"],
    summary: "A one-line trail of real links above a page that ellipsizes at phone width.",
  },
  {
    id: "pagination", name: "Pagination", group: "Choices and navigation", exports: ["Pagination", "paginationWindow", "useDebouncedValue"], examples: [],
    summary: "A page navigator for server-paginated lists whose total is unbounded.",
  },
  {
    id: "disclosure", name: "Disclosure and Accordion", group: "Choices and navigation", exports: ["Disclosure", "Accordion"], examples: ["disclosure"],
    summary: "A summary that opens its content, and a group of them where arrow keys move between the summaries.",
  },
  {
    id: "rail", name: "Rail", group: "Choices and navigation", exports: ["Rail"], examples: [],
    summary: "A horizontal, scroll-snapped row inside a card, so one row reaches a whole collection.",
    versus: "Shelf for the same row on the page itself, without a frame.",
  },
  {
    id: "shelf", name: "Shelf", group: "Choices and navigation", exports: ["Shelf"], examples: ["shelf"],
    summary: "A titled section of a page whose items stand in one row that scrolls sideways: a heading, a line under it, arrows and an action opposite, and a row of controls.",
    versus: "Rail for the same row inside a card; Grid under a heading for a page that shows every item at once.",
  },
  {
    id: "carousel", name: "useCarousel and CarouselPager", group: "Choices and navigation", exports: ["useCarousel", "CarouselPager"], examples: [],
    summary: "One of several slides at a time, turning by itself on an interval, and the marks under them.",
  },
  {
    id: "story", name: "Story", group: "Choices and navigation", exports: ["Story"], examples: ["story"],
    summary: "Slides shown one at a time over the whole box, a segment per slide filling over its time: the whole box on a phone, a 9:16 frame over the blurred backdrop on a desktop or a television.",
    versus: "useCarousel for slides that take a part of a page and turn round from the last to the first; Story is the page, read once from the first slide to the last.",
  },

  // Labels and data
  {
    id: "pill", name: "Pill", group: "Labels and data", exports: ["Pill"], examples: ["pill"],
    summary: "A count, a state or a kind as a small non-interactive label.",
    versus: "StatusDot for a state beside a name; a Button or Tab for anything that can be pressed.",
  },
  {
    id: "verdict", name: "Verdict", group: "Controls", exports: ["Verdict"], examples: ["verdict"],
    summary: "A frameless Dislike and Like, and with `love` a Love after them: the lit option draws its icon filled, pressing it clears the verdict and pressing another moves it.",
    versus: "Toggle for one on/off setting; Verdict is exclusive opinions on one scale that the person can also withdraw.",
  },
  {
    id: "turn-order", name: "TurnOrder", group: "Labels and data", exports: ["TurnOrder"], examples: ["turn-order"],
    summary: "Who acts in what order, the one acting now and the one after: figures, groups with members, a line and a quick control under a row, and a strip for a phone.",
    versus: "List for rows with no order and no one acting; Steps to move around a sequence.",
  },
  {
    id: "ready-list", name: "ReadyList", group: "Labels and data", exports: ["ReadyList"], examples: ["ready-list"],
    summary: "The seats of a room before something begins: who holds each, what they bring, and whether they are ready, in the room, not here, or the seat is open.",
    versus: "TurnOrder once someone acts; List for rows that stand for anything but a person's place.",
  },
  {
    id: "qr-code", name: "QrCode", group: "Labels and data", exports: ["QrCode"], examples: ["qr-code"],
    summary: "A text as a QR code a phone's camera reads, dark on light in every palette.",
    versus: "CopyField for an address to copy; put what the code holds beside it in words, for whoever cannot scan it.",
  },
  {
    id: "tree-list", name: "TreeList", group: "Labels and data", exports: ["TreeList"], examples: ["tree-list"],
    summary: "Records that grow from one another: a line of them on one spine, a branch indented under the record it grew from.",
    versus: "List for records that do not come from one another; Disclosure for detail that opens.",
  },
  {
    id: "bands", name: "Bands", group: "Labels and data", exports: ["Bands"], examples: ["bands"],
    summary: "Things grouped into a few named distances from a subject, nearest first, each band with its span and each item able to open a control in place.",
    versus: "Table for rows and columns of figures; Meter for one measured distance.",
  },
  {
    id: "kbd", name: "Kbd", group: "Labels and data", exports: ["Kbd"], examples: ["kbd"],
    summary: "A keyboard key, or a chord with `keys`, set in mono.",
  },
  {
    id: "table", name: "Table", group: "Labels and data", exports: ["Table", "sortRows"], examples: ["table"],
    summary: "A real table with sortable headers, rows that open, row actions, and a card per row at phone width.",
    versus: "List when each record is a row with a lead, pills and actions rather than aligned columns.",
  },
  {
    id: "stat-tile", name: "StatTile", group: "Labels and data", exports: ["StatTile", "StatTiles"], examples: ["stat-tile"],
    summary: "One measured figure with its label, and the grid of them; an unmeasured figure is a dash, never a zero.",
  },
  {
    id: "card", name: "Card", group: "Labels and data", exports: ["Card"], examples: ["card"],
    summary: "A framed surface with a head, a foot and an optional open target.",
    versus: "BriefCard for a card that carries a list and a count; ShowcaseCard for catalogue key art.",
  },
  {
    id: "data-state", name: "DataState", group: "Labels and data", exports: ["DataState"], examples: ["data-state"],
    summary: "Draws loading, failed, empty or loaded from what the site says it read.",
  },
  {
    id: "live", name: "Live", group: "Labels and data", exports: ["Live"], examples: ["live"],
    summary: "A region powered down while what it shows cannot be reached: dimmed, greyed and inert in place, and flickering back to life when it returns.",
    versus: "DataState for a read that failed or came back empty; Live for content the page cannot reach at all right now, such as the API while the site is offline.",
  },
  {
    id: "avatar", name: "Avatar", group: "Labels and data", exports: ["Avatar", "AccountAvatar", "AssistantFabIcon"], examples: ["avatar"],
    summary: "A person or a thing as a picture or its initials, with a status dot.",
  },
  {
    id: "icon", name: "Icon", group: "Labels and data", exports: ["Icon"], examples: [],
    summary: "Lucide icons by kebab-case name.",
  },
  {
    id: "layout", name: "Stack, Cluster, Grid, Container", group: "Labels and data", exports: ["Stack", "Cluster", "Grid", "Container"], examples: ["layout"],
    summary: "The four boxes a page's structure is built from, so a site draws no flex or grid wrapper of its own.",
    versus: "Stack is a column, Cluster a wrapping row, Grid columns of a minimum width, Container the centred page column.",
  },

  // Cards and lists
  {
    id: "list", name: "List and ListRow", group: "Cards and lists", exports: ["List", "ListRow"], examples: ["list"],
    summary: "A framed list of rows, each with a lead, pills, an aside and actions; a row can open as a whole.",
    versus: "Table for aligned columns of records.",
  },
  {
    id: "sortable", name: "SortableList", group: "Cards and lists", exports: ["SortableList"], examples: ["sortable"],
    summary: "A controlled list whose rows are put in order by a handle, a drag or Move mode, reporting one move as it lands.",
    versus: "List for rows that keep their order.",
  },
  {
    id: "brief-card", name: "BriefCard", group: "Cards and lists", exports: ["BriefCard", "BriefList", "BriefItem", "BriefEmpty", "FactList"], examples: ["brief", "brief-card-count"],
    summary: "The briefing card shell and the furniture that goes inside it.",
    versus: "Card for a plain framed surface.",
  },
  {
    id: "review", name: "Review", group: "Cards and lists", exports: ["Review"], examples: ["review"],
    summary: "One person's rating with their words: the author, when, the rating, a clamped body, concealed words behind a Disclosure, and the whole review as one button with `onOpen`.",
    versus: "Card for a framed surface that is not somebody's rating; RatingSummary for what many ratings come to.",
  },
  {
    id: "rating-summary", name: "RatingSummary", group: "Labels and data", exports: ["RatingSummary"], examples: ["rating-summary"],
    summary: "The mean of many ratings out of a maximum, how many it is from, and the site's action beside it, as a block or one row.",
    versus: "StatTile for a measured figure; Review for one person's rating.",
  },
  {
    id: "showcase-card", name: "ShowcaseCard", group: "Cards and lists", exports: ["ShowcaseCard"], examples: ["showcase-card"],
    summary: "A catalogue tile: key art, three facts, a status and an action.",
    versus: "PosterCard for a title on a shelf without a frame.",
  },
  {
    id: "poster-card", name: "PosterCard", group: "Cards and lists", exports: ["PosterCard"], examples: ["poster-card"],
    summary: "A title with no frame: the poster, and under it the name, a line of facts and a status, with a play button over the poster.",
    versus: "ShowcaseCard for a framed tile with its facts in a row and its action in a foot.",
  },
  {
    id: "collection-tile", name: "CollectionTile", group: "Cards and lists", exports: ["CollectionTile"], examples: [],
    summary: "A set of titles shown by its posters, as a link.",
  },
  {
    id: "hero", name: "Hero", group: "Cards and lists", exports: ["Hero", "HeroStatus", "HeroBody", "HeroHeading", "HeroName", "HeroNote", "HeroTags", "HeroTag", "HeroBar", "HeroGroup", "HeroDivider", "HeroButton"], examples: ["pages-detail"],
    summary: "The cinematic banner: art behind a scrim, and the page's own content over it.",
  },

  // Forms and page furniture
  {
    id: "form", name: "Forms", group: "Forms and page furniture", exports: ["useForm", "Form", "FormScope", "FormField", "FormError", "FormSubmit"], examples: ["forms"],
    summary: "A form's values, rules, async validation and submission state, and the fields bound to it by name.",
    versus: "Field when the value lives in the site's own state.",
  },
  {
    id: "search-field", name: "SearchField", group: "Forms and page furniture", exports: ["SearchField"], examples: ["search-field"],
    summary: "A large pill search or naming field: a leading icon, the input and a submit button in one frame.",
    versus: "ToolbarSearch for the small filter that narrows a list as it is typed.",
  },
  {
    id: "filter-drawer", name: "FilterDrawer", group: "Forms and page furniture", exports: ["FilterDrawer"], examples: ["filter-drawer"],
    summary: "The filters of whatever a page shows: a button at the start of a SearchField and a drawer across the field's width, in columns, folds or a television's rail.",
    versus: "ToolbarFilters for a list's few single-choice filters in a toolbar.",
  },
  {
    id: "toolbar", name: "Toolbar", group: "Forms and page furniture", exports: ["Toolbar", "ToolbarSearch", "ToolbarFilters", "ToolbarSort", "ToolbarButton", "ToolbarCount", "ToolbarSpacer", "useFilters"], examples: ["toolbar"],
    summary: "The filter, search, sort and action bar that sits directly on a page.",
  },
  {
    id: "page-header", name: "PageHeader", group: "Forms and page furniture", exports: ["PageHeader"], examples: ["page-header"],
    summary: "A page's title, a line under it, and its actions.",
  },
  {
    id: "notice", name: "Notice", group: "Forms and page furniture", exports: ["Notice"], examples: ["notice"],
    summary: "Something that failed or something to know before acting, inside the content it is about.",
    versus: "Toasts for an outcome that arrives after an action; EmptyState for a place with nothing in it.",
  },
  {
    id: "empty-state", name: "EmptyState", group: "Forms and page furniture", exports: ["EmptyState"], examples: ["empty-state"],
    summary: "What a place shows when it has nothing else to: an icon, a title, a line or two and actions.",
  },
  {
    id: "error-boundary", name: "ErrorBoundary", group: "Forms and page furniture", exports: ["ErrorBoundary"], examples: [],
    summary: "Catches a render error below it and draws a failure state in its place.",
  },
  {
    id: "settings", name: "SettingsSection and SettingsRow", group: "Forms and page furniture", exports: ["SettingsSection", "SettingsRow"], examples: ["settings"],
    summary: "The settings furniture: a titled section of rows, each a title, a line and a control.",
    versus: "SettingsPage composes sections with a side nav and a save bar.",
  },
  {
    id: "theme-picker", name: "ThemePicker", group: "Forms and page furniture", exports: ["ThemePicker"], examples: [],
    summary: "The themes as swatches, grouped by light and dark. It sits at the top of every page of this documentation.",
    versus: "ThemeChips names one palette in a list row. A picker that previews a theme as the person moves over it calls themeStore.preview(id), and themeStore.preview(null) when they leave without choosing.",
  },
  {
    id: "theme-chips", name: "ThemeChips", group: "Forms and page furniture", exports: ["ThemeChips"], examples: ["theme-chips"],
    summary: "One palette as four chips, its canvas, a card, its accent and its text, painted by that palette's own tokens: for a list row that names a theme.",
    versus: "ThemePicker shows every theme as a miniature of a whole page.",
  },

  // Overlays
  {
    id: "dialog", name: "Dialog and Modal", group: "Overlays", exports: ["Dialog", "Modal"], examples: ["dialogs", "fullscreen"],
    summary: "A framed sheet over a scrim, with focus trapped and the page behind inert; Modal is the primitive under it.",
    versus: "Drawer for a sheet from an edge, a phone's counterpart to Dialog. Popover for a non-modal panel by its trigger. Menu for a list of commands.",
  },
  {
    id: "confirm-dialog", name: "ConfirmDialog", group: "Overlays", exports: ["ConfirmDialog"], examples: ["confirm"],
    summary: "A question put to a person before a change that is hard to take back.",
  },
  {
    id: "form-dialog", name: "FormDialog", group: "Overlays", exports: ["FormDialog"], examples: ["form-dialog"],
    summary: "A dialog that is the form of a useForm handle: Enter submits, Cancel closes, and nothing dismisses it while it submits.",
  },
  {
    id: "drawer", name: "Drawer", group: "Overlays", exports: ["Drawer"], examples: ["drawer"],
    summary: "A modal sheet from the bottom, right or left edge, with Dialog's props, a drag handle and pull-to-dismiss.",
    versus: "Dialog on a desktop and Drawer on a phone is the usual pairing.",
  },
  {
    id: "popover", name: "Popover", group: "Overlays", exports: ["Popover"], examples: ["popover"],
    summary: "A non-modal floating panel anchored to a trigger, for content that is more than a list of commands.",
    versus: "Menu for commands; Tooltip for a one-line label; Dialog when the person must answer first.",
  },
  {
    id: "tooltip", name: "Tooltip", group: "Overlays", exports: ["Tooltip"], examples: ["tooltip"],
    summary: "A short label for a control that has no words, shown on hover and keyboard focus.",
  },
  {
    id: "selection-toolbar", name: "SelectionToolbar", group: "Overlays", exports: ["SelectionToolbar"], examples: ["selection-toolbar"],
    summary: "Commands that float above the text a person has selected inside an element.",
    versus: "Menu for commands opened from a button; Tooltip for a label.",
  },
  {
    id: "menu", name: "Menu", group: "Overlays", exports: ["Menu", "MenuItem", "MenuCheckboxItem", "MenuRadioGroup", "MenuRadioItem", "MenuGroup", "MenuSeparator"], examples: ["menu"],
    summary: "A list of commands opened from a button: the WAI-ARIA menu button pattern.",
    versus: "Popover when the panel holds anything but commands.",
  },
  {
    id: "overlay-hooks", name: "Overlay hooks", group: "Overlays", exports: ["usePortalPopover", "useModalBehaviour", "ReversablePortal"], examples: [],
    summary: "What makes an overlay a dialog (`useModalBehaviour`), what places a floating panel (`usePortalPopover`), and a portal that moves a mounted subtree.",
  },

  // Page patterns
  {
    id: "list-page", name: "ListPage", group: "Page patterns", exports: ["ListPage"], examples: ["pages-list"],
    summary: "The page that lists records: heading, toolbar, rows, table or grid, pager, and the loading, failed and empty states.",
  },
  {
    id: "detail-page", name: "DetailPage", group: "Page patterns", exports: ["DetailPage"], examples: ["pages-detail"],
    summary: "The page about one record: crumbs, a head or a Hero, tabs, an aside column and the whole-page states.",
  },
  {
    id: "settings-page", name: "SettingsPage", group: "Page patterns", exports: ["SettingsPage"], examples: ["pages-settings"],
    summary: "Sections of rows, a side nav that becomes a select at phone width, and a save bar that follows a form's dirty state.",
  },
  {
    id: "sign-in-screen", name: "SignInScreen", group: "Page patterns", exports: ["SignInScreen"], examples: ["pages-signin"],
    summary: "The sign-in card: providers, a username and password form, a refusal and a foot. It signs nobody in.",
  },
  {
    id: "card-screen", name: "CardScreen", group: "Page patterns", exports: ["CardScreen"], examples: ["card-screen"],
    summary: "The centred card on the page background that sign-in, approval and signed-out screens stand on.",
  },
  {
    id: "copy-field", name: "CopyField", group: "Page patterns", exports: ["CopyField"], examples: ["copy-field"],
    summary: "A read-only value with a copy button in its suffix.",
  },

  // The frame
  {
    id: "app-shell", name: "AppShell and Sidebar", group: "The frame", exports: ["AppShell", "Sidebar", "SidebarGroup", "NavItem", "SidebarAccount", "MobileNavToggle", "useStoredFlag", "useEdgeSwipe", "usePhone"], examples: ["frame", "navitem-badge"],
    summary: "A sidebar beside a scrolling main column, an icon rail when collapsed, an off-canvas drawer on a phone or a bottom tab dock.",
  },
  {
    id: "tab-dock", name: "TabDock", group: "The frame", exports: ["TabDock", "DockHandle", "useDockDrag"], examples: ["tab-dock"],
    summary: "The phone's bar of five tabs, Home in the middle and four slots the person chooses, that grows upward into a sheet of every page.",
    versus: "SubTabs for the sections of one page; AppShell's sidebar on a wide screen.",
  },
  {
    id: "person-area", name: "PersonArea", group: "The frame", exports: ["PersonArea", "definePerson", "checkPerson", "personPlaces", "placesLit", "activeTab", "SidebarAccount"], examples: ["person-area"],
    summary: "Profile and Settings drawn from one table per site: a header, a strip of tabs, the active tab's page; the same table feeds the account menu and the router's places.",
    versus: "SubTabs when a page draws its own sections and no table says where they live.",
  },
  {
    id: "dock", name: "Dock", group: "The frame", exports: ["Dock", "DockFab", "useDock"], examples: [],
    summary: "A panel docked beside the page or floating over it, with its launcher and its remembered width, pin and open state.",
  },
  {
    id: "footer", name: "Footer", group: "The frame", exports: ["Footer", "GithubMark"], examples: [],
    summary: "The footer a page ends with: a brand block, link groups and a bar.",
  },

  // Telling a person
  {
    id: "toasts", name: "Toasts", group: "Telling a person", exports: ["Toasts", "toast", "toastStore"], examples: [],
    summary: "The live stack of outcome cards, and the call a site makes to raise one. Nothing is kept once a card is gone.",
    versus: "Notice for something inside the content it is about; Notifications for what a person is told and keeps.",
  },
  {
    id: "notifications", name: "Notifications", group: "Telling a person", exports: ["NotificationTray", "NotificationList", "NotificationSettings", "createNotificationsClient", "createNotificationInbox"], examples: ["notifications"],
    summary: "What a person is told, kept by the product's server: the tray beside the sidebar or in a drawer on a phone, the list grouped by day, the settings, and the client and inbox store they read. The service-worker half is `sw/notifications.js`.",
    versus: "Toasts for the outcome of what the person just did.",
  },

  // Television
  {
    id: "tv", name: "Television parts", group: "Television", exports: ["TvBackdrop", "TvBar", "TvBarButton", "TvCard", "TvHeading", "TvRow", "TvSpotlight", "TvTile", "useSpatialFocus", "createSpatialFocus", "focusElement"], examples: ["tv-focus"],
    summary: "The parts a site is drawn from on a television, under a root marked `data-tv`, sized for the distance and driven by spatial focus.",
  },

  // State and helpers
  {
    id: "follow-tail", name: "useFollowTail", group: "State and helpers", exports: ["useFollowTail"], examples: ["followtail"],
    summary: "Keeps a scrolling feed pinned to its bottom while the reader is there, and counts what arrives while they are parked.",
  },
  {
    id: "stores", name: "Stores and themes", group: "State and helpers", exports: ["createStore", "useStore", "themeStore", "useThemePref", "useResolvedTheme", "resolveTheme", "registerThemes", "THEME_KEY", "THEME_OPTS"], examples: [],
    summary: "The reactive container every site keeps its state in, and the theme store behind the picker.",
  },
  {
    id: "router", name: "Router", group: "State and helpers", exports: ["createRouter", "createPathParser"], examples: [],
    summary: "The History-API router a path-addressed site shares: the visit store, navigate, goBack, useRoute and linkProps, and a parser for a table of path patterns.",
  },
  {
    id: "helpers", name: "Helpers", group: "State and helpers", exports: ["copyText", "pushBrowser", "fmtRelative", "registerServiceWorker"], examples: [],
    summary: "Copy to the clipboard, the browser half of Web Push, a relative time, and the registration of the site's service worker.",
  },

  // The assistant chat
  {
    id: "chat", name: "Chat", group: "The assistant chat", exports: ["Chat", "ChatActivity", "ChatBlock", "ChatGreeting", "ChatSuggestionChips", "useChat", "ChatMessage", "ChatThread", "ChatEvidence", "ChatCommand", "ChatAsk", "ChatForm", "ChatCommandCard", "ChatPlan", "ChatWord", "ChatSignIn", "AssistantPermissions", "AssistantProfile", "AssistantMonitors", "AssistantPast", "ChatPastCards", "ChatMonitorCard", "ChatQuietNote", "ChatWakeSource", "ChatSubagentCard", "ChatSubagentAsk", "ChatSubagentSource", "ChatReview", "ChatSilentNote", "ChatChange", "ChatChangesDock", "ChatChangeDiff", "ChatPictureCard", "ChatPictureTile", "PictureThumb", "ChatImageForm", "useConversationPictures", "sortedPictures", "ChatPresence", "ChatBranchMarker", "ChatDaySeparator", "ChatEvent", "ChatEventRow", "ChatFileChange", "ChatVerify", "ChatMessageAttachments", "ComposerAttachments", "ChatLightbox", "MarkdownTextarea", "ChatVoiceBar", "ChatMicLevel", "useConversationStream", "createAssistantClient", "useAssistantSurface", "AssistantSurface", "AssistantPageSlot", "askAssistant", "openConversation", "assistantHealthOf", "useAssistantStanding", "forgetConversations", "renderMarkdown"], examples: ["chat-frame", "chat-changes", "chat-asks", "chat-todos", "chat-monitors", "chat-agent", "chat-past", "chat-subagents", "chat-pictures", "chat-branches", "chat-presence"],
    summary: "The assistant chat, the parts it is drawn from, and the client of the assistant wire contract.",
  },
  {
    id: "chat-card", name: "ChatCard", group: "The assistant chat", exports: ["ChatCard", "ChatCardRows", "ChatCardRow", "ConfidenceBadge"], examples: ["chat-card"],
    summary: "The card a product draws under an answer.",
  },
  {
    id: "assistant-pages", name: "The assistant's pages", group: "The assistant chat", exports: ["AssistantChatsPage", "AssistantPage"], examples: [],
    summary: "The chats page, the notification switch and the push calls that register with an assistant.",
  },
  {
    id: "chat-conversation", name: "Conversation functions", group: "The assistant chat", exports: ["conversationTitle", "promotePendingCards", "reduceTurnFrame", "proposalMessage", "waitingProposal", "settleProposal", "questionMessage", "answersText", "scaffoldHistory", "scaffoldConversation", "latestUsage", "adoptServerConversation", "mergeServerConversations", "prepareAttachment", "acceptFor", "textOverLimit", "sizeLabel", "chatUid", "toolLabel", "NEW_CHAT_TITLE", "CHAT_PRIVACY_NOTICE", "CHAT_DEFAULT_PROFILE", "CHAT_TOGGLE_COPY"], examples: [],
    summary: "The functions that fold the wire contract's frames into a conversation, and the attachment helpers.",
  },
];
