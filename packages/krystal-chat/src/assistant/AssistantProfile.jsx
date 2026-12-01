import React from "react";
import { Button, IconButton } from "@thekrystalship/krystal";
import { Field, Input } from "@thekrystalship/krystal";
import { Notice } from "@thekrystalship/krystal";
import { Select } from "@thekrystalship/krystal";
import { SettingsSection } from "@thekrystalship/krystal";
import { Skeleton } from "@thekrystalship/krystal";
import { TimeInput } from "@thekrystalship/krystal";

// AssistantProfile — what the person set about themselves, as this agent reads it, and the one place to
// set it: the chat's "About you" page, drawn in the conversation's place.
//
// `client` is the assistant client (`createAssistantClient`), stable across renders. Its `profile()`
// lists the fields the agent reads, each with a type, and the facts that hold something; `writeProfileField`
// sets one field and `clearProfileField` clears one. The assistant decides which fields exist and what
// each accepts, so this view draws a control per field type and shows the assistant's own sentence when
// a value is refused. A field the assistant marks `deviceOnly` stays on the device that holds it, so this view neither
// shows it nor writes it. With no client there is nothing to read, and the view shows `unavailable`.
//
// A field takes the control of its type: text and place a line, choice a Select over its options, date a
// line in the date's form, time a TimeInput, hours a pair of them, and the lists (people, places, pets)
// a row per entry. Save writes the fields that changed, each on its own: one the assistant refuses stays
// open with its refusal against it, and the others are kept. A field emptied is cleared.

/** The columns of a list field's entries. */
const ENTRY_COLUMNS = {
  people: [
    { key: "name", label: "Name" },
    { key: "relation", label: "Relation", placeholder: "sister" },
    { key: "birthday", label: "Birthday", placeholder: "yyyy-MM-dd or MM-dd" },
  ],
  places: [
    { key: "name", label: "Name" },
    { key: "address", label: "Address" },
  ],
  pets: [
    { key: "name", label: "Name" },
    { key: "kind", label: "Kind", placeholder: "dog" },
  ],
};

const GROUP_TITLES = { core: "The basics" };
const OWN_GROUP = "For this assistant";

const isList = (field) => Object.prototype.hasOwnProperty.call(ENTRY_COLUMNS, field.type);

const groupTitle = (group) => {
  if (!group) return OWN_GROUP;
  return GROUP_TITLES[group] || group.charAt(0).toUpperCase() + group.slice(1);
};

// The entries a draft holds: those with a name, their text trimmed and what is left blank left out.
function cleanEntries(field, entries) {
  const columns = ENTRY_COLUMNS[field.type];
  return (entries || [])
    .filter((e) => (e.name || "").trim() !== "")
    .map((e) => {
      const out = {};
      for (const c of columns) {
        const v = (e[c.key] || "").trim();
        if (v) out[c.key] = v;
      }
      return out;
    });
}

// What the field holds as the assistant stores it, for comparing a draft with what stands.
const formOf = (field, draft) => (isList(field) ? cleanEntries(field, draft) : String(draft || "").trim());

const emptyForm = (field, form) => (isList(field) ? form.length === 0 : form === "");

// A field's draft at the start: what the fact holds, or nothing.
function draftOf(field, fact) {
  if (isList(field)) return ((fact && fact.entries) || []).map((e) => ({ ...e }));
  return (fact && fact.value) || "";
}

const ENDS = /^(\d\d:\d\d)?-?(\d\d:\d\d)?$/;
const endsOf = (hours) => {
  const m = ENDS.exec(hours || "");
  return m ? [m[1] || "", m[2] || ""] : ["", ""];
};

function Hours({ label, value, onChange, disabled }) {
  const [from, to] = endsOf(value);
  const set = (a, b) => onChange(a || b ? a + "-" + b : "");
  return (
    <span className="k-assistant-profile__hours">
      <TimeInput label={label + ", from"} value={from} disabled={disabled} onChange={(t) => set(t, to)} />
      <span aria-hidden="true">to</span>
      <TimeInput label={label + ", until"} value={to} disabled={disabled} onChange={(t) => set(from, t)} />
    </span>
  );
}

function Entries({ field, entries, onChange, disabled }) {
  const columns = ENTRY_COLUMNS[field.type];
  const set = (i, key, value) => onChange(entries.map((e, k) => (k === i ? { ...e, [key]: value } : e)));
  return (
    <div className="k-assistant-profile__entries">
      {entries.map((entry, i) => (
        <div key={i} className="k-assistant-profile__entry">
          {columns.map((c) => (
            <Input key={c.key} wide value={entry[c.key] || ""} disabled={disabled}
              aria-label={field.label + ", " + (i + 1) + ", " + c.label.toLowerCase()}
              placeholder={c.placeholder || c.label}
              onChange={(e) => set(i, c.key, e.target.value)} />
          ))}
          <IconButton icon="trash-2" label={"Remove " + field.label.toLowerCase() + " " + (i + 1)} variant="ghost" size="sm"
            disabled={disabled} onClick={() => onChange(entries.filter((_, k) => k !== i))} />
        </div>
      ))}
      <div>
        <Button variant="outline" size="sm" icon="plus" disabled={disabled}
          onClick={() => onChange([...entries, {}])}>
          Add
        </Button>
      </div>
    </div>
  );
}

function ProfileField({ field, draft, onChange, disabled, error }) {
  const hint = field.type === "date" ? "yyyy-MM-dd, or MM-dd when the year is not known."
    : field.type === "hours" ? "From and until, which may run past midnight."
      : field.question || undefined;
  const set = (v) => onChange(v);

  if (isList(field) || field.type === "hours") {
    return (
      <Field label={field.label} group hint={hint} error={error}>
        {isList(field)
          ? <Entries field={field} entries={draft} onChange={set} disabled={disabled} />
          : <Hours label={field.label} value={draft} onChange={set} disabled={disabled} />}
      </Field>
    );
  }
  if (field.type === "time") {
    return (
      <Field label={field.label} group hint={hint} error={error}>
        <TimeInput label={field.label} value={draft} disabled={disabled} onChange={set} />
      </Field>
    );
  }
  if (field.type === "choice") {
    const options = [{ value: "", label: "Not set" }, ...(field.options || []).map((o) => ({ value: o, label: o }))];
    return (
      <Field label={field.label} hint={hint} error={error}>
        <Select value={draft} options={options} disabled={disabled} onChange={(e) => set(e.target.value)} />
      </Field>
    );
  }
  return (
    <Field label={field.label} hint={hint} error={error}>
      <Input wide value={draft} disabled={disabled} invalid={!!error}
        placeholder={field.type === "date" ? "yyyy-MM-dd" : undefined}
        onChange={(e) => set(e.target.value)} />
    </Field>
  );
}

/**
 * @param {object} props
 * @param {import("../chat/types.js").AssistantClient | null} props.client The assistant's client; its profile calls read, set and clear the fields. Null shows `unavailable`.
 * @param {import("react").ReactNode} [props.unavailable] why there is nothing to show
 */
function AssistantProfile({ client, unavailable = null }) {
  const [profile, setProfile] = React.useState(null);   // { fields, facts } as read
  const [facts, setFacts] = React.useState({});          // key -> fact, as stored now
  const [drafts, setDrafts] = React.useState({});        // key -> what the person has typed
  const [loading, setLoading] = React.useState(true);
  const [err, setErr] = React.useState(null);
  const [errors, setErrors] = React.useState({});        // key -> the assistant's refusal of that field
  const [saving, setSaving] = React.useState(false);
  const [saved, setSaved] = React.useState(false);

  React.useEffect(() => {
    if (!client || typeof client.profile !== "function") { setLoading(false); return undefined; }
    let live = true;
    setLoading(true);
    setErr(null);
    client.profile().then(
      (read) => {
        if (!live) return;
        const fields = ((read && read.fields) || []).filter((f) => !f.deviceOnly);
        const shown = new Set(fields.map((f) => f.key));
        const byKey = {};
        for (const f of (read && read.facts) || []) if (shown.has(f.key)) byKey[f.key] = f;
        setProfile({ fields });
        setFacts(byKey);
        setDrafts(Object.fromEntries(fields.map((f) => [f.key, draftOf(f, byKey[f.key])])));
        setLoading(false);
      },
      (e) => {
        if (!live) return;
        setErr((e && e.userMessage) || "Couldn't load what you set about yourself.");
        setLoading(false);
      },
    );
    return () => { live = false; };
  }, [client]);

  if (!client || typeof client.profile !== "function") {
    return <div className="k-assistant-panel">{unavailable}</div>;
  }

  const fields = profile ? profile.fields : [];
  const changed = (f) => JSON.stringify(formOf(f, drafts[f.key])) !== JSON.stringify(formOf(f, draftOf(f, facts[f.key])));
  const dirty = fields.filter(changed);

  const edit = (key, value) => {
    setSaved(false);
    setErrors((all) => (all[key] ? { ...all, [key]: undefined } : all));
    setDrafts((all) => ({ ...all, [key]: value }));
  };

  const revert = () => {
    setSaved(false);
    setErrors({});
    setDrafts(Object.fromEntries(fields.map((f) => [f.key, draftOf(f, facts[f.key])])));
  };

  // Each changed field is written or cleared on its own. A refusal stays against its field, with what
  // was typed; what the assistant accepted becomes what stands.
  const save = async () => {
    if (saving || dirty.length === 0) return;
    setSaving(true);
    setSaved(false);
    setErrors({});
    const refused = {};
    const stands = {};
    for (const f of dirty) {
      const form = formOf(f, drafts[f.key]);
      try {
        if (f.type === "hours" && form !== "" && !/^\d\d:\d\d-\d\d:\d\d$/.test(form)) {
          throw Object.assign(new Error("Set both ends of the hours, or neither."), { userMessage: "Set both ends of the hours, or neither." });
        }
        if (emptyForm(f, form)) {
          if (facts[f.key]) await client.clearProfileField(f.key);
          stands[f.key] = null;
        } else {
          const fact = await client.writeProfileField(f.key, isList(f) ? { entries: form } : { value: form });
          stands[f.key] = fact || (isList(f) ? { key: f.key, entries: form } : { key: f.key, value: form });
        }
      } catch (e) {
        refused[f.key] = (e && e.userMessage) || "Couldn't save that.";
      }
    }
    setFacts((all) => {
      const next = { ...all };
      for (const [key, fact] of Object.entries(stands)) { if (fact) next[key] = fact; else delete next[key]; }
      return next;
    });
    setDrafts((all) => {
      const next = { ...all };
      for (const f of fields) if (f.key in stands) next[f.key] = draftOf(f, stands[f.key]);
      return next;
    });
    setErrors(refused);
    setSaved(Object.keys(refused).length === 0);
    setSaving(false);
  };

  const groups = [];
  for (const f of fields) {
    const title = groupTitle(f.group);
    const at = groups.find((g) => g.title === title);
    if (at) at.fields.push(f); else groups.push({ title, fields: [f] });
  }

  return (
    <div className="k-assistant-panel k-assistant-profile">
      <p className="k-assistant-profile__lead">
        What you tell the assistant about yourself. It reads these in every conversation here and never writes them.
      </p>
      {err && <Notice tone="danger">{err}</Notice>}
      {loading && [0, 1].map((i) => (
        <Skeleton key={i} w="100%" h={34} />
      ))}
      {!loading && !err && fields.length === 0 && (
        <Notice>This assistant reads nothing about you.</Notice>
      )}
      {!loading && groups.map((g) => (
        <SettingsSection key={g.title} icon="user" title={g.title}>
          <div className="k-assistant-profile__fields">
            {g.fields.map((f) => (
              <ProfileField key={f.key} field={f} draft={drafts[f.key]} disabled={saving}
                error={errors[f.key]} onChange={(v) => edit(f.key, v)} />
            ))}
          </div>
        </SettingsSection>
      ))}
      {!loading && fields.length > 0 && (
        <div className="k-assistant-profile__foot">
          <Button variant="primary" icon="check" busy={saving} disabled={dirty.length === 0 || saving} onClick={save}>
            {saving ? "Saving…" : "Save"}
          </Button>
          <Button variant="outline" disabled={dirty.length === 0 || saving} onClick={revert}>Revert</Button>
          {saved && <span className="k-assistant-profile__saved" role="status">Saved</span>}
        </div>
      )}
    </div>
  );
}

export { AssistantProfile };
