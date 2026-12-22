// Bands — things grouped into a few named distances from a subject, nearest first, each band with
// its span. The first band reads as the nearest. An item can state the figure the site has for it
// (`stated`), shown beside its name, or stand `dim` for one whose place is only a guess.
//
//   <Bands subject="From the group" bands={bands} onOpen={(id, bandId) => select(id)} />
//
// With `onOpen` each item's name is a button. An item's `chips` (the site's own control, a choice of
// band) stand open under it, whether or not it opens. Wide, the bands are columns; narrower than
// 440px of its own width, a band is a row, its name and span before its items.
/**
 * @typedef {object} BandItem
 * @property {string} id The item's key, passed to `onOpen`; unique among all the bands' items.
 * @property {import("react").ReactNode} name What the item is called.
 * @property {import("react").ReactNode} [lead] A mark before the name (an avatar, an icon).
 * @property {import("react").ReactNode} [stated] A figure the site states for the item, after its name.
 * @property {boolean} [dim] The item is drawn quieter and italic: its place is not known.
 * @property {import("react").ReactNode} [chips] A control standing open under the item.
 */
/**
 * @typedef {object} Band
 * @property {string} [id] The band's key, passed to `onOpen` with an item; its `name` when left out.
 * @property {string} name The band's name; also its region's accessible name.
 * @property {import("react").ReactNode} [span] The distance the band covers.
 * @property {BandItem[]} items The band's items.
 */
/**
 * @typedef {object} BandsOwnProps
 * @property {import("react").ReactNode} [subject] What the distances are measured from, above the bands.
 * @property {Band[]} bands The bands, nearest first.
 * @property {(itemId: string, bandId: string) => void} [onOpen] Makes each item a button; receives the item's `id` and its band's key.
 * @property {string} [className] Class name added to the root element.
 * @typedef {BandsOwnProps & Omit<import("react").ComponentPropsWithoutRef<"div">, keyof BandsOwnProps>} BandsProps
 */
/** @param {BandsProps} props */
function Bands({ subject, bands, onOpen, className, ...rest }) {
  return (
    <div {...rest} className={"k-bands" + (className ? " " + className : "")}>
      {subject && <div className="k-bands__subject">{subject}</div>}
      <div className="k-bands__row">
        {bands.map((b) => {
          const bandId = b.id ?? b.name;
          return (
            <section key={bandId} className="k-bands__band" aria-label={b.name}>
              <header className="k-bands__head">
                <span className="k-bands__name">{b.name}</span>
                {b.span != null && <span className="k-bands__span">{b.span}</span>}
              </header>
              <ul className="k-bands__items">
                {b.items.map((it) => {
                  const body = <>{it.lead}{it.name}{it.stated != null && <span className="k-bands__stated">{it.stated}</span>}</>;
                  return (
                    <li key={it.id} className={"k-bands__item" + (it.dim ? " k-is-dim" : "") + (it.chips ? " k-is-open" : "")}>
                      {onOpen
                        ? <button type="button" className="k-bands__open" onClick={() => onOpen(it.id, bandId)}>{body}</button>
                        : <span className="k-bands__open">{body}</span>}
                      {it.chips}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}

export { Bands };
