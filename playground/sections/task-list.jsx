import { SegmentBar, TaskList } from "@thekrystalship/krystal";
import { Section, Sub } from "../kit.jsx";

const ITEMS = [
  { label: "Read the console", status: "done" },
  { label: "Check the config for the autosave interval", status: "active" },
  { label: "Restart the server", status: "pending" },
  { label: "Clear the cache", status: "skipped" },
];

export default function TaskListSection() {
  return (
    <Section id="task-list" title="TaskList, SegmentBar">
      <Sub title="TaskList: done, active, pending, skipped; each has its own mark and its standing as text for a screen reader">
        <div style={{ maxWidth: 420 }}>
          <TaskList aria-label="Plan" items={ITEMS} />
        </div>
      </Sub>
      <Sub title="TaskList, size sm: inside a row that opens">
        <div style={{ maxWidth: 420 }}>
          <TaskList size="sm" aria-label="Plan, compact" items={ITEMS} />
        </div>
      </Sub>
      <Sub title="SegmentBar: one segment per thing, in a tone">
        <div style={{ display: "grid", gap: 14, maxWidth: 420 }}>
          <SegmentBar label="Plan" valueText="1 of 4 done"
            segments={[{ tone: "success" }, { tone: "accent" }, {}, { tone: "neutral" }]} />
          <SegmentBar label="Plan, finished" valueText="3 of 4 done"
            segments={[{ tone: "success" }, { tone: "success" }, { tone: "success" }, { tone: "neutral" }]} />
          <SegmentBar label="Plan, ten items" segments={Array.from({ length: 10 }, (_, i) => ({ tone: i < 4 ? "success" : i === 4 ? "accent" : undefined }))} />
        </div>
      </Sub>
    </Section>
  );
}
