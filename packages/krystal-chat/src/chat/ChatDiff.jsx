// A line diff as it is read, drawn from `diffHunks` rows: removed lines in the danger tint, added in
// the success one, each long unchanged run folded into one "N unchanged lines" row. `numbered` adds
// one line-number column, from each row's `line`. A long line scrolls it sideways, so it takes focus.

/**
 * @param {number} count
 * @returns {string}
 */
function unchangedLines(count) {
  return count + " unchanged line" + (count === 1 ? "" : "s");
}

/**
 * A line diff, optionally with a line-number column.
 * @param {object} props
 * @param {import("./types.js").DiffOp[]} props.rows The diff as `diffHunks` reads it; with `numbered`, each line row carries its `line`.
 * @param {string} props.label The group's accessible name, naming what changed.
 * @param {boolean} [props.numbered] Draws each row's line number in a column of its own.
 */
function ChatDiff({ rows, label, numbered = false }) {
  const widest = numbered ? rows.reduce((n, r) => Math.max(n, r.line || 0), 0) : 0;
  const style = numbered ? /** @type {import("react").CSSProperties} */ ({ ["--k-chat-diff-digits"]: String(widest).length + "ch" }) : undefined;
  return (
    <div className={"k-chat-diff" + (numbered ? " k-chat-diff--numbered" : "")} role="group" aria-label={label} tabIndex={0} style={style}>
      {rows.map((r, i) => r.type === "skip"
        ? (
          <div key={i} className="k-chat-diff__line k-chat-diff__line--skip">
            {numbered && <span className="k-chat-diff__num" aria-hidden="true" />}
            {unchangedLines(r.count)}
          </div>
        )
        : (
          <div key={i} className={"k-chat-diff__line k-chat-diff__line--" + r.type}>
            {numbered && <span className="k-chat-diff__num">{r.line}</span>}
            <span className="k-chat-diff__mark" aria-label={r.type === "add" ? "added" : r.type === "del" ? "removed" : undefined}>
              {r.type === "add" ? "+" : r.type === "del" ? "-" : " "}
            </span>
            <span className="k-chat-diff__text">{r.text}</span>
          </div>
        ))}
    </div>
  );
}

export { ChatDiff };
