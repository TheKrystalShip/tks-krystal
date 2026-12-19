import React from "react";
import {
  Button, ConfirmDialog, Dialog, EmptyState, Field, Icon, Input, List, ListRow, Notice, Pill, Skeleton, fmtRelative,
} from "@thekrystalship/krystal";
import { Tile } from "./AssistantMemoryEditor.jsx";
import { Loading, Unread, sentence, useRead } from "./AssistantKnowledgeShared.jsx";
import { KnowledgeSourcePage } from "./AssistantKnowledgeSource.jsx";
import { KnowledgeDocumentPage, KnowledgeEditPage } from "./AssistantKnowledgeDocument.jsx";
import { KnowledgeDraftPage, KnowledgeReview } from "./AssistantKnowledgePages.jsx";
import { plural, sourceHolds, sourceName, sourceNameBreaks } from "../chat/knowledge.js";
import { momentDay } from "../chat/memories.js";

// AssistantKnowledge — what an agent knows, for everyone it talks to: one index of directories of documents the host's
// operators manage, drawn by the chat in the conversation's place. It stands on the page `know` names and the agent
// whose knowledge it is (`agent`, null for the site's own), and tells the chat where to go next through `onKnow`.
//
// The sources page lists the agent's own folder first, where anything is written, and the directories of the machine
// added beside it, which are only read. The All agents page lists every agent the host serves; opening one reads that
// agent's knowledge through `/knowledge/agents/{agent}/…`. A source opens to its folders and documents, a document to
// what the index holds of it, and a write-up the assistant wrote to its review.
//
// `client` is the assistant client, stable across renders. With none, or one without `knowledgeOf`, there is nothing to
// read and the view shows `unavailable`.

/**
 * @param {object} props
 * @param {import("../chat/types.js").AssistantClient | null} props.client The assistant's client. Null shows `unavailable`.
 * @param {import("../chat/types.js").KnowledgeView} props.view The agent opened and the page that stands open.
 * @param {(view: import("../chat/types.js").KnowledgeView) => void} props.onView Called with the view to move to.
 * @param {() => void} [props.onChanged] Called when something the drawer shows changed: a write-up confirmed or discarded, a draft corrected.
 * @param {(conversationId: string) => string} [props.titleOf] The title of the conversation a write-up came from, for a reader who holds it.
 * @param {(conversationId: string) => void} [props.onOpenConversation]
 * @param {import("react").ComponentType<import("../chat/types.js").MemoryBodyEditorProps>} [props.BodyEditor] Edits a draft's text in place of the plain textarea.
 * @param {import("react").ReactNode} [props.unavailable] why there is nothing to show
 */
function AssistantKnowledge({ client, view, onView, onChanged, titleOf, onOpenConversation, BodyEditor, unavailable = null }) {
  const offered = !!client && typeof client.knowledgeOf === "function";
  const api = React.useMemo(() => (offered ? client.knowledgeOf(view.agent || undefined) : null), [client, offered, view.agent]);
  if (!offered || !api) return <div className="k-assistant-panel">{unavailable}</div>;

  const { agent, know } = view;
  const go = (next) => onView({ agent, know: next });
  // The page's own identity keeps what it read apart from the page it replaces.
  const key = JSON.stringify([agent, know]);

  switch (know.page) {
    case "agents":
      return <KnowledgeAgents key={key} client={client} onOpen={(id) => onView({ agent: id, know: { page: "sources" } })} />;
    case "source":
      return <KnowledgeSourcePage key={key} api={api} source={know.source} path={know.path} onKnow={go} onChanged={onChanged} />;
    case "document":
      return <KnowledgeDocumentPage key={key} api={api} source={know.source} path={know.path} onKnow={go} />;
    case "edit":
      return <KnowledgeEditPage key={key} api={api} source={know.source} path={know.path} onKnow={go} />;
    case "writeUp":
      return (
        <KnowledgeReview key={key} api={api} id={know.id} onKnow={go} onChanged={onChanged} titleOf={titleOf}
          onOpenConversation={onOpenConversation} />
      );
    case "draft":
      return <KnowledgeDraftPage key={key} api={api} id={know.id} draftKey={know.key} onKnow={go} onChanged={onChanged} BodyEditor={BodyEditor} />;
    default:
      return <KnowledgeSources key={key} api={api} agents={typeof client.knowledgeAgents === "function"} onKnow={go}
        onAgents={() => onView({ agent: null, know: { page: "agents" } })} />;
  }
}

// How long a source that is being read waits before the list asks how far it has come.
const READING_MS = 3000;

/**
 * An agent's sources: its own folder first, then the directories added beside it.
 * @param {object} props
 * @param {import("../chat/types.js").KnowledgeApi} props.api
 * @param {boolean} props.agents whether the host's other agents can be listed
 * @param {(know: import("../chat/types.js").KnowledgePage) => void} props.onKnow
 * @param {() => void} props.onAgents
 */
function KnowledgeSources({ api, agents, onKnow, onAgents }) {
  const { data, error, reload } = useRead(() => api.sources(), [api]);
  const [adding, setAdding] = React.useState(false);
  const [removing, setRemoving] = React.useState(/** @type {import("../chat/types.js").KnowledgeSource | null} */ (null));
  const [reading, setReading] = React.useState(/** @type {string | null} */ (null));
  const [failure, setFailure] = React.useState("");
  const [now, setNow] = React.useState(() => Date.now());

  // A source being read is asked about until it is done.
  const busy = !!data && data.sources.some((s) => s.reading);
  React.useEffect(() => {
    if (!busy) return undefined;
    const timer = setTimeout(() => { setNow(Date.now()); reload(); }, READING_MS);
    return () => clearTimeout(timer);
  }, [busy, data, reload]);

  if (!data) return error ? <div className="k-assistant-panel"><Unread error={error} onRead={reload} /></div> : <Loading />;

  const readAgain = (source) => {
    setReading(source.id);
    setFailure("");
    api.readSource(source.id).then(reload, (e) => setFailure(sentence(e, "Couldn't read that again.")))
      .finally(() => setReading(null));
  };

  return (
    <div className="k-assistant-panel k-assistant-knowledge">
      <div className="k-assistant-knowledge__head">
        <h2 className="k-assistant-knowledge__title">{data.title}</h2>
        {agents && <Button variant="ghost" onClick={onAgents}>All agents</Button>}
        <Button variant="outline" icon="plus" onClick={() => setAdding(true)}>Add a directory</Button>
      </div>

      {error && <Unread error={error} onRead={reload} />}
      {failure && <Notice tone="danger">{failure}</Notice>}

      <List title="Sources">
        {data.sources.map((s) => (s.kind === "folder" ? (
          <ListRow key={s.id} lead={<Tile icon="book-open" tone="accent" />} title={sourceName(s, data.title)} sub={sourceHolds(s)}
            meta={data.drafts > 0 ? <Pill size="sm" tone="warn" dot>{plural(data.drafts, "draft") + " to confirm"}</Pill> : undefined}
            onOpen={() => onKnow({ page: "source", source: s.id, path: "" })} />
        ) : (
          <ListRow key={s.id} lead={<Tile icon="folder-tree" />} title={s.root || s.id}
            sub={[sourceHolds(s), s.addedBy || s.addedAt ? "added" + (s.addedBy ? " by " + s.addedBy : "") + (s.addedAt ? ", " + momentDay(s.addedAt) : "") : "",
              s.readAt ? "read " + fmtRelative(new Date(s.readAt), new Date(now)) : ""].filter(Boolean).join(" · ")}
            meta={(
              <>
                <Pill size="sm" tone="muted">Read only</Pill>
                {s.failed > 0 && <Pill size="sm" tone="danger">{s.failed + " couldn't be read"}</Pill>}
                {s.reading && <Pill size="sm" tone="muted" busy>{"Reading " + s.read + " of " + s.documents}</Pill>}
              </>
            )}
            actions={(
              <>
                <Button variant="outline" size="xs" icon="refresh-cw" busy={reading === s.id} aria-label={"Read again " + (s.root || s.id)}
                  onClick={() => readAgain(s)}>Read again</Button>
                <Button variant="ghost" size="xs" aria-label={"Remove " + (s.root || s.id)} onClick={() => setRemoving(s)}>Remove</Button>
              </>
            )}
            onOpen={() => onKnow({ page: "source", source: s.id, path: "" })} />
        )))}
      </List>

      {adding && <AddDirectoryDialog api={api} onClose={() => setAdding(false)} onAdded={() => { setAdding(false); reload(); }} />}
      {removing && (
        <ConfirmDialog title={"Remove " + (removing.root || removing.id) + "?"} icon="trash-2" tone="danger" confirm="Remove"
          busyLabel="Removing…" cancel="Keep it" onClose={() => setRemoving(null)}
          onConfirm={() => api.removeSource(removing.id).then(() => { reload(); }, (e) => { throw new Error(sentence(e, "Couldn't remove that.")); })}>
          {plural(removing.documents, "document")}
        </ConfirmDialog>
      )}
    </div>
  );
}

/**
 * The directories of the machine under a path, to pick one to add, with the name the model reads it at and the subject and kind its documents carry.
 * @param {object} props
 * @param {import("../chat/types.js").KnowledgeApi} props.api
 * @param {() => void} props.onClose
 * @param {() => void} props.onAdded
 */
function AddDirectoryDialog({ api, onClose, onAdded }) {
  const [typed, setTyped] = React.useState("/");
  const [path, setPath] = React.useState("/");
  const [name, setName] = React.useState("");
  const [subject, setSubject] = React.useState("");
  const [kind, setKind] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState("");
  const { data, error: unread, loading } = useRead(() => api.browse(path), [api, path]);

  const go = (to) => { setTyped(to); setPath(to); setError(""); };
  const chosen = path.replace(/(.)\/+$/, "$1");

  const badName = sourceNameBreaks(name.trim());
  const add = () => {
    if (badName) return;
    setSaving(true);
    setError("");
    api.addDirectory({ path: chosen, ...(name.trim() ? { name: name.trim() } : {}), ...(subject.trim() ? { subject: subject.trim() } : {}), ...(kind.trim() ? { kind: kind.trim() } : {}) })
      .then(onAdded, (e) => { setError(sentence(e, "Couldn't add that.")); setSaving(false); });
  };

  return (
    <Dialog title="Add a directory" icon="folder-plus" size="lg" onClose={onClose} canClose={!saving} as="form"
      onSubmit={(e) => { e.preventDefault(); if (typed !== path) go(typed); else if (chosen !== "/") add(); }}
      foot={(
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button variant="primary" busy={saving} disabled={saving || chosen === "/" || badName} onClick={add}>
            {saving ? "Adding…" : "Add " + chosen}
          </Button>
        </>
      )}>
      <div className="k-assistant-knowledge__dialog">
        <Field label="Path">
          <Input wide mono value={typed} prefix={<Icon name="folder" size={14} />} disabled={saving} autoFocus
            onChange={(e) => setTyped(e.target.value)} onBlur={() => { if (typed !== path) go(typed); }} />
        </Field>
        {error && <Notice tone="danger">{error}</Notice>}
        {unread && <Notice tone="danger">{unread}</Notice>}
        <List label="Directories">
          {data && data.parent != null && (
            <ListRow lead={<Icon name="corner-left-up" size={16} />} title=".." onOpen={() => go(data.parent)} />
          )}
          {loading && !data && <ListRow title={<Skeleton w={160} />} />}
          {data && data.entries.map((d) => (
            <ListRow key={d.path} lead={<Icon name="folder" size={16} />} title={d.name} sub={d.added ? "Added" : undefined}
              aside={d.files != null ? plural(d.files, "file") : undefined} disabled={d.added || saving}
              selected={d.path === chosen} onOpen={() => go(d.path)} />
          ))}
        </List>
        {data && data.entries.length === 0 && !loading && <EmptyState icon="folder" title="No directories" />}
        <Field label="Name">
          <Input wide mono placeholder="Automatic" value={name} invalid={badName} disabled={saving} onChange={(e) => setName(e.target.value)} />
        </Field>
        <div className="k-assistant-knowledge__pair">
          <Field label="Subject">
            <Input wide placeholder="Any" value={subject} disabled={saving} onChange={(e) => setSubject(e.target.value)} />
          </Field>
          <Field label="Kind">
            <Input wide placeholder="Any" value={kind} disabled={saving} onChange={(e) => setKind(e.target.value)} />
          </Field>
        </div>
      </div>
    </Dialog>
  );
}

/**
 * Every agent the host serves, with what its knowledge holds.
 * @param {object} props
 * @param {import("../chat/types.js").AssistantClient} props.client
 * @param {(agent: string) => void} props.onOpen
 */
function KnowledgeAgents({ client, onOpen }) {
  const { data, error, reload } = useRead(() => client.knowledgeAgents(), [client]);
  if (!data) return error ? <div className="k-assistant-panel"><Unread error={error} onRead={reload} /></div> : <Loading />;
  return (
    <div className="k-assistant-panel k-assistant-knowledge">
      <div className="k-assistant-knowledge__head">
        <h2 className="k-assistant-knowledge__title">All agents</h2>
      </div>
      {error && <Unread error={error} onRead={reload} />}
      <List label="Agents">
        {data.agents.map((a) => (
          <ListRow key={a.agent} lead={<Tile icon="book-open" tone={a.drafts > 0 ? "accent" : undefined} />} title={a.title}
            sub={[a.sources > 1 ? "Its folder · " + plural(a.sources - 1, "directory", "directories") : "Its folder", plural(a.documents, "document")].join(" · ")}
            meta={a.drafts > 0 ? <Pill size="sm" tone="warn">{plural(a.drafts, "draft")}</Pill> : undefined}
            onOpen={() => onOpen(a.agent)} />
        ))}
      </List>
      {data.agents.length === 0 && <EmptyState icon="book-open" title="No agents" />}
    </div>
  );
}

export { AssistantKnowledge };
