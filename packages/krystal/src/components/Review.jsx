import { forwardRef, useLayoutEffect, useRef, useState } from "react";
import { Avatar } from "./Avatar.jsx";
import { Disclosure } from "./Disclosure.jsx";

// Review — one person's rating of something, with their words if they wrote any: a head with the
// author's avatar and name, a line under it (when, an edited mark and the site's `context`), the rating
// at the head's end, then the words. Nothing in it names what is reviewed: the site hands in every word.
//
//   subject     a node above the head, for a list read away from what is reviewed (a title, a recipe)
//   rating/max  the rating out of `max` (10 by default), read as `ratingLabel` ("8 out of 10")
//   concealed   the words give something away: they are covered by a Disclosure named `concealLabel`
//               that the reader opens, and the rating and the author stay in view
//   clamp       the words show at most this many lines; with `onOpen` a clamped body that overflows
//               ends with `moreLabel`
//   actions     the author's own controls (a Menu of Edit and Delete), at the head's end
//   mine        the reader's own review: the accent tint and edge
//   onOpen      the whole review becomes one button named `label`, laid over the whole review so it is
//               the review's own size wherever focus is measured (a television's navigator); nothing
//               inside it but `actions` takes a press, so concealed words show only their cover, and the
//               reader reads them where opening leads
//
// The review fills the height its container gives it, so a row of them stands level.
/**
 * @typedef {object} ReviewOwnProps
 * @property {string} author Who wrote it; the avatar's initials come from it.
 * @property {string} [avatar] A picture of the author; their initials draw while it is absent.
 * @property {number} rating The rating, out of `max`.
 * @property {number} [max] The most a rating can be; 10 by default.
 * @property {string} [ratingLabel] How the rating is read aloud; "`rating` out of `max`" by default.
 * @property {import("react").ReactNode} [when] When it was written, as the site words it.
 * @property {boolean} [edited] Marks it as rewritten since, with `editedLabel`.
 * @property {string} [editedLabel] The edited mark's word; "edited" by default.
 * @property {import("react").ReactNode} [context] More of the line under the author: a Pill saying what they saw of it.
 * @property {import("react").ReactNode} [subject] What is reviewed, above the head, for a list read away from it.
 * @property {boolean} [concealed] The words give something away and are covered until the reader opens them.
 * @property {string} [concealLabel] The cover's words; "Contains spoilers" by default.
 * @property {number} [clamp] The most lines of words shown; all of them when left out.
 * @property {string} [moreLabel] Ends a clamped body that overflows, on a review with `onOpen`; "Read more" by default.
 * @property {import("react").ReactNode} [actions] The author's own controls, at the head's end.
 * @property {boolean} [mine] The reader's own review: the accent tint and edge.
 * @property {(event: import("react").MouseEvent<HTMLButtonElement>) => void} [onOpen] Makes the whole review one button.
 * @property {string} [label] The open button's accessible name; "`author`, `ratingLabel`" by default.
 * @property {"article" | "li" | "div"} [as] The root element; `article` by default.
 * @property {string} [className] Extra classes on the root.
 * @property {import("react").ReactNode} [children] The words.
 * @typedef {ReviewOwnProps & Omit<import("react").ComponentPropsWithoutRef<"article">, keyof ReviewOwnProps>} ReviewProps
 */
/** @type {import("react").ForwardRefExoticComponent<ReviewProps & import("react").RefAttributes<HTMLElement>>} */
const Review = forwardRef(function Review({
  author, avatar, rating, max = 10, ratingLabel, when, edited = false, editedLabel = "edited", context, subject,
  concealed = false, concealLabel = "Contains spoilers", clamp, moreLabel = "Read more", actions, mine = false,
  onOpen, label, as: Root = "article", className, children, ...rest
}, ref) {
  const spoken = ratingLabel ?? `${rating} out of ${max}`;
  const openable = onOpen != null;
  const hasWords = children != null && children !== false && children !== "";
  const bodyRef = useRef(/** @type {HTMLDivElement | null} */ (null));
  const [overflows, setOverflows] = useState(false);

  useLayoutEffect(() => {
    const body = bodyRef.current;
    if (!body || !clamp || !openable) { setOverflows(false); return undefined; }
    const measure = () => setOverflows(body.scrollHeight > body.clientHeight + 1);
    measure();
    if (typeof ResizeObserver !== "function") return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(body);
    return () => observer.disconnect();
  }, [clamp, openable, children]);

  const body = (
    <div ref={bodyRef} className={"k-review__body" + (clamp ? " k-review__body--clamp" : "")}
      style={clamp ? /** @type {import("react").CSSProperties} */ ({ "--k-review-clamp": clamp }) : undefined}>
      {children}
    </div>
  );

  const Tag = /** @type {any} */ (Root);
  return (
    <Tag {...rest} ref={ref}
      className={"k-review" + (mine ? " k-review--mine" : "") + (openable ? " k-review--open" : "") + (className ? " " + className : "")}>
      {openable && (
        <button type="button" className="k-review__open" onClick={onOpen} aria-label={label ?? `${author}, ${spoken}`} />
      )}
      {subject != null && <div className="k-review__subject">{subject}</div>}
      <div className="k-review__head">
        <Avatar name={author} src={avatar} size="md" />
        <div className="k-review__who">
          <span className="k-review__author">{author}</span>
          {(when != null || edited || context != null) && (
            <div className="k-review__meta">
              {when != null && <span>{when}</span>}
              {edited && <span>{editedLabel}</span>}
              {context}
            </div>
          )}
        </div>
        <span className="k-review__rating" role="img" aria-label={spoken}>
          <span aria-hidden="true">{rating}<span className="k-review__max">/{max}</span></span>
        </span>
        {actions != null && <div className="k-review__actions">{actions}</div>}
      </div>
      {hasWords && concealed && openable && (
        <div className="k-review__cover">{concealLabel}</div>
      )}
      {hasWords && concealed && !openable && (
        <Disclosure className="k-review__spoiler" summary={concealLabel} icon="eye-off" caret="end" level={4}>
          {body}
        </Disclosure>
      )}
      {hasWords && !concealed && body}
      {hasWords && !concealed && overflows && <span className="k-review__more" aria-hidden="true">{moreLabel}</span>}
    </Tag>
  );
});

export { Review };
