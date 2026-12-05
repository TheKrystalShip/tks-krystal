import React from "react";
import { createPortal } from "react-dom";
import { useFloating, autoUpdate, offset, flip, shift } from "@floating-ui/react-dom";

// SelectionToolbar — a small bar of commands that floats above text the person has selected, for what
// can be done with those words (Copy, Remember). It shows while a selection of at least one character
// lies wholly inside `within` (the element the toolbar serves, such as an answer or a thread), placed
// by Floating UI above the selection's box and flipped below it when there is no room. It hides when
// the selection collapses or leaves `within`, and on Escape, which also collapses the selection.
//
//   <SelectionToolbar within={threadRef} label="Selected text">
//     {(sel) => (<>
//       <Button variant="ghost" size="sm" icon="copy" onClick={() => copy(sel.text)}>Copy</Button>
//       <Button variant="ghost" size="sm" icon="bookmark" onClick={() => keep(sel)}>Remember</Button>
//     </>)}
//   </SelectionToolbar>
//
// `children` is a function of the selection (`{ text, range, container }`, `container` the nearest
// element that holds the whole selection), so a command acts on the words it was shown for. A press
// on the bar keeps the selection: the bar takes no focus on pointer down, so the words stay selected
// while their command runs. It is a WAI-ARIA toolbar, reached by Tab from the selection's control.
/**
 * @typedef {object} TextSelection
 * @property {string} text The selected words, as the browser reads them.
 * @property {Range} range The selection's range.
 * @property {Element} container The nearest element that holds the whole selection.
 */
/**
 * @typedef {object} SelectionToolbarProps
 * @property {import("react").RefObject<Element | null>} within The element whose text the toolbar serves; a selection that reaches outside it shows nothing.
 * @property {(selection: TextSelection) => import("react").ReactNode} children The commands, given the selection they act on.
 * @property {string} label The toolbar's accessible name.
 * @property {boolean} [disabled] Shows nothing, whatever is selected.
 * @property {string} [className] Class name added to the toolbar.
 */
/** @param {SelectionToolbarProps} props */
function SelectionToolbar({ within, children, label, disabled = false, className }) {
  const [selection, setSelection] = React.useState(/** @type {TextSelection | null} */ (null));
  const { refs, floatingStyles, isPositioned } = useFloating({
    open: selection != null,
    strategy: "fixed",
    placement: "top",
    transform: false,
    middleware: [offset(8), flip({ padding: 8 }), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate,
  });

  React.useEffect(() => {
    if (disabled) {
      setSelection(null);
      return undefined;
    }
    const read = () => {
      const sel = document.getSelection();
      const root = within.current;
      if (!sel || sel.isCollapsed || sel.rangeCount === 0 || !root) return setSelection(null);
      const range = sel.getRangeAt(0);
      const text = sel.toString();
      if (!text.trim() || !root.contains(range.startContainer) || !root.contains(range.endContainer)) return setSelection(null);
      const common = range.commonAncestorContainer;
      const container = common.nodeType === Node.ELEMENT_NODE ? /** @type {Element} */ (common) : common.parentElement;
      setSelection({ text, range, container: container || root });
    };
    document.addEventListener("selectionchange", read);
    return () => document.removeEventListener("selectionchange", read);
  }, [within, disabled]);

  React.useEffect(() => {
    if (!selection) return undefined;
    refs.setReference({
      getBoundingClientRect: () => selection.range.getBoundingClientRect(),
      getClientRects: () => selection.range.getClientRects(),
    });
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      document.getSelection()?.removeAllRanges();
      setSelection(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [selection, refs]);

  if (!selection) return null;
  return createPortal(
    <div ref={refs.setFloating} role="toolbar" aria-label={label} data-inert-exempt=""
      className={"k-selection-toolbar" + (className ? " " + className : "")}
      style={{ ...floatingStyles, visibility: isPositioned ? "visible" : "hidden" }}
      onPointerDown={(e) => e.preventDefault()}>
      {children(selection)}
    </div>,
    document.body,
  );
}

export { SelectionToolbar };
