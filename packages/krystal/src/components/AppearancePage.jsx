import React from "react";
import { hapticsAvailable, useHaptics, buzz, HAPTIC } from "../lib/haptics.js";
import { SettingsRow, SettingsSection } from "./settings-primitives.jsx";
import { ThemePicker } from "./ThemePicker.jsx";
import { Toggle } from "./Toggle.jsx";

// AppearancePage — the standard Appearance tab of Settings: the theme picker, and on a device that
// can vibrate, the switch for haptic feedback. The choice is this browser's (`hapticsStore`).
function AppearancePage() {
  const [on, setOn] = useHaptics();
  return (
    <>
      <ThemePicker />
      {hapticsAvailable() && (
        <SettingsSection icon="vibrate" title="Haptics">
          <SettingsRow icon="vibrate" title="Haptic feedback">
            <Toggle on={on} label="Haptic feedback" onChange={(next) => { setOn(next); if (next) buzz(HAPTIC.TICK); }} />
          </SettingsRow>
        </SettingsSection>
      )}
    </>
  );
}

export { AppearancePage };
export default AppearancePage;
