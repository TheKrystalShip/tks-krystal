import React from "react";
import { Button, EmptyState, List, ListRow, Pill, SearchField, Skeleton, Tab, TabList, Tabs } from "@thekrystalship/krystal";
import { Tile } from "./AssistantMemoryEditor.jsx";
import {
  draftCount, draftsWords, groupKnowledge, groupNote, keptDrafts, knowledgeMatches, sectionWhen, writeUpWho,
} from "../chat/knowledge.js";
import { memoryMatches } from "../chat/memories.js";
import { KnowledgeUnread } from "./AssistantKnowledgePages.jsx";

// AssistantKnowledge — the Knowledge tab of the Memory page: the agent's own knowledge, which every person's conversations
// with it read, in place of the person's memory under the same page's tabs.
//
// The write-ups waiting to be confirmed come first, one row each, for the people who manage the knowledge; no
// conversation reads a draft. The confirmed sections follow, one List per source group: the source's title as the group's
// title, how many sections it holds and whose text it is, and a row per section with the day its text last became what the
// assistant reads. A group shows its first three sections and the rest on request, and every match while searching.
// While the confirmed sections could not be read, the page says why and offers to read them again.
//
// `knowledge` is the chat's `useChatKnowledge` handle. A row opens through `onKnow`: `{ section: key }` for a section and
// `{ writeUp: id }` for a write-up; `{ new: true }` opens an empty section.

/** @type {{ id: "all" | "drafts", label: string }[]} */
const FILTERS = [
  { id: "all", label: "All" },
  { id: "drafts", label: "Drafts" },
];

const SHOWN = 3;

/**
 * @param {object} props
 * @param {import("../chat/useChatKnowledge.js").ChatKnowledge} props.knowledge
 * @param {(know: { section?: string, writeUp?: string, new?: boolean } | null) => void} props.onKnow Opens a section, a write-up or an empty section.
 * @param {(conversationId: string) => string} [props.titleOf] The title of the conversation a write-up came from.
 */
function AssistantKnowledge({ knowledge, onKnow, titleOf }) {
  const { sections, writeUps, manages, loaded, error } = knowledge;
  const [query, setQuery] = React.useState("");
  const [filter, setFilter] = React.useState(/** @type {"all" | "drafts"} */ ("all"));
  const [expanded, setExpanded] = React.useState(/** @type {string[]} */ ([]));
  const searching = query.trim() !== "";

  const drafts = draftCount(writeUps);
  const waiting = writeUps.filter((w) => memoryMatches({ summary: w.title, body: w.sections.map((s) => s.heading + " " + s.text).join(" ") }, query));
  const found = sections.filter((s) => knowledgeMatches(s, query));
  const groups = filter === "all" ? groupKnowledge(found) : [];
  // Nothing to list is said of what is known: the sections once they are read, the drafts once they have answered.
  const nothing = waiting.length === 0 && (filter === "all" ? loaded && found.length === 0 : manages !== null);
  const add = manages ? (
    <Button variant="outline" icon="plus" onClick={() => onKnow({ new: true })}>Add knowledge</Button>
  ) : null;

  return (
    <div className="k-assistant-knowledge">
      <div className="k-assistant-memory__bar">
        <SearchField label="Search the knowledge" placeholder="Search the knowledge" submit={false} value={query} onChange={setQuery} />
        {add}
      </div>
      {manages && (
        <Tabs variant="segmented" size="sm" value={filter} onChange={setFilter}>
          <TabList label="Show">
            {FILTERS.map((f) => <Tab key={f.id} value={f.id} count={f.id === "all" ? sections.length : drafts}>{f.label}</Tab>)}
          </TabList>
        </Tabs>
      )}

      {!loaded && error && <KnowledgeUnread knowledge={knowledge} />}
      {!loaded && !error && (
        <List label="Loading">
          {[0, 1].map((i) => <ListRow key={i} title={<Skeleton w={160} />} sub={<Skeleton w="70%" h={10} />} />)}
        </List>
      )}

      {nothing && !searching && sections.length === 0 && filter === "all" && (
        <EmptyState icon="book-open" tone="accent" title="No knowledge yet" actions={add}>
          {manages
            ? "Hand the assistant a guide or a page in the chat and it writes it up into sections for you to confirm. Or write a section yourself."
            : "Nothing has been written into the assistant's knowledge."}
        </EmptyState>
      )}
      {nothing && !searching && filter === "drafts" && <EmptyState icon="book-open" title="Nothing is waiting on you" />}
      {nothing && searching && (
        <EmptyState icon="search" title={"Nothing in the knowledge mentions \"" + query.trim() + "\"."}>
          Search reads the words you typed. The assistant also finds sections by meaning, so asking it ("why does my server
          stutter?") can still find one.
        </EmptyState>
      )}

      {manages && (
        <List title="Waiting for you to confirm" note="· no conversation reads these yet">
          {waiting.map((w) => {
            const title = w.conversation && titleOf ? titleOf(w.conversation) : "";
            return (
              <ListRow key={w.id} lead={<Tile icon="book-open" />} title={w.title} sub={writeUpWho(w, title)}
                meta={<Pill size="sm" tone="warn" dot>{draftsWords(keptDrafts(w).length)}</Pill>}
                onOpen={() => onKnow({ writeUp: w.id })} />
            );
          })}
        </List>
      )}

      {loaded && groups.map((g) => {
        const all = searching || expanded.includes(g.group);
        const rows = all ? g.sections : g.sections.slice(0, SHOWN);
        const more = g.sections.length - rows.length;
        return (
          <div key={g.group} className="k-assistant-knowledge__group">
            <List title={g.group} note={groupNote(g.sections.length, g.source, g.group)}>
              {rows.map((s) => (
                <ListRow key={s.key} lead={<Tile icon="book-open" />} title={s.heading} sub={sectionWhen(s)}
                  onOpen={() => onKnow({ section: s.key })} />
              ))}
            </List>
            {more > 0 && (
              <Button variant="ghost" size="sm" className="k-assistant-knowledge__more"
                onClick={() => setExpanded((prev) => [...prev, g.group])}>
                {"Show " + more + " more"}
              </Button>
            )}
          </div>
        );
      })}
    </div>
  );
}

export { AssistantKnowledge };
