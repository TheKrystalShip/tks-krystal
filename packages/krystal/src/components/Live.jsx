// Live — a region of a page whose content needs something the page cannot always reach, such as the
// site's API. While it is on, it draws its children as they are. Off, it powers the region down: the
// content stays where it is, dimmed and greyed (styles/live.css), it cannot be pressed or focused
// (`inert`), and its animations hold still, so a skeleton waiting for an answer that cannot come
// stops shimmering. When it comes back on, the region flickers back to life once, a stutter and then
// held, or fades in under prefers-reduced-motion.
//
// Nothing written on the page says why: the dimming is the message. A screen reader is told in `label`,
// read once before the region's content.
//
//   <Live on={online}>…what needs the API…</Live>
import React from "react";

/** How long the power-on flicker runs, in milliseconds; styles/live.css runs the same. */
const POWER_ON_MS = 1500;

/**
 * @typedef {object} LiveOwnProps
 * @property {boolean} on Whether the region's content can be reached.
 * @property {string} [label] What a screen reader is told while it is off; "Offline" by default.
 * @property {"div" | "section" | "li" | "span"} [as] The root element; `div` by default.
 * @property {string} [className] Class name added to the root element.
 * @property {import("react").ReactNode} [children] The region's content.
 * @typedef {LiveOwnProps & Omit<import("react").HTMLAttributes<HTMLElement>, keyof LiveOwnProps>} LiveProps
 */

/** @param {LiveProps} props */
export function Live({ on, label = "Offline", as: Tag = "div", className, children, ...rest }) {
  const [powering, setPowering] = React.useState(false);
  const was = React.useRef(on);
  React.useEffect(() => {
    const cameBack = !was.current && on;
    was.current = on;
    if (!cameBack) {
      if (!on) setPowering(false);
      return undefined;
    }
    setPowering(true);
    const timer = setTimeout(() => setPowering(false), POWER_ON_MS);
    return () => clearTimeout(timer);
  }, [on]);

  const cls = "k-live" + (on ? "" : " k-is-off") + (powering ? " k-is-powering-on" : "") + (className ? " " + className : "");
  const off = on ? {} : { inert: "", "aria-disabled": true };
  return (
    <Tag {...rest} {...off} className={cls}>
      {!on && <span className="k-live__sr">{label}</span>}
      {children}
    </Tag>
  );
}
