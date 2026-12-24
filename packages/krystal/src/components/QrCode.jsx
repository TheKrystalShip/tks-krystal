// QrCode — a text as a QR code a camera reads: an address to open on a phone, a code to join by. It is
// drawn dark on light in every palette, since a camera reads that way round, with its quiet zone. It is
// as wide as its container, up to `max` pixels, and at phone width it takes the full width. It is one
// image to a screen reader, named by `label`; what it holds stands beside it in words, for whoever
// cannot scan it.
import React from "react";
import { qrModules } from "../lib/qr.js";

/** The standard's quiet zone, in modules. */
const QUIET = 4;

/**
 * @typedef {object} QrCodeOwnProps
 * @property {string} value What the code holds, up to 213 bytes of UTF-8.
 * @property {string} label What the code is for; the image's accessible name.
 * @property {number} [max] The widest it is drawn, in pixels, above phone width; the container's width by default.
 * @property {string} [className] Class name added to the root element.
 * @typedef {QrCodeOwnProps & Omit<import("react").ComponentPropsWithoutRef<"svg">, keyof QrCodeOwnProps>} QrCodeProps
 */
/** @param {QrCodeProps} props */
function QrCode({ value, label, max, className, style, ...rest }) {
  const { side, cells } = React.useMemo(() => {
    const rows = qrModules(value);
    return {
      side: rows.length + 2 * QUIET,
      cells: rows.flatMap((row, y) => row.flatMap((dark, x) => (dark ? [`M${x + QUIET} ${y + QUIET}h1v1h-1z`] : []))).join(""),
    };
  }, [value]);
  const sized = max === undefined ? style : /** @type {import("react").CSSProperties} */ ({ "--k-qr-max": `${max}px`, ...style });
  return (
    <svg {...rest} role="img" aria-label={label} viewBox={`0 0 ${side} ${side}`} shapeRendering="crispEdges" style={sized}
      className={"k-qr" + (className ? " " + className : "")}>
      <rect className="k-qr__ground" width={side} height={side} />
      <path className="k-qr__modules" d={cells} />
    </svg>
  );
}

export { QrCode };
