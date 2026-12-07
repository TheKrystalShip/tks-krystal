import React from "react";
import {
  Accordion, Button, ConfirmDialog, Disclosure, Field, IconButton, Input, Notice, Pill, Skeleton,
} from "@thekrystalship/krystal";
import { PlainBody } from "./AssistantMemoryEditor.jsx";
import { renderMarkdown } from "../chat/markdown.jsx";
import {
  addressWords, draftsWords, keptDrafts, knowledgeKeyFrom, sourceWhere, wordCount,
} from "../chat/knowledge.js";
import { momentDay } from "../chat/memories.js";

// The pages of the agent's knowledge that open in the Knowledge tab's place: a write-up to review (`KnowledgeReview`), a
// section to read (`KnowledgeSectionPage`) and a section to write or correct (`KnowledgeEditor`). The chat's header above
// them names what is open and leads back.
//
// A write-up is reviewed as one piece, because it is one source with one licence: each draft opens in place to be read,
// corrected or taken out, and one Confirm makes every draft not taken out what the assistant reads. A taken-out draft can be
// put back until the write-up is confirmed. A refusal reads against what is still on the screen.

const sentence = (e, fallback) => (e && (e.userMessage || e.message)) || fallback;

// A section as a write that changes nothing, for a change of one field of it.
function writeOf(s, patch = {}) {
  /** @type {import("../chat/types.js").KnowledgeWrite} */
  const write = { heading: s.heading, text: s.text, group: s.group, ...patch };
  if (s.subject) write.subject = s.subject;
  if (s.source) write.source = s.source;
  return write;
}

/**
 * @param {object} props
 * @param {{ label: string, children: import("react").ReactNode }[]} props.rows
 */
function Facts({ rows }) {
  return (
    <dl className="k-assistant-knowledge__facts">
      {rows.filter((r) => r.children).map((r) => (
        <React.Fragment key={r.label}>
          <dt>{r.label}</dt>
          <dd>{r.children}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}

function Loading() {
  return (
    <div className="k-assistant-panel">
      <Skeleton w={220} h={20} />
      <Skeleton w="100%" h={80} />
    </div>
  );
}

// The conversation a write-up or section came from, as a link when the chat can open it.
function ConversationLink({ id, titleOf, onOpenConversation }) {
  const title = (titleOf && titleOf(id)) || "a conversation";
  return onOpenConversation ? <Button variant="link" onClick={() => onOpenConversation(id)}>{title}</Button> : title;
}

// A section's text, and the line its licence requires under it.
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

/**
 * One write-up opened to be reviewed.
 * @param {object} props
 * @param {import("../chat/useChatKnowledge.js").ChatKnowledge} props.knowledge
 * @param {string} props.id The write-up's id.
 * @param {(know: { section?: string, writeUp?: string, edit?: boolean } | null) => void} props.onKnow
 * @param {(conversationId: string) => string} [props.titleOf]
 * @param {(conversationId: string) => void} [props.onOpenConversation]
 */
function KnowledgeReview({ knowledge, id, onKnow, titleOf, onOpenConversation }) {
  const writeUp = knowledge.writeUps.find((w) => w.id === id);
  const [busy, setBusy] = React.useState(false);
  const [moving, setMoving] = React.useState(/** @type {string | null} */ (null));
  const [error, setError] = React.useState("");
  const [discarding, setDiscarding] = React.useState(false);

  // A write-up that was confirmed or discarded elsewhere leaves nothing to review.
  React.useEffect(() => { if (!writeUp && knowledge.loaded) onKnow(null); }, [writeUp, knowledge.loaded, onKnow]);
  if (!writeUp) return <Loading />;

  const kept = keptDrafts(writeUp);
  const attributed = writeUp.sections.some((s) => s.source && s.source.attribution);
  const licence = writeUp.source && writeUp.source.licence;
  const headingOf = (key) => {
    const s = knowledge.sections.find((x) => x.key === key);
    return s ? s.heading : key;
  };

  const toggleOut = (s, out) => {
    setMoving(s.key);
    setError("");
    knowledge.write(s.key, writeOf(s, { out })).catch((e) => setError(sentence(e, "Couldn't change that.")))
      .finally(() => setMoving(null));
  };

  const confirm = () => {
    setBusy(true);
    setError("");
    knowledge.confirm(writeUp.id).then(() => onKnow(null), (e) => {
      setError(sentence(e, "Couldn't confirm that."));
      setBusy(false);
    });
  };

  const discard = () => knowledge.discard(writeUp.id).then(
    () => { onKnow(null); },
    (e) => { throw new Error(sentence(e, "Couldn't discard that.")); },
  );

  const day = momentDay(writeUp.writtenAt);

  return (
    <div className="k-assistant-panel k-assistant-knowledge">
      <div className="k-assistant-knowledge__head">
        <h2 className="k-assistant-knowledge__title">{writeUp.title}</h2>
        <IconButton icon="trash-2" label="Discard all drafts" variant="ghost" size="sm" disabled={busy} onClick={() => setDiscarding(true)} />
      </div>

      <Notice tone="warn" title={draftsWords(writeUp.sections.length) + "."}>
        No conversation reads them until you confirm them.
      </Notice>

      <Facts rows={[
        { label: "Source", children: sourceWhere(writeUp.source, writeUp.writtenAt) },
        { label: "Licence", children: licence ? licence + (attributed ? " · each section carries its attribution" : "") : null },
        {
          label: "Written by",
          children: (
            <>
              {"The assistant"}
              {writeUp.conversation && <>{", in "}<ConversationLink id={writeUp.conversation} titleOf={titleOf} onOpenConversation={onOpenConversation} /></>}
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
            aside={<Pill size="sm" tone="muted">{s.out ? "Taken out" : "Draft"}</Pill>}>
            <div className="k-assistant-knowledge__draft">
              <SectionText section={s} />
              {s.differs && (
                <p className="k-assistant-knowledge__differs">
                  {"This disagrees with "}
                  <Button variant="link" onClick={() => onKnow({ section: s.differs })}>{headingOf(s.differs)}</Button>
                  {", which is confirmed."}
                </p>
              )}
              <div className="k-assistant-knowledge__actions">
                {s.out ? (
                  <Button variant="outline" size="sm" icon="undo-2" busy={moving === s.key} disabled={busy || moving !== null}
                    onClick={() => toggleOut(s, false)}>Put back</Button>
                ) : (
                  <>
                    <Button variant="outline" size="sm" icon="pencil" disabled={busy || moving !== null}
                      onClick={() => onKnow({ writeUp: writeUp.id, section: s.key, edit: true })}>Edit</Button>
                    <Button variant="outline" size="sm" icon="x" busy={moving === s.key} disabled={busy || moving !== null}
                      onClick={() => toggleOut(s, true)}>Take out</Button>
                  </>
                )}
              </div>
            </div>
          </Disclosure>
        ))}
      </Accordion>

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
          {"Every draft of \"" + writeUp.title + "\" is deleted. The conversation it came from stays as it is."}
        </ConfirmDialog>
      )}
    </div>
  );
}

/**
 * One confirmed section opened to be read: for everyone, with its source; for the people who manage the knowledge, to edit or delete.
 * @param {object} props
 * @param {import("../chat/useChatKnowledge.js").ChatKnowledge} props.knowledge
 * @param {string} props.sectionKey
 * @param {(know: { section?: string, edit?: boolean } | null) => void} props.onKnow
 * @param {string} [props.assistantName] What the page calls the assistant.
 */
function KnowledgeSectionPage({ knowledge, sectionKey, onKnow, assistantName }) {
  const section = knowledge.sections.find((s) => s.key === sectionKey);
  const [deleting, setDeleting] = React.useState(false);

  React.useEffect(() => { if (!section && knowledge.loaded) onKnow(null); }, [section, knowledge.loaded, onKnow]);
  if (!section) return <Loading />;

  const source = section.source;
  const when = momentDay(section.confirmedAt || section.writtenAt);
  const remove = () => knowledge.remove(section.key).then(
    () => { onKnow(null); },
    (e) => { throw new Error(sentence(e, "Couldn't delete that.")); },
  );

  return (
    <div className="k-assistant-panel k-assistant-knowledge">
      <div className="k-assistant-knowledge__head">
        <h2 className="k-assistant-knowledge__title">{section.heading}</h2>
        {knowledge.manages && (
          <Button variant="outline" icon="pencil" onClick={() => onKnow({ section: section.key, edit: true })}>Edit</Button>
        )}
      </div>
      <SectionText section={section} />
      <Facts rows={[
        { label: "Part of", children: section.group + (source && source.title && source.title !== section.group ? " · " + source.title : "") },
        {
          label: "Source",
          children: source && (source.address || source.licence)
            ? [source.address && addressWords(source.address), source.licence].filter(Boolean).join(" · ") : null,
        },
        {
          label: "Read in",
          children: "Every conversation with " + (assistantName || "this assistant") + ", when a message bears on it",
        },
        { label: "Confirmed", children: when },
      ]} />
      {knowledge.manages && (
        <div className="k-assistant-memory-editor__foot">
          <Button variant="outline" tone="danger" icon="trash-2" onClick={() => setDeleting(true)}>Delete</Button>
        </div>
      )}
      {deleting && (
        <ConfirmDialog title="Delete this section?" icon="trash-2" tone="danger" confirm="Delete section" busyLabel="Deleting…"
          onConfirm={remove} onClose={() => setDeleting(false)}>
          {"\"" + section.heading + "\" is taken out of every conversation from the next message on."}
        </ConfirmDialog>
      )}
    </div>
  );
}

/**
 * A section written by hand or corrected. Saving a confirmed or a new section makes it what the assistant reads from the
 * next message on; saving a draft keeps it a draft.
 * @param {object} props
 * @param {import("../chat/useChatKnowledge.js").ChatKnowledge} props.knowledge
 * @param {import("../chat/types.js").KnowledgeSection | null} props.section The section to correct; null writes a new one.
 * @param {(saved: import("../chat/types.js").KnowledgeSection) => void} props.onSaved Called with the section as stored.
 * @param {() => void} props.onClose Called when the person closes the editor, saved or not.
 * @param {import("react").ComponentType<import("../chat/types.js").MemoryBodyEditorProps>} [props.BodyEditor] Edits the text in place of the plain textarea.
 */
function KnowledgeEditor({ knowledge, section, onSaved, onClose, BodyEditor = PlainBody }) {
  const source = section ? section.source : undefined;
  const [heading, setHeading] = React.useState(section ? section.heading : "");
  const [text, setText] = React.useState(section ? section.text : "");
  const [address, setAddress] = React.useState((source && source.address) || "");
  const [licence, setLicence] = React.useState((source && source.licence) || "");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState("");
  const draft = !!section && section.draft;
  const max = knowledge.maxWords;
  const words = wordCount(text);
  const over = max != null && words > max;

  const dirty = !section
    ? heading.trim() !== "" || text.trim() !== "" || address.trim() !== "" || licence.trim() !== ""
    : heading !== section.heading || text !== section.text || address !== ((source && source.address) || "")
      || licence !== ((source && source.licence) || "");
  const canSave = heading.trim() !== "" && text.trim() !== "" && dirty && !over && !saving;

  function save() {
    if (!canSave) return;
    setSaving(true);
    setError("");
    const where = address.trim();
    const under = licence.trim();
    /** @type {import("../chat/types.js").KnowledgeWrite} */
    const write = { heading: heading.trim(), text: text.trim() };
    if (section) {
      write.group = section.group;
      if (section.subject) write.subject = section.subject;
      if (draft) write.out = !!section.out;
    }
    if (where || under || source) {
      write.source = { ...(source || { title: where || under }), address: where || undefined, licence: under || undefined };
      if (!section) write.group = write.source.title;
    }
    const key = section ? section.key
      : knowledgeKeyFrom(write.heading, [...knowledge.sections.map((s) => s.key), ...knowledge.writeUps.flatMap((w) => w.sections.map((s) => s.key))]);
    knowledge.write(key, write).then(onSaved, (e) => {
      // Inline, against what is still on the screen: a refusal names a length to correct, and a toast would take the text away.
      setError(sentence(e, "Couldn't save that."));
      setSaving(false);
    });
  }

  return (
    <div className="k-assistant-memory-editor">
      <Field label="Heading" hint="The trouble or question as people say it, naming what it is about. The assistant finds the section by it.">
        <Input wide value={heading} disabled={saving} autoFocus={!section} onChange={(e) => setHeading(e.target.value)} />
      </Field>

      <Field label="Section" group className="k-assistant-memory-editor__notes"
        aside={max != null && (
          <span className={"k-assistant-memory-editor__count" + (over ? " k-assistant-memory-editor__count--over" : "")}>{words} / {max} words</span>
        )}>
        <div className="k-assistant-memory-editor__body">
          <React.Suspense fallback={<Skeleton w="100%" h="100%" r={0} />}>
            <BodyEditor value={text} onChange={setText} path={(section ? section.key : "new") + ".knowledge"} readOnly={saving} />
          </React.Suspense>
        </div>
      </Field>

      <Field label="Source">
        <Input wide value={address} disabled={saving} onChange={(e) => setAddress(e.target.value)} />
      </Field>
      <Field label="Licence">
        <Input wide value={licence} disabled={saving} onChange={(e) => setLicence(e.target.value)} />
      </Field>

      {!draft && (
        <Notice tone="info">Saving makes this what the assistant reads in every conversation, from the next message on.</Notice>
      )}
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

export { KnowledgeEditor, KnowledgeReview, KnowledgeSectionPage };
