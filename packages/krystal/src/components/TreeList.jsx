// TreeList — records that grow from one another (versions, each from the one before), drawn as the
// tree they make. A line of records stands on one spine and does not indent; only a branch, a record
// grown from one that already has a successor, indents under the record it grew from, with a line
// joining it to its parent.
//
//   <TreeList label="Versions" nodes={roots} />
//
// A node's first child continues its line; every other child starts a branch. `row` is what the
// record draws, a ListRow as a rule; given a function, it is told whether the record starts a branch.
/**
 * @typedef {object} TreeNode
 * @property {string | number} id The record's key.
 * @property {import("react").ReactNode | ((branch: boolean) => import("react").ReactNode)} row The record's own list item, a ListRow as a rule; a function is told whether the record starts a branch.
 * @property {TreeNode[]} [children] The records grown from this one: the first continues its line, any other starts a branch.
 */
/**
 * @typedef {object} TreeListOwnProps
 * @property {TreeNode[]} nodes The records that grew from none, each with those grown from it.
 * @property {string} [label] The tree's accessible name.
 * @property {string} [className] Class name added to the root element.
 * @typedef {TreeListOwnProps & Omit<import("react").ComponentPropsWithoutRef<"div">, keyof TreeListOwnProps>} TreeListProps
 */

/** @param {{ start: TreeNode, branch?: boolean }} props */
function TreeLine({ start, branch = false }) {
  const line = [];
  for (let n = start; n; n = n.children?.[0]) line.push(n);
  return (
    <ul className={"k-tree" + (branch ? " k-tree--branch" : "")}>
      {line.map((n, i) => (
        <li key={n.id} className="k-tree__node">
          <ul className="k-tree__row" role="presentation">{typeof n.row === "function" ? n.row(branch && i === 0) : n.row}</ul>
          {(n.children ?? []).slice(1).map((b) => <TreeLine key={b.id} start={b} branch />)}
        </li>
      ))}
    </ul>
  );
}

/** @param {TreeListProps} props */
function TreeList({ nodes, label, className, ...rest }) {
  return (
    <div {...rest} role="group" aria-label={label} className={"k-tree-list" + (className ? " " + className : "")}>
      {nodes.map((n) => <TreeLine key={n.id} start={n} />)}
    </div>
  );
}

export { TreeList };
