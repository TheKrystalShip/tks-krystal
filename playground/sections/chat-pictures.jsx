import React from "react";
import { Button } from "@thekrystalship/krystal";
import {
  ChatChangesDock, ChatImageForm, ChatPictureCard, ChatPictureTile, ChatThread,
} from "@thekrystalship/krystal-chat";
import { Section, Sub } from "../kit.jsx";

const JOB = { preset: "photo", prompt: "A lighthouse on a rocky coast at dusk, long exposure", width: 768, height: 512, seed: 3860074220, steps: 25, cfg: 7 };
const image = (id, extra = {}) => ({
  id, conversationId: "c1", state: "undecided", createdAt: "2026-11-06T10:00:00Z", expiresAt: new Date(Date.now() + 30 * 86400000).toISOString(),
  job: JOB, mimeType: "image/png", size: 1000, ...extra,
});
const listed = (...images) => new Map(images.map((i) => [i.id, i]));

const pic = (id, status, extra = {}) => ({ id, callId: id, job: JOB, status, ...extra });

// Every way a picture stands, side by side. A drawn picture's bytes are read through `load`; the
// playground draws a stand-in.
const STANDINGS = [
  ["Queued", pic("q", "queued", { place: 2 }), null],
  ["Starting", pic("s", "drawing", { step: 0, of: 25 }), null],
  ["Drawing", pic("d", "drawing", { step: 14, of: 25 }), null],
  ["Ready", pic("r", "ready", { image: image("r") }), listed(image("r"))],
  ["Kept", pic("k", "ready", { image: image("k") }), listed(image("k", { state: "kept" }))],
  ["Discarded", pic("x", "ready", { image: image("x") }), listed()],
  ["Removed after its days", pic("e", "ready", { image: image("e", { expiresAt: "2000-01-01T00:00:00Z" }) }), listed()],
  ["Failed", pic("f", "failed", { reason: "failed", message: "The image program failed, so nothing was drawn." }), null],
  ["Busy", pic("b", "failed", { reason: "busy", message: "Too many pictures are waiting for the card. Try again in a moment." }), null],
  ["Invalid job", pic("i", "failed", { reason: "invalid-job", message: "width: A side is between 256 and 1024 pixels.\nheight: A side is a multiple of 8." }), null],
  ["Cancelled", pic("c", "failed", { reason: "cancelled", message: "" }), null],
];

const PRESETS = {
  available: true, undecidedDays: 30,
  presets: [
    { id: "photo", label: "Photograph", square: { width: 512, height: 512 }, landscape: { width: 768, height: 512 },
      portrait: { width: 512, height: 768 }, maxPixels: 393216, defaultSteps: 25, defaultCfg: 7 },
    { id: "art", label: "Illustration", square: { width: 512, height: 512 }, landscape: { width: 768, height: 512 },
      portrait: { width: 512, height: 768 }, maxPixels: 393216, defaultSteps: 30, defaultCfg: 6 },
  ],
  limits: { maxPromptLength: 1000, minSteps: 1, maxSteps: 50, minCfg: 1, maxCfg: 15, minSide: 256, maxSide: 1024, sideMultiple: 8, maxSeed: 4294967295, maxJobs: 2 },
};

function FormExample() {
  const [open, setOpen] = React.useState(false);
  const [job, setJob] = React.useState(null);
  const anchor = React.useRef(null);
  return (
    <div ref={anchor} style={{ display: "flex", gap: 8, minHeight: 80 }}>
      <Button variant="outline" icon="image-plus" onClick={() => { setJob(null); setOpen(true); }}>Generate image</Button>
      <Button variant="outline" icon="rotate-ccw" onClick={() => { setJob(JOB); setOpen(true); }}>Open on a picture's job</Button>
      <ChatImageForm open={open} onClose={() => setOpen(false)} anchorRef={anchor} presets={PRESETS} initial={job}
        prompt="a lighthouse" running={1} nonce={job ? 1 : 0} onSubmit={() => new Promise((resolve) => setTimeout(resolve, 600))} />
    </div>
  );
}

function DockFrame({ height }) {
  const [open, setOpen] = React.useState(false);
  const [undecided, setUndecided] = React.useState([
    image("a"), image("b", { job: { ...JOB, prompt: "A watercolour fox in a snowy forest", preset: "art" } }),
  ]);
  const [kept, setKept] = React.useState([]);
  const decide = (img, keep) => {
    setUndecided((u) => u.filter((x) => x.id !== img.id));
    if (keep) setKept((k) => [...k, { ...img, state: "kept" }]);
  };
  return (
    <div className="k-chat-main" style={{ height, maxWidth: 760 }}>
      <div className="k-chat-scroll" />
      <div className="k-chat-composer">
        <ChatChangesDock changes={[]} open={open} onOpenChange={setOpen} onKeep={() => {}} onUndo={() => {}}
          pictures={{ undecided, kept, onKeep: (i) => decide(i, true), onDiscard: (i) => decide(i, false), onAgain: () => {} }} />
        <div className="k-chat-composer__box" style={{ padding: "12px 14px", color: "var(--fg-3)", fontSize: 14 }}>Message the assistant</div>
      </div>
    </div>
  );
}

export default function ChatPicturesSection() {
  const api = { listed: null, onAgain: () => {}, onCancel: () => {} };
  return (
    <Section id="chat-pictures" title="Pictures">
      <Sub title="ChatPictureCard, the assistant's picture, by how it stands">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: 16 }}>
          {STANDINGS.map(([label, picture, list]) => (
            <div key={label} style={{ display: "grid", gap: 4 }}>
              <span style={{ fontSize: 12, color: "var(--fg-3)" }}>{label}</span>
              <ChatPictureCard picture={picture} pictures={{ ...api, listed: list }} />
            </div>
          ))}
        </div>
      </Sub>
      <Sub title="ChatPictureTile, a form job's picture under the person's bubble">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: 16, maxWidth: 960 }}>
          {[["Queued", pic("tq", "queued", { place: 1 }), null], ["Drawing", pic("td", "drawing", { step: 14, of: 25 }), null],
            ["Drawn", pic("tr", "ready", { image: image("tr") }), listed(image("tr"))],
            ["Portrait", pic("tp", "ready", { job: { ...JOB, width: 512, height: 768 }, image: image("tp", { job: { ...JOB, width: 512, height: 768 } }) }), listed(image("tp", { job: { ...JOB, width: 512, height: 768 } }))],
          ].map(([label, picture, list]) => (
            <div key={label} style={{ display: "grid", gap: 4, justifyItems: "end" }}>
              <span style={{ fontSize: 12, color: "var(--fg-3)", justifySelf: "start" }}>{label}</span>
              <ChatPictureTile picture={picture} pictures={{ ...api, listed: list }} />
            </div>
          ))}
        </div>
      </Sub>
      <Sub title="In the thread: the person's job, then the assistant's follow-up">
        <div style={{ maxWidth: 560 }}>
          <ChatThread assistantName="Assistant" pictures={{ ...api, listed: listed(image("t1"), image("t2")) }} messages={[
            { role: "user", content: JOB.prompt, picture: pic("t1", "ready", { image: image("t1") }) },
            { role: "user", content: "make the sky stormier" },
            { role: "assistant", content: "Done; I kept the seed so the coast stays the same.", startedAt: 1000, endedAt: 7000,
              tools: [{ id: "x", tool: "generate_image", label: "Generate image", values: [], state: "done", summary: "Generated", cls: "write", durationMs: 6000 }],
              pictures: [pic("t2", "ready", { image: image("t2", { job: { ...JOB, prompt: "A lighthouse under a stormy sky at dusk" } }) })] },
          ]} />
        </div>
      </Sub>
      <Sub title="ChatChangesDock with pictures: they wait on the person beside any changes">
        <DockFrame height={420} />
      </Sub>
      <Sub title="ChatImageForm: a popover over the composer, a sheet on a phone">
        <FormExample />
      </Sub>
    </Section>
  );
}
