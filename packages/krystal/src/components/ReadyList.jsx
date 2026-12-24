// ReadyList — the seats of a room, who holds each and whether they are ready: a lobby before something
// begins. A seat stands `ready`, `waiting` (in the room, not ready), `absent` (theirs, and they have not
// come in) or `open` (nobody's). The standing reads first from the avatar, which carries a check when
// ready and is muted in a dashed ring when absent, and then in a word beside it, never by colour alone.
//
// A waiting seat may say what its person is doing (`doing`, with its `doingIcon`) in place of the word.
// The seat of whoever runs the room carries `host`, and the reader's own `you`. `marks` and `action` (a
// menu) stand before the standing. With `onOpen` on a seat, its name and detail are a button.
import { Avatar } from "./Avatar.jsx";
import { Icon } from "./Icon.jsx";

/**
 * @typedef {object} ReadySeat
 * @property {string} [id] The seat's own key; its place in the list by default.
 * @property {"ready" | "waiting" | "absent" | "open"} state How the seat stands.
 * @property {string} [name] Who holds it; left out on an open seat.
 * @property {import("react").ReactNode} [detail] What they bring, under the name.
 * @property {boolean} [you] The reader's own seat.
 * @property {boolean} [host] Whoever runs the room; their seat says so in place of a standing.
 * @property {string} [doing] What a waiting person is doing, in place of the word for waiting.
 * @property {string} [doingIcon] The icon of what they are doing, on the avatar.
 * @property {import("react").ReactNode} [marks] Pills before the standing.
 * @property {import("react").ReactNode} [action] A control before the standing.
 * @property {() => void} [onOpen] Opens what the seat's person brings.
 *
 * @typedef {object} ReadyListLabels
 * @property {string} [ready]
 * @property {string} [waiting]
 * @property {string} [absent]
 * @property {string} [open]
 * @property {string} [host]
 * @property {string} [you]
 *
 * @typedef {object} ReadyListOwnProps
 * @property {ReadySeat[]} seats The seats, in the order they are drawn.
 * @property {string} [label] What the list is of; its accessible name.
 * @property {ReadyListLabels} [labels] The words: "Ready", "Not ready", "Not here", "Open seat", "Host" and "You" by default.
 * @property {string} [className] Class name added to the root element.
 * @typedef {ReadyListOwnProps & Omit<import("react").ComponentPropsWithoutRef<"ul">, keyof ReadyListOwnProps>} ReadyListProps
 */

const WORDS = { ready: "Ready", waiting: "Not ready", absent: "Not here", open: "Open seat", host: "Host", you: "You" };

/** @param {{ seat: ReadySeat }} props */
function Face({ seat }) {
  if (seat.state === "open") return <span className="k-ready-list__empty" aria-hidden="true" />;
  const badge = seat.state === "ready" ? "check" : seat.state === "waiting" ? seat.doingIcon : undefined;
  return (
    <span className="k-ready-list__face">
      <Avatar name={seat.name} size="lg" tone={seat.state === "absent" ? "muted" : undefined} />
      {badge && (
        <span className={"k-ready-list__badge" + (seat.state === "waiting" ? " k-ready-list__badge--doing" : "")} aria-hidden="true">
          <Icon name={badge} size={12} strokeWidth={3} />
        </span>
      )}
    </span>
  );
}

/** @param {ReadyListProps} props */
function ReadyList({ seats, label, labels, className, ...rest }) {
  const words = { ...WORDS, ...labels };
  return (
    <ul {...rest} aria-label={label} className={"k-ready-list" + (className ? " " + className : "")}>
      {seats.map((seat, i) => {
        const open = seat.state === "open";
        const text = (
          <>
            <span className="k-ready-list__name">
              {open ? words.open : seat.name}
              {seat.you && <span className="k-ready-list__you">{words.you}</span>}
            </span>
            {seat.detail && <span className="k-ready-list__detail">{seat.detail}</span>}
          </>
        );
        return (
          <li key={seat.id ?? i} className={`k-ready-list__seat k-ready-list__seat--${seat.state}`}>
            <Face seat={seat} />
            {seat.onOpen
              ? <button type="button" className="k-ready-list__text k-ready-list__open" onClick={seat.onOpen}>{text}</button>
              : <span className="k-ready-list__text">{text}</span>}
            {seat.marks}
            {seat.action}
            {seat.host
              ? <span className="k-ready-list__state k-ready-list__state--host"><Icon name="crown" size={14} />{words.host}</span>
              : !open && (
                <span className={`k-ready-list__state k-ready-list__state--${seat.state}`}>
                  {(seat.state === "waiting" && seat.doing) || words[seat.state]}
                </span>
              )}
          </li>
        );
      })}
    </ul>
  );
}

export { ReadyList };
