// What a form an agent asks for holds, in words and in values: where each field starts, what is wrong with what stands
// in it, what is sent, and how the answer reads in one line. Pure functions, no React.

/** @typedef {import("./types.js").FormField} FormField */

/**
 * A moment as the picker holds it, in the person's own time.
 * @param {string} iso
 */
function localMoment(iso) {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  const two = (/** @type {number} */ n) => String(n).padStart(2, "0");
  return at.getFullYear() + "-" + two(at.getMonth() + 1) + "-" + two(at.getDate()) + "T" + two(at.getHours()) + ":" + two(at.getMinutes());
}

/**
 * What each field starts with: what the agent suggests, else nothing.
 * @param {FormField[]} fields
 * @returns {Record<string, any>}
 */
function startValues(fields) {
  return Object.fromEntries(fields.map((f) => {
    if (f.kind === "yesno") return [f.name, f.value === true];
    if (f.kind === "several") return [f.name, Array.isArray(f.value) ? f.value : []];
    if (f.kind === "one") return [f.name, f.value ?? null];
    if (f.kind === "moment") return [f.name, typeof f.value === "string" ? localMoment(f.value) : ""];
    return [f.name, f.value == null ? "" : String(f.value)];
  }));
}

/** @param {any} value */
const isEmpty = (value) => value == null || (typeof value === "string" ? value.trim() === "" : Array.isArray(value) && value.length === 0);

const bounds = (/** @type {number | undefined} */ min, /** @type {number | undefined} */ max) => (
  min != null && max != null ? "Between " + min + " and " + max : min != null ? "At least " + min : "At most " + max);

/**
 * What is wrong with what stands in a field, as its error line; null when nothing is, an empty field included.
 * @param {FormField} field
 * @param {any} value
 * @returns {string | null}
 */
function problemOf(field, value) {
  if (isEmpty(value)) return null;
  const { min, max } = field;
  if (field.kind === "number") {
    const n = Number(value);
    if (!Number.isFinite(n)) return "A number";
    if (field.whole && !Number.isInteger(n)) return "A whole number";
    return (min != null && n < min) || (max != null && n > max) ? bounds(min, max) : null;
  }
  if (field.kind === "several") return (min != null && value.length < min) || (max != null && value.length > max) ? bounds(min, max) + " of these" : null;
  if (field.kind !== "text") return null;
  if (field.format === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) return "An email address";
  if (field.format === "uri" && !URL.canParse(value.trim())) return "A web address, such as https://example.com";
  return (min != null && value.length < min) || (max != null && value.length > max) ? bounds(min, max) + " characters" : null;
}

/**
 * Whether the form can be sent: every field that must be filled in is, and none holds what the agent would refuse.
 * @param {FormField[]} fields
 * @param {Record<string, any>} values
 */
function isReady(fields, values) {
  return fields.every((f) => (f.kind === "yesno" || f.optional || !isEmpty(values[f.name])) && !problemOf(f, values[f.name]));
}

/**
 * The answer as it is sent, by field name; a field left empty is not in it.
 * @param {FormField[]} fields
 * @param {Record<string, any>} values
 * @returns {Record<string, string | number | boolean | string[]>}
 */
function contentOf(fields, values) {
  return Object.fromEntries(fields.filter((f) => !isEmpty(values[f.name])).map((f) => {
    const value = values[f.name];
    if (f.kind === "number") return [f.name, Number(value)];
    if (f.kind === "moment") return [f.name, new Date(value).toISOString()];
    return [f.name, typeof value === "string" ? value.trim() : value];
  }));
}

/**
 * The answer in one line: each value as the person saw it.
 * @param {FormField[]} fields
 * @param {Record<string, any> | undefined} content
 */
function answerWords(fields, content) {
  const label = (/** @type {FormField} */ f, /** @type {any} */ value) => (f.options || []).find((o) => o.value === value)?.label ?? String(value);
  return fields.filter((f) => content && content[f.name] !== undefined).map((f) => {
    const value = content[f.name];
    if (f.kind === "yesno") return f.label + ": " + (value ? "yes" : "no");
    if (Array.isArray(value)) return value.map((v) => label(f, v)).join(", ");
    if (f.kind === "moment") return new Date(value).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
    return label(f, value);
  }).join(" \u00b7 ");
}

/**
 * The site a page belongs to, read from its address; null for an address no browser should be sent to.
 * @param {string | undefined} url
 * @returns {string | null}
 */
function siteOf(url) {
  try {
    const { protocol, host } = new URL(url || "");
    return protocol === "https:" || protocol === "http:" ? host : null;
  } catch { return null; }
}

export { answerWords, contentOf, isReady, problemOf, siteOf, startValues };
