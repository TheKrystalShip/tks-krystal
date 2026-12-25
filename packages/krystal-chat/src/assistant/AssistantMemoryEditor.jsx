import React from "react";
import { Button, IconButton } from "@thekrystalship/krystal";
import { DatePicker } from "@thekrystalship/krystal";
import { Field, Input, Textarea } from "@thekrystalship/krystal";
import { Icon } from "@thekrystalship/krystal";
import { Notice } from "@thekrystalship/krystal";
import { Pill } from "@thekrystalship/krystal";
import { RadioGroup } from "@thekrystalship/krystal";
import { Skeleton } from "@thekrystalship/krystal";
import { dateKey, parseDate } from "@thekrystalship/krystal/lib/datetime";
import { dayWords, memoryByPerson, memoryOrigin } from "../chat/memories.js";

// AssistantMemoryEditor — one memory entry opened in the list's place: what it is, its pictures and what the assistant
// read from them, when the assistant reads it, its last day and where it came from. The chat's header above it names
// the entry and leads back.
//
// A question the assistant has about the entry (the last day a reading proposed) waits at the top until it is
// answered; answering it changes the last day below and nothing else.
//
// The SUMMARY is the one line the list shows and the assistant reads back, so it has a live count against the
// assistant's own cap. The BODY is the whole text: for a picture, what was read from it. The entry's key is the
// assistant's business: a new entry's is made from its summary by the list, and an existing entry keeps its own.
//
// `BodyEditor` draws the body: a component taking `{ value, onChange, path, readOnly }`, where `onChange` receives the
// new text and `path` names this entry so an editor can keep a model per entry. It may be lazy: it renders under
// Suspense. Without one, the body is a plain text area.
//
// A write's `attachments` replace the entry's files with the ones it names: a save that adds files names the kept ones
// by their ids and the added ones by their uploads' ids.

// The body's own path: a name per entry, so an editor that keeps state per document keeps it here.
const bodyPath = (key) => (key ? key : "new") + ".memory";

const PICKS = "image/*,application/pdf,text/*,.md,.csv,.json";

const READING = [
  { value: "every", label: "On every message" },
  { value: "needed", label: "When a message needs it" },
];

function PlainBody({ value, onChange, readOnly }) {
  return (
    <Textarea className="k-assistant-memory-editor__textarea" value={value} readOnly={readOnly}
      onChange={(e) => onChange(e.target.value)} />
  );
}

// A field's length against the assistant's cap, beside its label.
function Count({ n, max }) {
  return <span className={"k-assistant-memory-editor__count" + (n > max ? " k-assistant-memory-editor__count--over" : "")}>{n} / {max}</span>;
}

// The object URL of a blob, made when `load` resolves one and revoked when the blob changes or the view leaves.
function useObjectUrl(load, deps) {
  const [url, setUrl] = React.useState(null);
  React.useEffect(() => {
    let live = true;
    let made = null;
    setUrl(null);
    Promise.resolve(load()).then((blob) => {
      if (!live || !blob || typeof URL.createObjectURL !== "function") return;
      made = URL.createObjectURL(blob);
      setUrl(made);
    }, () => {});
    return () => {
      live = false;
      if (made && typeof URL.revokeObjectURL === "function") URL.revokeObjectURL(made);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return url;
}

/**
 * The mark at the head of a row that has no picture: a square tile holding an icon.
 * @param {{ icon: string, tone?: "accent" }} props
 */
function Tile({ icon, tone }) {
  return (
    <span className={"k-assistant-memory__tile" + (tone ? " k-assistant-memory__tile--" + tone : "")}>
      <Icon name={icon} size={18} />
    </span>
  );
}

/**
 * The first picture kept with an entry, or the mark of what it keeps, with the count of its files on a badge.
 * @param {object} props
 * @param {import("../chat/types.js").AssistantClient | null} props.client
 * @param {import("../chat/types.js").Memory} props.memory
 */
function MemoryThumb({ client, memory }) {
  const files = memory.files || [];
  const first = files.find((f) => f.kind === "image");
  const url = useObjectUrl(
    () => (first && client && typeof client.memoryFile === "function" ? client.memoryFile(memory.key, first.id) : null),
    [client, memory.key, first && first.id],
  );
  return (
    <span className="k-assistant-memory__thumb">
      {url ? <img src={url} alt="" /> : <Icon name={first ? "image" : "file-text"} size={18} />}
      <Pill size="sm" className="k-assistant-memory__thumb-count">{files.length}</Pill>
    </span>
  );
}

// A kept picture the person can open; a kept file that is no picture is its name.
function KeptFile({ client, memory, file }) {
  const isImage = file.kind === "image";
  const url = useObjectUrl(
    () => (isImage && typeof client.memoryFile === "function" ? client.memoryFile(memory.key, file.id) : null),
    [client, memory.key, file.id],
  );
  if (!isImage) {
    return <span className="k-assistant-memory-editor__file"><Icon name="file-text" size={16} />{file.name}</span>;
  }
  return (
    <button type="button" className="k-assistant-memory-editor__pic" aria-label={"Open the picture " + file.name}
      disabled={!url} onClick={() => window.open(url, "_blank", "noopener")}>
      {url ? <img src={url} alt="" /> : <Icon name="image" size={20} />}
    </button>
  );
}

// A file the person picked and has not saved yet, with the means to take it back.
function AddedFile({ added, onRemove }) {
  const isImage = (added.file.type || "").startsWith("image/");
  const url = useObjectUrl(() => (isImage ? added.file : null), [added.file]);
  return (
    <span className="k-assistant-memory-editor__added">
      {isImage ? (
        <span className="k-assistant-memory-editor__pic">{url ? <img src={url} alt="" /> : <Icon name="image" size={20} />}</span>
      ) : (
        <span className="k-assistant-memory-editor__file"><Icon name="file-text" size={16} />{added.file.name}</span>
      )}
      <IconButton icon="x" size="xs" variant="ghost" label={"Take back " + added.file.name} onClick={onRemove} />
    </span>
  );
}

// How the entry's reading stands, in the words of its state and the one control that moves it on.
function Reading({ memory, reading, onRead, empty }) {
  if (reading) {
    return (
      <div className="k-assistant-memory-editor__state">
        <Pill tone="muted" busy>Reading</Pill>
        <span>The assistant is reading {(memory.files || []).length === 1 ? "the picture" : "the pictures"}.</span>
      </div>
    );
  }
  if (memory.read === false) {
    return (
      <div className="k-assistant-memory-editor__state">
        <Pill tone="muted">Waiting to be read</Pill>
        <span>The assistant reads it when it is not answering anyone; until then a search finds it by what it is called.</span>
        {onRead && <Button variant="outline" size="xs" onClick={onRead}>Read now</Button>}
      </div>
    );
  }
  return (
    <div className="k-assistant-memory-editor__state">
      {empty ? <Pill tone="muted">No text</Pill> : <Pill tone="ok" icon="check">Read</Pill>}
      <span>
        {empty
          ? "A photo with no words in it: the assistant describes it in the summary and keeps nothing else."
          : "The text below is what the assistant read. The summary is its own unless you have changed it."}
      </span>
      {onRead && <Button variant="ghost" size="xs" icon="rotate-cw" onClick={onRead}>Read again</Button>}
    </div>
  );
}

// The question a reading left: keep the entry until the day it found, another day, or with no last day.
function Proposal({ day, onAnswer }) {
  const [choosing, setChoosing] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const date = parseDate(day);
  const long = date ? new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long" }).format(date) : day;

  const answer = (body) => {
    setBusy(true);
    setError("");
    Promise.resolve(onAnswer(body)).catch((e) => {
      setError((e && (e.userMessage || e.message)) || "Couldn't answer that.");
      setBusy(false);
    });
  };

  return (
    <div className="k-assistant-memory-editor__ask" role="group" aria-label="A question about this entry">
      <p className="k-assistant-memory-editor__ask-text">
        <Icon name="calendar-clock" size={18} />
        <span>This looks tied to <b>{long}</b>. Keep it until then, and remind you the day before?</span>
      </p>
      <div className="k-assistant-memory-editor__ask-actions">
        {choosing ? (
          <DatePicker title="Choose another day" placeholder="Choose another day" min={dateKey(new Date())} disabled={busy}
            onChange={(picked) => { if (picked) answer({ accept: true, day: picked }); else setChoosing(false); }} />
        ) : (
          <>
            <Button variant="primary" busy={busy} disabled={busy} onClick={() => answer({ accept: true })}>
              Keep until {dayWords(day)}
            </Button>
            <Button variant="outline" disabled={busy} onClick={() => setChoosing(true)}>Choose another day</Button>
          </>
        )}
        <Button variant="ghost" disabled={busy} onClick={() => answer({ accept: false })}>Keep it with no last day</Button>
      </div>
      {error && <Notice tone="danger">{error}</Notice>}
    </div>
  );
}

/**
 * @param {object} props
 * @param {import("../chat/types.js").Memory | null} [props.memory] The entry as the list holds it; null is a new entry.
 * @param {import("../chat/types.js").AssistantClient | null} [props.client] The assistant's client, for the entry's pictures and for uploading new ones. Without it the entry has no pictures.
 * @param {import("../chat/types.js").MemoryLimits | null} [props.limits] The assistant's memory limit; the summary's counter stops at it. Absent shows no counter.
 * @param {(key: string | null, write: import("../chat/types.js").MemoryWrite) => Promise<unknown> | unknown} props.onSave Called with the entry's key (null for a new entry, whose key the list makes) and what to write when the person saves; the editor stays open until its promise settles and shows a rejection.
 * @param {() => Promise<unknown>} [props.onForget] Forgets the open entry; the editor stays until its promise settles and shows a rejection's message. Absent, there is no Forget.
 * @param {() => void} props.onClose Called when the person closes the editor, saved or not.
 * @param {() => Promise<unknown>} [props.onRead] Reads the entry's pictures now; absent, there is no Read now or Read again.
 * @param {boolean} [props.reading] Whether a read of this entry is in flight.
 * @param {(answer: { accept: boolean, day?: string }) => Promise<unknown>} [props.onAnswer] Answers the day a reading proposed; absent, the question is not asked.
 * @param {import("react").ComponentType<import("../chat/types.js").MemoryBodyEditorProps>} [props.BodyEditor] A component that edits the body in place of the plain textarea, given `MemoryBodyEditorProps`.
 * @param {(conversationId: string) => string} [props.titleOf] The title of the conversation an entry came from.
 * @param {(conversationId: string) => void} [props.onOpenConversation] Opens the conversation an entry came from; absent, the provenance names it without a link.
 */
function AssistantMemoryEditor({
  memory, client = null, limits, onSave, onForget, onClose, onRead, reading = false, onAnswer, BodyEditor = PlainBody,
  titleOf, onOpenConversation,
}) {
  const isNew = !memory;
  const kept = (memory && memory.files) || [];
  const hasFiles = kept.length > 0;
  const byPerson = isNew || memoryByPerson(memory);
  const [summary, setSummary] = React.useState(memory ? memory.summary || "" : "");
  const [body, setBody] = React.useState(memory ? memory.body || "" : "");
  const [until, setUntil] = React.useState(memory ? memory.until || "" : "");
  const [always, setAlways] = React.useState(memory ? memory.always !== false : true);
  const [added, setAdded] = React.useState(/** @type {{ id: number, file: File }[]} */ ([]));
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState("");
  // Forgetting asks twice: the first press arms the button, which then says what the second does.
  const [armed, setArmed] = React.useState(false);
  const [forgetting, setForgetting] = React.useState(false);
  const [readError, setReadError] = React.useState("");
  const picker = React.useRef(/** @type {HTMLInputElement | null} */ (null));
  const nextId = React.useRef(0);
  const settled = saving || forgetting;

  // What the assistant changes while the entry stays open (a reading, an answer to its question) replaces the field it
  // changed and no other.
  const seen = React.useRef({ body: memory ? memory.body || "" : "", until: memory ? memory.until || "" : "" });
  React.useEffect(() => {
    if (!memory) return;
    const nextBody = memory.body || "";
    const nextUntil = memory.until || "";
    if (nextBody !== seen.current.body) setBody(nextBody);
    if (nextUntil !== seen.current.until) setUntil(nextUntil);
    seen.current = { body: nextBody, until: nextUntil };
  }, [memory]);

  const dirty = isNew
    ? summary.trim() !== "" || body.trim() !== "" || until !== "" || added.length > 0
    : summary !== (memory.summary || "") || body !== (memory.body || "") || until !== (memory.until || "")
      || always !== (memory.always !== false) || added.length > 0;

  // The cap comes from the assistant. Absent (one that cannot answer for it) the counter is not drawn: the write is
  // still refused with the number in the sentence, which is a late but honest answer where a guessed limit would be a
  // wrong early one.
  const summaryOver = !!limits && summary.length > limits.maxSummaryLength;
  const canSave = summary.trim() !== "" && dirty && !summaryOver && !settled;

  async function save() {
    if (!canSave) return;
    setSaving(true);
    setError("");
    try {
      /** @type {import("../chat/types.js").MemoryWrite} */
      const write = { summary: summary.trim(), body: body.trim(), always };
      if (until) write.until = until;
      if (added.length) {
        const ids = kept.map((f) => f.id);
        for (const a of added) ids.push((await client.uploadAttachment(a.file, a.file.name)).id);
        write.attachments = ids;
      }
      await onSave(memory ? memory.key : null, write);
    } catch (e) {
      // Inline, against what is still on the screen. A refusal here names a limit to correct, and a toast would take the
      // text away to say so.
      setError((e && (e.userMessage || e.message)) || "Couldn't save that.");
      setSaving(false);
    }
  }

  function forget() {
    if (!armed) { setArmed(true); return; }
    setForgetting(true);
    setError("");
    Promise.resolve(onForget()).catch((e) => {
      setError((e && e.message) || "Couldn't forget that.");
      setForgetting(false);
      setArmed(false);
    });
  }

  function read() {
    setReadError("");
    Promise.resolve(onRead()).catch((e) => setReadError((e && (e.userMessage || e.message)) || "Couldn't read that."));
  }

  function pick(e) {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (files.length) setAdded((prev) => [...prev, ...files.map((file) => ({ id: nextId.current++, file }))]);
  }

  const canAdd = !!client && typeof client.uploadAttachment === "function";
  const pictures = hasFiles || added.length > 0 || (byPerson && canAdd);
  const origin = memory ? memoryOrigin(memory) : null;
  const linkText = (memory && memory.conversation && titleOf && titleOf(memory.conversation)) || "a conversation";
  const proposal = memory && memory.proposedDay && onAnswer;
  const noText = hasFiles && memory.read !== false && !reading && body.trim() === "";
  // A line with no detail behind it (a note the assistant saved) shows its line alone until the person asks for room.
  const [detailed, setDetailed] = React.useState(false);
  const details = hasFiles || isNew || detailed || (memory && (memory.body || "").trim() !== "");

  return (
    <div className="k-assistant-memory-editor">
      {proposal && <Proposal key={memory.proposedDay} day={memory.proposedDay} onAnswer={onAnswer} />}

      <Field label={hasFiles || byPerson ? "What it is" : "The note"}
        aside={limits && <Count n={summary.length} max={limits.maxSummaryLength} />}
        hint={hasFiles
          ? "The assistant wrote this after reading the picture. It is what the list shows and what a search finds first."
          : "The one line the list shows and a search finds first."}>
        <Input wide value={summary} disabled={settled} autoFocus={isNew}
          placeholder="States the fact itself, not that a note exists."
          onChange={(e) => setSummary(e.target.value)} />
      </Field>

      {pictures && (
        <Field label="Pictures" group>
          <div className="k-assistant-memory-editor__pics">
            {kept.map((f) => <KeptFile key={f.id} client={client} memory={memory} file={f} />)}
            {added.map((a) => (
              <AddedFile key={a.id} added={a} onRemove={() => setAdded((prev) => prev.filter((x) => x.id !== a.id))} />
            ))}
            {canAdd && (
              <>
                <input ref={picker} type="file" multiple accept={PICKS} hidden onChange={pick} />
                <Button variant="outline" icon="plus" disabled={settled} onClick={() => picker.current && picker.current.click()}>Add</Button>
              </>
            )}
          </div>
        </Field>
      )}

      {!details && (
        <Button variant="ghost" size="sm" icon="plus" className="k-assistant-memory-editor__more" disabled={settled}
          onClick={() => setDetailed(true)}>
          Add details
        </Button>
      )}
      {details && (
      <Field label={hasFiles ? "What the assistant read from it" : "Details"} group className="k-assistant-memory-editor__notes"
        hint={hasFiles
          ? "Every word as the picture writes it, so a question in other words still finds it. You can correct it here."
          : "Read only when something asks for it, so it can hold the detail the line above leaves out."}>
        {hasFiles && (
          <Reading memory={memory} reading={reading} onRead={onRead && !settled ? read : undefined} empty={noText} />
        )}
        {readError && <Notice tone="danger">{readError}</Notice>}
        <div className="k-assistant-memory-editor__body">
          <React.Suspense fallback={<Skeleton w="100%" h="100%" r={0} />}>
            <BodyEditor value={body} onChange={setBody} path={bodyPath(memory ? memory.key : "")} readOnly={settled} />
          </React.Suspense>
        </div>
      </Field>
      )}

      <Field label="When the assistant reads it" group
        hint="On every message keeps it in mind always, at the cost of room in every turn: right for a short fact, too much for a ticket.">
        <RadioGroup variant="segmented" label="When the assistant reads it" options={READING} disabled={settled}
          value={always ? "every" : "needed"} onChange={(v) => setAlways(v === "every")} />
      </Field>

      <Field label="Last day" group
        hint="After it, the entry stays but the assistant reads it as ended, and you are reminded the day before.">
        <DatePicker title="Last day" placeholder="None" clearable value={until} disabled={settled} onChange={setUntil} />
      </Field>

      {origin && (
        <p className="k-assistant-memory-editor__origin">
          <Icon name={hasFiles ? "image" : byPerson ? "user-pen" : "brain"} size={16} />
          <span>
            {origin.before}
            {origin.linked && (onOpenConversation
              ? <Button variant="link" onClick={() => onOpenConversation(memory.conversation)}>{linkText}</Button>
              : linkText)}
            {origin.after}
          </span>
        </p>
      )}

      {error && <Notice tone="danger">{error}</Notice>}

      {armed && memory.pastMayHold && (
        <p className="k-assistant-memory-editor__past" role="status">A past conversation may still hold it.</p>
      )}
      <div className="k-assistant-memory-editor__foot">
        {onForget && (
          <Button variant="outline" tone="danger" icon="trash-2" armed={armed} busy={forgetting} disabled={settled} onClick={forget}>
            {forgetting ? "Forgetting…" : armed ? (hasFiles ? "Forget it and its pictures" : "Forget for good") : "Forget"}
          </Button>
        )}
        {dirty && <span className="k-assistant-memory-editor__dirty">Unsaved changes</span>}
        <span className="k-assistant-memory-editor__spacer" />
        <Button variant="ghost" onClick={onClose} disabled={settled}>Cancel</Button>
        <Button variant="primary" busy={saving} onClick={save} disabled={!canSave}>
          {saving ? "Saving…" : "Save"}
        </Button>
      </div>
    </div>
  );
}

export { AssistantMemoryEditor, MemoryThumb, PlainBody, Tile };
