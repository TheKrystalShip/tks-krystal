// The settings an agent of another make names for a conversation, drawn as it names them. The one it calls its mode is a
// button on the composer (`SettingButton`), because it is changed from message to message; every other is a row of Chat
// options (`SettingRow`), a switch or a list that opens in the same menu (`SettingChoices`). A change the agent refuses
// leaves the setting where it stood and says why at the menu's foot.

import React from "react";

import { Button, Icon, IconButton, Input, Spinner, Toggle } from "@thekrystalship/krystal";

import { settingIcon, settingValue } from "./settings.js";

const MANY = 8;

/**
 * Changing a setting: what is being set, and why the last change did not go through.
 * @param {(setting: import("./types.js").AgentSetting, value: string | boolean) => Promise<unknown>} onSet
 */
function useSetting(onSet) {
  const [setting, setSetting] = React.useState(/** @type {{ id: string, value: string | boolean } | null} */ (null));
  const [failed, setFailed] = React.useState(/** @type {string | null} */ (null));
  const set = (s, value, done) => {
    if (setting) return;
    if (value === s.value) { if (done) done(); return; }
    setSetting({ id: s.id, value });
    setFailed(null);
    Promise.resolve(onSet(s, value)).then(
      () => { setSetting(null); if (done) done(); },
      (e) => { setSetting(null); setFailed("Not changed" + (e && e.userMessage ? ": " + e.userMessage : "")); },
    );
  };
  const clear = React.useCallback(() => setFailed(null), []);
  return { setting, failed, set, clear };
}

/**
 * A list's values, the chosen one marked, with a search field over a long one.
 * @param {object} props
 * @param {import("./types.js").AgentSetting} props.setting
 * @param {ReturnType<typeof useSetting>} props.change
 * @param {() => void} props.onDone Called once a choice holds.
 */
function SettingChoices({ setting, change, onDone }) {
  const [sought, setSought] = React.useState("");
  const options = setting.options || [];
  const words = sought.trim().toLowerCase();
  const shown = words ? options.filter((o) => (o.name + " " + (o.group || "")).toLowerCase().includes(words)) : options;
  let group = null;
  return (
    <>
      {options.length > MANY && (
        <div className="k-chat-menu__search">
          <Input size="sm" wide autoFocus value={sought} placeholder={"Search " + setting.name.toLowerCase()} aria-label={"Search " + setting.name.toLowerCase()} onChange={(e) => setSought(e.target.value)} />
        </div>
      )}
      <div className="k-chat-menu__values" role="group" aria-label={setting.name}>
        {shown.map((o) => {
          const head = o.group && o.group !== group ? o.group : null;
          group = o.group || null;
          const on = o.value === setting.value;
          const busy = change.setting && change.setting.id === setting.id && change.setting.value === o.value;
          return (
            <React.Fragment key={o.value}>
              {head && <div className="k-chat-menu__head">{head}</div>}
              <Button variant="ghost" size="sm" wide role="menuitemradio" aria-checked={on} title={o.description || undefined}
                className={"k-chat-menu__item k-chat-menu__value" + (on ? " k-is-chosen" : "")} disabled={!!change.setting}
                onClick={() => change.set(setting, o.value, onDone)}>
                <span className="k-chat-menu__label">{o.name}</span>
                {busy ? <Spinner size={12} /> : on && <Icon name="check" size={14} strokeWidth={2} />}
              </Button>
            </React.Fragment>
          );
        })}
        {shown.length === 0 && <div className="k-chat-menu__note">Nothing by that name</div>}
      </div>
    </>
  );
}

/** Why a change did not go through, at the menu's foot. */
function SettingFailed({ why }) {
  return why ? <div className="k-chat-menu__refused" role="alert">{why}</div> : null;
}

/**
 * One setting as a row of Chat options.
 * @param {object} props
 * @param {import("./types.js").AgentSetting} props.setting
 * @param {ReturnType<typeof useSetting>} props.change
 * @param {() => void} props.onOpen Opens the values of a list.
 */
function SettingRow({ setting, change, onOpen }) {
  const icon = <Icon name={settingIcon(setting)} size={14} className="k-chat-menu__icon" />;
  if (setting.type === "boolean") {
    return (
      <div className="k-chat-menu__row" title={setting.description || undefined}>
        {icon}
        <span className="k-chat-menu__label">{setting.name}</span>
        <Toggle on={setting.value === true} label={setting.name} disabled={!!change.setting} onChange={(on) => change.set(setting, on)} />
      </div>
    );
  }
  return (
    <div className="k-chat-menu__row" title={setting.description || undefined}>
      <button type="button" className="k-chat-menu__open" onClick={onOpen}>
        {icon}
        <span className="k-chat-menu__label">{setting.name}</span>
        <span className="k-chat-menu__at">{settingValue(setting)}</span>
        <Icon name="chevron-right" size={14} className="k-chat-menu__icon" />
      </button>
    </div>
  );
}

/** The head of a page within a menu: Back and what the page is. */
function MenuBack({ title, onBack }) {
  return (
    <>
      <div className="k-chat-menu__back">
        <IconButton icon="chevron-left" label="Back" variant="ghost" size="xs" onClick={onBack} />
        <span className="k-chat-menu__title">{title}</span>
      </div>
      <div className="k-chat-menu__sep" role="separator" />
    </>
  );
}

const SettingButton = React.forwardRef(/**
 * The agent's mode, on the composer.
 * @param {object} props
 * @param {import("./types.js").AgentSetting} props.setting
 * @param {boolean} props.open Whether its menu is open.
 * @param {() => void} props.onClick
 * @param {import("react").ForwardedRef<HTMLButtonElement>} ref
 */
function SettingButton({ setting, open, onClick }, ref) {
  const value = settingValue(setting);
  return (
    <Button ref={ref} variant="outline" size="xs" icon={settingIcon(setting)} iconRight="chevron-down" className="k-chat-composer__mode"
      aria-haspopup="menu" aria-expanded={open} aria-label={setting.name + ": " + value} title={setting.description || setting.name} onClick={onClick}>
      {value}
    </Button>
  );
});

export { MenuBack, SettingButton, SettingChoices, SettingFailed, SettingRow, useSetting };
