import React from "react";
import { Button, ConfirmDialog, Notice, SearchField, Toggle } from "@thekrystalship/krystal";
import { SettingsRow, SettingsSection } from "@thekrystalship/krystal";
import { Skeleton } from "@thekrystalship/krystal";
import { skillTitle, toolLabel } from "../chat/conversation.js";

// AssistantSkills and AssistantTools — what the assistant knows how to do, and what it can use on the
// person's behalf, drawn by the chat in the conversation's place. Both are the assistant's own lists,
// the same for every person: a skill is used by asking for what it describes, and a tool is the assistant's to call.
// For the host's operators, whom the assistant answers its tool switches for, the Tools list is every tool the agent's
// model may be offered, the assistant's own and the agent's, each with a switch that turns it on or off for every
// person of the agent, from each conversation's next message. Turning one off that made work still standing (monitors,
// schedules, event subscriptions) asks first, saying how much stands and that it keeps going. A switch is undone from
// the notice it leaves.
//
// `client` is the assistant client (`createAssistantClient`), stable across renders. With no client
// there is nothing to read, and the view shows `unavailable`.

// A tool's description is written for the model: its first sentence says what the tool is, and what
// follows tells the model how to call it and what to say about it.
function firstSentence(text) {
  const line = String(text || "").split("\n")[0].trim();
  const stop = line.indexOf(". ");
  return stop < 0 ? line : line.slice(0, stop + 1);
}

// One of the assistant's own lists, read from `load(client)` and drawn as rows of `row(item)`.
function AssistantCatalog({ client, unavailable, load, icon, title, meta, empty, failed, row }) {
  const [items, setItems] = React.useState(null);
  const [err, setErr] = React.useState(null);

  React.useEffect(() => {
    if (!client) return undefined;
    let live = true;
    setItems(null);
    setErr(null);
    Promise.resolve(load(client)).then(
      (rows) => { if (live) setItems(Array.isArray(rows) ? rows : []); },
      (e) => { if (live) setErr((e && e.userMessage) || failed); },
    );
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `load` and `failed` are fixed per list; the client decides what is read
  }, [client]);

  if (!client) return <div className="k-assistant-panel">{unavailable}</div>;

  return (
    <div className="k-assistant-panel">
      <SettingsSection icon={icon} title={title} meta={meta}>
        {err && <Notice tone="danger">{err}</Notice>}
        {!err && items === null && [0, 1, 2].map((i) => (
          <SettingsRow key={i} icon={icon} title={<Skeleton w={160} />} sub={<Skeleton w="70%" h={10} />} />
        ))}
        {!err && items && items.length === 0 && <Notice>{empty}</Notice>}
        {!err && items && items.map((item) => {
          const r = row(item);
          return <SettingsRow key={item.name} icon={icon} title={r.title} sub={r.sub} />;
        })}
      </SettingsSection>
    </div>
  );
}

/**
 * @param {object} props
 * @param {import("../chat/types.js").AssistantClient | null} props.client The assistant's client; its skills call lists them. Null shows `unavailable`.
 * @param {import("react").ReactNode} [props.unavailable] why there is nothing to show
 */
function AssistantSkills({ client, unavailable = null }) {
  return (
    <AssistantCatalog client={client} unavailable={unavailable}
      load={(c) => (typeof c.skills === "function" ? c.skills() : [])}
      icon="sparkles" title="What it knows how to do"
      meta="Ask for any of these in your own words, and the assistant follows its steps."
      empty="This assistant has no skills of its own; it answers from its tools alone."
      failed="Couldn't read what the assistant can do."
      row={(s) => ({ title: skillTitle(s.name), sub: s.description })} />
  );
}

// The groups of the operators' list, in its order, and what each is called.
const GROUPS = [["assistant", "The assistant's own"], ["schedules", "Schedules and events"], ["agent", "The agent's"]];

// What a tool that makes standing work calls what stands.
const STANDS = { monitor: "monitors", cron_create: "schedules", event_subscribe: "event subscriptions" };

/**
 * Every tool the agent's model may be offered, with the operators' switch of each.
 * @param {object} props
 * @param {import("../chat/types.js").AssistantClient} props.client The assistant's client: its `switchTool` switches one.
 * @param {import("../chat/types.js").ToolSwitchInfo[]} props.tools The list as the assistant last answered it.
 */
function ToolSwitches({ client, tools: first }) {
  const [tools, setTools] = React.useState(first);
  const [filter, setFilter] = React.useState("");
  const [busy, setBusy] = React.useState(/** @type {string | null} */ (null));
  const [err, setErr] = React.useState(/** @type {string | null} */ (null));
  const [done, setDone] = React.useState(/** @type {{ name: string, on: boolean } | null} */ (null));
  const [asking, setAsking] = React.useState(/** @type {import("../chat/types.js").ToolSwitchInfo | null} */ (null));

  const flip = (name, on) => {
    setBusy(name);
    setErr(null);
    return Promise.resolve(client.switchTool(name, on)).then(
      (list) => { setBusy(null); setTools(list); setDone({ name, on }); },
      (e) => { setBusy(null); setErr((e && e.userMessage) || "Couldn't switch " + toolLabel(name) + "."); },
    );
  };
  /** @param {import("../chat/types.js").ToolSwitchInfo} t @param {boolean} on */
  const ask = (t, on) => {
    if (!on && t.standing) setAsking(t);
    else flip(t.name, on);
  };
  const needle = filter.trim().toLowerCase();
  const shown = needle ? tools.filter((t) => (t.name + " " + toolLabel(t.name) + " " + t.description).toLowerCase().includes(needle)) : tools;

  return (
    <div className="k-assistant-panel">
      <SearchField value={filter} onChange={setFilter} placeholder="Filter tools" label="Filter tools" submit={false} />
      {err && <Notice tone="danger">{err}</Notice>}
      {done && !err && (
        <Notice tone="info" action={<Button variant="ghost" size="xs" onClick={() => { const undo = done; setDone(null); flip(undo.name, !undo.on); }}>Undo</Button>}>
          {toolLabel(done.name) + (done.on ? " is on" : " is off") + " for everyone, from each conversation's next message."}
        </Notice>
      )}
      {GROUPS.map(([group, title]) => {
        const rows = shown.filter((t) => t.group === group);
        if (!rows.length) return null;
        const all = tools.filter((t) => t.group === group);
        return (
          <SettingsSection key={group} icon="wrench" title={title} meta={all.filter((t) => t.on).length + " of " + all.length + " on"}>
            {rows.map((t) => (
              <SettingsRow key={t.name} icon="wrench" title={toolLabel(t.name)}
                sub={t.on ? firstSentence(t.description) : "Off" + (t.at ? " since " + new Date(t.at).toLocaleDateString([], { day: "numeric", month: "short" }) : "")}>
                {t.switchable && (
                  <Toggle on={t.on} label={toolLabel(t.name)} disabled={busy !== null} onChange={(next) => ask(t, next)} />
                )}
              </SettingsRow>
            ))}
          </SettingsSection>
        );
      })}
      {asking && (
        <ConfirmDialog title={"Turn off " + toolLabel(asking.name) + "?"} confirm="Turn off"
          onConfirm={() => flip(asking.name, false)} onClose={() => setAsking(null)}>
          {asking.standing + " " + (STANDS[asking.name] || "of what it made") + " stand now. They keep going until they end, "
            + "and people can still stop them; the assistant can't make new ones."}
        </ConfirmDialog>
      )}
    </div>
  );
}

/**
 * @param {object} props
 * @param {import("../chat/types.js").AssistantClient | null} props.client The assistant's client; its tools call lists them, and for the host's operators its toolSwitches call lists them with their switches. Null shows `unavailable`.
 * @param {import("react").ReactNode} [props.unavailable] why there is nothing to show
 */
function AssistantTools({ client, unavailable = null }) {
  // The operators' list, once the assistant answers it; false for everyone it refuses, who read the plain list.
  const [switches, setSwitches] = React.useState(/** @type {import("../chat/types.js").ToolSwitchInfo[] | false | null} */ (null));
  const offersSwitches = !!client && typeof client.toolSwitches === "function";
  React.useEffect(() => {
    if (!offersSwitches) return undefined;
    let live = true;
    setSwitches(null);
    client.toolSwitches().then((list) => { if (live) setSwitches(list); }, () => { if (live) setSwitches(false); });
    return () => { live = false; };
  }, [client, offersSwitches]);

  // Until the assistant answers the switches, and for everyone it refuses them, the list is the plain one.
  if (Array.isArray(switches)) return <ToolSwitches client={client} tools={switches} />;
  return (
    <AssistantCatalog client={client} unavailable={unavailable}
      load={(c) => (typeof c.tools === "function" ? c.tools() : [])}
      icon="wrench" title="What it can use for you"
      meta="The assistant reaches for these as it answers, only as far as you are allowed to yourself."
      empty="This assistant has no tools; it answers from what it knows."
      failed="Couldn't read what the assistant can use."
      row={(t) => ({ title: toolLabel(t.name), sub: firstSentence(t.description) })} />
  );
}

export { AssistantSkills, AssistantTools };
