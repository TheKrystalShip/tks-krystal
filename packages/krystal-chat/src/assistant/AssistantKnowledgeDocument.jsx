import React from "react";
import { Button, Dialog, Field, Input, List, ListRow, Notice, Pill, Textarea } from "@thekrystalship/krystal";
import { Facts, Loading, Unread, sentence, useRead } from "./AssistantKnowledgeShared.jsx";
import { MarkdownTextarea } from "../chat/MarkdownTextarea.jsx";
import { sizeLabel } from "../chat/attachments.js";
import { labelFrom, parentPath, sourceName } from "../chat/knowledge.js";
import { momentDay } from "../chat/memories.js";

// KnowledgeDocumentPage — one document, and what the index holds of it: its details, its labels and where each comes
// from, its credit, and the passages it is cut into, each the piece that stands beside a message when it matches.
// A Markdown document of the agent's folder is edited; any document is removed from the knowledge, which leaves the file
// on disk. A picture shows its description and who wrote it, and an operator may write their own, which no reading
// replaces. A file that could not be read shows its state, with Try again.

/** The passages shown before the rest are asked for. */
const SHOWN = 3;

/** A text a person writes as Markdown, over the composer's highlighting. */
function DocumentBodyEditor({ value, onChange, readOnly = false, rows = 16, label = "Text" }) {
  return (
    <div className="k-chat-composer__box k-assistant-knowledge__editor">
      <MarkdownTextarea rows={rows} value={value} label={label} readOnly={readOnly} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

// A label's value and where it comes from.
function Labelled({ value, from }) {
  if (!value) return null;
  return (
    <>
      {value}
      {labelFrom(from) && <span className="k-assistant-knowledge__from">{" · " + labelFrom(from)}</span>}
    </>
  );
}

// Who wrote a picture's description, and when.
function describedWords(doc) {
  const day = momentDay(doc.descriptionAt);
  const who = doc.descriptionBy === "operator" ? "Written by an operator" : "Described by the image reader" + (doc.descriptionModel ? ", " + doc.descriptionModel : "");
  return who + (day ? ", " + day : "");
}

/**
 * @param {object} props
 * @param {import("../chat/types.js").KnowledgeApi} props.api
 * @param {string} props.source The source's id.
 * @param {string} props.path The document's path, relative to the source's root.
 * @param {(know: import("../chat/types.js").KnowledgePage) => void} props.onKnow
 */
function KnowledgeDocumentPage({ api, source, path, onKnow }) {
  const { data, error, reload } = useRead(() => Promise.all([api.sources(), api.document(source, path)]), [api, source, path]);
  const [busy, setBusy] = React.useState(/** @type {string | null} */ (null));
  const [failure, setFailure] = React.useState("");
  const [dialog, setDialog] = React.useState(/** @type {"labels" | "description" | null} */ (null));
  const [all, setAll] = React.useState(false);

  if (!data) return error ? <div className="k-assistant-panel"><Unread error={error} onRead={reload} /></div> : <Loading />;
  const [list, doc] = data;
  const here = list.sources.find((s) => s.id === source);
  const folderSource = !here || here.kind === "folder";
  const where = folderSource
    ? [here ? sourceName(here, list.title) : list.title, ...(parentPath(path) ? parentPath(path).split("/") : [])].join(" › ")
    : [here.root, parentPath(path)].filter(Boolean).join("/");
  const picture = doc.fileKind === "picture";

  const act = (id, call, fallback, then) => {
    setBusy(id);
    setFailure("");
    return Promise.resolve().then(call).then(then || reload, (e) => setFailure(sentence(e, fallback)))
      .finally(() => setBusy(null));
  };
  const readAgain = () => act("read", () => api.readSource(source, path), "Couldn't read that again.");
  const remove = () => act("remove", () => api.removeEntry(source, path), "Couldn't remove that.",
    () => onKnow({ page: "source", source, path: parentPath(path) }));
  const clearOwn = () => act("clear", () => api.clearDescription(source, path), "Couldn't take that description away.");

  const passages = all ? doc.passages : doc.passages.slice(0, SHOWN);
  const credit = doc.attribution;
  const failed = doc.state === "failed";

  return (
    <div className="k-assistant-panel k-assistant-knowledge">
      <div className="k-assistant-knowledge__head">
        <h2 className="k-assistant-knowledge__title">{doc.name}</h2>
      </div>

      {error && <Unread error={error} onRead={reload} />}
      {failure && <Notice tone="danger">{failure}</Notice>}

      {picture && doc.description && (
        <section className="k-assistant-knowledge__box">
          <h3 className="k-assistant-knowledge__sec">Description</h3>
          <p className="k-assistant-knowledge__description">{doc.description}</p>
          <span className="k-assistant-knowledge__from">{describedWords(doc)}</span>
        </section>
      )}

      <Facts rows={[
        { label: "Folder", children: where },
        {
          label: failed ? "Size" : "Read",
          children: failed
            ? [doc.size != null ? sizeLabel(doc.size) : "", doc.name.includes(".") ? doc.name.split(".").pop().toUpperCase() : ""].filter(Boolean).join(" · ")
            : [momentDay(doc.readAt, true), doc.size != null ? sizeLabel(doc.size) : ""].filter(Boolean).join(" · "),
        },
        { label: "Day", children: failed || picture ? momentDay(doc.day, true) : "" },
        { label: "Place", children: doc.place },
        { label: "Edited", children: doc.editedBy ? "by " + doc.editedBy + (doc.editedAt ? ", " + momentDay(doc.editedAt) : "") : "" },
        { label: "Subject", children: <Labelled value={doc.subject} from={doc.subjectFrom} /> },
        { label: "Kind", children: <Labelled value={doc.kind} from={doc.kindFrom} /> },
        { label: "Source", children: credit ? [credit.title, credit.address].filter(Boolean).join(" · ") : "" },
        { label: "Licence", children: credit && credit.licence },
        { label: "Credit", children: credit && credit.credit },
        { label: "State", children: failed ? <Pill size="sm" tone="danger">Couldn't be read</Pill> : doc.state === "waiting" ? <Pill size="sm" tone="muted" busy>Waiting to be read</Pill> : "" },
      ]} />

      {doc.passages.length > 0 && (
        <div className="k-assistant-knowledge__group">
          <List title="Passages" note={"· " + doc.passages.length}>
            {passages.map((p, i) => <ListRow key={i} title={p.title} sub={p.text} />)}
          </List>
          {!all && doc.passages.length > SHOWN && (
            <Button variant="ghost" size="sm" onClick={() => setAll(true)}>{"Show " + (doc.passages.length - SHOWN) + " more"}</Button>
          )}
        </div>
      )}

      <div className="k-assistant-knowledge__actions">
        {doc.editable && <Button variant="outline" icon="pencil" onClick={() => onKnow({ page: "edit", source, path })}>Edit</Button>}
        {picture && <Button variant="outline" icon="pencil" onClick={() => setDialog("description")}>Write your own</Button>}
        {picture && doc.descriptionBy === "operator" && (
          <Button variant="outline" busy={busy === "clear"} onClick={clearOwn}>Discard mine</Button>
        )}
        {!doc.editable && (
          <Button variant="outline" icon="refresh-cw" busy={busy === "read"} onClick={readAgain}>{failed ? "Try again" : "Read again"}</Button>
        )}
        {!failed && <Button variant="outline" onClick={() => setDialog("labels")}>Labels</Button>}
        <Button variant="ghost" busy={busy === "remove"} onClick={remove}>Remove</Button>
      </div>

      {dialog === "labels" && (
        <LabelsDialog api={api} source={source} path={path} subject={doc.subjectFrom === "document" ? doc.subject : ""}
          kind={doc.kindFrom === "document" ? doc.kind : ""} onClose={() => setDialog(null)} onDone={() => { setDialog(null); reload(); }} />
      )}
      {dialog === "description" && (
        <DescriptionDialog api={api} source={source} path={path} text={doc.descriptionBy === "operator" ? doc.description || "" : ""}
          onClose={() => setDialog(null)} onDone={() => { setDialog(null); reload(); }} />
      )}
    </div>
  );
}

/**
 * The subject and kind a document, a folder or a whole source carries. Empty clears the one it has.
 * @param {object} props
 * @param {import("../chat/types.js").KnowledgeApi} props.api
 * @param {string} props.source
 * @param {string} props.path The document or folder; empty for the source itself.
 * @param {string} [props.subject]
 * @param {string} [props.kind]
 * @param {() => void} props.onClose
 * @param {() => void} props.onDone
 */
function LabelsDialog({ api, source, path, subject = "", kind = "", onClose, onDone }) {
  const [s, setS] = React.useState(subject || "");
  const [k, setK] = React.useState(kind || "");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState("");
  const save = () => {
    setSaving(true);
    setError("");
    api.setLabels(source, { path, subject: s.trim(), kind: k.trim() }).then(onDone, (e) => { setError(sentence(e, "Couldn't save the labels.")); setSaving(false); });
  };
  return (
    <Dialog title="Labels" icon="tag" onClose={onClose} canClose={!saving} as="form" onSubmit={(e) => { e.preventDefault(); save(); }}
      foot={(
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button variant="primary" busy={saving} disabled={saving} onClick={save}>Save</Button>
        </>
      )}>
      <div className="k-assistant-knowledge__dialog">
        {error && <Notice tone="danger">{error}</Notice>}
        <Field label="Subject">
          <Input wide placeholder="Any" value={s} autoFocus disabled={saving} onChange={(e) => setS(e.target.value)} />
        </Field>
        <Field label="Kind">
          <Input wide placeholder="Any" value={k} disabled={saving} onChange={(e) => setK(e.target.value)} />
        </Field>
      </div>
    </Dialog>
  );
}

/** The most characters an operator's description of a file may hold. */
const DESCRIPTION_MAX = 4000;

/**
 * An operator's own description of a picture or other file, which no reading replaces.
 * @param {object} props
 * @param {import("../chat/types.js").KnowledgeApi} props.api
 * @param {string} props.source
 * @param {string} props.path
 * @param {string} props.text What the operator wrote before.
 * @param {() => void} props.onClose
 * @param {() => void} props.onDone
 */
function DescriptionDialog({ api, source, path, text, onClose, onDone }) {
  const [value, setValue] = React.useState(text);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState("");
  const save = () => {
    setSaving(true);
    setError("");
    api.setDescription(source, path, value.trim()).then(onDone, (e) => { setError(sentence(e, "Couldn't save the description.")); setSaving(false); });
  };
  return (
    <Dialog title="Your description" icon="pencil" onClose={onClose} canClose={!saving}
      foot={(
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button variant="primary" busy={saving} disabled={saving || !value.trim() || value.length > DESCRIPTION_MAX} onClick={save}>Save</Button>
        </>
      )}>
      <div className="k-assistant-knowledge__dialog">
        {error && <Notice tone="danger">{error}</Notice>}
        <Field label="Description" aside={value.length + " / " + DESCRIPTION_MAX}>
          <Textarea rows={6} value={value} autoFocus disabled={saving} onChange={(e) => setValue(e.target.value)} />
        </Field>
      </div>
    </Dialog>
  );
}

/**
 * The editor of a Markdown document of the agent's folder, for the whole document.
 * @param {object} props
 * @param {import("../chat/types.js").KnowledgeApi} props.api
 * @param {string} props.source
 * @param {string} props.path
 * @param {(know: import("../chat/types.js").KnowledgePage) => void} props.onKnow
 */
function KnowledgeEditPage({ api, source, path, onKnow }) {
  const { data, error, reload } = useRead(() => api.document(source, path), [api, source, path]);
  const [text, setText] = React.useState(/** @type {string | null} */ (null));
  const [saving, setSaving] = React.useState(false);
  const [failure, setFailure] = React.useState("");

  if (!data) return error ? <div className="k-assistant-panel"><Unread error={error} onRead={reload} /></div> : <Loading />;
  const was = data.markdown || "";
  const shown = text === null ? was : text;
  const dirty = shown !== was;
  const back = () => onKnow({ page: "document", source, path });
  const save = () => {
    setSaving(true);
    setFailure("");
    api.saveDocument(path, shown).then(back, (e) => { setFailure(sentence(e, "Couldn't save that.")); setSaving(false); });
  };

  return (
    <div className="k-assistant-panel k-assistant-knowledge">
      <div className="k-assistant-knowledge__head">
        <h2 className="k-assistant-knowledge__title">{data.name}</h2>
      </div>
      {!data.editable && <Notice tone="danger">This document cannot be edited.</Notice>}
      <DocumentBodyEditor value={shown} onChange={setText} readOnly={saving || !data.editable} rows={22} />
      {failure && <Notice tone="danger">{failure}</Notice>}
      <div className="k-assistant-memory-editor__foot">
        {dirty && <span className="k-assistant-memory-editor__dirty">Unsaved changes</span>}
        <span className="k-assistant-memory-editor__spacer" />
        <Button variant="ghost" onClick={back} disabled={saving}>Cancel</Button>
        <Button variant="primary" busy={saving} disabled={!dirty || saving || !data.editable} onClick={save}>{saving ? "Saving…" : "Save"}</Button>
      </div>
    </div>
  );
}

export { DocumentBodyEditor, KnowledgeDocumentPage, KnowledgeEditPage, LabelsDialog };
