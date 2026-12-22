import React from "react";
import { Bands, RadioGroup } from "@thekrystalship/krystal";
import { Section, Sub } from "../kit.jsx";

const BANDS = [
  { id: "engaged", name: "Engaged", span: "5 ft", items: [{ id: "wren", name: "Wren Ashby" }] },
  { id: "near", name: "Near", span: "30 ft", items: [{ id: "r1", name: "Giant Rat 1", stated: "20 ft" }, { id: "r2", name: "Giant Rat 2" }] },
  { id: "far", name: "Far", span: "120 ft", items: [{ id: "r3", name: "Giant Rat 3", stated: "70 ft" }, { id: "x", name: "Something moving", dim: true }] },
];

export default function BandsSection() {
  const [opened, setOpened] = React.useState(null);
  const [place, setPlace] = React.useState("far");
  const open = BANDS.map((b) => ({
    ...b,
    items: b.items.map((it) => (it.id === opened ? { ...it, chips: (
      <RadioGroup variant="segmented" value={place} onChange={setPlace} label={`Move ${it.name}`}
        options={[{ value: "engaged", label: "Engaged" }, { value: "near", label: "Near" }, { value: "far", label: "Far" }]} />
    ) } : it)),
  }));
  return (
    <Section id="bands" title="Bands">
      <Sub title="From a subject, with stated and unknown distances">
        <div style={{ maxWidth: 520 }}><Bands subject="From the group" bands={BANDS} /></div>
      </Sub>
      <Sub title="Narrow: a band to a row">
        <div style={{ maxWidth: 300 }}><Bands subject="From the group" bands={BANDS} /></div>
      </Sub>
      <Sub title={"Items open, the pressed one carries its own control: " + (opened ?? "none")}>
        <div style={{ maxWidth: 520 }}>
          <Bands subject="From the group" bands={open} onOpen={(id) => setOpened((o) => (o === id ? null : id))} />
        </div>
      </Sub>
    </Section>
  );
}
