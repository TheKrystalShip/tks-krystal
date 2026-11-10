import { useState } from "react";
import { Avatar, Button, ListRow, Pill, SortableList, Stack } from "@thekrystalship/krystal";
import { Section, Sub } from "../kit.jsx";

const START = [
  { id: "bears", title: "Bears Will Be Bears", sub: "Episode 4 · 22 min" },
  { id: "heat", title: "Heat", sub: "1995 · 2 h 50 min" },
  { id: "arrival", title: "Arrival", sub: "2016 · 1 h 56 min" },
  { id: "ronin", title: "Ronin", sub: "1998 · 2 h 2 min" },
  { id: "sicario", title: "Sicario", sub: "2015 · 2 h" },
  { id: "dune", title: "Dune", sub: "2021 · 2 h 35 min" },
];

/** Applies one reported move to a copy of the list: the site's half of the contract. */
function moved(items, { id, to }) {
  const from = items.findIndex((i) => i.id === id);
  const next = items.filter((_, i) => i !== from);
  next.splice(to, 0, items[from]);
  return next;
}

function Queue({ height }) {
  const [items, setItems] = useState(START);
  const [last, setLast] = useState("");
  return (
    <Stack gap={3}>
      <div style={height ? { height, overflowY: "auto", border: "var(--edge)", borderRadius: "var(--r-sm)" } : undefined}>
        <SortableList label="Queue" items={items} itemLabel={(i) => i.title}
          onMove={(m) => { setItems((cur) => moved(cur, m)); setLast(`${m.id} to ${m.to + 1}, after ${m.afterId ?? "nothing"}`); }}
          renderItem={(item, { moving, startMove }) => (
            <ListRow as="div" title={item.title} sub={item.sub}
              lead={<Avatar name={item.title} size={32} />}
              meta={moving ? <Pill size="sm" tone="info">Moving</Pill> : null}
              actions={<Button size="sm" variant="ghost" icon="arrow-up-down" onClick={startMove}>Move</Button>} />
          )} />
      </div>
      <span style={{ color: "var(--fg-3)" }}>{last ? `Last move: ${last}` : "Drag a handle, or press Enter on it."}</span>
    </Stack>
  );
}

export default function SortableSection() {
  return (
    <Section id="sortable" title="SortableList">
      <Sub title="Drag by the handle; the row keeps its click. Move lifts the row for the arrows, Enter drops it, Escape puts it back">
        <Queue />
      </Sub>
      <Sub title="Inside a scrolling panel: dragging near its edge scrolls it">
        <Queue height={220} />
      </Sub>
    </Section>
  );
}
