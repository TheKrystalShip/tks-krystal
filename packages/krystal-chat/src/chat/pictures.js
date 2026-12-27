// The pictures the assistant draws, as data: the one tool that draws them, how a picture's course and
// its place in the conversation's list say where it stands, and what a job asks. Pure functions, no
// React. A course is `{ state, imageId, … }`, `queued`, `progress`, `ready` or `failed`: a turn tells it on its
// own connection, and the event stream as `image.<state>`, with `image.kept` and `image.discarded` for what was decided.
// A picture is `{ id, conversationId, state, createdAt, expiresAt?, job, mimeType, size }`.
//
// A picture a turn draws and a picture the person's form submits are the same thing to the transcript: a
// `picture` held by the entry that asked for it (the answer's `pictures`, the person's `picture`),
//
//   { id, callId?, job, status, place?, step?, of?, reason?, message?, image? }
//
// where `status` is the job's own course: `pending` (asked, nothing said yet), `queued` (`place`),
// `drawing` (`step` of `of`; step 0 is the models loading), `ready` (`image`) or `failed` (`reason`,
// `message`). Whether a drawn picture is still there, and whether it was kept, is the conversation's list
// of pictures; `pictureView` reads the two together.

/** The tool that draws a picture. */
const GENERATE_IMAGE = "generate_image";

const COURSES = new Set(["image.queued", "image.progress", "image.ready", "image.failed"]);

/** How far a picture is, from an event of the stream; null for any other event. @param {any} event @returns {import("./types.js").PictureCourse | null} */
const courseOf = (event) => (COURSES.has(event.type) ? { ...event, state: event.type.slice("image.".length) } : null);
/** Whether an event of the stream is about a picture: its course, or what was decided on it. @param {{ type: string }} event */
const isPictureEvent = (event) => COURSES.has(event.type) || event.type === "image.kept" || event.type === "image.discarded";

// The shapes a picture is drawn in when a job names an aspect and not a size.
const ASPECT_RATIOS = { square: [1, 1], landscape: [3, 2], portrait: [2, 3] };

/**
 * A picture job as the tool's arguments state it, kept as the card shows it before the harness has resolved it.
 * @param {any} args the arguments of a `generate_image` call
 * @returns {import("./types.js").ImageJob}
 */
function jobOfArguments(args) {
  const a = args && typeof args === "object" ? args : {};
  /** @type {import("./types.js").ImageJob} */
  const job = { prompt: typeof a.prompt === "string" ? a.prompt : "" };
  if (typeof a.preset === "string" && a.preset) job.preset = a.preset;
  if (typeof a.aspect === "string" && a.aspect) job.aspect = a.aspect;
  if (Number.isInteger(a.width)) job.width = a.width;
  if (Number.isInteger(a.height)) job.height = a.height;
  if (a.seed !== undefined && a.seed !== null && a.seed !== "" && Number.isFinite(Number(a.seed))) job.seed = Number(a.seed);
  if (Number.isFinite(a.steps)) job.steps = a.steps;
  if (Number.isFinite(a.cfg)) job.cfg = a.cfg;
  return job;
}

/**
 * Whether a tool result is a drawn picture: a `ConversationImage`.
 * @param {any} result
 * @returns {boolean}
 */
function isImage(result) {
  return !!result && typeof result === "object" && typeof result.id === "string" && !!result.job
    && typeof result.job === "object" && typeof result.mimeType === "string";
}

/**
 * A picture as a call or a submit begins it, before anything was said of its course.
 * @param {{ id?: string | null, callId?: string | number | null, job: import("./types.js").ImageJob }} start
 * @returns {import("./types.js").PictureRef}
 */
function pendingPicture({ id = null, callId = null, job }) {
  return { id, callId, job, status: "pending" };
}

/**
 * A drawn picture, as a stored call or a finished result carries it.
 * @param {import("./types.js").ImageInfo} image
 * @param {string | number | null} [callId]
 * @returns {import("./types.js").PictureRef}
 */
function drawnPicture(image, callId = null) {
  return { id: image.id, callId, job: image.job, status: "ready", image };
}

/**
 * A call of the picture tool that drew nothing, as a stored call states it.
 * @param {{ arguments?: any, summary?: string, result?: any }} call
 * @param {string | number | null} [callId]
 * @returns {import("./types.js").PictureRef}
 */
function failedPicture(call, callId = null) {
  const text = call && typeof call.summary === "string" ? call.summary : "";
  return {
    id: null, callId, job: jobOfArguments(call && call.arguments), status: "failed",
    reason: "failed", message: text.replace(/^Failed:\s*/i, ""),
  };
}

/**
 * A picture further on its course.
 * @param {import("./types.js").PictureRef} ref
 * @param {import("./types.js").PictureCourse} evt
 * @returns {import("./types.js").PictureRef}
 */
function advancePicture(ref, evt) {
  switch (evt.state) {
    case "queued":
      return ref.status === "ready" || ref.status === "failed" ? ref : { ...ref, id: evt.imageId, status: "queued", place: evt.place };
    case "progress":
      return ref.status === "ready" || ref.status === "failed" ? ref
        : { ...ref, id: evt.imageId, status: "drawing", step: evt.step, of: evt.of, place: undefined };
    case "ready":
      return { ...ref, id: evt.imageId, status: "ready", image: evt.image, job: evt.image ? evt.image.job : ref.job, place: undefined };
    case "failed":
      return { ...ref, id: evt.imageId, status: "failed", reason: evt.reason, message: evt.message, place: undefined };
    default:
      return ref;
  }
}

/**
 * A picture ref that has not been told which picture it is: the first one in `refs` nothing has named,
 * which is the call a course is of (a turn's calls are drawn in the order they start).
 * @param {import("./types.js").PictureRef[]} refs
 * @returns {number}
 */
function unnamedAt(refs) {
  return refs.findIndex((r) => r.id == null && (r.status === "pending" || r.status === "queued" || r.status === "drawing"));
}

/**
 * The pictures of an answer with one of them further on: the one the course names, else the first the
 * turn has begun and nothing has named yet.
 * @param {import("./types.js").PictureRef[] | undefined} refs
 * @param {import("./types.js").PictureCourse} evt
 * @returns {import("./types.js").PictureRef[] | undefined}
 */
function advancePictures(refs, evt) {
  const list = (refs || []).slice();
  let at = list.findIndex((r) => r.id === evt.imageId);
  if (at < 0) at = unnamedAt(list);
  if (at < 0) {
    if (evt.state === "ready" && evt.image) { list.push(advancePicture(drawnPicture(evt.image), evt)); return list; }
    return refs;
  }
  list[at] = advancePicture(list[at], evt);
  return list;
}

/**
 * The call of the picture tool settled by its result: a drawn picture is its `result`, and a call that
 * drew nothing is failed with the words the tool gave, unless its course already said why.
 * @param {import("./types.js").PictureRef[] | undefined} refs
 * @param {{ id?: string | number, result?: any, isError?: boolean, summary?: string }} ev the call's settled result
 * @returns {import("./types.js").PictureRef[] | undefined}
 */
function settlePictures(refs, ev) {
  const list = (refs || []).slice();
  let at = list.findIndex((r) => r.callId != null && r.callId === ev.id);
  if (at < 0) at = list.findIndex((r) => isImage(ev.result) && r.id === ev.result.id);
  if (at < 0) at = unnamedAt(list);
  if (isImage(ev.result)) {
    if (at < 0) { list.push(drawnPicture(ev.result, ev.id)); return list; }
    list[at] = { ...drawnPicture(ev.result, list[at].callId ?? ev.id) };
    return list;
  }
  if (at < 0) return refs;
  const ref = list[at];
  if (ref.status === "ready") return refs;
  if (ref.status === "failed") return refs;
  list[at] = { ...ref, status: "failed", reason: "failed", message: failureWords(ev.summary), place: undefined };
  return list;
}

/** @param {string | undefined} summary */
function failureWords(summary) {
  return String(summary || "").replace(/^Failed:\s*/i, "").split("\n")[0].trim();
}

/**
 * Every ref the transcript holds, wherever it stands: a person's `picture` and an answer's `pictures`.
 * @param {import("./types.js").Message[]} messages
 * @returns {import("./types.js").PictureRef[]}
 */
function picturesIn(messages) {
  const out = [];
  for (const m of messages || []) {
    if (m && m.picture) out.push(m.picture);
    if (m && m.pictures) out.push(...m.pictures);
  }
  return out;
}

/**
 * What a picture's course does to the transcript: the entry that holds the picture it
 * names is advanced. Unchanged when no entry holds it, so a picture drawn elsewhere costs no render.
 * @param {import("./types.js").Message[]} messages
 * @param {import("./types.js").PictureCourse} evt
 * @returns {import("./types.js").Message[]}
 */
function advanceTranscript(messages, evt) {
  let changed = false;
  const next = messages.map((m) => {
    if (!m) return m;
    if (m.picture && m.picture.id === evt.imageId) {
      changed = true;
      return { ...m, picture: advancePicture(m.picture, evt) };
    }
    if (m.pictures && m.pictures.some((r) => r.id === evt.imageId)) {
      changed = true;
      return { ...m, pictures: advancePictures(m.pictures, evt) };
    }
    return m;
  });
  return changed ? next : messages;
}

/**
 * Whether a transcript holds a picture with this id.
 * @param {import("./types.js").Message[]} messages
 * @param {string} imageId
 * @returns {boolean}
 */
function holdsPicture(messages, imageId) {
  return picturesIn(messages).some((r) => r.id === imageId);
}

/**
 * A recorded turn that is a form job: one call of the picture tool whose prompt is the turn's prompt and
 * which has no words of its own. It is drawn as the person's bubble with the picture, not as an answer.
 * @param {{ prompt?: string, final?: string, tools?: any[] }} turn
 * @returns {boolean}
 */
function isFormJob(turn) {
  const calls = Array.isArray(turn && turn.tools) ? turn.tools : [];
  if (calls.length !== 1 || calls[0].tool !== GENERATE_IMAGE) return false;
  const said = calls[0].arguments && typeof calls[0].arguments.prompt === "string" ? calls[0].arguments.prompt : null;
  return !turn.final && said !== null && said === (turn.prompt || "");
}

/**
 * The picture a stored call of the picture tool left: drawn, or failed.
 * @param {any} call a stored tool call
 * @param {string | number | null} callId
 * @returns {import("./types.js").PictureRef}
 */
function pictureOfStoredCall(call, callId) {
  const card = call && (call.card || call.result);
  return isImage(card) ? drawnPicture(card, callId) : failedPicture(call, callId);
}

// ---------- where a picture stands ----------

/**
 * @typedef {"queued" | "starting" | "drawing" | "ready" | "kept" | "discarded" | "expired" | "failed" | "busy" | "invalid" | "cancelled"} PictureState
 */

const FAILED_STATES = { busy: "busy", "invalid-job": "invalid", "unknown-preset": "invalid", cancelled: "cancelled" };

/**
 * Where a picture stands, from its course and the conversation's list of pictures. A drawn picture the
 * list does not hold is gone: removed when its days ran out, discarded otherwise. Until the list has been
 * read (`listed` is null) a drawn picture stands as it was drawn.
 * @param {import("./types.js").PictureRef} ref
 * @param {Map<string, import("./types.js").ImageInfo> | null} listed the conversation's pictures by id, or null before they are read
 * @param {number} [now] epoch ms
 * @returns {PictureState}
 */
function pictureState(ref, listed, now = Date.now()) {
  switch (ref.status) {
    case "pending": return "queued";
    case "queued": return "queued";
    case "drawing": return ref.step > 0 ? "drawing" : "starting";
    case "failed": return FAILED_STATES[ref.reason] || "failed";
    default: break;
  }
  const image = ref.image;
  const held = listed && ref.id != null ? listed.get(ref.id) : null;
  if (listed && !held) {
    const due = image && image.expiresAt ? Date.parse(image.expiresAt) : NaN;
    return due <= now ? "expired" : "discarded";
  }
  const state = (held || image || {}).state;
  return state === "kept" ? "kept" : "ready";
}

/** Whether a picture is a job that has not ended, and so can be withdrawn. */
const isPending = (/** @type {PictureState} */ state) => state === "queued" || state === "starting" || state === "drawing";

/** Whether a picture's bytes are there to be read. */
const hasBytes = (/** @type {PictureState} */ state) => state === "ready" || state === "kept";

/**
 * The width and the height a picture is drawn at, or null before the harness has resolved the job.
 * @param {import("./types.js").PictureRef} ref
 * @returns {[number, number]}
 */
function pictureShape(ref) {
  /** @type {import("./types.js").ImageJob} */
  const job = (ref.image && ref.image.job) || ref.job || { prompt: "" };
  if (job.width > 0 && job.height > 0) return [job.width, job.height];
  return ASPECT_RATIOS[job.aspect] || ASPECT_RATIOS.square;
}

/**
 * A job's size as the sub line says it: `768×512`, or nothing while the harness has not resolved it.
 * @param {import("./types.js").ImageJob} job
 * @returns {string}
 */
function sizeWords(job) {
  return job && job.width > 0 && job.height > 0 ? job.width + "×" + job.height : "";
}

/**
 * What the Activity line counts while a picture draws: `14 / 25`, nothing before the first step.
 * @param {import("./types.js").PictureRef[] | undefined} refs
 * @returns {string | null}
 */
function stepWords(refs) {
  for (const r of refs || []) if (r.status === "drawing" && r.step > 0 && r.of > 0) return r.step + " / " + r.of;
  return null;
}

// ---------- the job a form edits ----------

/**
 * The job a form submits, with a value only where the person chose one.
 * @param {import("./types.js").ImageJob} job
 * @returns {import("./types.js").ImageJobBody}
 */
function jobBody(job) {
  /** @type {import("./types.js").ImageJobBody} */
  const body = { prompt: job.prompt };
  if (job.preset) body.preset = job.preset;
  if (job.width > 0 && job.height > 0) { body.width = job.width; body.height = job.height; }
  else if (job.aspect) body.aspect = job.aspect;
  if (job.seed !== undefined && job.seed !== null) body.seed = job.seed;
  if (job.steps > 0) body.steps = job.steps;
  if (job.cfg > 0) body.cfg = job.cfg;
  return body;
}

export {
  GENERATE_IMAGE, courseOf, isPictureEvent,
  jobOfArguments, isImage, pendingPicture, drawnPicture, failedPicture, advancePicture, advancePictures, settlePictures,
  picturesIn, advanceTranscript, holdsPicture, isFormJob, pictureOfStoredCall,
  pictureState, isPending, hasBytes, pictureShape, sizeWords, stepWords, jobBody,
};
