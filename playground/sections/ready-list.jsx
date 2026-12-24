import React from "react";
import { IconButton, Pill, ReadyList } from "@thekrystalship/krystal";
import { Section, Sub } from "../kit.jsx";

export default function ReadyListSection() {
  const [said, setSaid] = React.useState("Nothing opened");
  const more = (name) => <IconButton icon="ellipsis" label={`${name}: more`} variant="ghost" />;
  return (
    <Section id="ready-list" title="ReadyList">
      <Sub title={"Each standing; the first two seats open. " + said}>
        <div style={{ maxWidth: 560 }}>
          <ReadyList label="Seats" seats={[
            { id: "dana", name: "Dana Reyes", host: true, state: "ready" },
            { id: "ilse", name: "Ilse Brandt", detail: "Mira · Rogue 3", you: true, state: "ready", onOpen: () => setSaid("Opened Mira"), action: more("Ilse Brandt") },
            { id: "theo", name: "Theo Okafor", detail: "Brom · Fighter 3", state: "waiting", onOpen: () => setSaid("Opened Brom"), marks: <Pill tone="warn" size="sm" icon="triangle-alert">1</Pill> },
            { id: "noor", name: "Noor Haddad", state: "waiting", doing: "Choosing", doingIcon: "scroll-text" },
            { id: "rafa", name: "Rafa Lindqvist", detail: "Wren · Ranger 3", state: "absent" },
            { id: "open", state: "open" },
          ]} />
        </div>
      </Sub>
    </Section>
  );
}
