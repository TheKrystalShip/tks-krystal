// Renaming a conversation where it stands in a list: the pencil beside the bin, and the field its row becomes. Enter saves
// and Escape leaves the name as it was; a blank name is not saved.

import React from "react";

import { IconButton, Input } from "@thekrystalship/krystal";

/**
 * @param {object} props
 * @param {string} props.name what is renamed, for a screen reader
 * @param {() => void} props.onRename
 * @param {boolean} [props.compact] a narrow row
 * @param {string} [props.className]
 */
function RenameButton({ name, onRename, compact = false, className = "" }) {
  return (
    <span className={"k-chat-rename" + (className ? " " + className : "")} onKeyDown={(e) => { if (e.key === "Enter") e.stopPropagation(); }}>
      <IconButton icon="pencil" size={compact ? "xs" : undefined} variant="ghost" label={"Rename " + name} title="Rename"
        onClick={(e) => { e.stopPropagation(); onRename(); }} />
    </span>
  );
}

/**
 * @param {object} props
 * @param {string} props.name the name it has
 * @param {(name: string) => void} props.onSave
 * @param {() => void} props.onCancel
 */
function RenameField({ name, onSave, onCancel }) {
  const [text, setText] = React.useState(name);
  const field = React.useRef(/** @type {HTMLInputElement | null} */ (null));
  React.useEffect(() => { if (field.current) { field.current.focus({ preventScroll: true }); field.current.select(); } }, []);
  const said = text.trim();
  const save = () => { if (!said) return; if (said === name) onCancel(); else onSave(said); };
  return (
    <span className="k-chat-rename__edit" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => {
      e.stopPropagation();
      if (e.key === "Escape") { e.preventDefault(); onCancel(); }
      if (e.key === "Enter" && e.target === field.current) { e.preventDefault(); save(); }
    }}>
      <Input ref={field} size="sm" wide value={text} maxLength={200} aria-label={"Name of " + name} onChange={(e) => setText(e.target.value)} />
      <IconButton icon="check" label="Save" variant="ghost" size="xs" disabled={!said} onClick={save} />
      <IconButton icon="x" label="Cancel" variant="ghost" size="xs" onClick={onCancel} />
    </span>
  );
}

export { RenameButton, RenameField };
