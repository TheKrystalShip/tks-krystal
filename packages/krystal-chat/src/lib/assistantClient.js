// createAssistantClient — a browser client of one assistant, over the assistant wire contract
// (`kgsm-docs/reference/assistant-wire-contract.md`): the turn stream, the confirm channel, the conversation event
// stream, conversations and their feedback, the command surface and the tool list, memory, the agent's knowledge, the person's
// profile, Web Push, speech, review across people, the files a person attaches to a message and the pictures
// the assistant draws. Imports nothing but
// `lib/sse`, so code that runs outside a browser can load it (`@thekrystalship/krystal-chat/lib/assistantClient`).
//
//   const client = createAssistantClient({ baseUrl: "https://assistant.example", session });
//
// `agent`, optional, is the id of the agent the site's assistant is; `health()` then asks about that agent
// alone (`GET /health?agent=<id>`).
//
// `baseUrl` is the assistant's address, or a function answering it, asked on every call: a site that
// resolves the address as it goes throws its own error from it when there is none. It is an absolute
// origin: the assistant is a service of its own, at another origin than the site's, and every request
// (the event stream, an upload, a picture's bytes included) is a `fetch` or `XMLHttpRequest` to it that
// names its credential in an `Authorization` header and sends no cookie. The assistant's CORS admits the
// site's origin and that header. Nothing is built from a path the page serves.
//
// `session` is the site's sign-in session in the shape of `@thekrystalship/auth-client` 0.2 and later:
// `fresh({ force })` answers a bearer valid for the call, renewed when it is near its end, and with
// `force: true` renewed whatever its expiry says, for a bearer the assistant refused. It rejects, or
// answers nothing, when nobody is signed in or the session is over. The client holds no credential of its
// own and does the rest:
//
//  - a call that may be sent twice (a read, a soft delete, a compact, a feedback vote, a memory write,
//    a transcription, an attachment read) is sent with `fresh()` and, refused 401, renewed once with
//    `fresh({ force: true })` and sent again.
//  - a call that must not be (a turn, which would spend the prompt twice; a confirmation, whose handle
//    is single-use; a command, which may toggle; a stop, which could reach the next turn; an upload)
//    is never sent again; its bearer is `fresh()`, valid when it is spent.
//  - a session that cannot answer a bearer is reported as a 401 with `userMessage` "Sign in to talk to
//    the assistant.", for the site to send somebody to sign in.
//
// `health()` asks the assistant's own `GET /health` without a credential: `{ status, registered,
// agents }`, `registered` saying whether the harness holds the definition of every agent it serves. A
// client made with an `agent` asks `GET /health?agent=<id>`, so `registered` speaks of that agent alone.
// `assistantHealthOf` (`lib/assistantHealth`) turns it into a standing the chat's badge reads.
//
// Every failure is an Error carrying `code` and `status` (the HTTP status, or "ECONNREFUSED" when the
// assistant could not be reached), `envCode` (the refusal's own `code`, as `queue-full`) and
// `userMessage`, the sentence the refusal's body carries, which a surface shows as it stands; it is empty
// when the response held none (a gateway's error page), and the surface words the status itself. The
// lists the contract wraps
// (`{ conversations }`, `{ commands }`, `{ tools }`, `{ memories }`, `{ turns }`) are handed over as
// arrays.

import { parseSseEvent, readSseStream } from "@thekrystalship/krystal/lib/sse";

// A confirm stream may sit silent through a long action; well over the assistant's 15s heartbeat.
const IDLE_MS = 60000;

// How long to wait before each attempt to pick a turn up again after its stream dropped. The turn goes
// on without the reader, and the assistant keeps its frames for ten minutes, so the wait is for the
// network to come back, not for the turn.
const RESUME_DELAYS_MS = [300, 700, 1500, 3000, 5000, 8000];

/**
 * @param {number} status
 * @param {any} body
 * @returns {import("../chat/types.js").AssistantError}
 */
function failure(status, body) {
  const env = (body && body.error) || {};
  const message = typeof env === "string" ? env : (env.message || (body && body.message));
  const e = /** @type {import("../chat/types.js").AssistantError} */ (new Error(message || "HTTP " + status));
  e.code = status;
  e.status = status;
  e.envCode = (typeof env === "object" && env.code) || (body && body.code) || null;
  e.userMessage = message || "";
  return e;
}
/** @returns {import("../chat/types.js").AssistantError} */
function unreachable() {
  const e = /** @type {import("../chat/types.js").AssistantError} */ (new Error("Can't reach the assistant (network)."));
  e.code = "ECONNREFUSED";
  e.userMessage = "Can't reach the assistant.";
  return e;
}
/** @returns {import("../chat/types.js").AssistantError} */
function signedOut() {
  const e = /** @type {import("../chat/types.js").AssistantError} */ (new Error("Not signed in."));
  e.code = 401;
  e.status = 401;
  e.userMessage = "Sign in to talk to the assistant.";
  return e;
}
const stoppedTurn = () => new DOMException("The turn was stopped.", "AbortError");

// A fresh id for a turn's request. The assistant treats a message id it has already seen as the same
// turn, so asking again with it after a failed connection never spends the prompt twice.
function messageId() {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === "function") return c.randomUUID();
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

/**
 * @param {number} ms
 * @param {AbortSignal} [signal]
 * @returns {Promise<void>}
 */
const pause = (ms, signal) => new Promise((resolve, reject) => {
  if (signal && signal.aborted) { reject(stoppedTurn()); return; }
  const onAbort = () => { clearTimeout(t); reject(stoppedTurn()); };
  const t = setTimeout(() => { if (signal) signal.removeEventListener("abort", onAbort); resolve(); }, ms);
  if (signal) signal.addEventListener("abort", onAbort, { once: true });
});

const listOf = (key) => (payload) => (payload && Array.isArray(payload[key]) ? payload[key] : []);

async function payloadOf(res) {
  try { return await res.json(); } catch { return null; }
}

/** The browser's IANA time zone, as `Europe/Madrid`; null where the browser names none. */
function timeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

/**
 * A browser client of one assistant over the assistant wire contract.
 *
 * @param {import("../chat/types.js").AssistantClientOptions} options
 * @returns {import("../chat/types.js").AssistantClient}
 */
function createAssistantClient({ baseUrl, session, agent }) {
  const baseOf = () => String((typeof baseUrl === "function" ? baseUrl() : baseUrl) || "").replace(/\/$/, "");

  // The position of the last event the stream delivered, so a stream that reopens asks for what it
  // missed rather than for everything.
  let eventSeq = 0;

  // The bearer to spend now. A session that cannot answer one is a 401 of the client's own.
  /** @param {{ force?: boolean }} [options] */
  const bearer = async (options) => {
    let token = null;
    try { token = await session.fresh(options); } catch { token = null; }
    if (!token) throw signedOut();
    return token;
  };
  const bearerForOnce = () => bearer();

  // The browser's time zone rides on every call, read each time so a person who travels is read in the
  // zone they are in: a product's assistant reads and writes times in the person's clock, not its host's.
  const headersOf = (token, extra) => {
    const h = { ...extra, Authorization: "Bearer " + token };
    const zone = timeZone();
    if (zone) h["X-Time-Zone"] = zone;
    return h;
  };

  const send = async (base, path, init) => {
    try {
      return await fetch(base + path, init);
    } catch (e) {
      if (e && e.name === "AbortError") throw e;
      throw unreachable();
    }
  };

  // One request. `once` is a call that must not be sent twice; any other is renewed and sent again
  // when refused 401. Where the assistant is is asked before the bearer: an assistant with no address
  // has nothing to present a credential to.
  /**
   * @param {string} method
   * @param {string} path
   * @param {{ body?: BodyInit | null, headers?: Record<string, string>, signal?: AbortSignal, once?: boolean }} [options]
   * @returns {Promise<Response>}
   */
  const call = async (method, path, { body, headers, signal, once } = {}) => {
    const base = baseOf();
    const init = (token) => ({ method, headers: headersOf(token, headers), body, signal });
    if (once) return send(base, path, init(await bearer()));
    let res = await send(base, path, init(await bearer()));
    if (res.status === 401) res = await send(base, path, init(await bearer({ force: true })));
    return res;
  };

  const json = async (method, path, body, opts) => {
    const headers = { Accept: "application/json" };
    if (body !== undefined && body !== null) headers["Content-Type"] = "application/json";
    const res = await call(method, path, {
      headers,
      body: body === undefined || body === null ? undefined : JSON.stringify(body),
      signal: opts && opts.signal,
      once: opts && opts.once,
    });
    if (res.status === 204) return null;
    const payload = await payloadOf(res);
    if (!res.ok) throw failure(res.status, payload);
    return payload;
  };
  const jsonOnce = (method, path, body) => json(method, path, body, { once: true });

  // GET /health — open, so it is asked of a signed-out browser as well and never renews anything. With an
  // `agent` it is `GET /health?agent=<id>`: whether the harness holds that agent's definition.
  /**
   * @param {{ signal?: AbortSignal }} [opts]
   * @returns {Promise<import("../chat/types.js").AssistantHealth>}
   */
  const health = async (opts) => {
    const res = await send(baseOf(), "/health" + (agent ? "?agent=" + encodeURIComponent(agent) : ""), { method: "GET", headers: { Accept: "application/json" }, signal: opts && opts.signal });
    const payload = await payloadOf(res);
    if (!res.ok) throw failure(res.status, payload);
    return payload;
  };

  // POST /turn — the conversation itself. Frames stream until the terminal `turn.final`/`turn.error`.
  //
  // A turn is a session at the assistant, not this request: when the connection drops before the
  // terminal frame, the turn is picked up again with `GET /turns/{id}/events?after=<seq>`, from the last
  // frame delivered, and the caller sees one unbroken stream. A frame is delivered once: a replay that
  // starts earlier than the last one seen is skipped up to it. A connection that cannot be had again, or
  // a turn the assistant no longer holds, ends the call with a network error, so a surface reports a
  // turn that stopped rather than showing one that never finishes.
  //
  // A turn the person stopped ends with a `turn.error` frame coded `cancelled`; that is a stop, not a
  // failure, so it surfaces as an AbortError. An abort of `signal` rethrows.
  /**
   * @param {{ body?: import("../chat/types.js").TurnRequest, turnId?: string, after?: number }} target a new turn's body, or the turn to follow
   * @param {{ onEvent?: (frame: import("../chat/types.js").Frame) => void, signal?: AbortSignal }} [opts]
   * @returns {Promise<void>}
   */
  const runTurn = async ({ body, turnId: followed, after }, opts) => {
    const { onEvent, signal } = opts || {};
    const base = baseOf();
    const request = body ? { ...body, messageId: body.messageId || messageId() } : null;

    let turnId = followed || null;   // addresses the turn once its first frame has arrived
    let delivered = after || 0;      // the highest seq handed to the caller
    let ended = false;               // a terminal frame has been delivered
    let stopped = false;             // the turn was cancelled

    const deliver = (evt) => {
      // A gap is told whatever its position: it says where the frames after it begin.
      if (typeof evt.seq === "number" && evt.type !== "log.gap") {
        if (evt.seq <= delivered) return;
        delivered = evt.seq;
      }
      if (evt.type === "turn.admitted" && evt.turnId) turnId = evt.turnId;
      // A message the conversation's inbox holds is answered with that frame alone: the request is over.
      if (evt.type === "turn.final" || evt.type === "input.held") ended = true;
      if (evt.type === "turn.error") {
        ended = true;
        if (evt.code === "cancelled") { stopped = true; return; }
      }
      if (onEvent) onEvent(evt);
    };

    for (let attempt = 0; ; attempt++) {
      const token = await bearerForOnce();
      let res = null;
      try {
        res = turnId === null
          ? await fetch(base + "/turn", {
            method: "POST",
            headers: headersOf(token, { "Content-Type": "application/json", Accept: "text/event-stream" }),
            body: JSON.stringify(request),
            signal,
          })
          : await fetch(base + "/turns/" + encodeURIComponent(turnId) + "/events?after=" + delivered, {
            headers: headersOf(token, { Accept: "text/event-stream" }),
            signal,
          });
      } catch (e) {
        if (e && e.name === "AbortError") throw e;
        res = null;
      }

      if (res && !res.ok) {
        const payload = await payloadOf(res);
        // A turn past its retention cannot be picked up; anything else is the assistant's refusal.
        if (turnId !== null && res.status === 404) throw unreachable();
        throw failure(res.status, payload);
      }

      if (res) {
        await readSseStream(res, deliver, signal);
        if (ended) break;
      }

      if (signal && signal.aborted) throw stoppedTurn();
      if (attempt >= RESUME_DELAYS_MS.length) throw unreachable();
      await pause(RESUME_DELAYS_MS[attempt], signal);
    }

    if (stopped && !followed) throw stoppedTurn();
  };

  const turn = (body, opts) => runTurn({ body }, opts);

  // Following a turn another surface opened is the same stream read from the start (or from `after`),
  // picked up again the same way. A turn that was stopped ends the call quietly: the one watching it
  // did not ask for the stop.
  const follow = (turnId, opts) => runTurn({ turnId, after: (opts && opts.after) || 0 }, opts);

  // GET /events — the caller's own conversation changes, as they happen. The assistant sends nothing
  // when it opens, so the client reports the open itself as a `hello` frame: that is what tells a
  // reconnecting surface to re-read what it missed. The bearer is taken fresh, because a stream is
  // long-lived and there is no 401 to heal once its body is flowing. Ending is normal and is the
  // caller's to retry (useConversationStream does). A reopened stream asks for the events after the
  // last one delivered; when the assistant no longer holds them it says so with `log.gap`, and the
  // position becomes the gap's.
  const events = async (opts) => {
    const { onEvent, signal } = opts || {};
    const base = baseOf();
    const token = await bearerForOnce();
    let res;
    try {
      res = await fetch(base + "/events" + (eventSeq ? "?after=" + eventSeq : ""), {
        headers: headersOf(token, { Accept: "text/event-stream" }),
        signal,
      });
    } catch (e) {
      if (e && e.name === "AbortError") throw e;
      throw unreachable();
    }
    if (!res.ok) throw failure(res.status, await payloadOf(res));

    if (onEvent) onEvent({ type: "hello" });
    await readSseStream(res, (evt) => {
      if (evt.type === "log.gap" && typeof evt.firstSeq === "number") eventSeq = Math.max(0, evt.firstSeq - 1);
      else if (typeof evt.seq === "number") eventSeq = evt.seq;
      if (onEvent) onEvent(evt);
    }, signal);
  };

  // POST /confirm — deciding what a turn proposed. `body.token` is the handle, `body.decision` is
  // `confirm` (the default) or `decline` for a proposal and `keep` or `undo` for a change or an edit,
  // and `body.conversationId` the conversation it was made in, by which a change is found. `progress`
  // frames drive a live sub-label, and a terminal `result` carries the outcome. A watchdog resets on
  // every byte, keepalives included, so a stream that goes quiet past IDLE_MS is a failure the person
  // can retry rather than an endless spinner. The handle is single-use, so this is never sent twice.
  const confirm = async (body, opts) => {
    const { onProgress, signal } = opts || {};
    const base = baseOf();
    const token = await bearerForOnce();

    const ctrl = new AbortController();
    let idle = null;
    const arm = () => {
      if (idle) clearTimeout(idle);
      idle = setTimeout(() => ctrl.abort(new DOMException("confirm idle timeout", "TimeoutError")), IDLE_MS);
    };
    const onAbort = () => ctrl.abort(signal.reason);
    if (signal) { if (signal.aborted) ctrl.abort(signal.reason); else signal.addEventListener("abort", onAbort); }
    const release = () => {
      if (idle) clearTimeout(idle);
      if (signal) signal.removeEventListener("abort", onAbort);
    };

    let res;
    try {
      res = await fetch(base + "/confirm", {
        method: "POST",
        headers: headersOf(token, { "Content-Type": "application/json", Accept: "text/event-stream" }),
        body: JSON.stringify({ handle: body.token || body.handle, decision: body.decision || "confirm", conversationId: body.conversationId || null }),
        signal: ctrl.signal,
      });
    } catch (e) {
      release();
      if (signal && signal.aborted) throw e;
      throw unreachable();
    }
    if (!res.ok) {
      release();
      throw failure(res.status, await payloadOf(res));
    }

    let result = null, streamErr = null;
    try {
      arm();
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      for (;;) {
        const chunk = await reader.read();
        arm();
        if (chunk.done) break;
        buf += decoder.decode(chunk.value, { stream: true });
        let at;
        while ((at = buf.indexOf("\n\n")) !== -1) {
          const evt = parseSseEvent(buf.slice(0, at));
          buf = buf.slice(at + 2);
          if (!evt) continue;
          if (evt.type === "result") result = evt;
          else if (evt.type === "progress" && onProgress) onProgress(evt);
          else if (evt.type === "error") streamErr = evt.message || "The action failed.";
        }
      }
    } catch (e) {
      if (e && e.name === "TimeoutError") {
        throw failure(0, { error: { message: "The action's stream went quiet — it may still be running. Try again in a moment." } });
      }
      if (signal && signal.aborted) throw e;
      throw unreachable();
    } finally {
      release();
    }
    if (streamErr) throw failure(0, { error: { message: streamErr } });
    if (!result) throw failure(0, { error: { message: "The action ended without a result — it may still be running. Try again in a moment." } });
    return result;
  };

  // POST /speech/transcribe — 16kHz mono signed 16-bit PCM, answered with the words in it. The same
  // audio twice is the same words, so a refused bearer is renewed and the recording sent again.
  const transcribe = async (pcm, opts) => {
    const res = await call("POST", "/speech/transcribe", {
      headers: { "Content-Type": "application/octet-stream", Accept: "application/json" },
      body: pcm,
      signal: opts && opts.signal,
    });
    const payload = await payloadOf(res);
    if (!res.ok) throw failure(res.status, payload);
    return payload;
  };

  // POST /speech/say — a line in the assistant's voice, as a Blob of `format` (`wav` by default, or
  // `pcm`). With `markdown: true` the text is a reply as a person reads it, and the harness leaves out
  // its markup and code. Saying a line twice says nothing new, so it is renewed and sent again like a read.
  const say = async (text, opts) => {
    const res = await call("POST", "/speech/say", {
      headers: { "Content-Type": "application/json", Accept: "audio/*" },
      body: JSON.stringify({ text, format: (opts && opts.format) || "wav", ...(opts && opts.markdown ? { markdown: true } : {}) }),
      signal: opts && opts.signal,
    });
    if (!res.ok) throw failure(res.status, await payloadOf(res));
    return res.blob();
  };

  // The voice session's routes (`/voice`; authority: `kgsm-docs/reference/assistant-wire-contract.md`, "The voice session").
  // The assistant's refusal carries a `code`, which is what a caller acts on: `voice-closed` says the session is not open,
  // as `envCode` on the error. Nothing else is read from a status or a message.
  const voiceCall = (method, path, body) => json(method, path, body);

  // POST /voice/utterances — what the person said in an open session, as the recording (16 kHz mono signed 16-bit PCM,
  // an ArrayBuffer) or as text already read (`{ text, language?, continues? }`); answered with what it became. A recording
  // that carries on an utterance names it in `opts.continues` (`X-Voice-Continues`), and one heard while the session is muted by voice says so with
  // `opts.muted` (`X-Voice-Muted`); a settle is `{ continues }` with no
  // text. A refused bearer is renewed and the utterance sent again: a refused call was never heard.
  const utterance = async (input, opts) => {
    const audio = input instanceof ArrayBuffer || ArrayBuffer.isView(input);
    const res = await call("POST", "/voice/utterances", {
      headers: {
        "Content-Type": audio ? "audio/L16; rate=16000" : "application/json",
        Accept: "application/json",
        ...(audio && opts && opts.continues ? { "X-Voice-Continues": opts.continues } : {}),
        ...(audio && opts && opts.muted ? { "X-Voice-Muted": "1" } : {}),
      },
      body: /** @type {BodyInit} */ (audio ? input : JSON.stringify(input)),
      signal: opts && opts.signal,
    });
    const payload = await payloadOf(res);
    if (!res.ok) throw failure(res.status, payload);
    return payload;
  };

  // POST of a file's bytes to `path`, answered with the route's JSON. Sent with XMLHttpRequest, the one browser request
  // that reports how much of its body has gone: `onProgress(sent, total)`. Sent once.
  const uploadBytes = async (path, blob, opts) => {
    const { onProgress, signal } = opts || {};
    const base = baseOf();
    const headers = headersOf(await bearerForOnce(), { Accept: "application/json" });
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", base + path);
      for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
      xhr.setRequestHeader("Content-Type", "application/octet-stream");
      if (onProgress) xhr.upload.onprogress = (e) => onProgress(e.loaded, e.lengthComputable ? e.total : blob.size);
      xhr.onload = () => {
        let payload = null;
        try { payload = JSON.parse(xhr.responseText); } catch { payload = null; }
        if (xhr.status >= 200 && xhr.status < 300 && payload) resolve(payload);
        else reject(failure(xhr.status, payload));
      };
      xhr.onerror = () => reject(unreachable());
      xhr.onabort = () => reject(new DOMException("upload aborted", "AbortError"));
      if (signal) {
        if (signal.aborted) { xhr.abort(); return; }
        signal.addEventListener("abort", () => xhr.abort(), { once: true });
      }
      xhr.send(blob);
    });
  };

  // POST /attachments — one file, its body the file itself, answered with what the assistant took it
  // as: `{ id, kind, name, mimeType, size }`.
  const uploadAttachment = (blob, name, opts) =>
    uploadBytes("/attachments?name=" + encodeURIComponent(name || "file"), blob, opts);

  // An attachment's bytes, as a Blob of their type.
  const blobAt = async (path, opts) => {
    const res = await call("GET", path, { signal: opts && opts.signal });
    if (!res.ok) throw failure(res.status, await payloadOf(res));
    return res.blob();
  };

  const enc = encodeURIComponent;
  const reviewPath = (person, conversationId) =>
    "/review/people/" + enc(person) + "/conversations/" + enc(conversationId);

  // The knowledge's routes for one agent: the site's own at `/knowledge`, another at `/knowledge/agents/{agent}`.
  /** @param {string} [agentId] */
  const knowledgeOf = (agentId) => {
    const root = agentId ? "/knowledge/agents/" + enc(agentId) : "/knowledge";
    const at = (source, rest) => root + "/sources/" + enc(source) + rest;
    const q = (params) => {
      const parts = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== "")
        .map(([k, v]) => k + "=" + enc(String(v)));
      return parts.length ? "?" + parts.join("&") : "";
    };
    return {
      sources: (opts) => json("GET", root, null, opts).then((p) => ({ ...p, sources: listOf("sources")(p) })),
      browse: (path, opts) => json("GET", root + "/browse" + q({ path }), null, opts)
        .then((p) => ({ ...p, entries: listOf("entries")(p) })),
      addDirectory: (add) => json("POST", root + "/directories", add),
      removeSource: (source) => json("DELETE", root + "/sources/" + enc(source)),
      readSource: (source, path) => json("POST", at(source, "/read"), path ? { path } : {}),
      entries: (source, query, opts) => json("GET", at(source, "/entries" + q(query || {})), null, opts).then((p) => ({
        ...p, folders: listOf("folders")(p), documents: listOf("documents")(p), removed: listOf("removed")(p), more: !!(p && p.more),
      })),
      document: (source, path, opts) => json("GET", at(source, "/document" + q({ path })), null, opts)
        .then((p) => ({ ...p, passages: listOf("passages")(p) })),
      setLabels: (source, labels) => json("PUT", at(source, "/labels"), labels),
      removeEntry: (source, path) => json("POST", at(source, "/remove"), { path }),
      putBack: (source, path) => json("POST", at(source, "/put-back"), { path }),
      setDescription: (source, path, text) => json("PUT", at(source, "/description"), { path, text }),
      clearDescription: (source, path) => json("DELETE", at(source, "/description" + q({ path }))),
      newFolder: (path) => json("POST", root + "/folder/folders", { path }),
      newDocument: (path, text) => json("POST", root + "/folder/documents", { path, text }),
      saveDocument: (path, text) => json("PUT", root + "/folder/documents", { path, text }),
      upload: (blob, folder, name, opts) => uploadBytes(root + "/folder/upload?folder=" + enc(folder || "") + "&name=" + enc(name), blob, opts),
      drafts: (opts) => json("GET", root + "/drafts", null, opts).then((p) => ({ writeUps: listOf("writeUps")(p) })),
      saveDraft: (key, write) => json("PUT", root + "/drafts/" + enc(key), write),
      confirmWriteUp: (id, confirm) => json("POST", root + "/write-ups/" + enc(id) + "/confirm", confirm),
      discardWriteUp: (id) => json("DELETE", root + "/write-ups/" + enc(id)),
    };
  };

  return {
    // A route of the assistant's beside the typed calls: JSON in and out, with the same renewal, sent once when `opts.once`
    // says it must not be sent twice. The chat reads the notification routes (`/notifications`, wire contract §8) through it.
    request: (method, path, body, opts) => json(method, path, body, opts),
    // The assistant's own `GET /health`, asked with no credential: alive, and whether the harness holds
    // its profile.
    health,
    // What this assistant's speech can do: `{ hear, speak }`, asked before a microphone is offered.
    speech: (opts) => json("GET", "/speech", null, opts),
    // The microphone is opening: speech is about to be wanted, so the models are loaded ahead of need.
    wakeSpeech: (opts) => json("POST", "/speech/wake", null, opts),
    transcribe,
    say,
    // The hands-free session: opened on a conversation (moving the one that stood), read, kept alive (send at least every
    // 30 s: the assistant ends a session 90 s without contact), closed, and spoken into.
    openVoice: (body) => voiceCall("PUT", "/voice", body),
    voice: (opts) => json("GET", "/voice", null, opts).catch((e) => {
      if (e && (e.envCode === "voice-closed" || e.status === 404)) return null;
      throw e;
    }),
    closeVoice: () => voiceCall("DELETE", "/voice"),
    voiceAlive: () => voiceCall("POST", "/voice/alive"),
    utterance,
    conversations: (opts) => json("GET", "/conversations", null, opts).then(listOf("conversations")),
    conversation: (id, opts) => json("GET", "/conversations/" + enc(id), null, opts),
    deleteConversation: (id) => json("DELETE", "/conversations/" + enc(id)),
    // The name a person gives a conversation, which stands until they give another.
    renameConversation: (id, title) => json("PATCH", "/conversations/" + enc(id), { title }),
    // The commands that run in a conversation and those of its background that ended lately; what one printed from a byte
    // on; and stopping one, which one already ended answers as unknown.
    conversationShell: (id, opts) => json("GET", "/conversations/" + enc(id) + "/shell", null, opts).then(listOf("commands")),
    shellOutput: (id, commandId, after, opts) =>
      json("GET", "/conversations/" + enc(id) + "/shell/" + enc(commandId) + "?after=" + (after || 0), null, opts),
    stopShell: (id, commandId) => json("DELETE", "/conversations/" + enc(id) + "/shell/" + enc(commandId)),
    compact: (id) => json("POST", "/conversations/" + enc(id) + "/compact"),
    // What a conversation's context window holds, line by line, as the harness measures it now: the running turn's
    // live request while one runs, else what the next request would carry.
    context: (id, opts) => json("GET", "/conversations/" + enc(id) + "/context", null, opts),
    // A conversation's inbox: the messages it holds for the running turn or the turns after it. Switching one between
    // steer and queue, or cancelling it, changes nothing once it is delivered, so both may be sent twice.
    inbox: (id, opts) => json("GET", "/conversations/" + enc(id) + "/inbox", null, opts).then(listOf("inputs")),
    changeInput: (id, inputId, delivery) =>
      json("PATCH", "/conversations/" + enc(id) + "/inbox/" + enc(inputId), { delivery }),
    cancelInput: (id, inputId) => json("DELETE", "/conversations/" + enc(id) + "/inbox/" + enc(inputId)),
    // Monitors: every standing one of the caller's, soonest first, then those that ended in the last day; a conversation's,
    // ended ones included; and stopping one, which a second time finds none standing.
    monitors: (opts) => json("GET", "/monitors", null, opts).then(listOf("monitors")),
    conversationMonitors: (id, opts) =>
      json("GET", "/conversations/" + enc(id) + "/monitors", null, opts).then(listOf("monitors")),
    stopMonitor: (monitorId) => json("DELETE", "/monitors/" + enc(monitorId)),
    // A conversation's own rules: the permissions the product asks about, each allowed here or not, in the product's
    // order, then `*`, every ask in the conversation. Allowing one or taking it back answers the whole list again and
    // lets the asks it now covers go on; setting a rule to where it stands changes nothing, so it may be sent twice.
    conversationRules: (id, opts) => json("GET", "/conversations/" + enc(id) + "/rules", null, opts).then(listOf("rules")),
    setConversationRule: (id, permission, allowed) =>
      json("POST", "/conversations/" + enc(id) + "/rules", { permission, allowed }).then(listOf("rules")),
    // A branch of a conversation: a new one that holds its turns through `throughRecordId` (none when
    // that is absent) and continues from there. Sent once: a second send would start a second branch.
    branchConversation: (id, body) => jsonOnce("POST", "/conversations/" + enc(id) + "/branches", body || {}),
    feedback: (id, turnId, body) => json("POST", "/conversations/" + enc(id) + "/turns/" + turnId + "/feedback", body),
    // The commands this caller may type, and running one. Running one is sent once: a switch given no
    // state toggles, so a second send would flip it back.
    commands: (opts) => json("GET", "/commands", null, opts).then(listOf("commands")),
    runCommand: (name, body) => jsonOnce("POST", "/commands/" + enc(name), body || {}),
    // The tools the assistant may use on the caller's behalf: `[{ name, description, parameters }]`.
    // The description is written for the model.
    tools: (opts) => json("GET", "/tools", null, opts).then(listOf("tools")),
    // The operators' switches of the agent's tools: every tool its model may be offered, each on or off, for every person
    // of the agent. Refused with 403 for anyone but the host's operators. A switch names the state it sets, so it may be
    // sent twice, and answers the whole list.
    toolSwitches: (opts) => json("GET", "/tools/switches", null, opts).then(listOf("tools")),
    switchTool: (name, on) => json("PUT", "/tools/switches/" + enc(name), { on }).then(listOf("tools")),
    // The operators' hooks of the agent: what runs at a fixed point of every turn, for every person of the agent. Refused with
    // 403 for anyone but the host's operators. Every change answers the whole list. Writing a new one and trying one are sent
    // once: a second send would write it twice, or run its script again.
    hooks: (opts) => json("GET", "/hooks", null, opts),
    switchHook: (name, on) => json("PUT", "/hooks/" + enc(name), { on }),
    writeHook: (hook, name) => (name ? json("PUT", "/hooks/" + enc(name) + "/text", hook) : jsonOnce("POST", "/hooks", hook)),
    removeHook: (name) => json("DELETE", "/hooks/" + enc(name)),
    tryHook: (trial) => jsonOnce("POST", "/hooks/try", trial),
    // What the assistant knows how to do: `[{ name, description }]`, the skills its product registered.
    skills: (opts) => json("GET", "/skills", null, opts).then(listOf("skills")),
    // What the assistant has written down about the caller, and what one memory may weigh. Writing
    // one creates or corrects it, because a memory is revised by rewriting its key.
    memories: (opts) => json("GET", "/memories", null, opts).then(listOf("memories")),
    memoryLimits: (opts) => json("GET", "/memories/limits", null, opts),
    writeMemory: (key, memory) => json("PUT", "/memories/" + enc(key), memory),
    deleteMemory: (key) => json("DELETE", "/memories/" + enc(key)),
    // A file kept with an entry, as a Blob of its type.
    memoryFile: (key, fileId, opts) => blobAt("/memories/" + enc(key) + "/files/" + enc(fileId), opts),
    // Reading an entry's pictures now, ahead of the host's idle time; answers the entry, read. A second send reads
    // them again, which is what Read again asks for.
    readMemory: (key) => json("POST", "/memories/" + enc(key) + "/read"),
    // The person's answer to the day a reading proposed: `{ accept, day? }`. Answers the entry; a proposal answered
    // stands no more, so a second send changes nothing.
    answerMemoryProposal: (key, answer) => json("POST", "/memories/" + enc(key) + "/proposal", answer),
    // Ends an entry today ("Done with it"); answers the entry.
    endMemory: (key) => json("POST", "/memories/" + enc(key) + "/end"),
    // The search of what the person and the assistant said in past conversations: `{ on, conversations, since?, reading? }`.
    // Switching it to where it stands changes nothing, so the write may be sent twice.
    pastConversations: (opts) => json("GET", "/past-conversations", null, opts),
    switchPastConversations: (on) => json("PUT", "/past-conversations", { on }),
    // The agent's knowledge, an index of directories of documents the host's operators manage; everyone else is
    // refused 403, which a surface reads as "not offered". `knowledge` is the site's own agent's sources, which the chat
    // asks to learn whether to offer the pages, and `knowledgeDrafts` its write-ups waiting to be confirmed; `knowledgeOf(agent)` is every call of the knowledge for the site's own
    // agent or for one named, which the All agents list opens through `/knowledge/agents/{agent}/…`.
    knowledge: (opts) => knowledgeOf().sources(opts),
    knowledgeDrafts: (opts) => knowledgeOf().drafts(opts),
    knowledgeAgents: (opts) => json("GET", "/knowledge/agents", null, opts).then((p) => ({ agents: listOf("agents")(p) })),
    knowledgeOf,
    // What the assistant holds of the agent the person's site token reaches (`GET /agent`), and nothing of any other.
    agentInfo: (opts) => json("GET", "/agent", null, opts),
    // The host's models by their job, and how the card is shared (`{ jobs, card? }`), for the people who run the
    // host. Everyone else is refused 403, which a surface reads as "not offered".
    models: (opts) => json("GET", "/models", null, opts),
    // What the person set about themselves, as this agent reads it: `{ fields, facts }`, the fields the
    // agent reads with their types and the facts that hold something. Setting a field answers the fact as
    // stored; setting one to where it stands, or clearing one that holds nothing, changes nothing, so the
    // writes may be sent twice.
    profile: (opts) => json("GET", "/profile", null, opts),
    writeProfileField: (key, write) => json("PUT", "/profile/" + enc(key), write),
    clearProfileField: (key) => json("DELETE", "/profile/" + enc(key)),
    // Web Push: the key a browser subscribes against (and whether the assistant sends at all), this
    // caller's registered endpoints, and registering or forgetting this browser.
    pushKey: (opts) => json("GET", "/push/key", null, opts),
    pushDevices: (opts) => json("GET", "/push/devices", null, opts),
    pushSubscribe: (body) => json("POST", "/push/subscribe", body),
    pushUnsubscribe: (body) => json("DELETE", "/push/subscribe", body),
    // Review across people (`wire-contract.md` §12), for the people the assistant lets read other
    // people's conversations. A conversation under review is named by its person and its id.
    reviewUsers: (opts) => json("GET", "/review/people", null, opts),
    reviewStats: (query, opts) => json("GET", "/review/usage" + (query || ""), null, opts),
    reviewConversations: (person, opts) =>
      json("GET", "/review/conversations?limit=200&person=" + enc(person), null, opts),
    reviewConversation: (person, conversationId, opts) => json("GET", reviewPath(person, conversationId), null, opts),
    reviewAttachment: (person, conversationId, attachmentId, opts) =>
      blobAt(reviewPath(person, conversationId) + "/attachments/" + enc(attachmentId), opts),
    // What a message may carry (`{ images, maxImages, maxImageBytes, maxTextTokens, ... }`), an upload,
    // and an attachment of the caller's own conversation read back.
    attachmentLimits: (opts) => json("GET", "/attachments/limits", null, opts),
    uploadAttachment,
    attachment: (conversationId, attachmentId, opts) =>
      blobAt("/conversations/" + enc(conversationId) + "/attachments/" + enc(attachmentId), opts),
    // Pictures (`wire-contract.md`, Pictures). The presets and the limits a form is built from: a person the
    // product does not let draw is refused 403, a host with no daemon answers `available: false`.
    imagePresets: (opts) => json("GET", "/images/presets", null, opts),
    // A job the person submitted with the form; answered `{ imageId }` and reported on the event stream.
    // Sent once: a second send is a second picture.
    submitImage: (body) => jsonOnce("POST", "/images", body),
    // Withdraws a job that has not drawn its picture.
    cancelImage: (imageId) => json("DELETE", "/images/" + enc(imageId)),
    // The pictures a conversation holds, with those of the conversations it is branched from.
    conversationImages: (conversationId, opts) =>
      json("GET", "/conversations/" + enc(conversationId) + "/images", null, opts).then(listOf("images")),
    // A picture's bytes, as a Blob of their type.
    image: (conversationId, imageId, opts) =>
      blobAt("/conversations/" + enc(conversationId) + "/images/" + enc(imageId), opts),
    reviewImage: (person, conversationId, imageId, opts) =>
      blobAt(reviewPath(person, conversationId) + "/images/" + enc(imageId), opts),
    keepImage: (conversationId, imageId) =>
      json("POST", "/conversations/" + enc(conversationId) + "/images/" + enc(imageId) + "/keep"),
    discardImage: (conversationId, imageId) =>
      json("POST", "/conversations/" + enc(conversationId) + "/images/" + enc(imageId) + "/discard"),
    // The caller's turns that have not ended, on whichever surface opened them, oldest first:
    // `[{ turnId, conversationId, prompt, startedBy, startedAt, state, queuedBehind? }]`, and reading
    // one of them frame by frame from the start or from `opts.after`.
    turns: (opts) => json("GET", "/turns", null, opts).then(listOf("turns")),
    follow,
    // End a turn, running or still queued, from any surface watching it. Sent once: a second stop
    // could reach the next turn on a busy conversation.
    stopTurn: (turnId) => jsonOnce("DELETE", "/turns/" + enc(turnId)),
    turn,
    // The person's answer to an ask a call of `turnId` waits on: `{ reply: "once" | "always" | "reject",
    // message? }`, the message being what the model reads with a rejection. Sent once: a second answer is
    // refused as already given.
    reply: (turnId, requestId, body) =>
      jsonOnce("POST", "/turns/" + enc(turnId) + "/permissions/" + enc(requestId), body),
    // The rules the person's turns run under: `{ rules: [{ permission, pattern, action }], approvals:
    // [{ id, permission, pattern, title, createdAt }] }`, the approvals being what their Always allow saved.
    permissions: (opts) => json("GET", "/permissions", null, opts),
    // Withdraws one saved approval; the next call it covered asks again.
    removeApproval: (id) => jsonOnce("DELETE", "/permissions/" + enc(id)),
    // Whether a kind of command that asks every time, one of the list's `always`, does so in its `folder`.
    setAlwaysAsk: (rule, asks) => json("PUT", "/permissions/always/" + enc(rule), { asks }),
    // What the assistant keeps of the person for this agent, and deleting all of it. A second delete finds what the first
    // left, so it may be sent twice.
    holdings: (opts) => json("GET", "/holdings", null, opts),
    deleteHoldings: () => json("DELETE", "/holdings"),
    // A proposal can be declined as well as confirmed.
    declines: true,
    confirm,
    events,
  };
}

export { createAssistantClient };
