// readAloud.js — reads one finished answer aloud on request, from its row.
//
// The answer's Markdown goes to the assistant's `say` as it is: the harness reduces it to speech with the
// rules a spoken turn uses, so the same markup and code stay unread whichever way an answer is spoken.
// What is left for this module is the route's limit. A long answer is sent in pieces cut between
// paragraphs and outside a fence, the next piece fetched while the one before it plays, so the first
// words are heard after one piece's synthesis and the rest follow without a gap.
//
// One answer plays at a time: asking for another, or for the same one again, ends what plays.
//
// `speaking` is true from the moment the first piece is ready until the reading ends, and the first sound
// follows it by LEAD_MS: the time the voice's presence takes to arrive. `level()` is the loudness of what
// is heard, for whatever shows the voice.

import React from "react";
import { chatAudio } from "./chatAudio.js";

// A piece's ceiling in characters of Markdown. The route limits what is said after the markup is
// dropped, which is never longer, so a piece within this is within that.
const PIECE = 3000;

// How long the first piece waits after `speaking` turns true, in milliseconds.
const LEAD_MS = 420;

/**
 * Cuts an answer into pieces of at most `max` characters, between paragraphs and never inside a fenced
 * code block. A paragraph longer than `max` is cut at the last sentence end, else the last space, before it.
 * @param {string} markdown
 * @param {number} [max]
 * @returns {string[]}
 */
function speechPieces(markdown, max = PIECE) {
  const blocks = [];
  let block = [];
  let fenced = false;
  for (const line of String(markdown || "").split("\n")) {
    if (/^\s*```/.test(line)) fenced = !fenced;
    if (!fenced && line.trim() === "" && !/^\s*```/.test(line)) {
      if (block.length) blocks.push(block.join("\n"));
      block = [];
    } else {
      block.push(line);
    }
  }
  if (block.length) blocks.push(block.join("\n"));

  const pieces = [];
  let current = "";
  const flush = () => { if (current) pieces.push(current); current = ""; };
  for (const text of blocks) {
    for (const part of cut(text, max)) {
      if (current && current.length + 2 + part.length > max) flush();
      current = current ? current + "\n\n" + part : part;
    }
  }
  flush();
  return pieces.filter((p) => p.trim() !== "");
}

function cut(text, max) {
  const parts = [];
  let rest = text;
  while (rest.length > max) {
    const head = rest.slice(0, max);
    let at = Math.max(head.lastIndexOf(". "), head.lastIndexOf("! "), head.lastIndexOf("? "), head.lastIndexOf("\n"));
    at = at > 0 ? at + 1 : head.lastIndexOf(" ");
    if (at <= 0) at = max;
    parts.push(rest.slice(0, at));
    rest = rest.slice(at).trimStart();
  }
  parts.push(rest);
  return parts;
}

/**
 * Reads answers aloud through an assistant client's `say`.
 * @param {object} options
 * @param {{ say: (text: string, opts?: { signal?: AbortSignal, markdown?: boolean }) => Promise<Blob> } | null} options.client null while the assistant cannot speak: nothing is read
 * @param {unknown} options.scope what the reading belongs to (the open conversation); a change of it stops the reading
 * @returns {{ reading: number | null, speaking: boolean, level: () => number, failed: number | null, toggle: (key: number, markdown: string) => void, stop: () => void }}
 */
function useReadAloud({ client, scope }) {
  const [reading, setReading] = React.useState(/** @type {number | null} */ (null));
  const [speaking, setSpeaking] = React.useState(false);
  const [failed, setFailed] = React.useState(/** @type {number | null} */ (null));
  const run = React.useRef(null);
  // The reading is one of the voices the graph can duck, pause and stop; `stop` is defined below, so it is reached through a ref.
  const stopRef = React.useRef(() => {});
  const unregister = React.useRef(/** @type {(() => void) | null} */ (null));

  const stop = React.useCallback(() => {
    const current = run.current;
    run.current = null;
    if (unregister.current) { unregister.current(); unregister.current = null; }
    if (current) {
      current.ctrl.abort();
      if (current.audio) { current.audio.pause(); current.audio.removeAttribute("src"); }
      for (const url of current.urls) URL.revokeObjectURL(url);
    }
    setReading(null);
    setSpeaking(false);
  }, []);

  stopRef.current = stop;

  const toggle = React.useCallback((key, markdown) => {
    const was = run.current && run.current.key;
    stop();
    setFailed(null);
    if (!client || was === key) return;

    // The gesture that asks for the voice creates and resumes the audio context.
    chatAudio.arm();
    const state = { key, ctrl: new AbortController(), audio: null, urls: [] };
    run.current = state;
    unregister.current = chatAudio.register({ stop: () => stopRef.current(), active: () => run.current === state });
    setReading(key);

    const fetchPiece = (text) =>
      client.say(text, { signal: state.ctrl.signal, markdown: true })
        // Nothing in a piece to read (it is only code) is a piece to pass over; anything else ends the reading.
        .catch((e) => { if (e && e.status === 400) return null; throw e; });

    const pieces = speechPieces(markdown);
    const play = async () => {
      let ahead = pieces.length ? fetchPiece(pieces[0]) : Promise.resolve(null);
      let played = 0;
      for (let i = 0; i < pieces.length; i++) {
        const blob = await ahead;
        if (run.current !== state) return;
        ahead = i + 1 < pieces.length ? fetchPiece(pieces[i + 1]) : Promise.resolve(null);
        ahead.catch(() => {});
        if (!blob) continue;
        const url = URL.createObjectURL(blob);
        state.urls.push(url);
        const audio = new Audio(url);
        state.audio = audio;
        if (played === 0) {
          setSpeaking(true);
          await new Promise((wake) => setTimeout(wake, LEAD_MS));
          if (run.current !== state) return;
        }
        chatAudio.routeElement(audio);
        await chatAudio.ready();
        if (run.current !== state) return;
        await new Promise((done, fail) => {
          audio.onended = () => done();
          audio.onerror = () => fail(new Error("playback"));
          audio.play().catch(fail);
        });
        played++;
      }
      if (run.current === state && played === 0) throw new Error("nothing to read");
    };
    play().then(
      () => { if (run.current === state) stop(); },
      (e) => {
        if (run.current !== state || (e && e.name === "AbortError")) return;
        stop();
        setFailed(key);
      });
  }, [client, stop]);

  React.useEffect(() => stop, [scope, stop]);

  return { reading, speaking, level: chatAudio.level, failed, toggle, stop };
}

export { speechPieces, useReadAloud, LEAD_MS };
