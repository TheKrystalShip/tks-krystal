// ChatVoiceBar.jsx — the composer while a voice session is open: a level meter, what the assistant hears, and the
// session's three controls. It is a mode of the composer's box, drawn inside it.

import React from "react";
import { Button, IconButton } from "@thekrystalship/krystal";

const BARS = 4;
/** Each bar follows the level scaled by its own share, so the meter has a shape rather than one height. */
const SHARE = [0.55, 0.9, 1, 0.7];

/**
 * @typedef {object} ChatMicLevelProps
 * @property {() => number} level the microphone's loudness now, 0..1, read once per drawn frame
 * @property {boolean} [muted] greys the meter and holds it flat
 */

/**
 * A small meter of the microphone. One frame loop writes the bars' heights through refs, so React does not render per
 * frame.
 * @param {ChatMicLevelProps} props
 */
function ChatMicLevel({ level, muted = false }) {
  const bars = React.useRef(/** @type {(HTMLElement | null)[]} */ ([]));
  const read = React.useRef(level);
  read.current = level;
  React.useEffect(() => {
    let raf = 0;
    const frame = () => {
      const v = muted || !read.current ? 0 : read.current();
      bars.current.forEach((el, i) => { if (el) el.style.transform = `scaleY(${(0.18 + 0.82 * Math.min(1, v * SHARE[i])).toFixed(3)})`; });
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [muted]);
  return (
    <span className={"k-chat-level" + (muted ? " k-is-muted" : "")} aria-hidden="true">
      {Array.from({ length: BARS }, (_, i) => <i key={i} ref={(el) => { bars.current[i] = el; }} />)}
    </span>
  );
}

/**
 * @typedef {object} ChatVoiceBarProps
 * @property {string} state what the session is doing, in a word: `Listening`, `Muted`
 * @property {string} [heard] the words heard so far in a turn not yet settled; shown in place of `state`
 * @property {() => number} level the microphone's loudness now, 0..1
 * @property {boolean} muted whether the microphone is stopped
 * @property {() => void} onMute stops the microphone, or starts it again
 * @property {() => void} onType gives the field back while the session stays open
 * @property {() => void} onEnd closes the session
 */

/**
 * The voice bar.
 * @param {ChatVoiceBarProps} props
 */
function ChatVoiceBar({ state, heard, level, muted, onMute, onType, onEnd }) {
  return (
    <div className="k-chat-voicebar" role="group" aria-label="Voice session">
      <div className="k-chat-voicebar__state">
        <ChatMicLevel level={level} muted={muted} />
        <span className={"k-chat-voicebar__words" + (heard ? " k-is-heard" : "")} role="status">{heard || state}</span>
      </div>
      <div className="k-chat-voicebar__actions">
        <IconButton icon="keyboard" label="Type" title="Type" variant="ghost" size="sm" onClick={onType} />
        <IconButton icon={muted ? "mic-off" : "mic"} label="Mute" title="Mute" variant="ghost" size="sm" pressed={muted} onClick={onMute} />
        <Button variant="outline" size="sm" onClick={onEnd}>End</Button>
      </div>
    </div>
  );
}

export { ChatMicLevel, ChatVoiceBar };
