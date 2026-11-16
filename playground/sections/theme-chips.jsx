import { ThemeChips, THEME_OPTS } from "@thekrystalship/krystal";
import { Section, Sub } from "../kit.jsx";

export default function ThemeChipsSection() {
  const palettes = THEME_OPTS.filter((o) => o.id !== "auto").slice(0, 6);
  return (
    <Section id="theme-chips" title="ThemeChips">
      <Sub title="A palette as four chips (canvas, card, accent, text), each painted by that palette's own token">
        <div style={{ display: "grid", gap: 10, maxWidth: 320 }}>
          {palettes.map((o) => (
            <div key={o.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
              <span>{o.label}</span>
              <ThemeChips of={o.id} />
            </div>
          ))}
        </div>
      </Sub>
    </Section>
  );
}
