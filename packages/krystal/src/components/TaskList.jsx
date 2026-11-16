import { Icon } from "./Icon.jsx";
import { Spinner } from "./Spinner.jsx";

// TaskList — a list of things to do and where each one stands: one row per item, a mark and its
// words. The four standings are told apart by the mark and by the text, never by colour alone:
//   pending  an empty ring; waiting its turn
//   active   a spinner, the row tinted and its words at full strength and semibold; the one being done now
//   done     a check on a success disc, the words one step down
//   skipped  a dash on a neutral disc, the words muted and struck; dropped on purpose, not done
// Each row carries its standing as text for a screen reader (`labels`), ahead of the item's own words,
// so the list reads the same without sight. It draws the list and holds no state.
//
//   <TaskList items={[
//     { label: "Read the console", status: "done" },
//     { label: "Check the config", status: "active" },
//     { label: "Restart it", status: "pending" },
//   ]} />
//
// `size="sm"` is the compact row for a list that sits inside something else, a row that opens.
/**
 * @typedef {"pending" | "active" | "done" | "skipped"} TaskStatus
 */
/**
 * @typedef {object} TaskItem
 * @property {import("react").ReactNode} label What the item is.
 * @property {TaskStatus} status Where the item stands.
 * @property {string | number} [key] The row's key, when the label is not unique.
 */
/**
 * @typedef {object} TaskListOwnProps
 * @property {TaskItem[]} items The items, in order.
 * @property {Partial<Record<TaskStatus, string>>} [labels] The words a screen reader hears for each standing; "Pending", "In progress", "Done" and "Skipped" by default.
 * @property {"md" | "sm"} [size] The row's size; `md` by default.
 * @property {string} [className] Class name added to the root element.
 * @typedef {TaskListOwnProps & Omit<import("react").ComponentPropsWithoutRef<"ul">, keyof TaskListOwnProps>} TaskListProps
 */

const STANDING = { pending: "Pending", active: "In progress", done: "Done", skipped: "Skipped" };

function Mark({ status }) {
  if (status === "active") return <Spinner size={10} />;
  if (status === "done") return <Icon name="check" size={11} strokeWidth={2.4} />;
  if (status === "skipped") return <Icon name="minus" size={11} strokeWidth={2.4} />;
  return null;
}

/** @param {TaskListProps} props */
function TaskList({ items, labels, size = "md", className, ...rest }) {
  const words = { ...STANDING, ...labels };
  return (
    <ul {...rest} className={"k-tasklist" + (size === "sm" ? " k-tasklist--sm" : "") + (className ? " " + className : "")}>
      {items.map((item, i) => {
        const status = STANDING[item.status] ? item.status : "pending";
        return (
          <li key={item.key != null ? item.key : i} className={"k-tasklist__item k-tasklist__item--" + status}>
            <span className="k-tasklist__mark" aria-hidden="true"><Mark status={status} /></span>
            <span className="k-tasklist__text">
              <span className="k-tasklist__sr">{words[status] + ": "}</span>
              {item.label}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export { TaskList };
export default TaskList;
