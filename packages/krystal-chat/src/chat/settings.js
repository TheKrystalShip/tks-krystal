// The settings an agent names for a conversation (`AgentSetting`), in words. Pure functions, no React.

/** @typedef {import("./types.js").AgentSetting} AgentSetting */

/** The setting that says how the agent works, which stands on the composer. @param {AgentSetting[]} settings */
const modeOf = (settings) => settings.find((s) => s.category === "mode" && s.type === "select");

const ICONS = { mode: "list-filter", model: "cpu" };

/** @param {AgentSetting} s */
const settingIcon = (s) => ICONS[s.category] || (s.category === "thought_level" ? (s.type === "boolean" ? "lightbulb" : "gauge") : s.type === "boolean" ? "toggle-left" : "list");

/** A setting's value as the person reads it. @param {AgentSetting} s */
const settingValue = (s) => (s.type === "boolean" ? (s.value ? "On" : "Off") : (s.options || []).find((o) => o.value === s.value)?.name ?? String(s.value));

/**
 * The settings that stand elsewhere than they did, among those that were known.
 * @param {AgentSetting[] | undefined} before
 * @param {AgentSetting[]} now
 */
function settingsMoved(before, now) {
  return now.filter((s) => (before || []).some((b) => b.id === s.id && b.value !== s.value));
}

/** Whether the setting is the one that turns thinking on and off. @param {AgentSetting} s */
const isThinking = (s) => s.category === "thought_level" && s.type === "boolean";

/** A change as an entry of the transcript. @param {AgentSetting} s @returns {import("./types.js").Message} */
const settingLine = (s) => (isThinking(s)
  ? { role: "toggle", toggle: "thinking", on: s.value === true, at: Date.now() }
  : { role: "setting", icon: settingIcon(s), label: s.name + " \u00b7 " + settingValue(s), at: Date.now() });

export { isThinking, modeOf, settingIcon, settingLine, settingValue, settingsMoved };
