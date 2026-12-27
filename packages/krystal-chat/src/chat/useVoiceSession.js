import React from "react";
import { HAPTIC, buzz } from "@thekrystalship/krystal";
import { loadVoiceActivity, voiceActivitySupported } from "../lib/voiceActivity.js";

// useVoiceSession — the hands-free session as the chat holds it: one session per person, on one conversation, open
// until the person closes it (`kgsm-docs/reference/assistant-wire-contract.md`, "The voice session").
//
// The assistant decides what an utterance means; this holds what the page does around that: it opens the session,
// sends each utterance the listener cuts, hands what each became to `onOutcome`, tells
// the assistant at least every 30 s that the page is still there (it ends a session 90 s without contact), and keeps
// what the person's other surfaces do with the session (`voice.opened`, `voice.closed`, `voice.heard`) in step.
//
// Where the assistant judges the end of a turn (the session answers `endpointing`), the microphone hands over segments,
// each at a short pause, and one utterance may be several: an utterance is open only while the last outcome says
// `provisional`; then the next segment goes with `continues: <utteranceId>`, and when the person stays quiet the page
// sends a settle. An outcome that is not provisional is final: no settle and no `continues` follow it.
//
// The microphone is open, muted by voice or closed by a press (`muted`). A spoken *mute* keeps the microphone open for *unmute*
// alone: everything it hears goes marked as muted, which the assistant reads for that one word and throws away. A press closes the microphone, and only a press opens it
// again; a press while muted by voice opens it. The assistant holds none of this, so a session that moves or is opened again
// stays as muted as it was: a page that wants the next one open says `mute(false)`.
//
// A session is MINE when this surface opened it: only it holds the microphone and sends the keep-alive. One a
// different surface opened is shown, and the exchange in it, but never listened to from here, so two microphones
// are never open on one person's room.

/** How often a keep-alive is sent, in milliseconds: inside the 30 s the assistant asks for. */
export const KEEP_ALIVE_MS = 25000;

// How many heard utterances are remembered, so one reported by the call that sent it and by the event stream is shown once.
const SEEN = 200;

// The voice detector a session judging its own speech listens with: whether this browser can run it, and the loading of it.
const DETECTOR = { supported: voiceActivitySupported, load: loadVoiceActivity };

const closedBy = (e) => !!(e && e.envCode === "voice-closed");
// An event carries its payload flat; a nested `session` or `outcome` is read as well.
const sessionOf = (evt) => (evt && evt.session && typeof evt.session === "object" ? evt.session : evt);
const outcomeOf = (evt) => (evt && evt.outcome && typeof evt.outcome === "object" ? evt.outcome : evt);

/**
 * @typedef {object} VoiceSessionOptions
 * @property {import("./types.js").AssistantClient | null} client the assistant's client; null (or one without the voice calls) offers no session
 * @property {string | null} conversationId the conversation on screen: a session this surface holds follows it
 * @property {() => Promise<string>} prepare answers the conversation a session opens on, making the conversation first when none is open
 * @property {(outcome: import("./types.js").VoiceOutcome) => void} onOutcome what an utterance sent from here became, for the page to act on
 * @property {(error: any) => void} [onFailed] an utterance the assistant refused or could not be reached with; the session stays open
 * @property {(outcome: import("./types.js").VoiceOutcome) => void} [onHeard] an utterance heard in the session from any surface, once, but never one that heard nothing, was thrown away while muted, or settled
 * @property {() => void} [onOnset] speech began while the voice detector listens (a few frames of it, before a segment starts)
 * @property {() => void} [onSpeechEnd] that speech is over: it stopped short of a segment, or its segment was cut
 * @property {boolean} [endpointing] whether to ask the assistant to judge where a turn ends, when the browser can run the voice detector (default true)
 * @property {{ supported: () => boolean, load: () => Promise<import("../lib/voiceActivity.js").VoiceActivity> }} [detector] the voice detector, for a surface that brings its own
 */

/**
 * The voice session of the open assistant.
 * @param {VoiceSessionOptions} options
 */
export function useVoiceSession({ client, conversationId, prepare, onOutcome, onHeard, onFailed, onOnset, onSpeechEnd, endpointing: wantsEndpointing = true, detector = DETECTOR }) {
  const offered = !!(client && typeof client.openVoice === "function" && typeof client.utterance === "function");
  const [held, setHeld] = React.useState(/** @type {{ session: import("./types.js").VoiceSession | null, mine: boolean }} */ ({ session: null, mine: false }));
  const heldRef = React.useRef(held);
  heldRef.current = held;
  const callbacks = React.useRef({ prepare, onOutcome, onHeard, onFailed, onOnset, onSpeechEnd });
  callbacks.current = { prepare, onOutcome, onHeard, onFailed, onOnset, onSpeechEnd };
  const ownId = React.useRef(/** @type {string | null} */ (null));
  // The session this surface itself replaced by opening another (a move, or going on without the detector): its
  // `voice.closed` is the end of what was replaced, not of the session now held.
  const replacedId = React.useRef(/** @type {string | null} */ (null));
  const seen = React.useRef(/** @type {string[]} */ ([]));
  const chain = React.useRef(/** @type {Promise<unknown>} */ (Promise.resolve()));
  // The utterance a segment or a settle carries on, while one is open.
  const openUtterance = React.useRef(/** @type {string | null} */ (null));
  // The voice detector this surface listens with, while the session it holds judges its own speech.
  const activityRef = React.useRef(/** @type {import("../lib/voiceActivity.js").VoiceActivity | null} */ (null));
  const detectorBroke = React.useRef(false);
  const detectorRef = React.useRef(detector);
  detectorRef.current = detector;
  const asked = React.useRef(wantsEndpointing);
  asked.current = wantsEndpointing;

  // How the microphone is muted, read as an utterance is sent as well as drawn.
  const [muted, setMutedState] = React.useState(/** @type {"voice" | "press" | null} */ (null));
  const mutedRef = React.useRef(muted);
  const setMuted = React.useCallback((/** @type {"voice" | "press" | null} */ how) => { mutedRef.current = how; setMutedState(how); }, []);

  const dropActivity = React.useCallback(() => {
    const activity = activityRef.current;
    activityRef.current = null;
    if (activity) activity.close();
  }, []);

  // Loads the voice detector when the page asks for endpointing and the browser can run it; null when it cannot, which
  // is asking for no endpointing.
  const loadActivity = React.useCallback(async () => {
    if (!asked.current || detectorBroke.current || !detectorRef.current.supported()) return null;
    try { return await detectorRef.current.load(); } catch { return null; }
  }, []);

  const end = React.useCallback(() => {
    ownId.current = null;
    openUtterance.current = null;
    dropActivity();
    setHeld(prev => (prev.session ? { session: null, mine: false } : prev));
  }, [dropActivity]);

  const heard = React.useCallback((outcome) => {
    if (!outcome || !outcome.utteranceId || seen.current.includes(outcome.utteranceId)) return;
    seen.current.push(outcome.utteranceId);
    if (seen.current.length > SEEN) seen.current.shift();
    if (outcome.became !== "empty" && outcome.became !== "settled" && outcome.became !== "muted" && callbacks.current.onHeard) callbacks.current.onHeard(outcome);
  }, []);

  // What an outcome did to the open utterance: it is open while the assistant says the outcome is provisional.
  const track = (outcome) => {
    const judging = !!(heldRef.current.session && heldRef.current.session.endpointing);
    openUtterance.current = judging && outcome.provisional === true ? outcome.utteranceId : null;
  };

  // Whether what was heard last while muted did not arrive, which has been told.
  const unread = React.useRef(false);

  // The settle of what a spoken mute left open, sent after the outcome that said so.
  const settleRef = React.useRef(() => {});
  // What was said about the microphone itself. A press that closed it stands whatever is still answered.
  const mutedBy = (outcome) => {
    if (outcome.became === "mute" && mutedRef.current === null) {
      setMuted("voice");
      buzz(HAPTIC.TICK);
      // As when Mute is pressed: a turn held open for more words is final.
      settleRef.current();
    } else if (outcome.became === "unmute" && mutedRef.current === "voice") {
      setMuted(null);
      buzz(HAPTIC.TICK);
    }
  };

  // What the person said goes one at a time and in order: an answer to "stop" must not overtake the request before it.
  // A recording carries on the open utterance; text is complete and closes it; a settle (`{ continues }`) is sent by
  // `settle` and by nothing else. What the microphone heard (`heardByMic`) is marked while the session is muted by voice, by how
  // it is muted when its turn to be sent comes: "mute" is answered before what was said right after it goes. What was heard while muted
  // and has not gone when the session opens is not for the assistant, and may hold the same "unmute" again: it is dropped.
  const deliver = React.useCallback(/** @param {ArrayBuffer | { text?: string, language?: string, continues?: string }} input @param {boolean} [settle] @param {boolean} [heardByMic] */ (input, settle = false, heardByMic = false) => {
    const whileMuted = heardByMic && mutedRef.current === "voice";
    const run = chain.current.then(async () => {
      if (!client || !heldRef.current.mine) return;
      const text = !(input instanceof ArrayBuffer || ArrayBuffer.isView(input));
      const marked = heardByMic && mutedRef.current === "voice";
      if (whileMuted && !marked) return;
      let continues = null;
      if (marked) {
        // Nothing is carried on: what was open is settled apart from this.
      } else if (settle) {
        if (!openUtterance.current) return;
        continues = openUtterance.current;
      } else if (!text && heldRef.current.session && heldRef.current.session.endpointing) {
        continues = openUtterance.current;
      }
      try {
        const body = settle ? { continues } : input;
        const opts = marked ? { muted: true } : !text && continues ? { continues } : null;
        const outcome = opts ? await client.utterance(body, opts) : await client.utterance(body);
        unread.current = false;
        if (!outcome) return;
        if (!marked) track(outcome);
        mutedBy(outcome);
        if (outcome.became === "close") end();
        heard(outcome);
        callbacks.current.onOutcome(outcome);
      } catch (e) {
        // The session is gone (closed from elsewhere, moved, or not heard from for too long): shown closed, and not
        // opened again, which could take it back from a surface the person has moved to. Any other failure
        // (speech unavailable, a lost connection) is told to the page and leaves the session open.
        if (closedBy(e)) { end(); return; }
        // A room that talks on while muted is sent every second: that none of it arrives is told once.
        const again = marked && unread.current;
        unread.current = marked;
        if (!again && callbacks.current.onFailed) callbacks.current.onFailed(e);
      }
    });
    chain.current = run;
    return run;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `mutedBy` acts through refs alone
  }, [client, end, heard]);
  const send = React.useCallback(/** @param {ArrayBuffer | { text: string, language?: string }} input */ (input) => deliver(input), [deliver]);
  // The person has stayed quiet since a segment: the turn that is open is final.
  const settle = React.useCallback(() => deliver({}, true), [deliver]);
  settleRef.current = settle;
  // The person's press: closes the microphone, or opens it however it was muted.
  const mute = React.useCallback(/** @param {boolean} on */ (on) => {
    // A turn held open for more words is settled as the microphone stops.
    if (on && mutedRef.current === null) settle();
    setMuted(on ? "press" : null);
  }, [setMuted, settle]);

  // Opens the session on the conversation on screen. `speak` says whether the assistant answers aloud. Resolves whether
  // the session opened.
  const open = React.useCallback(/** @param {{ speak?: boolean }} how */ async ({ speak } = {}) => {
    if (!offered) return false;
    let session;
    let activity = await loadActivity();
    try {
      const id = await callbacks.current.prepare();
      session = await client.openVoice({ conversationId: id, opener: "button", speak: !!speak, ...(activity ? { endpointing: "harness" } : {}) });
    } catch {
      if (activity) activity.close();
      return false;
    }
    if (!session || !session.sessionId) { if (activity) activity.close(); return false; }
    // A session whose assistant gives no verdict works on whole utterances, and listens with no detector.
    if (activity && !session.endpointing) { activity.close(); activity = null; }
    dropActivity();
    activityRef.current = activity;
    openUtterance.current = null;
    ownId.current = session.sessionId;
    heldRef.current = { session, mine: true };
    setHeld({ session, mine: true });
    return true;
  }, [client, offered, loadActivity, dropActivity]);

  const close = React.useCallback(() => {
    end();
    if (client && typeof client.closeVoice === "function") client.closeVoice().catch(() => {});
  }, [client, end]);

  // Reads the session that stands: for one a surface of the person's opened before this one looked, and, after the page lost touch
  // with the assistant, whether its own is still there. An assistant that started again has none.
  const refresh = React.useCallback(() => {
    if (!offered || typeof client.voice !== "function") return;
    const own = ownId.current;
    client.voice().then(
      (session) => {
        // One opened while this was asked is newer than the answer.
        if (heldRef.current.mine && (!own || own !== ownId.current || (session && session.sessionId === own))) return;
        if (own) end();
        setHeld(session && session.sessionId ? { session, mine: false } : { session: null, mine: false });
      },
      () => {});
  }, [client, offered, end]);
  React.useEffect(() => { refresh(); }, [refresh]);

  /** Takes an event of the stream; true when it was a voice event. */
  const handleEvent = React.useCallback((evt) => {
    if (!evt || typeof evt.type !== "string" || !evt.type.startsWith("voice.")) return false;
    if (evt.type === "voice.opened") {
      const session = sessionOf(evt);
      if (session && session.sessionId) {
        const mine = ownId.current === session.sessionId;
        // The call that opened it answered with the session whole; the event of one's own opening adds nothing.
        setHeld(prev => (mine && prev.mine && prev.session && prev.session.sessionId === session.sessionId ? prev : { session, mine }));
      }
    } else if (evt.type === "voice.closed") {
      const current = heldRef.current.session;
      // A close that names another session than the one standing is the end of an earlier one.
      if (evt.sessionId && evt.sessionId === replacedId.current) return true;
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
    replacedId.current = movedFrom.sessionId;
    client.openVoice({
      conversationId, opener: movedFrom.opener, speak: movedFrom.speak,
      ...(movedFrom.speechFormat ? { speechFormat: movedFrom.speechFormat } : {}),
      ...(movedFrom.endpointing && activityRef.current ? { endpointing: "harness" } : {}),
    }).then(
      (session) => {
        if (!session || !session.sessionId) { end(); return; }
        ownId.current = session.sessionId;
        openUtterance.current = null;
        if (!session.endpointing) dropActivity();
        setHeld({ session, mine: true });
      },
      () => end());
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a move is asked once per conversation shown
  }, [movedFrom && movedFrom.sessionId, conversationId]);

  // Leaving the page ends the session this surface holds.
  React.useEffect(() => () => {
    if (heldRef.current.mine && client && typeof client.closeVoice === "function") client.closeVoice().catch(() => {});
    dropActivity();
  }, [client, dropActivity]);

  // The voice detector stopped working: the session goes on without endpointing, opened again as it was, and the page
  // asks for none again.
  const activityFailed = React.useCallback(() => {
    const current = heldRef.current;
    if (!current.mine || !current.session || !client || !activityRef.current) return;
    detectorBroke.current = true;
    dropActivity();
    openUtterance.current = null;
    const { session: was } = current;
    replacedId.current = was.sessionId;
    client.openVoice({
      conversationId: was.conversationId, opener: was.opener, speak: was.speak,
      ...(was.speechFormat ? { speechFormat: was.speechFormat } : {}),
    }).then(
      (session) => {
        if (!session || !session.sessionId) { end(); return; }
        ownId.current = session.sessionId;
        setHeld({ session, mine: true });
      },
      () => end());
  }, [client, dropActivity, end]);

  const mine = held.mine && !!held.session;
  const endpointing = mine && held.session ? held.session.endpointing || null : null;
  const activity = mine && endpointing ? activityRef.current : null;
  const mic = React.useMemo(() => ({
    open: mine,
    onUtterance: (/** @type {ArrayBuffer} */ pcm) => deliver(pcm, false, true),
    muted: muted === "voice",
    endpointing: activity ? endpointing : null,
    activity,
    onQuiet: settle,
    onActivityFailed: activityFailed,
    // Nobody is talking to the assistant while the session is muted, so nothing steps aside for it.
    onOnset: () => { if (mutedRef.current === null && callbacks.current.onOnset) callbacks.current.onOnset(); },
    onSpeechEnd: () => { if (callbacks.current.onSpeechEnd) callbacks.current.onSpeechEnd(); },
  }), [mine, deliver, muted, settle, activity, endpointing, activityFailed]);
  return {
    offered,
    session: held.session,
    /** Whether this surface holds the session, and so the microphone. */
    mine,
    /** How the microphone is muted: `voice` listens for "unmute" alone, `press` hears nothing (the page closes the microphone), null is open. It outlives the session: a page that wants the next one open says `mute(false)`. */
    muted,
    /** The person's press on Mute: true closes the microphone, false opens it, however it was muted. */
    mute,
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
