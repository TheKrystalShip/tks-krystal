// The pictures the assistant draws, as the thread shows them: the assistant's picture is a card under
// its answer (ChatPictureCard), and a picture the person's form drew is a tile under their bubble
// (ChatPictureTile), shaped and opened as an attached picture is. Both read one picture
// (`PictureRef`, pictures.js) and the conversation's list of pictures, and say where the picture stands
// with the mark, the frame and the one button on it, never with a sentence: queued shows its place,
// starting a spinner, drawing a bar, a drawn picture its pixels, a discarded or removed one a
// placeholder with the job. The one button opens the form on the job, seed included; keeping and
// discarding belong to the changes dock.
//
// The bytes of a picture are read with the person's credential (`pictures.load(image)`, a Promise of a
// Blob), like an attachment's, and held as an object URL for the life of the page: a picture never
// changes under its id.
//
// `pictures` is the thread's handle on them:
//   load(image)        reads the bytes
//   listed             the conversation's pictures by id, or null before they are read
//   onAgain(job)       opens the form on a job; absent, the button is not drawn
//   onCancel(id)       withdraws a job that has not drawn its picture; absent, the cancel is not drawn

import React from "react";

import { Icon, IconButton, Spinner } from "@thekrystalship/krystal";
import { ChatCard } from "./ChatCard.jsx";
import { ChatLightbox } from "./ChatAttachments.jsx";
import { hasBytes, isPending, pictureShape, pictureState, sizeWords } from "./pictures.js";

// Object URLs of pictures read, by conversation and id.
const loaded = new Map();

/**
 * The URL of a picture's bytes once read, null until then and when they cannot be.
 * @param {import("./types.js").ImageInfo | null | undefined} image
 * @param {((image: import("./types.js").ImageInfo) => Promise<Blob>) | undefined} load
 * @param {boolean} [wanted] false reads nothing
 * @returns {{ url: string | null, failed: boolean }}
 */
function usePictureUrl(image, load, wanted = true) {
  const key = image ? image.conversationId + "/" + image.id : null;
  const cached = key && loaded.get(key);
  const [url, setUrl] = React.useState(cached && cached.url ? cached.url : null);
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => {
    if (!wanted || !key || !load) { setUrl(null); return undefined; }
    let live = true;
    let entry = loaded.get(key);
    if (!entry) {
      entry = { url: null, promise: Promise.resolve(load(image)).then((blob) => {
        if (!blob) throw new Error("no picture");
        entry.url = URL.createObjectURL(blob);
        return entry.url;
      }) };
      loaded.set(key, entry);
      entry.promise.catch(() => loaded.delete(key));
    }
    entry.promise.then((u) => { if (live) { setUrl(u); setFailed(false); } }, () => { if (live) setFailed(true); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a picture is its key; `image` and `load` are re-derived each render
  }, [key, wanted, !!load]);
  return { url, failed };
}

/** The mark of each state: its icon and the tone of the card's head. */
/** @type {Record<string, { icon: string | null, tone: "accent" | "ok" | "muted" | "danger" | "warn", words: string }>} */
const MARKS = {
  queued: { icon: "clock", tone: "accent", words: "Waiting" },
  starting: { icon: null, tone: "accent", words: "Starting" },
  drawing: { icon: null, tone: "accent", words: "Drawing" },
  ready: { icon: "check", tone: "ok", words: "Drawn" },
  kept: { icon: "check", tone: "ok", words: "Kept" },
  discarded: { icon: "image-off", tone: "muted", words: "Discarded" },
  expired: { icon: "image-off", tone: "muted", words: "Removed" },
  failed: { icon: "x", tone: "danger", words: "Failed" },
  busy: { icon: "clock", tone: "warn", words: "Busy" },
  invalid: { icon: "x", tone: "danger", words: "Not drawn" },
  cancelled: { icon: "x", tone: "muted", words: "Cancelled" },
};

/** The lines a failed job states: the harness's words, one per line it gave. */
const linesOf = (/** @type {string | undefined} */ message) =>
  String(message || "").split("\n").map((l) => l.trim()).filter(Boolean);

/**
 * The seed, steps and cfg a picture was drawn with, as the meta line says them.
 * @param {import("./types.js").ImageJob} job
 * @returns {string}
 */
function metaWords(job) {
  const parts = [];
  if (job.seed !== undefined && job.seed !== null) parts.push("seed " + job.seed);
  if (job.steps > 0) parts.push(job.steps + " steps");
  if (job.cfg > 0) parts.push("cfg " + job.cfg);
  return parts.join(" · ");
}

/**
 * What a picture's frame holds in each state.
 * @param {object} props
 * @param {import("./types.js").PictureRef} props.picture
 * @param {import("./pictures.js").PictureState} props.state
 * @param {string | null} props.url
 * @param {boolean} props.failed whether the bytes could not be read
 * @param {() => void} props.onZoom
 */
function PictureFrame({ picture, state, url, failed, onZoom }) {
  const [w, h] = pictureShape(picture);
  const lines = linesOf(picture.message);
  let body = null;
  if (state === "queued") {
    body = picture.place > 0 ? <span className="k-chat-picture__place">{picture.place}</span> : null;
  } else if (state === "starting") {
    body = <Spinner size={18} />;
  } else if (state === "drawing") {
    const share = picture.of > 0 ? Math.min(1, picture.step / picture.of) : 0;
    body = (
      <span className="k-chat-picture__bar" role="progressbar" aria-label="Drawing" aria-valuemin={0}
        aria-valuemax={picture.of} aria-valuenow={picture.step}>
        <i style={{ width: Math.round(share * 100) + "%" }} />
      </span>
    );
  } else if (hasBytes(state)) {
    body = url ? (
      <button type="button" className="k-chat-picture__open" aria-label={"Open " + picture.job.prompt} onClick={onZoom}>
        <img src={url} alt={picture.job.prompt} loading="lazy" />
      </button>
    ) : failed ? <Icon name="image-off" size={26} strokeWidth={1.5} /> : <Icon name="image" size={28} strokeWidth={1.5} />;
  } else if (state === "discarded" || state === "expired") {
    body = <Icon name="image-off" size={26} strokeWidth={1.5} />;
  } else if (state === "failed" || state === "busy" || state === "invalid") {
    body = (
      <span className={"k-chat-picture__says k-chat-picture__says--" + state}>
        {lines.map((l, i) => <span key={i}>{l}</span>)}
      </span>
    );
  }
  return (
    <div className={"k-chat-picture__frame k-chat-picture__frame--" + state} style={{ aspectRatio: w + " / " + h }}>
      {body}
    </div>
  );
}

/**
 * The mark of a state, for the card's head: its icon, or the spinner of a job that is working.
 * @param {import("./pictures.js").PictureState} state
 */
function stateMark(state) {
  const mark = MARKS[state];
  const icon = mark.icon
    ? <Icon name={mark.icon} size={13} strokeWidth={2.4} />
    : <Spinner size={12} />;
  return <span className="k-chat-picture__mark" role="img" aria-label={mark.words} title={mark.words}>{icon}</span>;
}

/**
 * The assistant's picture, a card under its answer.
 * @param {object} props
 * @param {import("./types.js").PictureRef} props.picture
 * @param {{ load?: (image: import("./types.js").ImageInfo) => Promise<Blob>, listed: Map<string, import("./types.js").ImageInfo> | null, onAgain?: (job: import("./types.js").ImageJob) => void, onCancel?: (id: string) => void }} [props.pictures] the thread's handle on pictures
 */
function ChatPictureCard({ picture, pictures = { listed: null } }) {
  const state = pictureState(picture, pictures.listed);
  const image = picture.image || null;
  const { url, failed } = usePictureUrl(image, pictures.load, hasBytes(state));
  const [zoom, setZoom] = React.useState(false);
  const job = image ? image.job : picture.job;
  const meta = isPending(state) ? "" : metaWords(job);
  const sub = [job.preset, sizeWords(job)].filter(Boolean).join(" · ");
  const cancel = isPending(state) && pictures.onCancel && picture.id
    ? <IconButton icon="x" label="Cancel" variant="ghost" size="xs" onClick={() => pictures.onCancel(picture.id)} />
    : undefined;
  const again = !isPending(state) && pictures.onAgain
    ? <IconButton icon="image-plus" label="Generate again" variant="ghost" size="sm" onClick={() => pictures.onAgain(job)} />
    : null;
  return (
    <ChatCard className={"k-chat-picture k-chat-picture--" + state} icon={stateMark(state)} tone={MARKS[state].tone}
      title={job.prompt} sub={sub} action={cancel || null}>
      <PictureFrame picture={picture} state={state} url={url} failed={failed} onZoom={() => setZoom(true)} />
      {!isPending(state) && (meta || again) && (
        <div className="k-chat-picture__foot">
          <span className="k-chat-picture__meta">{meta}</span>
          {again}
        </div>
      )}
      {zoom && url && <ChatLightbox src={url} name={job.prompt} onClose={() => setZoom(false)} />}
    </ChatCard>
  );
}

/**
 * The picture a form job drew, a tile under the person's bubble: shaped as it is, up to the bound an attached picture has, with the one button on its corner and the cancel on the other while it is pending.
 * @param {object} props
 * @param {import("./types.js").PictureRef} props.picture
 * @param {{ load?: (image: import("./types.js").ImageInfo) => Promise<Blob>, listed: Map<string, import("./types.js").ImageInfo> | null, onAgain?: (job: import("./types.js").ImageJob) => void, onCancel?: (id: string) => void }} [props.pictures] the thread's handle on pictures
 */
function ChatPictureTile({ picture, pictures = { listed: null } }) {
  const state = pictureState(picture, pictures.listed);
  const image = picture.image || null;
  const { url, failed } = usePictureUrl(image, pictures.load, hasBytes(state));
  const [zoom, setZoom] = React.useState(false);
  const job = image ? image.job : picture.job;
  const [w, h] = pictureShape(picture);
  const pending = isPending(state);
  return (
    <div className={"k-chat-picture-tile k-chat-picture-tile--" + state} role="group" aria-label={job.prompt}
      style={/** @type {import("react").CSSProperties} */ ({ aspectRatio: w + " / " + h, "--k-picture-ratio": w / h })}>
      <PictureFrame picture={picture} state={state} url={url} failed={failed} onZoom={() => setZoom(true)} />
      <span className="k-chat-picture-tile__mark">{stateMark(state)}</span>
      {pending && pictures.onCancel && picture.id && (
        <IconButton className="k-chat-picture-tile__corner k-chat-picture-tile__corner--top" icon="x" label="Cancel"
          variant="ghost" size="xs" onClick={() => pictures.onCancel(picture.id)} />
      )}
      {!pending && pictures.onAgain && (
        <IconButton className="k-chat-picture-tile__corner k-chat-picture-tile__corner--bottom" icon="image-plus"
          label="Generate again" variant="ghost" size="sm" onClick={() => pictures.onAgain(job)} />
      )}
      {zoom && url && <ChatLightbox src={url} name={job.prompt} onClose={() => setZoom(false)} />}
    </div>
  );
}

/**
 * A picture's thumbnail in the dock's rows.
 * @param {object} props
 * @param {import("./types.js").ImageInfo} props.image
 * @param {(image: import("./types.js").ImageInfo) => Promise<Blob>} [props.load]
 */
function PictureThumb({ image, load }) {
  const { url } = usePictureUrl(image, load);
  const w = image.job.width > 0 ? image.job.width : 1;
  const h = image.job.height > 0 ? image.job.height : 1;
  return (
    <span className="k-chat-picture-thumb" style={{ aspectRatio: w + " / " + h }}>
      {url ? <img src={url} alt="" /> : <Icon name="image" size={18} strokeWidth={1.5} />}
    </span>
  );
}

export { ChatPictureCard, ChatPictureTile, PictureThumb, usePictureUrl, metaWords };
