import { ListRow, Pill, TreeList } from "@thekrystalship/krystal";
import { Section, Sub } from "../kit.jsx";

const row = (title, sub, mark) => (branch) => <ListRow as="li" title={title} sub={branch ? `${sub} · from Version 2` : sub} aside={mark && <Pill size="sm" tone="accent">{mark}</Pill>} />;
const line = [{ id: 1, row: row("Version 1", "Nov 28"), children: [{ id: 2, row: row("Version 2", "Dec 1"), children: [{ id: 3, row: row("Version 3", "Dec 8", "Current") }] }] }];
const branched = [{ id: 1, row: row("Version 1", "Nov 28"), children: [{ id: 2, row: row("Version 2", "Dec 1"), children: [
  { id: 3, row: row("Version 3", "Dec 8"), children: [{ id: 4, row: row("Version 4", "Dec 15") }] },
  { id: 5, row: row("Version 5", "Dec 18", "Current") },
] }] }];

export default function TreeListSection() {
  return (
    <Section id="tree-list" title="TreeList">
      <Sub title="One line"><TreeList label="Versions" nodes={line} /></Sub>
      <Sub title="A branch"><TreeList label="Versions, one taken up again" nodes={branched} /></Sub>
    </Section>
  );
}
