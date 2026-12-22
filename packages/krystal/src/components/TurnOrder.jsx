// TurnOrder — who acts in what order: the one acting now and the one after. An entry is a figure
// (an initiative, or none for whoever has not rolled), a name, a `lead` mark, its `meta` and, under
// its name, a line of its own (`sub`, a gauge). `count` marks an entry that is a group acting as
// one ("×4") and `members` lists the group's own under it. An entry's `panel` (the site's quick
// control for it) stands open under its row. An entry that is `out` is struck and skipped for Next.
//
//   <TurnOrder round={2} entries={entries} current={id} onOpen={(id, groupId) => open(id)} />
//
// Entries and members carry an `id` the site gives, and every callback hands it back: names repeat.
// `current` is an entry's id and that entry carries `aria-current`. With `onOpen` each entry and each
// member is a button; for a member the second argument is its group's id. An entry's `sub` becomes a
// button of its own, beside the row's, when it has `subOpens` (what it opens, in words) and the
// order has `onOpenSub`.
//
// `variant="strip"` is one row for a phone's head, the current entry first and the order following,
// the round before it; with `onOpen` its chips are buttons too. `foot` stands under the list.
/**
 * @typedef {object} TurnMember
 * @property {string} id The member's key, passed to `onOpen`.
 * @property {import("react").ReactNode} name The member's name.
 * @property {import("react").ReactNode} [meta] Marks at the row's end.
 * @property {boolean} [out] The member is out; its name is struck.
 */
/**
 * @typedef {object} TurnEntry
 * @property {string} id The entry's key, passed to every callback; unique among the entries and members.
 * @property {number | string | null} [figure] The figure the order is by (an initiative); none for one who has not rolled.
 * @property {import("react").ReactNode} name The entry's name.
 * @property {import("react").ReactNode} [short] A shorter name for the strip; `name` when left out.
 * @property {import("react").ReactNode} [lead] A mark before the name (an avatar).
 * @property {import("react").ReactNode} [meta] Marks at the row's end.
 * @property {import("react").ReactNode} [sub] A line under the name (a gauge).
 * @property {string} [subOpens] What the `sub` opens, in words; with `onOpenSub` it makes `sub` a button named "name: subOpens".
 * @property {number} [count] The size of a group acting as one, shown as "×count".
 * @property {TurnMember[]} [members] A group's own, under its row.
 * @property {import("react").ReactNode} [panel] The site's quick control for the entry, open under its row.
 * @property {boolean} [out] The entry is out of the order's turns: struck, and never Next.
 */
/**
 * @typedef {object} TurnOrderOwnProps
 * @property {TurnEntry[]} entries The order, first to act first.
 * @property {string} [current] The `id` of the entry acting now.
 * @property {number | string} [round] The round, shown after the round label; left out, no round is drawn.
 * @property {"list" | "strip"} [variant] `list` is the full column, `strip` one row for a narrow head; `list` by default.
 * @property {(id: string, groupId?: string) => void} [onOpen] Makes each entry and member a button; receives its `id`, and for a member its group's `id`.
 * @property {(id: string) => void} [onOpenSub] Receives the `id` of an entry whose `sub` (with `subOpens`) was pressed.
 * @property {import("react").ReactNode} [foot] Stands under the list (the order's own action).
 * @property {{ round?: string, now?: string, next?: string, unrolled?: string }} [labels] The words the order says: "Round", "Now", "Next" and, for a figure not rolled, "Not rolled".
 * @property {string} [className] Class name added to the root element.
 * @typedef {TurnOrderOwnProps & Omit<import("react").ComponentPropsWithoutRef<"div">, keyof TurnOrderOwnProps>} TurnOrderProps
 */

const WORDS = { round: "Round", now: "Now", next: "Next", unrolled: "Not rolled" };

/** @param {TurnOrderProps} props */
function TurnOrder({ entries, current, round, variant = "list", onOpen, onOpenSub, foot, labels, className, ...rest }) {
  const words = { ...WORDS, ...labels };
  const at = entries.findIndex((e) => e.id === current);
  // The entry after the current one that is still in play, wrapping round to the first one in play.
  const after = entries.findIndex((e, i) => i > at && !e.out);
  const next = at < 0 ? -1 : after >= 0 ? after : entries.findIndex((e) => !e.out);
  const figure = (f) => (f == null
    ? <span className="k-turn-order__figure"><span aria-hidden="true">{"–"}</span><span className="k-turn-order__unrolled">{words.unrolled}</span></span>
    : <span className="k-turn-order__figure">{f}</span>);
  const roundMark = round != null && <span className="k-turn-order__round">{words.round} {round}</span>;
  const roundName = round != null ? `${words.round} ${round}` : words.round;
  const cls = "k-turn-order" + (variant === "strip" ? " k-turn-order--strip" : "") + (className ? " " + className : "");

  if (variant === "strip") {
    const ordered = at < 0 ? entries : [...entries.slice(at), ...entries.slice(0, at)];
    return (
      <div {...rest} className={cls}>
        {roundMark}
        <ol className="k-turn-order__strip" tabIndex={onOpen ? undefined : 0} aria-label={onOpen ? undefined : roundName}>
          {ordered.map((e, i) => {
            const body = <>{figure(e.figure)}{e.short || e.name}</>;
            return (
              <li key={e.id} className={"k-turn-order__chip" + (i === 0 && at >= 0 ? " k-is-current" : "") + (e.out ? " k-is-out" : "")}
                aria-current={i === 0 && at >= 0 ? "true" : undefined}>
                {onOpen ? <button type="button" className="k-turn-order__chip-open" onClick={() => onOpen(e.id)}>{body}</button> : body}
              </li>
            );
          })}
        </ol>
      </div>
    );
  }

  return (
    <div {...rest} className={cls}>
      {roundMark && <div className="k-turn-order__head">{roundMark}</div>}
      <ol className="k-turn-order__list">
        {entries.map((e, i) => {
          const subButton = e.sub != null && e.subOpens && onOpenSub;
          const body = (
            <>
              {figure(e.figure)}
              {e.lead}
              <span className="k-turn-order__who">
                <span className="k-turn-order__name">{e.name}{e.count != null && <span className="k-turn-order__count">{"×"}{e.count}</span>}</span>
                {e.sub != null && !subButton && <span className="k-turn-order__sub">{e.sub}</span>}
              </span>
              {e.meta != null && <span className="k-turn-order__meta">{e.meta}</span>}
              {i === at && <span className="k-turn-order__tag">{words.now}</span>}
              {i === next && i !== at && <span className="k-turn-order__tag k-turn-order__tag--next">{words.next}</span>}
            </>
          );
          return (
            <li key={e.id} className={"k-turn-order__entry" + (i === at ? " k-is-current" : "") + (e.out ? " k-is-out" : "")}
              aria-current={i === at ? "true" : undefined}>
              {onOpen
                ? <button type="button" className="k-turn-order__open" onClick={() => onOpen(e.id)}>{body}</button>
                : <span className="k-turn-order__row">{body}</span>}
              {subButton && (
                <button type="button" className="k-turn-order__sub-open" aria-label={typeof e.name === "string" ? `${e.name}: ${e.subOpens}` : e.subOpens}
                  onClick={() => onOpenSub(e.id)}>{e.sub}</button>
              )}
              {e.panel != null && <div className="k-turn-order__panel">{e.panel}</div>}
              {e.members && (
                <ul className="k-turn-order__members">
                  {e.members.map((m) => {
                    const mbody = <><span className="k-turn-order__name">{m.name}</span>{m.meta != null && <span className="k-turn-order__meta">{m.meta}</span>}</>;
                    return (
                      <li key={m.id} className={"k-turn-order__member" + (m.out ? " k-is-out" : "")}>
                        {onOpen
                          ? <button type="button" className="k-turn-order__open" onClick={() => onOpen(m.id, e.id)}>{mbody}</button>
                          : <span className="k-turn-order__row">{mbody}</span>}
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          );
        })}
      </ol>
      {foot}
    </div>
  );
}

export { TurnOrder };
