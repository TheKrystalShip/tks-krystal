// What an agent asks for by a form, as the chat draws it: the protocol's restricted JSON Schema as a list of fields.

const FORMATS = { date: "day", "date-time": "moment" };

/** The values a list may take: `oneOf`, `anyOf` or `enum`. */
const optionsOf = (list) => list.map((o) => (typeof o === "string" ? { value: o, label: o } : { value: o.const, label: o.title || o.const, description: o.description ?? undefined }));

const kindOf = (schema) => {
  switch (schema.type) {
    case "number": return { kind: "number", min: schema.minimum ?? undefined, max: schema.maximum ?? undefined };
    case "integer": return { kind: "number", whole: true, min: schema.minimum ?? undefined, max: schema.maximum ?? undefined };
    case "boolean": return { kind: "yesno" };
    case "array": return {
      kind: "several", options: optionsOf(schema.items?.anyOf ?? schema.items?.oneOf ?? schema.items?.enum ?? []),
      min: schema.minItems ?? undefined, max: schema.maxItems ?? undefined,
    };
    case "string": break;
    default: return null;
  }
  const options = schema.oneOf ?? schema.enum;
  if (options) return { kind: "one", options: optionsOf(options) };
  if (FORMATS[schema.format]) return { kind: FORMATS[schema.format] };
  return { kind: "text", min: schema.minLength ?? undefined, max: schema.maxLength ?? undefined, format: ["email", "uri"].includes(schema.format) ? schema.format : undefined };
};

/**
 * The fields of a form, in the order the agent wrote them; null when one that must be filled in is of a kind this page
 * cannot ask for.
 * @param {{ properties?: Record<string, any>, required?: string[] | null }} schema
 */
export function fieldsOf(schema) {
  const required = new Set(schema?.required ?? []);
  const fields = [];
  for (const [name, property] of Object.entries(schema?.properties ?? {})) {
    const kind = kindOf(property);
    if (!kind) { if (required.has(name)) return null; continue; }
    fields.push({
      name, label: property.title || name, description: property.description ?? undefined, value: property.default ?? undefined,
      optional: required.has(name) ? undefined : true, ...kind,
    });
  }
  return fields;
}
