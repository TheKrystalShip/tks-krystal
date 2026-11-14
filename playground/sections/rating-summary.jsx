import { RatingSummary, Button } from "@thekrystalship/krystal";
import { Section, Sub } from "../kit.jsx";

export default function RatingSummarySection() {
  return (
    <Section id="rating-summary" title="RatingSummary">
      <Sub title="A block, with the site's action">
        <div style={{ maxWidth: 240 }}>
          <RatingSummary value={7.5} count={4} countLabel={(n) => `from ${n} reviews`}
            action={<Button icon="pencil" size="sm">Write a review</Button>} />
        </div>
      </Sub>
      <Sub title="inline: one row, for a phone or the line under a heading">
        <div style={{ maxWidth: 420 }}>
          <RatingSummary inline value={7.5} count={4} countLabel={(n) => `from ${n} friends`}
            action={<Button size="sm">Edit yours</Button>} />
        </div>
      </Sub>
      <Sub title="One rating, out of 5, and none yet">
        <div style={{ display: "flex", gap: 32, flexWrap: "wrap" }}>
          <RatingSummary value={4} max={5} count={1} />
          <RatingSummary count={0} action={<Button size="sm" variant="primary">Rate it</Button>} />
        </div>
      </Sub>
    </Section>
  );
}
