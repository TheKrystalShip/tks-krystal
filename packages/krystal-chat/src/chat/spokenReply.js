// spokenReply.js — plays an answer the assistant is reading aloud, one sentence at a time.
//
// The assistant emits `audio.delta` frames INTERLEAVED with the text: each sentence is synthesised the
// moment it is written, so the first arrives while the model is still writing the third. This queues
// them and plays them back to back, which is the whole job — a sentence that waited for the previous
// one to finish is a sentence that arrives on time, and one played the instant it lands talks over
// the answer.
//
// AUTOPLAY: a browser refuses audio until the page has been interacted with, and an AudioContext
// created before that starts `suspended`. Sending a message IS an interaction, so the context is
// created and resumed on the send that asked to be spoken — not at import, and not on the frame,
// which arrives seconds later with no gesture behind it.
//
// It decodes rather than streams. Each frame is a self-contained file, so there is no decoder state
// between sentences and a dropped one costs exactly itself.

import { chatAudio } from "./chatAudio.js";

// One turn's spoken answer: the sentences still to play, and what is playing now.
/**
 * One turn's spoken answer: queues `audio.delta` frames and plays them back to back. `onIdle` is
 * called each time the last sentence queued has been played, which is when a surface listening
 * hands-free may listen again without hearing the assistant's own voice.
 * @param {{ onIdle?: () => void }} [options]
 * @returns {{ push: (frame: { mime: string, data: string }) => void, stop: () => void, level: () => number, readonly speaking: boolean }}
 */
function createSpokenReply({ onIdle } = {}) {
  let queue = [];
  let playing = false;
  let source = null;
  let stopped = false;
  // While a sentence plays or waits, the answer is one of the voices the graph can duck, pause and stop.
  /** @type {(() => void) | null} */
  let unregister = null;
  const registered = () => {
    if (!unregister) unregister = chatAudio.register({ stop: () => reply.stop(), active: () => playing || queue.length > 0 });
  };
  const unregistered = () => {
    if (unregister) { unregister(); unregister = null; }
  };

  const play = async () => {
    if (playing || stopped) return;
    const next = queue.shift();
    if (!next) return;

    playing = true;
    try {
      const audio = chatAudio.context();
      if (!audio) return;

      // decodeAudioData detaches the buffer it is given, so each frame is decoded from its own copy —
      // a retry or a second listener would otherwise get an empty one.
      const buffer = await audio.decodeAudioData(next.slice(0));
      if (stopped) return;

      await /** @type {Promise<void>} */ (new Promise((done) => {
        source = audio.createBufferSource();
        source.buffer = buffer;
        if (!chatAudio.route(source)) source.connect(audio.destination);
        source.onended = () => { source = null; done(); };
        source.start();
      }));
    } catch {
      // A sentence that will not decode is a sentence not heard. The words are already on the screen,
      // and the rest of the answer still plays — which is why this drops rather than stops.
    } finally {
      playing = false;
      if (!stopped) play();
      if (!playing && queue.length === 0) {
        unregistered();
        if (onIdle) onIdle();
      }
    }
  };

  const reply = {
    // Takes one `audio.delta` frame. Sentences arrive in order and are played in the order they arrive.
    push(frame) {
      if (stopped || !frame || !frame.data) return;
      try {
        const binary = atob(frame.data);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        queue.push(bytes.buffer);
      } catch {
        return;
      }
      registered();
      play();
    },

    // Everything still queued is abandoned and whatever is playing stops. What a new turn, a stop
    // button or leaving the conversation does: an answer nobody is listening to any more should not
    // go on being read out.
    stop() {
      stopped = true;
      unregistered();
      queue = [];
      if (source) {
        try { source.stop(); } catch { /* already ended */ }
        source = null;
      }
      if (onIdle) onIdle();
    },

    // The loudness of what is heard now, 0..1, read once per drawn frame by whatever shows the voice.
    level: () => chatAudio.level(),

    // Whether a sentence is playing or waiting to.
    get speaking() { return playing || queue.length > 0; },
  };
  return reply;
}

// Called on the gesture that asks for audio — the send — so the context exists and is running before
// the first frame lands. Returns whether audio is usable at all, which is what the toggle reports.
/**
 * Creates and resumes the audio context on the gesture that asks for audio.
 * @returns {Promise<boolean>} whether audio is usable at all
 */
function armAudio() {
  return chatAudio.arm();
}

export { createSpokenReply, armAudio };
