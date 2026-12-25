import React from "react";
import { IconButton } from "@thekrystalship/krystal";
import { Notice } from "@thekrystalship/krystal";
import { SettingsRow, SettingsSection } from "@thekrystalship/krystal";
import { Skeleton } from "@thekrystalship/krystal";
import { Toggle } from "@thekrystalship/krystal";
import { toolLabel } from "../chat/conversation.js";
import { allowsHere } from "../chat/rules.js";

// AssistantPermissions — what the assistant may do without asking, drawn by the chat in the
// conversation's place. Two lists, both read from the client's `permissions()`: the actions the
// assistant asks about or never takes, as the assistant's rules declare them, and the approvals the
// person saved with Always allow, each with a way to remove it, after which the next such action asks
// again. An action no rule names is one the assistant takes without asking. An assistant that runs commands lists after
// its rules the few that ask every time, whatever was allowed; a push, the one a person may let go for a project, carries
// a switch. `here` is the open conversation's own rules: what they let happen reads "Allowed here".
//
// `client` is the assistant client (`createAssistantClient`), stable across renders. With no client
// there is nothing to read, and the view shows `unavailable`.

const RULE_WORDS = {
  ask: { icon: "shield-question", words: "Asks you" },
  deny: { icon: "shield-x", words: "Never done" },
};

/** @param {string} folder the project's folder, whose name is what a person calls it by */
const projectOf = (folder) => folder.split("/").filter(Boolean).pop() || folder;

/** @param {{ permission: string, pattern: string, title?: string }} rule */
const ruleTitle = (rule) => toolLabel(rule.permission, rule.title) + (rule.pattern && rule.pattern !== "*" ? " · " + rule.pattern : "");

/**
 * @param {object} props
 * @param {import("../chat/types.js").AssistantClient | null} props.client The assistant's client; its permissions call reads the rules and the approvals, and its removeApproval call removes one. Null shows `unavailable`.
 * @param {import("../chat/types.js").ConversationRule[] | null} [props.here] The open conversation's own rules.
 * @param {import("react").ReactNode} [props.unavailable] why there is nothing to show
 */
function AssistantPermissions({ client, here = null, unavailable = null }) {
  const [list, setList] = React.useState(/** @type {{ rules: any[], approvals: any[], always: import("../chat/types.js").AlwaysAsk[] } | null} */ (null));
  const [err, setErr] = React.useState(/** @type {string | null} */ (null));
  const [removing, setRemoving] = React.useState(/** @type {string | null} */ (null));

  React.useEffect(() => {
    if (!client || typeof client.permissions !== "function") return undefined;
    let live = true;
    setList(null);
    setErr(null);
    client.permissions().then(
      (answer) => {
        if (!live) return;
        setList({
          rules: Array.isArray(answer && answer.rules) ? answer.rules : [],
          approvals: Array.isArray(answer && answer.approvals) ? answer.approvals : [],
          always: Array.isArray(answer && answer.always) ? answer.always : [],
        });
      },
      (e) => { if (live) setErr((e && e.userMessage) || "Couldn't read what the assistant may do."); },
    );
    return () => { live = false; };
  }, [client]);

  if (!client || typeof client.permissions !== "function") return <div className="k-assistant-panel">{unavailable}</div>;

  /** @param {{ id: string }} approval */
  const remove = (approval) => {
    if (removing) return;
    setRemoving(approval.id);
    client.removeApproval(approval.id).then(
      () => {
        setRemoving(null);
        setList((l) => (l ? { ...l, approvals: l.approvals.filter((a) => a.id !== approval.id) } : l));
      },
      (e) => {
        setRemoving(null);
        setErr((e && e.userMessage) || "Couldn't remove that approval.");
      },
    );
  };

  /** @param {import("../chat/types.js").AlwaysAsk} kind @param {boolean} asks */
  const setAsks = (kind, asks) => {
    const put = (/** @type {boolean} */ to) =>
      setList((l) => (l ? { ...l, always: l.always.map((k) => (k.rule === kind.rule ? { ...k, asks: to } : k)) } : l));
    put(asks);
    setErr(null);
    client.setAlwaysAsk(kind.rule, asks).catch((e) => {
      put(!asks);
      setErr((e && e.userMessage) || "Couldn't change that.");
    });
  };

  const asking = list ? list.rules.filter((r) => RULE_WORDS[r.action]) : [];

  return (
    <div className="k-assistant-panel">
      {err && <Notice tone="danger">{err}</Notice>}
      <SettingsSection icon="check-check" title="What you always allow"
        meta="Saved when you answer Always allow. Remove one and the assistant asks again next time.">
        {!err && list === null && [0, 1].map((i) => (
          <SettingsRow key={i} icon="check-check" title={<Skeleton w={160} />} sub={<Skeleton w="50%" h={10} />} />
        ))}
        {list && list.approvals.length === 0 && <Notice>Nothing yet. Every action that asks still asks you.</Notice>}
        {list && list.approvals.map((a) => (
          <SettingsRow key={a.id} icon="check-check" title={a.title || ruleTitle(a)} sub={ruleTitle(a)}>
            <IconButton icon="trash-2" label={"Remove " + (a.title || ruleTitle(a))} variant="ghost" size="sm" tone="danger"
              busy={removing === a.id} disabled={!!removing} onClick={() => remove(a)} />
          </SettingsRow>
        ))}
      </SettingsSection>
      <SettingsSection icon="shield-question" title="What it asks you about"
        meta="The assistant stops and asks before these. Anything not listed it does without asking, only as far as you may yourself.">
        {!err && list === null && [0, 1, 2].map((i) => (
          <SettingsRow key={i} icon="shield-question" title={<Skeleton w={160} />} sub={<Skeleton w="40%" h={10} />} />
        ))}
        {list && asking.length + list.always.length === 0 && <Notice>This assistant asks about nothing; it acts only as far as you may.</Notice>}
        {asking.map((r, i) => (
          <SettingsRow key={r.permission + ":" + r.pattern + ":" + i} className="k-assistant-ask" icon={RULE_WORDS[r.action].icon}
            title={ruleTitle(r)} value={r.action === "ask" && allowsHere(here, r.permission) ? "Allowed here" : RULE_WORDS[r.action].words} />
        ))}
        {list && list.always.map((k) => (k.rule === "push" && k.folder ? (
          <SettingsRow key={k.rule} className="k-assistant-ask" icon="shield-question" title={k.title} sub={"Ask in " + projectOf(k.folder)}>
            <Toggle on={k.asks} label={"Ask before a push in " + projectOf(k.folder)} onChange={(on) => setAsks(k, on)} />
          </SettingsRow>
        ) : (
          <SettingsRow key={k.rule} className="k-assistant-ask" icon="shield-question" title={k.title} value="Asks you" />
        )))}
      </SettingsSection>
    </div>
  );
}

export { AssistantPermissions };
