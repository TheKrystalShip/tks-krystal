// DeleteTwice — the bin on a conversation's row. The first press says what the second does; a press anywhere else, or Escape, takes
// it back.

import React from "react";
import { Button, IconButton } from "@thekrystalship/krystal";

/**
 * @param {object} props
 * @param {string} props.name what is deleted, for a screen reader
 * @param {(event: import("react").MouseEvent) => void} props.onDelete Called by the second press.
 * @param {boolean} [props.compact] a narrow row, whose second press has a shorter word
 * @param {string} [props.className]
 */
function DeleteTwice({ name, onDelete, compact = false, className = "" }) {
  const [armed, setArmed] = React.useState(false);
  const ref = React.useRef(null);
  React.useEffect(() => {
    if (!armed) return undefined;
    const away = (e) => { if (ref.current && !ref.current.contains(e.target)) setArmed(false); };
    const key = (e) => { if (e.key === "Escape") { e.stopPropagation(); setArmed(false); } };
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      document.removeEventListener("keydown", key, true);
    };
  }, [armed]);
  // The row under it opens the conversation, by a press or by Enter.
  const press = (e) => {
    e.stopPropagation();
    if (armed) { setArmed(false); onDelete(e); } else setArmed(true);
  };
  return (
    <span ref={ref} className={"k-chat-del" + (armed ? " k-chat-del--armed" : "") + (className ? " " + className : "")} onKeyDown={(e) => { if (e.key === "Enter") e.stopPropagation(); }}>
      {armed
        ? (
          <Button variant="danger" size={compact ? "xs" : "sm"} icon={compact ? undefined : "trash-2"} aria-label={"Delete " + name + " for good"} onClick={press}>
            {compact ? "Delete" : "Delete for good"}
          </Button>
        ) : (
          <IconButton icon="trash-2" size={compact ? "xs" : undefined} variant="ghost" tone="danger" label={"Delete " + name} title="Delete" onClick={press} />
        )}
    </span>
  );
}

export { DeleteTwice };
