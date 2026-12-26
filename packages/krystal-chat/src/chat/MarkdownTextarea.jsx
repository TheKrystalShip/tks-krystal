import React from "react";
import { highlightMarkdown } from "./markdownHighlight.jsx";

// MarkdownTextarea — the composer's input as two layers: the highlight layer behind, the real
// <textarea> on top with transparent text and a visible caret. The textarea stays the textarea —
// same props, same events, same semantics — so Enter-to-send, the slash-command menu, selection,
// spellcheck, IME and mobile keyboards are untouched; the layer only paints what the caret rides
// over. `ref` resolves to that textarea, which is all ChatPage asks of it (focus and the autogrow
// height resets).
//
// Two things the layer has to do for itself:
//
//   scroll — past the 200px cap the textarea scrolls its own content, and the layer, which is
//   clipped rather than scrolled, has to be told to move with it or the styled copy walks out
//   from under the caret.
//
//   IME — while a composition is open (Chinese, Japanese, Korean input), the browser draws the
//   pre-edit text in the element's own color, and that color is transparent here. So during
//   composition the layer hides and the textarea shows its text; the swap back is the end of the
//   composition, before the next paint of committed characters.
const MarkdownTextarea = React.forwardRef(/**
 * The composer's input: a highlight layer behind a real textarea.
 * @param {object} props
 * @param {string} [props.value] The composer's text.
 * @param {string | string[]} [props.placeholder] The words shown while it is empty; several, longest first, and the first that fits on the field's one line is shown (the last when none does).
 * @param {number} [props.rows] How many lines the textarea shows before it scrolls.
 * @param {(event: import("react").ChangeEvent<HTMLTextAreaElement>) => void} [props.onChange] Called with the change event when the person edits the text.
 * @param {(event: import("react").KeyboardEvent<HTMLTextAreaElement>) => void} [props.onKeyDown] Called with the key event for every key pressed in the textarea.
 * @param {string} [props.label] The textarea's accessible name, for a field that has no label of its own.
 * @param {string | null} [props.ghost] Words shown after the text, as what is still to be written; they are no part of it.
 * @param {boolean} [props.readOnly] Keeps the text from being edited.
 * @param {boolean} [props.autoFocus] Focuses the textarea when it mounts.
 * @param {import("react").ForwardedRef<HTMLTextAreaElement>} ref resolves to the textarea
 */
function MarkdownTextarea(
  { value = "", placeholder, ghost, rows = 1, onChange, onKeyDown, label, readOnly, autoFocus },
  ref,
) {
  const taRef = React.useRef(null);
  const hlRef = React.useRef(null);
  const [composing, setComposing] = React.useState(false);
  const shown = useFittingPlaceholder(taRef, placeholder);

  // Both refs on one node: the caller's and this component's own need for the element.
  const setTaRef = (node) => {
    taRef.current = node;
    if (typeof ref === "function") ref(node);
    else if (ref) ref.current = node;
  };

  const syncScroll = () => {
    const ta = taRef.current;
    const hl = hlRef.current;
    if (!ta || !hl) return;
    hl.scrollTop = ta.scrollTop;
    hl.scrollLeft = ta.scrollLeft;
  };

  return (
    <div className="k-chat-composer__field">
      <div
        className={"k-chat-composer__hl" + (composing ? " k-chat-composer__hl--off" : "")}
        aria-hidden="true"
        ref={hlRef}>
        {highlightMarkdown(value)}
        {ghost && <span className="k-chat-composer__ghost"><span className="k-chat-composer__ghost-typed">{value}</span>{ghost}</span>}
      </div>
      <textarea
        ref={setTaRef}
        rows={rows}
        value={value}
        placeholder={shown}
        aria-label={label}
        readOnly={readOnly}
        autoFocus={autoFocus}
        onChange={onChange}
        onKeyDown={onKeyDown}
        onScroll={syncScroll}
        onCompositionStart={() => setComposing(true)}
        onCompositionEnd={() => setComposing(false)}
        className={composing ? "k-is-composing" : undefined}
      />
    </div>
  );
});

// The words an empty field shows: of several, longest first, the first that fits the field's one line
// in the field's own font, measured again whenever the field changes width; the last when none fits.
// One string is shown as it is.
function useFittingPlaceholder(taRef, placeholder) {
  const choices = Array.isArray(placeholder) ? placeholder : null;
  const key = choices ? choices.join("\u0000") : "";
  const [fitting, setFitting] = React.useState(choices ? choices[choices.length - 1] : placeholder);

  React.useLayoutEffect(() => {
    if (!choices) return undefined;
    const ta = taRef.current;
    if (!ta) return undefined;
    const canvas = document.createElement("canvas");
    const pen = canvas.getContext && canvas.getContext("2d");
    const choose = () => {
      const style = getComputedStyle(ta);
      const room = ta.clientWidth - parseFloat(style.paddingLeft || "0") - parseFloat(style.paddingRight || "0");
      if (!pen || !(room > 0)) { setFitting(choices[choices.length - 1]); return; }
      pen.font = style.font || (style.fontSize + " " + style.fontFamily);
      setFitting(choices.find((words) => pen.measureText(words).width <= room) || choices[choices.length - 1]);
    };
    choose();
    if (typeof ResizeObserver === "undefined") return undefined;
    const watch = new ResizeObserver(choose);
    watch.observe(ta);
    return () => watch.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the words themselves; the array is rebuilt each render
  }, [key]);

  return choices ? fitting : placeholder;
}

export { MarkdownTextarea };
