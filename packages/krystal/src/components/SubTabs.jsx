import { Icon } from "./Icon.jsx";
import { Pill } from "./Pill.jsx";
import { buzz, HAPTIC } from "../lib/haptics.js";

// SubTabs — the switcher between the sections of a page that are pages of their own: a strip of buttons
// on a wide screen, a native <select> on a phone. The site's router owns the choice.
// A tab may carry an optional `title` for a hover hint. A tab with `disabled` is dimmed and cannot be chosen, in the strip and in the select.
// `fill` makes the phone select take the whole line of the flex row it stands in, so the controls
// beside the tabs wrap under it.
/**
 * @param {object} props
 * @param {{ id: string, label: import("react").ReactNode, icon?: string, title?: string, badge?: number, badgeTone?: "info" | "neutral" | "accent" | "ok" | "warn" | "danger" | "muted", badgeNoun?: string, disabled?: boolean }[]} props.tabs The tabs, each `{ id, label, icon, title, badge, badgeTone, badgeNoun, disabled }`; `title` is a hover hint, `badgeNoun` names what the badge counts and `disabled` dims the tab and blocks it.
 * @param {string} props.active The active tab's id.
 * @param {(id: string) => void} props.onChange Receives the id of the tab the person chose.
 * @param {boolean} [props.fill] The phone select takes the whole line of its flex row.
 */
export function SubTabs({ tabs, active, onChange, fill = false }) {
  const current = tabs.find(t => t.id === active) || tabs[0];
  return (
    <>
      <div className="k-subtabs">
        {tabs.map(t => (
          <button key={t.id}
            className={"k-subtab" + (t.id === active ? " k-subtab--active" : "")}
            onClick={() => { if (t.id !== active) buzz(HAPTIC.TICK); onChange(t.id); }}
            disabled={t.disabled}
            title={t.title}>
            <Icon name={t.icon} size={14} />
            {t.label}
            {t.badge > 0 && <Pill size="sm" tone={t.badgeTone && t.badgeTone !== "info" ? t.badgeTone : "neutral"} className={"k-subtab__badge k-subtab__badge--" + (t.badgeTone || "info")}>{t.badge}</Pill>}
          </button>
        ))}
      </div>
      <label className={"k-subtabs-mobile" + (fill ? " k-subtabs-mobile--fill" : "")} aria-label="Section">
        <Icon name={current.icon} size={16} />
        <span className="k-subtabs-mobile__label">{current.label}</span>
        {/* The badge's noun is the tab's own, because a badge counts whatever that tab holds — alerts
            on one page and unanswered offers on another, and "2 alerts" over a list of offers would
            name something that is not there. */}
        <select value={active} onChange={e => { buzz(HAPTIC.TICK); onChange(e.target.value); }}>
          {tabs.map(t => (
            <option key={t.id} value={t.id} disabled={t.disabled}>
              {t.label}
              {t.badge ? " · " + t.badge + " " + (t.badgeNoun || "alert") + (t.badge === 1 ? "" : "s") : ""}
            </option>
          ))}
        </select>
        <Icon name="chevron-down" size={16} />
      </label>
    </>
  );
}
