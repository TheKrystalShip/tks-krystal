import { useRef, useState } from "react";
import { Button, SelectionToolbar } from "@thekrystalship/krystal";
import { Section, Sub } from "../kit.jsx";

export default function SelectionToolbarSection() {
  const textRef = useRef(null);
  const [kept, setKept] = useState("");
  return (
    <Section id="selection-toolbar" title="SelectionToolbar">
      <Sub title="Select some of these words">
        <div ref={textRef} style={{ maxWidth: 560, lineHeight: 1.65 }}>
          The ticket is for Dune Part Three, Saturday 14 December at 20:30, row H seat 12, at the Albéniz.
          Selecting part of this paragraph shows the bar above the selection; a selection that reaches outside
          it shows nothing.
        </div>
        <SelectionToolbar within={textRef} label="Selected text">
          {(sel) => (
            <>
              <Button variant="ghost" size="sm" icon="copy" onClick={() => navigator.clipboard?.writeText(sel.text)}>Copy</Button>
              <Button variant="ghost" size="sm" icon="bookmark" onClick={() => setKept(sel.text)}>Remember</Button>
            </>
          )}
        </SelectionToolbar>
        {kept && <p style={{ marginTop: 12 }}>Kept: “{kept}”</p>}
      </Sub>
    </Section>
  );
}
