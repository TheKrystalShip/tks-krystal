import React from "react";

// useVoiceSession — the hands-free session as the chat holds it: one session per person, on one conversation, open
// until the person closes it (`kgsm-docs/reference/assistant-wire-contract.md`, "The voice session").
//
// The assistant decides what an utterance means; this holds what the page does around that: it opens the session
// (a button, or the trigger), sends each utterance the listener cuts, hands what each became to `onOutcome`, tells
// the assistant at least every 30 s that the page is still there (it ends a session 90 s without contact), and keeps
// what the person's other surfaces do with the session (`voice.opened`, `voice.closed`, `voice.heard`) in step.
//
// A session is MINE when this surface opened it: only it holds the microphone and sends the keep-alive. One a
// different surface opened is shown, and the exchange in it, but never listened to from here, so two microphones
// are never open on one person's room.

/** How often a keep-alive is sent, in milliseconds: inside the 30 s the assistant asks for. */
export const KEEP_ALIVE_MS = 25000;

// How many heard utterances are remembered, so one reported by the call that sent it and by the event stream is shown once.
const SEEN = 200;

const closedBy = (e) => !!(e && e.envCode === "voice-closed");
// A frame carries its payload flat, as the turn frames do; a nested `session` or `outcome` is read as well.
const sessionOf = (evt) => (evt && evt.session && typeof evt.session === "object" ? evt.session : evt);
const outcomeOf = (evt) => (evt && evt.outcome && typeof evt.outcome === "object" ? evt.outcome : evt);

/**
 * @typedef {object} VoiceSessionOptions
 * @property {import("./types.js").AssistantClient | null} client the assistant's client; null (or one without the voice calls) offers no session
 * @property {string | null} conversationId the conversation on screen: a session this surface holds follows it
 * @property {() => Promise<string>} prepare answers the conversation a session opens on, making the conversation first when none is open
 * @property {(outcome: import("./types.js").VoiceOutcome) => void} onOutcome what an utterance sent from here became, for the page to act on
 * @property {(error: any) => void} [onFailed] an utterance the assistant refused or could not be reached with; the session stays open
 * @property {(outcome: import("./types.js").VoiceOutcome) => void} [onHeard] an utterance heard in the session from any surface, once, but never one that heard nothing
 */

/**
 * The voice session of the open assistant.
 * @param {VoiceSessionOptions} options
 */
export function useVoiceSession({ client, conversationId, prepare, onOutcome, onHeard, onFailed }) {
  const offered = !!(client && typeof client.openVoice === "function" && typeof client.utterance === "function");
  const [held, setHeld] = React.useState(/** @type {{ session: import("./types.js").VoiceSession | null, mine: boolean }} */ ({ session: null, mine: false }));
  const heldRef = React.useRef(held);
  heldRef.current = held;
  const callbacks = React.useRef({ prepare, onOutcome, onHeard, onFailed });
  callbacks.current = { prepare, onOutcome, onHeard, onFailed };
  const ownId = React.useRef(/** @type {string | null} */ (null));
  const seen = React.useRef(/** @type {string[]} */ ([]));
  const chain = React.useRef(/** @type {Promise<unknown>} */ (Promise.resolve()));

  const end = React.useCallback(() => {
    ownId.current = null;
    setHeld(prev => (prev.session ? { session: null, mine: false } : prev));
  }, []);

  const heard = React.useCallback((outcome) => {
    if (!outcome || !outcome.utteranceId || seen.current.includes(outcome.utteranceId)) return;
    seen.current.push(outcome.utteranceId);
    if (seen.current.length > SEEN) seen.current.shift();
    if (outcome.became !== "empty" && callbacks.current.onHeard) callbacks.current.onHeard(outcome);
  }, []);

  // What the person said goes one at a time and in order: an answer to "stop" must not overtake the request before it.
  const send = React.useCallback(/** @param {ArrayBuffer | { text: string, language?: string }} input */ (input) => {
    const run = chain.current.then(async () => {
      if (!client || !heldRef.current.mine) return;
      try {
        const outcome = await client.utterance(input);
        if (!outcome) return;
        if (outcome.became === "close") end();
        heard(outcome);
        callbacks.current.onOutcome(outcome);
      } catch (e) {
        // The session is gone (closed from elsewhere, moved, or not heard from for too long): shown closed, and not
        // opened again, which could take it back from a surface the person has moved to. Any other failure
        // (speech unavailable, a lost connection) is told to the page and leaves the session open.
        if (closedBy(e)) end();
        else if (callbacks.current.onFailed) callbacks.current.onFailed(e);
      }
    });
    chain.current = run;
    return run;
  }, [client, end, heard]);

  // Opens the session on the conversation on screen. `text`, when the trigger captured a request, is the session's
  // first utterance. Resolves whether the session opened, so a caller can fall back to sending the text as a message.
  const open = React.useCallback(/** @param {{ opener: "button" | "trigger", speak?: boolean, text?: string }} how */ async ({ opener, speak, text }) => {
    if (!offered) return false;
    let session;
    try {
      const id = await callbacks.current.prepare();
      session = await client.openVoice({ conversationId: id, opener, speak: !!speak, acknowledge: true });
    } catch {
      return false;
    }
    if (!session || !session.sessionId) return false;
    ownId.current = session.sessionId;
    heldRef.current = { session, mine: true };
    setHeld({ session, mine: true });
    if (text) await send({ text });
    return true;
  }, [client, offered, send]);

  const close = React.useCallback(() => {
    end();
    if (client && typeof client.closeVoice === "function") client.closeVoice().catch(() => {});
  }, [client, end]);

  // Reads the session that stands, for one a surface of the person's opened before this one looked.
  const refresh = React.useCallback(() => {
    if (!offered || typeof client.voice !== "function") return;
    client.voice().then(
      (session) => {
        if (heldRef.current.mine) return;
        setHeld(session && session.sessionId ? { session, mine: false } : { session: null, mine: false });
      },
      () => {});
  }, [client, offered]);
  React.useEffect(() => { refresh(); }, [refresh]);

  /** Takes a frame of the event stream; true when it was a voice frame. */
  const handleEvent = React.useCallback((evt) => {
    if (!evt || typeof evt.type !== "string" || !evt.type.startsWith("voice.")) return false;
    if (evt.type === "voice.opened") {
      const session = sessionOf(evt);
      if (session && session.sessionId) setHeld({ session, mine: ownId.current === session.sessionId });
    } else if (evt.type === "voice.closed") {
      const current = heldRef.current.session;
      // A close that names another session than the one standing is the end of an earlier one.
      if (!evt.sessionId || !current || evt.sessionId === current.sessionId) end();
    } else if (evt.type === "voice.heard") {
      heard(outcomeOf(evt));
    }
    return true;
  }, [end, heard]);

  // The page is still there: any call says so, and a session that is open and quiet would otherwise end as gone.
  const aliveFor = held.mine && held.session ? held.session.sessionId : null;
  React.useEffect(() => {
    if (!aliveFor || !client || typeof client.voiceAlive !== "function") return undefined;
    const timer = setInterval(() => {
      client.voiceAlive().catch((e) => { if (closedBy(e)) end(); });
    }, KEEP_ALIVE_MS);
    return () => clearInterval(timer);
  }, [aliveFor, client, end]);

  // The session follows the conversation on screen: showing another one moves it there.
  const movedFrom = held.mine && held.session && conversationId && conversationId !== held.session.conversationId
    ? held.session : null;
  React.useEffect(() => {
    if (!movedFrom || !client) return;
    client.openVoice({
      conversationId, opener: movedFrom.opener, speak: movedFrom.speak, acknowledge: movedFrom.acknowledge,
      ...(movedFrom.speechFormat ? { speechFormat: movedFrom.speechFormat } : {}),
    }).then(
      (session) => {
        if (!session || !session.sessionId) { end(); return; }
        ownId.current = session.sessionId;
        setHeld({ session, mine: true });
      },
      () => end());
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a move is asked once per conversation shown
  }, [movedFrom && movedFrom.sessionId, conversationId]);

  // Leaving the page ends the session this surface holds.
  React.useEffect(() => () => {
    if (heldRef.current.mine && client && typeof client.closeVoice === "function") client.closeVoice().catch(() => {});
  }, [client]);

  const mine = held.mine && !!held.session;
  const mic = React.useMemo(() => ({ open: mine, onUtterance: (/** @type {ArrayBuffer} */ pcm) => send(pcm) }), [mine, send]);
  return {
    offered,
    session: held.session,
    /** Whether this surface holds the session, and so the microphone. */
    mine,
    open,
    close,
    /**
     * Sends an utterance into the session this surface holds: a recording (16 kHz mono signed 16-bit PCM) or text
     * already read (`{ text, language? }`, a tapped quick reply or a typed line). In order with the microphone's.
     */
    send,
    refresh,
    handleEvent,
    /** What the listener takes: whether the session is open here, and where an utterance goes. */
    mic,
  };
}
