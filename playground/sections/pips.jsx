import { Pips } from "@thekrystalship/krystal";
import { Section, Sub, row } from "../kit.jsx";

export default function PipsSection() {
  return (
    <Section id="pips" title="Pips">
      <Sub title="Uses left, and uses spent">
        <div style={row}>
          <Pips value={1} max={3} label="Hit Dice" />
          <Pips value={1} max={3} spent label="Hit Dice" />
        </div>
      </Sub>
      <Sub title="Tones">
        <div style={row}>
          <Pips value={2} max={3} tone="success" label="Successes" />
          <Pips value={1} max={3} tone="danger" label="Failures" />
        </div>
      </Sub>
      <Sub title="Sizes">
        <div style={row}>
          <Pips value={2} max={4} size="sm" label="Small" />
          <Pips value={2} max={4} label="Medium" />
          <Pips value={1} max={2} size="lg" label="Large" />
        </div>
      </Sub>
    </Section>
  );
}
