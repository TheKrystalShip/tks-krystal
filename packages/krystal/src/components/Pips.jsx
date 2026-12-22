// Pips — a small count lit out of a few (uses left, saving throws, a turn's actions, spell slots):
// one pip each, the first `value` of them filled and the rest hollow. It is one image to a screen
// reader, named by `label` and reading "label: n of max", so the count is spoken and never left to
// the dots.
//
// `tone` colours the lit pips (accent, success or danger). `spent` draws the unlit ones struck
// through, for uses already taken rather than never had. `size` is sm, md or lg.
/**
 * @typedef {object} PipsOwnProps
 * @property {number} value How many pips are lit, from 0 to `max`.
 * @property {number} max How many pips there are.
 * @property {string} [label] What is counted; the image's accessible name, followed by "n of max".
 * @property {"accent" | "success" | "danger"} [tone] The lit pips' colour; `accent` by default.
 * @property {"sm" | "md" | "lg"} [size] The pips' size; `md` by default.
 * @property {boolean} [spent] Strikes the unlit pips, for uses taken.
 * @property {{ of?: string }} [labels] The word between the two numbers of the spoken value; "of" by default.
 * @property {string} [className] Class name added to the root element.
 * @typedef {PipsOwnProps & Omit<import("react").ComponentPropsWithoutRef<"span">, keyof PipsOwnProps>} PipsProps
 */
/** @param {PipsProps} props */
function Pips({ value, max, label, tone = "accent", size = "md", spent = false, labels, className, ...rest }) {
  const total = Math.max(0, Math.floor(max) || 0);
  const lit = Math.max(0, Math.min(total, Math.floor(value) || 0));
  const word = labels?.of ?? "of";
  const count = `${lit} ${word} ${total}`;
  return (
    <span {...rest} role="img" aria-label={label ? `${label}: ${count}` : count}
      className={`k-pips k-pips--${size} k-pips--${tone}${spent ? " k-pips--spent" : ""}${className ? " " + className : ""}`}>
      {Array.from({ length: total }, (_, i) => <span key={i} className={"k-pips__pip" + (i < lit ? " k-is-lit" : "")} />)}
    </span>
  );
}

export { Pips };
