import React from "react";
import { Button, Story } from "@thekrystalship/krystal";
import { Section, Sub, row } from "../kit.jsx";

// The playground's two-band placeholder picture, the one the avatar examples crop.
const BANDS = "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='72' height='200'%3E%3Crect width='72' height='80' fill='%23c06040'/%3E%3Crect y='80' width='72' height='120' fill='%2340a0c0'/%3E%3C/svg%3E";

const big = { margin: 0, color: "var(--fg-1)", fontSize: "var(--text-5xl)", fontWeight: "var(--w-bold)", lineHeight: 1 };
const line = { margin: 0, fontSize: "var(--text-lg)", color: "var(--fg-2)" };
// What stands on the right of a slide in the wide layout.
const poster = { width: 180, aspectRatio: "2 / 3", objectFit: "cover", borderRadius: "var(--r-sm)", boxShadow: "var(--shadow-2)" };

const SLIDES = [
  {
    id: "intro", label: "Your year so far", seconds: 5,
    content: <><p style={line}>Here is</p><p style={big}>your year so far</p></>,
  },
  {
    id: "hours", label: "128 hours together", backdrop: BANDS,
    content: <><p style={big}>128</p><p style={line}>hours together, across 42 evenings</p></>,
    footer: <Button variant="secondary" icon="share-2">Share</Button>,
    aside: <img src={BANDS} alt="" style={poster} />,
  },
  {
    id: "longest", label: "Your longest day",
    content: <><p style={line}>Your longest day</p><p style={big}>6 h 40 min</p></>,
  },
  {
    id: "thanks", label: "Thank you", backdrop: BANDS,
    content: <><p style={big}>Thank you</p><p style={line}>See you next time.</p></>,
    footer: <Button variant="primary" icon="rotate-ccw">Watch again</Button>,
  },
];

const title = <span>Your year</span>;

export default function StorySection() {
  const [open, setOpen] = React.useState(false);
  const [ended, setEnded] = React.useState(false);
  return (
    <Section id="story" title="Story">
      <Sub title="A wide box: the frame in the middle, the backdrop blurred behind it">
        <div style={{ height: 560, border: "var(--edge)", borderRadius: "var(--r-sm)", overflow: "hidden" }}>
          <Story label="Your year so far" title={title} slides={SLIDES} onEnd={() => setEnded(true)} />
        </div>
        <p style={{ margin: "8px 0 0", fontSize: 12, color: "var(--fg-3)" }}>{ended ? "onEnd called" : "onEnd not yet called"}</p>
      </Sub>
      <Sub title="A narrow box: the slide is the whole box; autoAdvance false moves by taps and keys alone">
        <div style={{ width: 340, height: 600, maxWidth: "100%", border: "var(--edge)", borderRadius: "var(--r-sm)", overflow: "hidden" }}>
          <Story label="Your year so far, by hand" title={title} slides={SLIDES} autoAdvance={false} />
        </div>
      </Sub>
      <Sub title="Over the whole viewport, as a site shows it">
        <div style={row}><Button onClick={() => setOpen(true)}>Open the story</Button></div>
        {open && (
          <div style={{ position: "fixed", inset: 0, zIndex: 100 }}>
            <Story label="Your year so far" title={title} slides={SLIDES} onClose={() => setOpen(false)} />
          </div>
        )}
      </Sub>
    </Section>
  );
}
