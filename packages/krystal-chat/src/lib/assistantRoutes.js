// createAssistantRoutes — the calls of an assistant that are a request each, over the routes of the assistant wire contract
// (`kgsm-docs/reference/assistant-wire-contract.md`): conversations and their feedback, the
// commands and the tools, memory, the agent's knowledge, the person's profile, notifications, speech, review across people,
// the files a person attaches to a message and the pictures the assistant draws. A conversation is held
// by the client over them (`lib/assistantClient`).
//
// `agent`, optional, is the id of the agent the site's assistant is; `health()` then asks about that agent
// alone (`GET /health?agent=<id>`).
//
// `baseUrl` is the assistant's address, or a function answering it, asked on every call: a site that
// resolves the address as it goes throws its own error from it when there is none. It is an absolute
// origin: the assistant is a service of its own, at another origin than the site's, and every request
// (an upload, a picture's bytes included) is a `fetch` or `XMLHttpRequest` to it that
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
//  - a call that must not be (a command, which may toggle; an upload) is never sent again; its bearer is `fresh()`, valid when it is spent.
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
 * One assistant's routes.
 *
 * @param {import("../chat/types.js").AssistantClientOptions} options
 * @returns {Omit<import("../chat/types.js").AssistantClient, "turn" | "turns" | "follow" | "stopTurn" | "reply" | "events" | "confirm" | "voice" | "openVoice" | "closeVoice" | "utterance" | "settings" | "setSetting" | "stopShell"
 *   | "conversationRules" | "setConversationRule" | "renameConversation" | "deleteConversation">}
 */
function createAssistantRoutes({ baseUrl, session, agent }) {
  const baseOf = () => String((typeof baseUrl === "function" ? baseUrl() : baseUrl) || "").replace(/\/$/, "");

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

  // POST /speech/transcribe — 16kHz mono signed 16-bit PCM, answered with the words in it. The same
  // audio twice is the same words, so a refused bearer is renewed and the recording sent again. With `ifIdle` it is
  // read only while the recogniser has nothing else to read, and the answer is null otherwise.
  const transcribe = async (pcm, opts) => {
    const res = await call("POST", opts && opts.ifIdle ? "/speech/transcribe?ifIdle=true" : "/speech/transcribe", {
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
    conversations: (opts) => json("GET", "/conversations", null, opts).then(listOf("conversations")),
    conversation: (id, opts) => json("GET", "/conversations/" + enc(id), null, opts),
    // The commands that run in a conversation and those of its background that ended lately, and what one printed from a
    // byte on.
    conversationShell: (id, opts) => json("GET", "/conversations/" + enc(id) + "/shell", null, opts).then(listOf("commands")),
    shellOutput: (id, commandId, after, opts) =>
      json("GET", "/conversations/" + enc(id) + "/shell/" + enc(commandId) + "?after=" + (after || 0), null, opts),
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
    resumeMonitor: (monitorId) => json("POST", "/monitors/" + enc(monitorId) + "/resume"),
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
    // A job the person submitted with the form; answered `{ imageId }`; how it goes is told as it happens to the person.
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
  };
}

export { createAssistantRoutes };
