import React from "react";
import { Button, IconButton } from "./Button.jsx";

// Stepper — a whole number changed by amounts: down and up by `step`, the amounts a site offers
// (`quick`), and, with `typed`, the number typed. It draws the value and reports changes through
// `onChange(next)`; the site keeps the value. `min` and `max` bound it: a way that would leave the
// range is clamped to it, and the button that can change nothing more stands unavailable.
//
//   <Stepper label="Damage" value={n} onChange={setN} min={0} quick={[1, 5, 10]} typed />
//
// Typed, the field tolerates being empty or part way through a number while it is edited (a minus
// sign, a number under `min`): `onChange` runs only for a whole number inside the range, and when
// the field is left (blur or Enter) what is not one goes back to the value, or to the nearest bound
// for a number outside the range. ArrowUp and ArrowDown in the field step it.
//
// `size="sm"` draws the value at the row's own size, for a count set in a form or a settings row.
// `label` names the group, the field and, with the way's word, each button.
/**
 * @typedef {object} StepperOwnProps
 * @property {number} value The number.
 * @property {(next: number) => void} [onChange] Receives the new number, already inside `min` and `max`.
 * @property {string} label What is counted; the accessible name of the group and the field, and the start of each button's.
 * @property {number} [min] The lowest value; none by default.
 * @property {number} [max] The highest value; none by default.
 * @property {number} [step] How far the minus and plus buttons move; 1 by default.
 * @property {number[]} [quick] Amounts added to the value by a button each, a negative one subtracting.
 * @property {import("react").ReactNode} [unit] A unit shown beside the number (not with `typed`).
 * @property {boolean} [typed] The number is a text field of digits that can be typed into.
 * @property {(value: number) => import("react").ReactNode} [format] How the number is drawn when it is not `typed`.
 * @property {"md" | "sm"} [size] `sm` draws the value at the text's size; `md` by default.
 * @property {boolean} [disabled] Blocks every control.
 * @property {{ less?: string, more?: string }} [labels] The words after `label` in the buttons' names; "less" and "more" by default.
 * @property {string} [className] Class name added to the root element.
 * @typedef {StepperOwnProps & Omit<import("react").ComponentPropsWithoutRef<"div">, keyof StepperOwnProps | "onChange">} StepperProps
 */
/** @param {StepperProps} props */
function Stepper({ value, onChange, label, min, max, step = 1, quick = [], unit, typed = false, format, size = "md", disabled = false, labels, className, ...rest }) {
  const [draft, setDraft] = React.useState(/** @type {string | null} */ (null));
  const lo = min ?? -Infinity;
  const hi = max ?? Infinity;
  const clamp = (n) => Math.min(hi, Math.max(lo, n));
  const words = { less: "less", more: "more", ...labels };
  const move = (by) => {
    setDraft(null);
    const next = clamp(value + by);
    if (next !== value) onChange?.(next);
  };
  const canNegative = lo < 0;
  const shape = canNegative ? /^-?\d*$/ : /^\d*$/;
  const whole = (text) => (/^-?\d+$/.test(text) ? Number(text) : null);

  const type = (e) => {
    const text = e.target.value.trim();
    if (!shape.test(text)) return;
    setDraft(text);
    const n = whole(text);
    if (n != null && n >= lo && n <= hi && n !== value) onChange?.(n);
  };
  const settle = () => {
    const n = draft == null ? null : whole(draft);
    setDraft(null);
    if (n != null && clamp(n) !== value) onChange?.(clamp(n));
  };
  const key = (e) => {
    if (e.key === "Enter") settle();
    else if (e.key === "ArrowUp") { e.preventDefault(); move(step); }
    else if (e.key === "ArrowDown") { e.preventDefault(); move(-step); }
  };

  const shown = draft ?? String(value);
  const invalid = typed && draft != null && (whole(draft) == null || whole(draft) < lo || whole(draft) > hi);
  return (
    <div {...rest} role="group" aria-label={label}
      className={"k-stepper" + (size === "sm" ? " k-stepper--sm" : "") + (className ? " " + className : "")}>
      <div className="k-stepper__main">
        <IconButton icon="minus" label={`${label}: ${words.less}`} disabled={disabled || value <= lo} onClick={() => move(-step)} />
        {typed
          ? <input className="k-stepper__value k-stepper__input" type="text" inputMode="numeric" autoComplete="off"
            aria-label={label} aria-invalid={invalid || undefined} disabled={disabled}
            value={shown} onChange={type} onBlur={settle} onKeyDown={key} />
          : <span className="k-stepper__value">{format ? format(value) : value}{unit && <span className="k-stepper__unit">{unit}</span>}</span>}
        <IconButton icon="plus" label={`${label}: ${words.more}`} disabled={disabled || value >= hi} onClick={() => move(step)} />
      </div>
      {quick.length > 0 && (
        <div className="k-stepper__quick">
          {quick.map((q) => (
            <Button key={q} variant="outline" className="k-stepper__amount" disabled={disabled || clamp(value + q) === value} onClick={() => move(q)}>
              {q > 0 ? `+${q}` : `−${Math.abs(q)}`}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}

export { Stepper };
