// RatingSummary — what many ratings come to: their mean out of `max`, how many it is from, and the
// site's own control beside it (Write a review). Laid out as a block by default, and in one row with
// `inline`, for a phone or for the line under a Shelf's heading. With no ratings it says `emptyLabel`
// and keeps the action, so the first rating is one press away.
/**
 * @typedef {object} RatingSummaryOwnProps
 * @property {number | null} [value] The mean, as the site rounds it; nothing when there are no ratings.
 * @property {number} [max] The most a rating can be; 10 by default.
 * @property {number} count How many ratings the mean is from.
 * @property {(count: number) => import("react").ReactNode} [countLabel] Words for the count; "from N ratings" by default.
 * @property {string} [valueLabel] How the mean is read aloud; "`value` out of `max`" by default.
 * @property {import("react").ReactNode} [emptyLabel] Said in place of the mean when there are no ratings; "No ratings yet" by default.
 * @property {boolean} [inline] One row: the mean, the count and the action side by side.
 * @property {import("react").ReactNode} [action] The site's control: a Button.
 * @property {string} [className] Extra classes on the root.
 * @typedef {RatingSummaryOwnProps & Omit<import("react").ComponentPropsWithoutRef<"div">, keyof RatingSummaryOwnProps>} RatingSummaryProps
 */
/** @param {RatingSummaryProps} props */
function RatingSummary({
  value, max = 10, count, countLabel, valueLabel, emptyLabel = "No ratings yet", inline = false, action, className, ...rest
}) {
  const rated = count > 0 && value != null;
  const counted = countLabel ? countLabel(count) : `from ${count} ${count === 1 ? "rating" : "ratings"}`;
  return (
    <div {...rest} className={"k-rating-summary" + (inline ? " k-rating-summary--inline" : "") + (className ? " " + className : "")}>
      {rated ? (
        <>
          <span className="k-rating-summary__value" role="img" aria-label={valueLabel ?? `${value} out of ${max}`}>
            <span aria-hidden="true">{value}<span className="k-rating-summary__max">/{max}</span></span>
          </span>
          <span className="k-rating-summary__count">{counted}</span>
        </>
      ) : (
        <span className="k-rating-summary__empty">{emptyLabel}</span>
      )}
      {action != null && <div className="k-rating-summary__action">{action}</div>}
    </div>
  );
}

export { RatingSummary };
