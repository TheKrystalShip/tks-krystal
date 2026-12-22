import React from "react";
import { Stepper } from "@thekrystalship/krystal";
import { Section, Sub, row } from "../kit.jsx";

export default function StepperSection() {
  const [damage, setDamage] = React.useState(7);
  const [time, setTime] = React.useState(12);
  const [players, setPlayers] = React.useState(4);
  const [level, setLevel] = React.useState(1);
  return (
    <Section id="stepper" title="Stepper">
      <Sub title="With amounts, from 0">
        <div style={row}><Stepper label="Damage" value={damage} onChange={setDamage} min={0} quick={[-5, -1, 1, 5, 10]} /></div>
      </Sub>
      <Sub title="Typed: the field may be empty while it is edited, and takes ArrowUp and ArrowDown">
        <div style={row}><Stepper label="Time" unit="min" typed value={time} onChange={setTime} min={0} max={240} quick={[5, 15]} /></div>
      </Sub>
      <Sub title="Small, for a count set in a form, from 1 to 8">
        <div style={row}><Stepper label="Players" size="sm" value={players} onChange={setPlayers} min={1} max={8} /></div>
      </Sub>
      <Sub title="Formatted figure, and disabled">
        <div style={row}>
          <Stepper label="Level" size="sm" value={level} onChange={setLevel} min={0} max={3} format={(n) => (n ? `+${n}` : "0")} />
          <Stepper label="Locked" size="sm" value={3} disabled />
        </div>
      </Sub>
    </Section>
  );
}
