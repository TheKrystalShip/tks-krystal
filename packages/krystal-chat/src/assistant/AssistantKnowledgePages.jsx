import React from "react";
import {
  Accordion, Button, ConfirmDialog, Disclosure, Field, Grid, IconButton, Input, Notice, Pill, Select, Skeleton,
} from "@thekrystalship/krystal";
import { Facts, Loading, Unread, sentence, useRead } from "./AssistantKnowledgeShared.jsx";
import { PlainBody } from "./AssistantMemoryEditor.jsx";
import { renderMarkdown } from "../chat/markdown.jsx";
import { FOLDER, draftsWords, keptDrafts, sourceWhere, withDraft } from "../chat/knowledge.js";
import { momentDay } from "../chat/memories.js";

// The pages of a write-up the assistant wrote, which open in the knowledge's place: the write-up to review
// (`KnowledgeReview`) and one of its drafts to correct (`KnowledgeDraftPage`). The chat's header above them names what
// is open and leads back.
//
// A write-up is reviewed as one piece, because it is one source with one licence: each draft opens in place to be read,
// corrected or taken out, and one Confirm writes every draft not taken out as one Markdown document into the folder of
// the agent's folder that is chosen. A taken-out draft can be put back until the write-up is confirmed. A refusal reads
// against what is still on the screen.

// A draft's text, and the line its licence requires under it.
function SectionText({ section }) {
  return (
    <>
      <div className="k-assistant-knowledge__text">{renderMarkdown(section.text)}</div>
      {section.source && section.source.attribution && (
        <p className="k-assistant-knowledge__attribution">{section.source.attribution}</p>
      )}
    </>
  );
}

// How deep the folders of the agent's folder are listed for the one a write-up is confirmed into.
const FOLDER_DEPTH = 3;

/**
 * The folders of the agent's folder, the folder itself first: each as its path, read a level at a time.
 * @param {import("../chat/types.js").KnowledgeApi} api
 * @returns {Promise<string[]>}
 */
async function foldersOf(api) {
  /** @type {string[]} */
  const found = [""];
  let level = [""];
  for (let depth = 0; depth < FOLDER_DEPTH && level.length > 0; depth++) {
    const lists = await Promise.all(level.map((p) => api.entries(FOLDER, { path: p, offset: 0, limit: 1 })));
    level = lists.flatMap((l) => l.folders.map((f) => f.path));
    found.push(...level);
  }
  return found;
}

/**
 * One write-up opened to be reviewed.
 * @param {object} props
 * @param {import("../chat/types.js").KnowledgeApi} props.api
 * @param {string} props.id The write-up's id.
 * @param {(know: import("../chat/types.js").KnowledgePage) => void} props.onKnow
 * @param {() => void} [props.onChanged] Called when the drafts the drawer shows changed.
 * @param {(conversationId: string) => string} [props.titleOf] The title of a conversation the reader holds, and nothing for one they do not.
 * @param {(conversationId: string) => void} [props.onOpenConversation]
 */
function KnowledgeReview({ api, id, onKnow, onChanged, titleOf, onOpenConversation }) {
  const drafts = useRead(() => api.drafts(), [api]);
  const folders = useRead(() => foldersOf(api), [api]);
  const [folder, setFolder] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [moving, setMoving] = React.useState(/** @type {string | null} */ (null));
  const [error, setError] = React.useState("");
  const [discarding, setDiscarding] = React.useState(false);

  const writeUp = drafts.data ? drafts.data.writeUps.find((w) => w.id === id) : undefined;
  // A write-up that was confirmed or discarded elsewhere leaves nothing to review.
  React.useEffect(() => { if (drafts.data && !writeUp) onKnow({ page: "source", source: FOLDER, path: "" }); }, [drafts.data, writeUp, onKnow]);
  if (!writeUp) return drafts.error ? <div className="k-assistant-panel"><Unread error={drafts.error} onRead={drafts.reload} /></div> : <Loading />;

  const kept = keptDrafts(writeUp);
  const attributed = writeUp.sections.some((s) => s.source && s.source.attribution);
  const licence = writeUp.source && writeUp.source.licence;

  const toggleOut = (s, out) => {
    setMoving(s.key);
    setError("");
    api.saveDraft(s.key, { heading: s.heading, text: s.text, out }).then(
      (saved) => { drafts.set((prev) => (prev ? { writeUps: withDraft(prev.writeUps, saved) } : prev)); if (onChanged) onChanged(); },
      (e) => setError(sentence(e, "Couldn't change that.")),
    ).finally(() => setMoving(null));
  };

  const confirm = () => {
    setBusy(true);
    setError("");
    api.confirmWriteUp(writeUp.id, { folder }).then(
      (row) => { if (onChanged) onChanged(); onKnow({ page: "document", source: FOLDER, path: row.path }); },
      (e) => { setError(sentence(e, "Couldn't confirm that.")); setBusy(false); },
    );
  };

  const discard = () => api.discardWriteUp(writeUp.id).then(
    () => { if (onChanged) onChanged(); onKnow({ page: "source", source: FOLDER, path: "" }); },
    (e) => { throw new Error(sentence(e, "Couldn't discard that.")); },
  );

  const day = momentDay(writeUp.writtenAt);
  // The conversation it was written in is named, and opens, for a reader who holds it: the knowledge is every operator's
  // and the conversation one person's.
  const from = writeUp.conversation && titleOf ? titleOf(writeUp.conversation) : "";
  const choices = [{ value: "", label: "The agent's folder" }].concat(
    (folders.data || []).filter((p) => p !== "").map((p) => ({ value: p, label: p.split("/").join(" › ") })));

  return (
    <div className="k-assistant-panel k-assistant-knowledge">
      <div className="k-assistant-knowledge__head">
        <h2 className="k-assistant-knowledge__title">{writeUp.title}</h2>
        <IconButton icon="trash-2" label="Discard all drafts" variant="ghost" size="sm" disabled={busy} onClick={() => setDiscarding(true)} />
      </div>

      <Notice tone="warn" title={draftsWords(kept.length)} />

      <Facts rows={[
        { label: "Source", children: sourceWhere(writeUp.source) },
        { label: "Licence", children: licence ? licence + (attributed ? " · each section carries its attribution" : "") : null },
        {
          label: "Written by",
          children: (
            <>
              {"The assistant"}
              {from && (
                <>
                  {", in "}
                  {onOpenConversation
                    ? <Button variant="link" onClick={() => onOpenConversation(writeUp.conversation)}>{from}</Button>
                    : from}
                </>
              )}
              {day ? ", " + day : ""}
            </>
          ),
        },
        { label: "Left out", children: writeUp.leftOut },
      ]} />

      <Accordion type="single" defaultValue={writeUp.sections.length ? writeUp.sections[0].key : null}>
        {writeUp.sections.map((s) => (
          <Disclosure key={s.key} value={s.key} summary={s.heading}
            className={s.out ? "k-assistant-knowledge__out" : undefined}
            aside={<Pill size="sm" tone="muted">{s.out ? "Taken out" : s.writtenBy === "person" ? "Edited draft" : "Draft"}</Pill>}>
            <div className="k-assistant-knowledge__draft">
              <SectionText section={s} />
              {s.differs && <p className="k-assistant-knowledge__differs">{"Disagrees with " + s.differs}</p>}
              <div className="k-assistant-knowledge__actions">
                {s.out ? (
                  <Button variant="outline" size="sm" icon="undo-2" busy={moving === s.key} disabled={busy || moving !== null}
                    onClick={() => toggleOut(s, false)}>Put back</Button>
                ) : (
                  <>
                    <Button variant="outline" size="sm" icon="pencil" disabled={busy || moving !== null}
                      onClick={() => onKnow({ page: "draft", id: writeUp.id, key: s.key })}>Edit</Button>
                    <Button variant="outline" size="sm" icon="x" busy={moving === s.key} disabled={busy || moving !== null}
                      onClick={() => toggleOut(s, true)}>Take out</Button>
                  </>
                )}
              </div>
            </div>
          </Disclosure>
        ))}
      </Accordion>

      <Field label="Confirm into">
        <Select size="md" value={folder} disabled={busy} onChange={(e) => setFolder(e.target.value)} options={choices} />
      </Field>

      {error && <Notice tone="danger">{error}</Notice>}

      <div className="k-assistant-memory-editor__foot">
        <Button variant="primary" icon="check" busy={busy} disabled={busy || kept.length === 0} onClick={confirm}>
          {"Confirm " + kept.length + (kept.length === 1 ? " section" : " sections")}
        </Button>
        <Button variant="ghost" disabled={busy} onClick={() => setDiscarding(true)}>Discard all</Button>
      </div>

      {discarding && (
        <ConfirmDialog title="Discard these drafts?" icon="trash-2" tone="danger" confirm="Discard drafts" busyLabel="Discarding…"
          onConfirm={discard} onClose={() => setDiscarding(false)}>
          {writeUp.title}
        </ConfirmDialog>
      )}
    </div>
  );
}

/**
 * One draft corrected: its heading, text, labels and source. Saving keeps it a draft of its write-up.
 * @param {object} props
 * @param {import("../chat/types.js").KnowledgeApi} props.api
 * @param {import("../chat/types.js").KnowledgeSection} props.section The draft to correct.
 * @param {boolean} [props.gone] The draft left its write-up while the editor stood open: what was typed stays and cannot be saved.
 * @param {(saved: import("../chat/types.js").KnowledgeSection) => void} props.onSaved Called with the draft as stored.
 * @param {() => void} props.onClose Called when the person closes the editor, saved or not.
 * @param {import("react").ComponentType<import("../chat/types.js").MemoryBodyEditorProps>} [props.BodyEditor] Edits the text in place of the plain textarea.
 */
function KnowledgeDraftEditor({ api, section, gone = false, onSaved, onClose, BodyEditor = PlainBody }) {
  const source = section.source;
  const was = {
    subject: section.subject || "", kind: section.kind || "", address: (source && source.address) || "", licence: (source && source.licence) || "",
  };
  const [heading, setHeading] = React.useState(section.heading);
  const [text, setText] = React.useState(section.text);
  const [subject, setSubject] = React.useState(was.subject);
  const [kind, setKind] = React.useState(was.kind);
  const [address, setAddress] = React.useState(was.address);
  const [licence, setLicence] = React.useState(was.licence);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState("");

  const now = { subject: subject.trim(), kind: kind.trim(), address: address.trim(), licence: licence.trim() };
  const resourced = now.address !== was.address || now.licence !== was.licence;
  const dirty = heading !== section.heading || text !== section.text || now.subject !== was.subject || now.kind !== was.kind || resourced;
  const canSave = heading.trim() !== "" && text.trim() !== "" && dirty && !saving && !gone;

  function save() {
    if (!canSave) return;
    setSaving(true);
    setError("");
    /** @type {import("../chat/types.js").KnowledgeWrite} */
    const write = { heading: heading.trim(), text: text.trim() };
    // An empty subject or kind clears the one a draft has.
    if (now.subject !== was.subject) write.subject = now.subject;
    if (now.kind !== was.kind) write.kind = now.kind;
    if (resourced) write.source = { ...source, address: now.address || undefined, licence: now.licence || undefined };
    api.saveDraft(section.key, write).then(onSaved, (e) => {
      // Inline, against what is still on the screen: a toast would take the text away.
      setError(sentence(e, "Couldn't save that."));
      setSaving(false);
    });
  }

  return (
    <div className="k-assistant-memory-editor">
      <Field label="Heading">
        <Input wide value={heading} disabled={saving} onChange={(e) => setHeading(e.target.value)} />
      </Field>

      <Field label="Section" group className="k-assistant-memory-editor__notes">
        <div className="k-assistant-memory-editor__body">
          <React.Suspense fallback={<Skeleton w="100%" h="100%" r={0} />}>
            <BodyEditor value={text} onChange={setText} path={section.key + ".knowledge"} readOnly={saving} />
          </React.Suspense>
        </div>
      </Field>

      <Grid min={180}>
        <Field label="Subject">
          <Input wide value={subject} disabled={saving} onChange={(e) => setSubject(e.target.value)} />
        </Field>
        <Field label="Kind">
          <Input wide value={kind} disabled={saving} onChange={(e) => setKind(e.target.value)} />
        </Field>
      </Grid>

      <Grid min={180}>
        <Field label="Source">
          <Input wide value={address} disabled={saving} onChange={(e) => setAddress(e.target.value)} />
        </Field>
        <Field label="Licence">
          <Input wide value={licence} disabled={saving} onChange={(e) => setLicence(e.target.value)} />
        </Field>
      </Grid>

      {gone && <Notice tone="danger">This draft has left its write-up, so it cannot be saved.</Notice>}
      {error && <Notice tone="danger">{error}</Notice>}

      <div className="k-assistant-memory-editor__foot">
        {dirty && <span className="k-assistant-memory-editor__dirty">Unsaved changes</span>}
        <span className="k-assistant-memory-editor__spacer" />
        <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
        <Button variant="primary" busy={saving} onClick={save} disabled={!canSave}>{saving ? "Saving…" : "Save"}</Button>
      </div>
    </div>
  );
}

/**
 * The editor on a draft a write-up holds, named by its key. A draft that leaves the write-up while the editor stands open
 * keeps the editor, with what was typed and why it cannot be saved; one the write-up does not hold leads back.
 * @param {object} props
 * @param {import("../chat/types.js").KnowledgeApi} props.api
 * @param {string} props.id The write-up's id.
 * @param {string} props.draftKey The draft's key.
 * @param {(know: import("../chat/types.js").KnowledgePage) => void} props.onKnow
 * @param {() => void} [props.onChanged]
 * @param {import("react").ComponentType<import("../chat/types.js").MemoryBodyEditorProps>} [props.BodyEditor]
 */
function KnowledgeDraftPage({ api, id, draftKey, onKnow, onChanged, BodyEditor }) {
  const { data, error, reload } = useRead(() => api.drafts(), [api]);
  const writeUp = data ? data.writeUps.find((w) => w.id === id) : undefined;
  const found = writeUp ? writeUp.sections.find((s) => s.key === draftKey) : undefined;
  const last = React.useRef(found);
  if (found) last.current = found;
  const section = found || last.current;
  const back = { page: /** @type {"writeUp"} */ ("writeUp"), id };
  React.useEffect(() => { if (!section && data) onKnow({ page: "source", source: FOLDER, path: "" }); }, [section, data, onKnow]);
  if (!section) return error ? <div className="k-assistant-panel"><Unread error={error} onRead={reload} /></div> : <Loading />;
  return (
    <div className="k-assistant-panel">
      <KnowledgeDraftEditor api={api} section={section} gone={!found} BodyEditor={BodyEditor}
        onSaved={() => { if (onChanged) onChanged(); onKnow(back); }} onClose={() => onKnow(back)} />
    </div>
  );
}

export { KnowledgeDraftEditor, KnowledgeDraftPage, KnowledgeReview };
