import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { ListRow, TreeList } from "@thekrystalship/krystal";

const row = (name) => (branch) => <ListRow as="li" title={name} sub={branch ? "a branch" : undefined} />;
const nodes = [{ id: 1, row: row("One"), children: [{ id: 2, row: row("Two"), children: [{ id: 3, row: row("Three") }, { id: 4, row: row("Four"), children: [{ id: 5, row: <li>Five</li> }] }] }] }];

describe("TreeList", () => {
  it("keeps a line on one spine and puts a branch inside the record it grew from", () => {
    const { container } = render(<TreeList label="Versions" nodes={nodes} />);
    const tree = screen.getByRole("group", { name: "Versions" });
    const lines = [...container.querySelectorAll(".k-tree")];
    expect(lines).toHaveLength(2);
    expect([...lines[0].children]).toHaveLength(3);
    const second = lines[0].children[1];
    expect(second.contains(lines[1])).toBe(true);
    expect(within(second).getByText("Four")).toBeTruthy();
    expect(within(lines[1]).getByText("Five")).toBeTruthy();
    expect(within(tree).getAllByText("a branch")).toHaveLength(1);
  });
});
