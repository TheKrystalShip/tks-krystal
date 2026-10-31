import React from "react";
import { Button, IconButton } from "./Button.jsx";
import { Drawer } from "./Drawer.jsx";
import { NotificationList } from "./NotificationList.jsx";
import { NavItem } from "./Shell.jsx";
import { Popover } from "./Popover.jsx";
import { usePhone } from "../hooks/usePhone.js";

// NotificationTray — the trigger and the list it opens: beside the sidebar on a wide screen, in a
// drawer on a phone (or wherever `drawer` says so), with Mark all read in its head.
//
// With no `trigger` the tray draws its own opener, so a site cannot leave out what makes it one: a
// sidebar `NavItem` (the default; `triggerVariant="icon"` is an `IconButton` with a dot while `unread` is
// above zero) that is a button with `aria-haspopup="dialog"`, `aria-expanded`, an accessible name that
// carries the unread count ("Notifications, 3 unread") and a tooltip saying the same. `title` is the
// words of the row. A site that draws the opener itself passes `trigger`, a render function given
// `{ open, toggle, unread, label, triggerProps }`: `triggerProps` are the `aria-*` attributes the opener
// carries, to spread onto it, and `label` the accessible name.
//
// `inbox` is `createNotificationInbox`'s answer; the tray reads it, marks a row read when it is picked
// and Mark all read through it.
//
//   <NotificationTray inbox={inbox} onOpen={(n) => navigate(n.url)} />
//
// A press outside the popover, or Escape, closes it. `footer` is drawn under the rows, and may be a
// function receiving `{ close }`.

/**
 * @typedef {object} NotificationTrayOwnProps
 * @property {import("../lib/notificationInbox.js").NotificationInbox} inbox The notifications to show.
 * @property {(api: { open: boolean, toggle: () => void, unread: number, label: string, triggerProps: { "aria-haspopup": "dialog", "aria-expanded": boolean, "aria-label": string } }) => import("react").ReactNode} [trigger] Draws the opener when the default one will not do; it spreads `triggerProps` onto what it draws.
 * @property {"nav" | "icon"} [triggerVariant] The default opener: a sidebar row (`nav`) or a ghost icon button with a dot while something is unread (`icon`).
 * @property {(item: import("../lib/notificationsClient.js").NotificationItem) => void} [onOpen] Called with a row when it is picked, after the tray has closed.
 * @property {(item: import("../lib/notificationsClient.js").NotificationItem) => boolean} [canOpen] Whether a row can be picked; a row with a `url` by default.
 * @property {Record<string, { icon?: string, tone?: string }>} [kindStyles] Overrides a kind's icon and tone, by kind id.
 * @property {import("react").ReactNode | ((api: { close: () => void }) => import("react").ReactNode)} [footer] Drawn under the rows, for a link to the settings.
 * @property {import("@floating-ui/react-dom").Placement} [placement] Which side of the opener the popover takes on a wide screen; `right-end` by default.
 * @property {boolean} [drawer] Draws the list in the drawer whatever the width, for a surface (a television) the popover cannot be driven on; a phone's width does so on its own.
 * @property {string} [title] The heading; `Notifications` by default.
 * @property {{ unread?: (count: number) => string, markAll?: string }} [words] The tray's own words, in the site's language: `unread` words the count the opener's name and tooltip carry (`3 unread` by default), and `markAll` the button that marks every row read (`Mark all read`).
 * @property {string} [className] Class name added to the root element.
 */
/** @param {NotificationTrayOwnProps} props */
function NotificationTray({ inbox, trigger, triggerVariant = "nav", onOpen, canOpen, kindStyles, footer, placement = "right-end", drawer = false, title = "Notifications", words, className }) {
  const unreadWords = (words && words.unread) || ((count) => count + " unread");
  const markAllWords = (words && words.markAll) || "Mark all read";
  const [open, setOpen] = React.useState(false);
  const anchorRef = React.useRef(null);
  const phone = usePhone();
  const { unread, items, more, kinds, error } = inbox.useInbox();
  const close = React.useCallback(() => setOpen(false), []);

  const pick = (item) => {
    close();
    if (!item.read) inbox.markRead([item.id]);
    if (onOpen) onOpen(item);
  };

  const markAll = unread > 0 && (
    <Button variant="link" size="xs" onClick={() => inbox.markRead()}>{markAllWords}</Button>
  );
  const list = (
    <NotificationList items={items} kinds={kinds} kindStyles={kindStyles} error={error} onOpen={pick} canOpen={canOpen}
      more={more} onMore={inbox.loadMore}
      footer={typeof footer === "function" ? footer({ close }) : footer} />
  );

  const label = title + (unread > 0 ? ", " + unreadWords(unread) : "");
  const toggle = () => setOpen((o) => !o);
  const triggerProps = /** @type {const} */ ({ "aria-haspopup": "dialog", "aria-expanded": open, "aria-label": label });
  const opener = trigger
    ? trigger({ open, toggle, unread, label, triggerProps })
    : triggerVariant === "icon"
      ? (
        <span className="k-notification-tray__bell">
          <IconButton variant="ghost" icon="bell" label={label} onClick={toggle}
            aria-haspopup="dialog" aria-expanded={open} />
          {unread > 0 && <span className="k-notification-tray__dot" />}
        </span>
      )
      : (
        <NavItem icon="bell" label={title} badge={unread} active={open} onClick={toggle} role="button"
          tip={title + (unread > 0 ? " · " + unread : "")} {...triggerProps} />
      );

  return (
    <div className={"k-notification-tray" + (className ? " " + className : "")} ref={anchorRef}>
      {opener}
      {phone || drawer ? open && (
        <Drawer title={title} action={markAll} onClose={close} className="k-notification-tray__drawer">
          {list}
        </Drawer>
      ) : (
        <Popover open={open} onOpenChange={setOpen} anchorRef={anchorRef} placement={placement} label={title}
          className="k-notification-tray__panel">
          <div className="k-notification-tray__head">
            <span className="k-notification-tray__title">{title}</span>
            {markAll}
          </div>
          {list}
        </Popover>
      )}
    </div>
  );
}

export { NotificationTray };
export default NotificationTray;
