import React from "react";
import { ChatMessage, ChatPresence, ChatVoiceBar, openMicrophone } from "@thekrystalship/krystal-chat";
import { Button } from "@thekrystalship/krystal";
import { Section, Sub } from "../kit.jsx";

const NOW = Date.UTC(2026, 9, 30, 14, 2);

const THREAD = [
  { role: "user", content: "What crashed Ketchup?", ts: NOW },
  { role: "assistant", content: "The log shows the server ran out of memory while saving the world. Its save has grown from 180 MB to 410 MB over the last month, and the instance is still capped at 2 GB.", turnId: 1, ts: NOW + 9000 },
  { role: "user", content: "Do it after everyone logs off.", ts: NOW + 60000 },
  { role: "assistant", content: "I will raise Ketchup's memory to 4 GB and restart it as soon as the last player leaves, and tell you here when it is done.", turnId: 2, ts: NOW + 64000 },
];

// A voice made of syllables: each a short burst that rises fast and decays, in phrases with pauses between.
// It stands in for the loudness a played voice measures, with a seeded generator so a run is repeatable.
function createVoice() {
  let seed = 9;
  const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  let sylls = [];
  let next = 0;
  let phraseEnd = 2 + rand() * 1.5;
  let pauseEnd = 0;
  let pause = false;
  return (t) => {
    if (!pause && t > phraseEnd) { pause = true; pauseEnd = t + 0.45 + rand() * 0.5; }
    if (pause && t > pauseEnd) { pause = false; phraseEnd = t + 2 + rand() * 2; next = t; }
    if (!pause && t >= next) {
      sylls.push({ t0: t, amp: 0.4 + rand() * 0.6, dur: 0.12 + rand() * 0.12 });
      next = t + 0.15 + rand() * 0.12 + (rand() < 0.22 ? 0.12 + rand() * 0.1 : 0);
    }
    sylls = sylls.filter((s) => t - s.t0 < 1);
    let sum = 0;
    for (const s of sylls) {
      const x = t - s.t0;
      sum += (x < 0.035 ? x / 0.035 : Math.exp(-(x - 0.035) / (s.dur * 0.6))) * s.amp;
    }
    return pause ? 0 : Math.min(1, sum);
  };
}

function Stage({ speaking, level }) {
  return (
    <div className="k-chat-main" style={{ height: 420, maxWidth: 680, border: "var(--edge)" }}>
      <div style={{ padding: "12px 16px", borderBottom: "var(--edge)", fontWeight: 600 }}>Assistant</div>
      <ChatPresence active={speaking} level={level} />
      <div style={{ flex: 1, minHeight: 0, overflow: "auto", display: "grid", gap: 16, padding: 16, alignContent: "start" }}>
        {THREAD.map((m, i) => <ChatMessage key={i} msg={m} />)}
      </div>
    </div>
  );
}

function VoiceDemo({ length }) {
  const [speaking, setSpeaking] = React.useState(false);
  const clock = React.useRef({ start: 0, voice: null });
  const timer = React.useRef(0);
  const level = React.useCallback(() => {
    const c = clock.current;
    return c.voice ? c.voice((performance.now() - c.start) / 1000) : 0;
  }, []);
  const speak = () => {
    clearTimeout(timer.current);
    clock.current = { start: performance.now(), voice: createVoice() };
    setSpeaking(true);
    timer.current = window.setTimeout(() => setSpeaking(false), length * 1000);
  };
  const stop = () => { clearTimeout(timer.current); setSpeaking(false); };
  React.useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ display: "flex", gap: 10 }}>
        <Button onClick={speak} disabled={speaking}>Speak</Button>
        <Button variant="ghost" onClick={stop} disabled={!speaking}>Stop</Button>
      </div>
      <Stage speaking={speaking} level={level} />
    </div>
  );
}

// The microphone moves the bubble: open it, and the bubble follows the room.
function MicrophoneDemo() {
  const [on, setOn] = React.useState(false);
  const [refused, setRefused] = React.useState(false);
  const meter = React.useRef(() => 0);
  const close = React.useRef(null);
  const level = React.useCallback(() => meter.current(), []);
  const listen = async () => {
    setRefused(false);
    try {
      close.current = await openMicrophone(() => {}, (read) => { meter.current = read; });
      setOn(true);
    } catch {
      setRefused(true);
    }
  };
  const stop = () => {
    if (close.current) close.current();
    close.current = null;
    setOn(false);
  };
  React.useEffect(() => () => { if (close.current) close.current(); }, []);
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
        <Button onClick={listen} disabled={on}>Listen</Button>
        <Button variant="ghost" onClick={stop} disabled={!on}>Stop</Button>
        {refused && <span>The microphone was refused.</span>}
      </div>
      <Stage speaking={on} level={level} />
    </div>
  );
}

// The composer's voice bar in its states: listening, the words of a turn not yet settled, and muted.
function VoiceBarDemo() {
  const [muted, setMuted] = React.useState(false);
  const level = React.useCallback(() => 0.5 + 0.5 * Math.sin(performance.now() / 160), []);
  return (
    <div style={{ display: "grid", gap: 12, maxWidth: 560 }}>
      <div className="k-chat-composer__box k-chat-composer__box--voice">
        <ChatVoiceBar state={muted ? "Muted" : "Listening"} level={level} muted={muted}
          onMute={() => setMuted((m) => !m)} onType={() => {}} onEnd={() => {}} />
      </div>
      <div className="k-chat-composer__box k-chat-composer__box--voice">
        <ChatVoiceBar state="Listening" heard="and who's on" level={level} muted={false}
          onMute={() => {}} onType={() => {}} onEnd={() => {}} />
      </div>
    </div>
  );
}

export default function ChatPresenceSection() {
  return (
    <Section id="chat-presence" title="The assistant's presence while it speaks">
      <Sub title="ChatPresence: a simulated voice of three phrases; the bubble drops in under the header, moves with the loudness and rises out when the voice ends, and the shadow hangs from the header while it is there">
        <VoiceDemo length={12} />
      </Sub>
      <Sub title="ChatVoiceBar: the composer while a voice session listens, with Mute pressed and the words heard so far">
        <VoiceBarDemo />
      </Sub>
      <Sub title="ChatPresence driven by the microphone: its loudness moves the bubble, which stays while the microphone is open">
        <MicrophoneDemo />
      </Sub>
    </Section>
  );
}
