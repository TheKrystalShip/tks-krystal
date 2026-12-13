import React from "react";
import {
  Button, Dialog, EmptyState, Field, Icon, IconButton, Input, List, ListRow, Notice, Pill, SearchField,
} from "@thekrystalship/krystal";
import { Tile } from "./AssistantMemoryEditor.jsx";
import { DocumentBodyEditor, LabelsDialog } from "./AssistantKnowledgeDocument.jsx";
import { Loading, Unread, sentence, useRead } from "./AssistantKnowledgeShared.jsx";
import { sizeLabel } from "../chat/attachments.js";
import {
  FOLDER, folderLine, keptDrafts, parentPath, pathIn, pathName, plural, removedLine, rowLine, sourceName, writeUpWho,
} from "../chat/knowledge.js";

// KnowledgeSourcePage — one folder of a source: its folders and documents. In the agent's own folder an operator makes
// folders and documents, uploads files, and removes what is there; write-ups waiting to be confirmed come first at its
// root. In a directory added to the agent they read again and remove, and nothing is written. Removing takes a file or
// folder out of the knowledge and leaves it on disk; Put back reads it again. A file that could not be read has Try
// again.

const PAGE = 100;

// The icon a row of a file wears.
const FILE_ICONS = { text: "file-text", document: "file-text", picture: "image", video: "video", other: "file" };

/**
 * @param {object} props
 * @param {import("../chat/types.js").KnowledgeApi} props.api
 * @param {string} props.source The source's id.
 * @param {string} props.path The folder shown, relative to the source's root; empty for the root.
 * @param {(know: import("../chat/types.js").KnowledgePage) => void} props.onKnow
 * @param {() => void} [props.onChanged] Called when the drafts the drawer shows may have changed.
 */
function KnowledgeSourcePage({ api, source, path, onKnow, onChanged }) {
  const { data, error, reload } = useRead(() => Promise.all([
    api.sources(),
    api.entries(source, { path, offset: 0, limit: PAGE }),
    source === FOLDER && path === "" ? api.drafts() : Promise.resolve(null),
    path ? api.entries(source, { path: parentPath(path), offset: 0, limit: PAGE }) : Promise.resolve(null),
  ]), [api, source, path]);
  const [extra, setExtra] = React.useState(/** @type {import("../chat/types.js").KnowledgeDocumentRow[]} */ ([]));
  const [moreLeft, setMoreLeft] = React.useState(/** @type {boolean | null} */ (null));
  const [query, setQuery] = React.useState("");
  const [busy, setBusy] = React.useState(/** @type {string | null} */ (null));
  const [failure, setFailure] = React.useState("");
  const [dialog, setDialog] = React.useState(/** @type {"folder" | "document" | "upload" | "labels" | null} */ (null));

  React.useEffect(() => { setExtra([]); setMoreLeft(null); }, [data]);

  if (!data) return error ? <div className="k-assistant-panel"><Unread error={error} onRead={reload} /></div> : <Loading />;
  const [list, entries, drafts, parent] = data;
  const here = list.sources.find((s) => s.id === source);
  if (!here) return <div className="k-assistant-panel"><Notice tone="danger">That source is not there.</Notice></div>;

  const folderSource = here.kind === "folder";
  const documents = entries.documents.concat(extra);
  const hasMore = moreLeft === null ? entries.more : moreLeft;
  const needle = query.trim().toLowerCase();
  const matches = (name) => !needle || name.toLowerCase().includes(needle);
  const failed = documents.filter((d) => d.state === "failed" && matches(d.name));
  const read = documents.filter((d) => d.state !== "failed" && matches(d.name));
  const folders = entries.folders.filter((f) => matches(f.name));
  const removed = entries.removed.filter((r) => matches(pathName(r.path)));
  const waiting = drafts ? drafts.writeUps.filter((w) => matches(w.title)) : [];
  const asFolder = parent ? parent.folders.find((f) => f.path === path) : null;
  const labelled = path === "" ? { subject: here.subject, kind: here.kindLabel } : { subject: asFolder && asFolder.subject, kind: asFolder && asFolder.kind };
  const title = path ? pathName(path) : sourceName(here, list.title);

  const act = (id, call, fallback) => {
    setBusy(id);
    setFailure("");
    return Promise.resolve().then(call).then(() => { if (onChanged) onChanged(); reload(); }, (e) => setFailure(sentence(e, fallback)))
      .finally(() => setBusy(null));
  };
  const remove = (p) => act("remove:" + p, () => api.removeEntry(source, p), "Couldn't remove that.");
  const putBack = (p) => act("back:" + p, () => api.putBack(source, p), "Couldn't put that back.");
  const tryAgain = (p) => act("again:" + p, () => api.readSource(source, p), "Couldn't read that again.");
  const showMore = () => {
    setBusy("more");
    api.entries(source, { path, offset: documents.length, limit: PAGE }).then(
      (next) => { setExtra((m) => m.concat(next.documents)); setMoreLeft(next.more); },
      (e) => setFailure(sentence(e, "Couldn't read more.")),
    ).finally(() => setBusy(null));
  };

  const folderActions = folderSource && (
    <>
      <Button variant="outline" icon="folder-plus" onClick={() => setDialog("folder")}>New folder</Button>
      <Button variant="outline" icon="file-plus" onClick={() => setDialog("document")}>New document</Button>
      <Button variant="outline" icon="upload" onClick={() => setDialog("upload")}>Upload</Button>
    </>
  );
  const nothing = !error && waiting.length === 0 && folders.length === 0 && failed.length === 0 && read.length === 0 && removed.length === 0;

  return (
    <div className="k-assistant-panel k-assistant-knowledge">
      <div className="k-assistant-knowledge__head">
        <h2 className="k-assistant-knowledge__title">
          {title}
          {!folderSource && <Pill size="sm" tone="muted" className="k-assistant-knowledge__tag">Read only</Pill>}
        </h2>
        {folderActions}
        {!folderSource && path === "" && (
          <Button variant="outline" icon="refresh-cw" busy={busy === "again:"} onClick={() => tryAgain("")}>Read again</Button>
        )}
        <Button variant="outline" onClick={() => setDialog("labels")}>Labels</Button>
      </div>

      {error && <Unread error={error} onRead={reload} />}
      {failure && <Notice tone="danger">{failure}</Notice>}

      <SearchField label="Search the documents" placeholder="Search the documents" submit={false} value={query} onChange={setQuery} />

      <List title="To confirm" note={"· " + waiting.length}>
        {waiting.map((w) => (
          <ListRow key={w.id} lead={<Tile icon="book-open" />} title={w.title} sub={writeUpWho(w)}
            meta={<Pill size="sm" tone="warn">{plural(keptDrafts(w).length, "heading")}</Pill>}
            onOpen={() => onKnow({ page: "writeUp", id: w.id })} />
        ))}
      </List>

      <List title="Couldn't be read" note={"· " + failed.length}>
        {failed.map((d) => (
          <ListRow key={d.path} lead={<Tile icon={FILE_ICONS[d.fileKind] || "file"} />} title={d.name} sub={rowLine(d)}
            actions={(
              <Button variant="outline" size="xs" icon="refresh-cw" busy={busy === "again:" + d.path} aria-label={"Try again " + d.name}
                onClick={() => tryAgain(d.path)}>Try again</Button>
            )}
            onOpen={() => onKnow({ page: "document", source, path: d.path })} />
        ))}
      </List>

      <List title="Folders" note={"· " + folders.length}>
        {folders.map((f) => (
          <ListRow key={f.path} lead={<Tile icon="folder" />} title={f.name} sub={folderLine(f)}
            actions={<Button variant="ghost" size="xs" busy={busy === "remove:" + f.path} aria-label={"Remove " + f.name} onClick={() => remove(f.path)}>Remove</Button>}
            onOpen={() => onKnow({ page: "source", source, path: f.path })} />
        ))}
      </List>

      <List title="Documents" note={"· " + read.length}>
        {read.map((d) => (
          <ListRow key={d.path}
            lead={<Tile icon={FILE_ICONS[d.fileKind] || "file"} />}
            title={d.name} sub={rowLine(d)}
            actions={<Button variant="ghost" size="xs" busy={busy === "remove:" + d.path} aria-label={"Remove " + d.name} onClick={() => remove(d.path)}>Remove</Button>}
            onOpen={() => onKnow({ page: "document", source, path: d.path })} />
        ))}
      </List>
      {hasMore && <Button variant="ghost" size="sm" busy={busy === "more"} onClick={showMore}>Show more</Button>}

      <List title="Removed" note={"· " + removed.length}>
        {removed.map((r) => (
          <ListRow key={r.path} lead={<Tile icon="file-x" />} title={pathName(r.path)} sub={removedLine(r)}
            actions={<Button variant="outline" size="xs" busy={busy === "back:" + r.path} aria-label={"Put back " + pathName(r.path)} onClick={() => putBack(r.path)}>Put back</Button>} />
        ))}
      </List>

      {nothing && (
        <EmptyState icon="folder-open" title={needle ? "No match" : "Nothing here"} />
      )}

      {dialog === "folder" && (
        <NewFolderDialog api={api} folder={path} onClose={() => setDialog(null)} onDone={() => { setDialog(null); reload(); }} />
      )}
      {dialog === "document" && (
        <NewDocumentDialog api={api} folder={path} onClose={() => setDialog(null)}
          onDone={(row) => { setDialog(null); onKnow({ page: "document", source: FOLDER, path: row.path }); }} />
      )}
      {dialog === "upload" && (
        <UploadDialog api={api} folder={path} title={title} taken={[...folders.map((f) => f.name), ...documents.map((d) => d.name)]}
          onClose={() => setDialog(null)} onUploaded={reload} />
      )}
      {dialog === "labels" && (
        <LabelsDialog api={api} source={source} path={path} subject={labelled.subject} kind={labelled.kind}
          onClose={() => setDialog(null)} onDone={() => { setDialog(null); reload(); }} />
      )}
    </div>
  );
}

/**
 * @param {object} props
 * @param {import("../chat/types.js").KnowledgeApi} props.api
 * @param {string} props.folder The folder of the agent's folder the new one is made in.
 * @param {() => void} props.onClose
 * @param {() => void} props.onDone
 */
function NewFolderDialog({ api, folder, onClose, onDone }) {
  const [name, setName] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState("");
  const save = () => {
    if (!name.trim() || saving) return;
    setSaving(true);
    setError("");
    api.newFolder(pathIn(folder, name.trim())).then(onDone, (e) => { setError(sentence(e, "Couldn't make that folder.")); setSaving(false); });
  };
  return (
    <Dialog title="New folder" icon="folder-plus" onClose={onClose} canClose={!saving} as="form"
      onSubmit={(e) => { e.preventDefault(); save(); }}
      foot={(
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button variant="primary" busy={saving} disabled={!name.trim() || saving} onClick={save}>Create</Button>
        </>
      )}>
      <div className="k-assistant-knowledge__dialog">
        {error && <Notice tone="danger">{error}</Notice>}
        <Field label="Name">
          <Input wide value={name} autoFocus disabled={saving} onChange={(e) => setName(e.target.value)} />
        </Field>
      </div>
    </Dialog>
  );
}

// A new document's name: the words typed, as a Markdown file unless they name another extension.
const markdownName = (name) => (/\.[a-z0-9]+$/i.test(name) ? name : name + ".md");

/**
 * @param {object} props
 * @param {import("../chat/types.js").KnowledgeApi} props.api
 * @param {string} props.folder The folder of the agent's folder the new document is made in.
 * @param {() => void} props.onClose
 * @param {(row: import("../chat/types.js").KnowledgeDocumentRow) => void} props.onDone
 */
function NewDocumentDialog({ api, folder, onClose, onDone }) {
  const [name, setName] = React.useState("");
  const [text, setText] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState("");
  const save = () => {
    if (!name.trim() || saving) return;
    setSaving(true);
    setError("");
    api.newDocument(pathIn(folder, markdownName(name.trim())), text).then(onDone, (e) => { setError(sentence(e, "Couldn't make that document.")); setSaving(false); });
  };
  return (
    <Dialog title="New document" icon="file-plus" size="lg" onClose={onClose} canClose={!saving}
      foot={(
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button variant="primary" busy={saving} disabled={!name.trim() || saving} onClick={save}>Create</Button>
        </>
      )}>
      <div className="k-assistant-knowledge__dialog">
        {error && <Notice tone="danger">{error}</Notice>}
        <Field label="Name">
          <Input wide value={name} autoFocus disabled={saving} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Text" group>
          <DocumentBodyEditor value={text} onChange={setText} readOnly={saving} />
        </Field>
      </div>
    </Dialog>
  );
}

/**
 * Files chosen to go into the agent's folder. A name the folder holds is refused before it is sent, and a name the
 * assistant finds taken is refused when it is.
 * @param {object} props
 * @param {import("../chat/types.js").KnowledgeApi} props.api
 * @param {string} props.folder The folder of the agent's folder the files go into.
 * @param {string} props.title The folder's name, for the dialog's title.
 * @param {string[]} props.taken The names the folder holds.
 * @param {() => void} props.onClose Called when the person closes the dialog, and when every file went.
 * @param {() => void} props.onUploaded Called when files went, for the list behind the dialog to be read again.
 */
function UploadDialog({ api, folder, title, taken, onClose, onUploaded }) {
  const [files, setFiles] = React.useState(/** @type {{ file: File, state: "ready" | "taken" | "sending" | "done" | "failed", error?: string }[]} */ ([]));
  const [sending, setSending] = React.useState(false);
  const input = React.useRef(/** @type {HTMLInputElement | null} */ (null));

  const choose = (list) => {
    const held = new Set([...taken, ...files.map((f) => f.file.name)]);
    const next = Array.from(list).map((file) => {
      const state = held.has(file.name) ? "taken" : "ready";
      held.add(file.name);
      return { file, state };
    });
    setFiles((prev) => prev.concat(/** @type {any} */ (next)));
  };
  const patch = (i, change) => setFiles((prev) => prev.map((f, j) => (j === i ? { ...f, ...change } : f)));
  const sendable = files.filter((f) => f.state === "ready" || f.state === "failed");

  const send = async () => {
    setSending(true);
    let sent = 0;
    let refused = 0;
    for (let i = 0; i < files.length; i++) {
      if (files[i].state !== "ready" && files[i].state !== "failed") continue;
      patch(i, { state: "sending", error: undefined });
      try {
        await api.upload(files[i].file, folder, files[i].file.name);
        patch(i, { state: "done" });
        sent++;
      } catch (e) {
        refused++;
        patch(i, e && e.status === 409 ? { state: "taken" } : { state: "failed", error: sentence(e, "Couldn't upload that.") });
      }
    }
    setSending(false);
    if (sent > 0) onUploaded();
    if (refused === 0) onClose();
  };

  return (
    <Dialog title={"Upload to " + title} icon="upload" onClose={onClose} canClose={!sending}
      foot={(
        <>
          <Button variant="outline" onClick={onClose} disabled={sending}>Cancel</Button>
          <Button variant="primary" busy={sending} disabled={sending || sendable.length === 0} onClick={send}>
            {"Upload " + plural(sendable.length, "file")}
          </Button>
        </>
      )}>
      <div className="k-assistant-knowledge__dialog">
        <input ref={input} type="file" multiple hidden aria-label="Files to upload" onChange={(e) => { choose(e.target.files || []); e.target.value = ""; }} />
        <Button variant="outline" icon="plus" disabled={sending} onClick={() => input.current && input.current.click()}>Choose files</Button>
        <List label="Files">
          {files.map((f, i) => (
            <ListRow key={i} lead={<Icon name="file" size={16} />} title={f.file.name}
              sub={f.error}
              aside={f.state === "ready" || f.state === "failed" ? sizeLabel(f.file.size) : undefined}
              meta={f.state === "taken" ? <Pill size="sm" tone="danger">Name taken</Pill>
                : f.state === "failed" ? <Pill size="sm" tone="danger">Failed</Pill>
                : f.state === "sending" ? <Pill size="sm" tone="muted" busy>Sending</Pill>
                : f.state === "done" ? <Pill size="sm" tone="ok">Added</Pill> : undefined}
              actions={f.state === "ready" || f.state === "taken" || f.state === "failed" ? (
                <IconButton icon="x" label={"Leave out " + f.file.name} variant="ghost" size="xs" disabled={sending}
                  onClick={() => setFiles((prev) => prev.filter((_, j) => j !== i))} />
              ) : undefined} />
          ))}
        </List>
      </div>
    </Dialog>
  );
}

export { KnowledgeSourcePage };
