// SegmentBar — progress through a count of things, one segment each, in the order they come: a segment
// is lit in its `tone`, or empty. Where Meter shows an amount as a share of a whole, SegmentBar shows
// how many of a few discrete things stand where, so ten items are ten segments and a single one
// is never a sliver.
//
// `tone` is one of success, accent, neutral or empty (empty when left out). The bar is a progressbar
// named by `label`, its value the number of success segments out of all of them, spoken as `valueText`
// when given. Pass `aria-hidden` when words beside it already say the same.
/**
 * @typedef {object} Segment
 * @property {"success" | "accent" | "neutral" | "empty"} [tone] How the segment is drawn; empty by default.
 */
/**
 * @typedef {object} SegmentBarOwnProps
 * @property {Segment[]} segments One entry per thing, in order.
 * @property {string} [label] The bar's accessible name.
 * @property {string} [valueText] The spoken value, in place of the count of success segments.
 * @property {string} [className] Class name added to the root element.
 * @typedef {SegmentBarOwnProps & Omit<import("react").ComponentPropsWithoutRef<"div">, keyof SegmentBarOwnProps>} SegmentBarProps
 */
/** @param {SegmentBarProps} props */
function SegmentBar({ segments, label, valueText, className, ...rest }) {
  const lit = segments.filter((s) => s.tone === "success").length;
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={segments.length}
      aria-valuenow={lit} aria-valuetext={valueText} {...rest}
      className={"k-segbar" + (className ? " " + className : "")}>
      {segments.map((s, i) => <span key={i} className={"k-segbar__seg k-segbar__seg--" + (s.tone || "empty")} />)}
    </div>
  );
}

export { SegmentBar };
export default SegmentBar;
