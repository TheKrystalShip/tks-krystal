import React from "react";
import { Button, EmptyState, List, ListRow, Notice, Pill, SearchField, Skeleton, Tab, TabList, Tabs } from "@thekrystalship/krystal";
import { AssistantKnowledge } from "./AssistantKnowledge.jsx";
import { KnowledgeEditor, KnowledgeReview, KnowledgeSectionPage } from "./AssistantKnowledgePages.jsx";
import { AssistantMemoryEditor, MemoryThumb, Tile } from "./AssistantMemoryEditor.jsx";
import {
  groupMemories, memoryInFilter, memoryKeyFrom, memoryMatches, memoryTags, memoryWho, profileRows,
} from "../chat/memories.js";

// AssistantMemory — what the assistant keeps about the person, and the one place to correct it, drawn by the chat in
// its own panel: the list, and each entry opened in AssistantMemoryEditor in the list's place.
//
// The list is grouped by how the assistant reads an entry. "About you" holds the profile's facts, read every turn, and a
// row opens the About you panel (`onOpenProfile`). "For now" is read every turn until its last day, "Notes" every turn,
// and "You shared" only when a message needs it. An entry past its last day sinks to the end of its group, dimmed.
// Private entries belong to the device that sealed them and are not listed.
//
// `client` is the assistant client (`createAssistantClient`), stable across renders. The assistant, not this view,
// decides what "yours" means, so this can only list, write or forget the caller's own memory. With no client there is
// nothing to read, and the view shows `unavailable`.
//
// Which entry is open is the chat's to hold, because the chat's header names it and its back button leaves it:
// `editing` is null for the list, `{ memory }` for the editor, a null memory being a new entry, and `onEdit` is called
// with the next value. `{ key }` opens the entry under that key once the list has been read (a line in the conversation
// names an entry by key), or the list when there is none any more.
//
// A new entry's key is made from its summary, with a number after it when the list holds that key already.
//
// The page has a second tab, the agent's own knowledge (AssistantKnowledge), when the agent has any confirmed knowledge or
// the person manages it; otherwise it is the person's memory alone. `knowledge` is the chat's `useChatKnowledge` handle,
// `tab` the tab shown (`"memory"` or `"knowledge"`) with `onTab` to change it, and `know` what stands open in the knowledge
// as the chat holds it, like `editing`: null for the list, `{ section: key }` to read a section (with `edit: true` to write
// it), `{ writeUp: id }` to review a write-up (with a `section` and `edit` to correct one of its drafts), `{ new: true }`
// for an empty section; `onKnow` is called with the next value. Without `knowledge` there is no second tab.

/** @type {{ id: "all" | "shared" | "saved" | "waiting", label: string }[]} */
const FILTERS = [
  { id: "all", label: "All" },
  { id: "shared", label: "You shared" },
  { id: "saved", label: "Saved by the assistant" },
  { id: "waiting", label: "Waiting on you" },
];

const GROUPS = [
  { id: "now", title: "For now", note: "· read every turn until its last day", icon: "calendar-clock" },
  { id: "notes", title: "Notes", note: "· read every turn", icon: "notebook-pen" },
  { id: "shared", title: "You shared", note: "· read when a message needs it", icon: "file-text" },
];

// A memory just written is the most recent, so replacing-then-prepending reproduces the order the assistant lists them
// in and saves a re-read whose failure would read as a failed save.
function withWritten(rows, memory) {
  return [memory, ...rows.filter((m) => m.key !== memory.key)];
}

// A memory the assistant changed in place keeps its place in the list.
function replaced(rows, memory) {
  return rows.map((m) => (m.key === memory.key ? memory : m));
}

const sentence = (e, fallback) => (e && (e.userMessage || e.message)) || fallback;

/**
 * @param {object} props
 * @param {import("../chat/types.js").AssistantClient | null} props.client The assistant's client; its memory calls read, write and delete the entries. Null shows `unavailable`.
 * @param {import("react").ReactNode} [props.unavailable] why there is nothing to show
 * @param {{ memory?: import("../chat/types.js").Memory | null, key?: string } | null} props.editing the entry open in the editor (a null memory is a new one, a `key` the one under it), or null for the list
 * @param {(editing: { memory: import("../chat/types.js").Memory | null } | null) => void} props.onEdit Called with the entry to open, or null to go back to the list.
 * @param {import("react").ComponentType<import("../chat/types.js").MemoryBodyEditorProps>} [props.BodyEditor] A component that edits an entry's body in place of the plain textarea, given `MemoryBodyEditorProps`.
 * @param {() => void} [props.onOpenProfile] Opens the About you panel; absent, the profile's rows are not openable.
 * @param {(conversationId: string) => void} [props.onOpenConversation] Opens the conversation an entry came from.
 * @param {(conversationId: string) => string} [props.titleOf] The title of the conversation an entry came from.
 * @param {import("../chat/useChatKnowledge.js").ChatKnowledge} [props.knowledge] The agent's knowledge as the chat holds it; absent, the page has no Knowledge tab.
 * @param {"memory" | "knowledge"} [props.tab] The tab shown; the memory by default.
 * @param {(tab: "memory" | "knowledge") => void} [props.onTab] Called with the tab the person chooses.
 * @param {{ section?: string, writeUp?: string, edit?: boolean, new?: boolean } | null} [props.know] What stands open in the knowledge, or null for its list.
 * @param {(know: { section?: string, writeUp?: string, edit?: boolean, new?: boolean } | null) => void} [props.onKnow] Called with the knowledge page to open, or null to go back to the list.
 * @param {string} [props.assistantName] What the knowledge pages call the assistant.
 */
function AssistantMemory({
  client, unavailable = null, editing, onEdit, BodyEditor, onOpenProfile, onOpenConversation, titleOf,
  knowledge, tab = "memory", onTab, know = null, onKnow, assistantName,
}) {
  const [memories, setMemories] = React.useState(/** @type {import("../chat/types.js").Memory[]} */ ([]));
  const [limits, setLimits] = React.useState(null);
  const [profile, setProfile] = React.useState(null);
  const [loading, setLoading] = React.useState(true);
  const [err, setErr] = React.useState(null);
  const [reading, setReading] = React.useState(/** @type {string[]} */ ([]));   // the keys this page asked to be read
  const [filter, setFilter] = React.useState(/** @type {"all" | "shared" | "saved" | "waiting"} */ ("all"));
  const [query, setQuery] = React.useState("");

  React.useEffect(() => {
    if (!client) { setLoading(false); return undefined; }
    let live = true;
    setLoading(true);
    setErr(null);
    // The limit describes the assistant and the list the entries; neither waits on the other. One that cannot answer for
    // its limit still lists and forgets: the editor is what needs it.
    Promise.all([
      client.memories(),
      client.memoryLimits().catch(() => null),
    ]).then(
      ([rows, caps]) => {
        if (!live) return;
        setMemories(rows || []);
        setLimits(caps);
        setLoading(false);
      },
      (e) => {
        if (!live) return;
        setErr(sentence(e, "Couldn't load what the assistant remembers."));
        setLoading(false);
      },
    );
    return () => { live = false; };
  }, [client]);

  // The profile's facts are the About you rows; a list without them is still a list.
  React.useEffect(() => {
    setProfile(null);
    if (!client || typeof client.profile !== "function") return undefined;
    let live = true;
    Promise.resolve(client.profile()).then((read) => { if (live) setProfile(read); }, () => {});
    return () => { live = false; };
  }, [client]);

  // An entry asked for by key is opened from the list as read.
  const wantedKey = editing && editing.memory === undefined ? editing.key : null;
  React.useEffect(() => {
    if (!wantedKey || loading) return;
    const found = memories.find((m) => m.key === wantedKey);
    onEdit(found ? { memory: found } : null);
  }, [wantedKey, loading, memories, onEdit]);

  // Resolves once the entry is gone and rejects with the assistant's sentence, which the editor shows against the entry
  // still open.
  const forgetNow = (key) =>
    Promise.resolve(client.deleteMemory(key)).then(
      () => { setMemories((prev) => prev.filter((m) => m.key !== key)); },
      (e) => { throw new Error(sentence(e, "Couldn't forget that.")); },
    );

  // Resolves to nothing on success and REJECTS with the assistant's own sentence otherwise, because the editor keeps what
  // was typed on the screen and renders the refusal against it: a cap or a length is something to correct in place.
  const save = (key, write) =>
    client.writeMemory(key || memoryKeyFrom(write.summary, memories.map((m) => m.key)), write).then((row) => {
      setMemories((prev) => withWritten(prev, row));
      onEdit(null);
    });

  const read = (key) => {
    setReading((prev) => [...prev, key]);
    return Promise.resolve(client.readMemory(key)).then(
      (row) => { setMemories((prev) => replaced(prev, row)); },
      (e) => { throw new Error(sentence(e, "Couldn't read that.")); },
    ).finally(() => setReading((prev) => prev.filter((k) => k !== key)));
  };

  const answer = (key, body) =>
    Promise.resolve(client.answerMemoryProposal(key, body)).then(
      (row) => { setMemories((prev) => replaced(prev, row)); },
      (e) => { throw new Error(sentence(e, "Couldn't answer that.")); },
    );

  const shown = React.useMemo(() => memories.filter((m) => !m.private), [memories]);
  const facts = React.useMemo(() => profileRows(profile), [profile]);

  if (!client) {
    return <div className="k-assistant-panel">{unavailable}</div>;
  }

  if (wantedKey) {
    return (
      <div className="k-assistant-panel">
        <List label="Memory"><ListRow title={<Skeleton w={160} />} sub={<Skeleton w="70%" h={10} />} /></List>
      </div>
    );
  }

  if (knowledge && know && onKnow) {
    const drafts = knowledge.writeUps.flatMap((w) => w.sections);
    const sectionOf = (key) => knowledge.sections.find((s) => s.key === key) || drafts.find((s) => s.key === key) || null;
    const back = know.writeUp ? { writeUp: know.writeUp } : null;
    if (know.new) {
      return (
        <div className="k-assistant-panel">
          <KnowledgeEditor knowledge={knowledge} section={null} BodyEditor={BodyEditor}
            onSaved={(saved) => onKnow({ section: saved.key })} onClose={() => onKnow(null)} />
        </div>
      );
    }
    if (know.section && know.edit) {
      const section = sectionOf(know.section);
      if (!section) return <div className="k-assistant-panel"><List label="Knowledge"><ListRow title={<Skeleton w={160} />} /></List></div>;
      return (
        <div className="k-assistant-panel">
          <KnowledgeEditor key={section.key} knowledge={knowledge} section={section} BodyEditor={BodyEditor}
            onSaved={(saved) => onKnow(saved.draft ? back : { section: saved.key })}
            onClose={() => onKnow(section.draft ? back : { section: section.key })} />
        </div>
      );
    }
    if (know.writeUp) {
      return (
        <KnowledgeReview knowledge={knowledge} id={know.writeUp} onKnow={onKnow} titleOf={titleOf}
          onOpenConversation={onOpenConversation} />
      );
    }
    if (know.section) {
      return <KnowledgeSectionPage knowledge={knowledge} sectionKey={know.section} onKnow={onKnow} assistantName={assistantName} />;
    }
  }

  if (editing) {
    const open = editing.memory ? memories.find((m) => m.key === editing.memory.key) || editing.memory : null;
    return (
      <div className="k-assistant-panel">
        <AssistantMemoryEditor
          key={open ? open.key : ""}
          memory={open}
          client={client}
          limits={limits}
          onSave={save}
          onForget={open ? () => forgetNow(open.key).then(() => onEdit(null)) : undefined}
          onClose={() => onEdit(null)}
          onRead={open && typeof client.readMemory === "function" ? () => read(open.key) : undefined}
          reading={!!open && reading.includes(open.key)}
          onAnswer={open && typeof client.answerMemoryProposal === "function" ? (body) => answer(open.key, body) : undefined}
          BodyEditor={BodyEditor}
          titleOf={titleOf}
          onOpenConversation={onOpenConversation}
        />
      </div>
    );
  }

  const counts = {
    all: shown.length + facts.length,
    shared: shown.filter((m) => memoryInFilter(m, "shared")).length,
    saved: shown.filter((m) => memoryInFilter(m, "saved")).length,
    waiting: shown.filter((m) => memoryInFilter(m, "waiting")).length,
  };
  const wanted = shown.filter((m) => memoryInFilter(m, filter) && memoryMatches(m, query));
  const groups = groupMemories(wanted);
  const factsShown = filter === "all" ? facts.filter((f) => memoryMatches({ summary: f.text + " " + f.label }, query)) : [];
  const nothing = !loading && !err && wanted.length === 0 && factsShown.length === 0;
  const searching = query.trim() !== "";

  const row = (m) => {
    const tags = memoryTags(m, reading.includes(m.key));
    const files = m.files || [];
    return (
      <ListRow key={m.key}
        className={m.expired ? "k-assistant-memory__row k-assistant-memory__row--ended" : "k-assistant-memory__row"}
        lead={files.length
          ? <MemoryThumb client={client} memory={m} />
          : <Tile icon={m.until && !m.expired ? "calendar-clock" : m.from && m.from.kind === "answer" ? "quote" : "notebook-pen"}
              tone={m.until && !m.expired ? "accent" : undefined} />}
        title={m.summary || m.key}
        sub={memoryWho(m)}
        meta={tags.length ? tags.map((t) => (
          <Pill key={t.id} size="sm" tone={t.tone} dot={t.dot} busy={t.busy}>{t.text}</Pill>
        )) : undefined}
        onOpen={() => onEdit({ memory: m })} />
    );
  };

  // The second tab is offered once the knowledge is read and holds something, or the person may add to it.
  const tabbed = !!knowledge && !!onTab && !!onKnow && (knowledge.manages || knowledge.sections.length > 0);
  const tabs = tabbed && (
    <Tabs variant="underline" value={tab} onChange={onTab}>
      <TabList label="Memory">
        <Tab value="memory" count={counts.all}>Your memory</Tab>
        <Tab value="knowledge" count={knowledge.sections.length}>Knowledge</Tab>
      </TabList>
    </Tabs>
  );
  if (tabbed && tab === "knowledge") {
    return (
      <div className="k-assistant-panel k-assistant-memory">
        {tabs}
        <AssistantKnowledge knowledge={knowledge} onKnow={onKnow} titleOf={titleOf} />
      </div>
    );
  }

  return (
    <div className="k-assistant-panel k-assistant-memory">
      {tabs}
      <div className="k-assistant-memory__bar">
        <SearchField label="Search your memory" placeholder="Search your memory" submit={false} value={query} onChange={setQuery} />
        <Button variant="outline" icon="plus" disabled={loading || !!err} onClick={() => onEdit({ memory: null })}>
          Remember something
        </Button>
      </div>
      <Tabs variant="segmented" size="sm" value={filter} onChange={setFilter}>
        <TabList label="Show">
          {FILTERS.map((f) => <Tab key={f.id} value={f.id} count={counts[f.id]}>{f.label}</Tab>)}
        </TabList>
      </Tabs>

      {err && <Notice tone="danger">{err}</Notice>}
      {loading && (
        <List label="Loading">
          {[0, 1].map((i) => <ListRow key={i} title={<Skeleton w={160} />} sub={<Skeleton w="70%" h={10} />} />)}
        </List>
      )}

      {nothing && !searching && filter === "all" && (
        <EmptyState icon="brain" tone="accent" title="Nothing remembered yet"
          actions={<Button variant="outline" icon="plus" onClick={() => onEdit({ memory: null })}>Remember something</Button>}>
          Tell the assistant something to keep, or use Remember on a message or a picture in the chat. It finds what it needs
          here when you ask, in other words or another language.
        </EmptyState>
      )}
      {nothing && !searching && filter !== "all" && (
        <EmptyState icon="brain" title={filter === "waiting" ? "Nothing is waiting on you" : "Nothing here"} />
      )}
      {nothing && searching && (
        <EmptyState icon="search" title={"Nothing in your memory mentions \"" + query.trim() + "\"."}>
          Search reads the words you typed. The assistant itself also finds entries by meaning, so asking it can still find
          what you mean.
        </EmptyState>
      )}

      {!loading && factsShown.length > 0 && (
        <List title="About you" note="· read every turn · from your profile">
          {factsShown.map((f) => (
            <ListRow key={f.key} className="k-assistant-memory__row" lead={<Tile icon="user" />}
              title={f.text} sub={f.label + " · your profile"} onOpen={onOpenProfile} />
          ))}
        </List>
      )}
      {!loading && GROUPS.map((g) => (
        <List key={g.id} title={g.title} note={g.note}>
          {groups[g.id].map(row)}
        </List>
      ))}
    </div>
  );
}

export { AssistantMemory };
