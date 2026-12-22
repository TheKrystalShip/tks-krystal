import React from "react";
import { Button, Meter, Pips, Stepper, TurnOrder } from "@thekrystalship/krystal";
import { Section, Sub } from "../kit.jsx";

const ORDER = [
  { id: "wren", figure: 18, name: "Wren Ashby", meta: "HP 21/24" },
  { id: "rats", figure: 14, name: "Giant Rats", short: "Rats", count: 3, sub: <Pips value={3} max={4} label="Standing" />, subOpens: "set how many stand",
    members: [{ id: "r1", name: "Giant Rat 1", meta: "5/7" }, { id: "r2", name: "Giant Rat 2", meta: "7/7" }, { id: "r3", name: "Giant Rat 3", meta: "2/7" }, { id: "r4", name: "Giant Rat 4", out: true }] },
  { id: "brom", figure: 11, name: "Brom Ironfoot", sub: <Meter value={60} label="Hit points" />, meta: "HP 14/24" },
  { id: "mira", figure: null, name: "Mira Thistledown" },
  { id: "goblin", figure: 6, name: "Goblin", out: true },
];

export default function TurnOrderSection() {
  const [current, setCurrent] = React.useState("wren");
  const [said, setSaid] = React.useState("Nothing pressed");
  const [hp, setHp] = React.useState(14);
  const entries = ORDER.map((e) => (e.id === "brom" ? { ...e, panel: <Stepper size="sm" label="Brom's hit points" value={hp} onChange={setHp} min={0} max={24} /> } : e));
  const step = () => {
    const i = ORDER.findIndex((e) => e.id === current);
    const next = ORDER.slice(i + 1).concat(ORDER).find((e) => !e.out && e.id !== current);
    if (next) setCurrent(next.id);
  };
  return (
    <Section id="turn-order" title="TurnOrder">
      <Sub title={"List: rows open, the group's members open, its gauge opens apart, a quick control under Brom, Mira has not rolled. " + said}>
        <div style={{ maxWidth: 400 }}>
          <TurnOrder round={2} current={current} entries={entries}
            onOpen={(id, group) => setSaid(group ? `Opened ${id} of ${group}` : `Opened ${id}`)}
            onOpenSub={(id) => setSaid(`Opened the gauge of ${id}`)}
            foot={<Button onClick={step}>Next turn</Button>} />
        </div>
      </Sub>
      <Sub title="List, read only">
        <div style={{ maxWidth: 400 }}><TurnOrder round={1} current="brom" entries={ORDER.slice(0, 3)} /></div>
      </Sub>
      <Sub title="Strip, for a phone's head: the current entry first">
        <div style={{ maxWidth: 360 }}><TurnOrder variant="strip" round={2} current="brom" entries={ORDER} /></div>
      </Sub>
    </Section>
  );
}
