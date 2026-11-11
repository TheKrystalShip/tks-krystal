import React from "react";

// DockHandle — the angled tab hanging from the top edge of a dock that grows upward: a 40×6
// trapezoid in a 72×12 hit area, in the strong border colour, teal while hovered, focused or while
// the panel that carries `k-is-held` is moved by a finger. The button is the hit area and its mark is
// the tab. Its parent is positioned, since the handle stands on that parent's top edge. `label` is the
// accessible name; a handle the dock offers another way to toggle passes `tabIndex={-1}` and
// `aria-hidden`. `className` and `markClassName` add a family's own names beside the shared ones.

/**
 * @typedef {object} DockHandleOwnProps
 * @property {string} label The accessible name.
 * @property {string} [className] Extra classes on the button.
 * @property {string} [markClassName] Extra classes on the mark.
 * @typedef {DockHandleOwnProps & Omit<import("react").ComponentPropsWithoutRef<"button">, keyof DockHandleOwnProps>} DockHandleProps
 */
/** @type {import("react").ForwardRefExoticComponent<DockHandleProps & import("react").RefAttributes<HTMLButtonElement>>} */
const DockHandle = React.forwardRef(function DockHandle({ label, className, markClassName, ...rest }, ref) {
  return (
    <button ref={ref} type="button" aria-label={label}
      className={"k-dockhandle" + (className ? " " + className : "")} {...rest} data-theme={undefined}>
      <span className={"k-dockhandle__mark" + (markClassName ? " " + markClassName : "")} aria-hidden="true" />
    </button>
  );
});

export { DockHandle };
