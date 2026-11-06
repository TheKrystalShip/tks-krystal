#!/usr/bin/env node
// krystal-icons — writes a site's fixed artwork from its identity: the icons a browser and a home
// screen take, the iOS launch images, the Android app's launcher icon, and the television app's
// launcher icon and banner.
//
//   krystal-icons [identity.js]        (needs rsvg-convert, and the Inter font for a television banner;
//                                      run by hand when the mark, the name or a palette changes)
//
// The identity module (default `./identity.js`) imports the site's theme configuration and exports
// as its default `{ mark, palettes, public?, android?, androidPalettes?, tv?, name? }`: the glyph's
// paths, the site's own palette sheets, the directory the web artwork goes to (`public`), the Android
// app's `res/` directory, whether that app's launcher icon follows the palette its page shows (an icon
// per palette, which the TKS shell switches between), the television app's `res/` directory, and the
// site's name, which the television banner spells out; every path is relative to the module.
// Everything is drawn in the palette a person with no stored preference sees (`fixedPalette`); the
// page's own icon and splash follow the theme it shows (`siteIdentity`).
// The output is committed, and nothing in a build runs this: a build must not depend on a system
// package that only this task needs.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { themeConfig } from "../dist/lib/theme.js";
import { LAUNCH_SIZES, STROKE, androidPathData, fixedPalette, launchImage, markSvg, paletteColours } from "../tools/identity.js";

const arg = process.argv[2];
if (arg === "-h" || arg === "--help") {
  console.error("usage: krystal-icons [identity.js]");
  process.exit(0);
}
const file = resolve(arg ?? "identity.js");
const here = dirname(file);
const { default: identity } = await import(pathToFileURL(file).href);
const { mark, palettes = [], public: web = "public", android, tv, name } = identity;
if (!Array.isArray(mark) || !mark.length) throw new Error(`${file} exports no mark`);
if (tv && !name) throw new Error(`${file} names a television app but no name for its banner`);

const palette = fixedPalette(themeConfig());
const { colours, skipped } = paletteColours(palettes.map((p) => resolve(here, p)));
const c = colours[palette];
if (!c) throw new Error(`no colours for the palette ${palette}${skipped.length ? ` (${skipped.join("; ")})` : ""}`);

const out = resolve(here, web);
const TMP = resolve(out, ".krystal-icons.svg");
function render(svg, w, h, to) {
  mkdirSync(dirname(to), { recursive: true });
  writeFileSync(TMP, svg);
  execFileSync("rsvg-convert", ["-w", String(w), "-h", String(h), TMP, "-o", to]);
}
const icon = (name) => resolve(out, "icons", name);
const MARK = markSvg(mark, c);

// The favicon is the vector, and the 32px PNG is for a browser that takes none.
mkdirSync(resolve(out, "icons"), { recursive: true });
writeFileSync(icon("icon.svg"), MARK + "\n");
render(MARK, 32, 32, icon("icon-32.png"));
// `any`, and Safari's home-screen icons.
for (const px of [192, 512]) render(MARK, px, px, icon(`icon-${px}.png`));
for (const px of [152, 167, 180]) render(MARK, px, px, icon(`apple-touch-icon-${px}.png`));
// `maskable`: the tile is a flat fill, so it survives any crop a launcher makes, and the glyph sits well
// inside the 80% safe circle, so the maskable icon is the same drawing.
render(MARK, 512, 512, icon("icon-maskable-512.png"));

// The launch images: the canvas with the tile centred at 90 points, the size the page's splash draws.
const tile = Buffer.from(MARK).toString("base64");
for (const size of LAUNCH_SIZES) {
  const [w, h, s] = [size[0] * size[2], size[1] * size[2], 90 * size[2]];
  render(
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`
    + `<rect width="${w}" height="${h}" fill="${c.canvas}"/>`
    + `<image x="${(w - s) / 2}" y="${(h - s) / 2}" width="${s}" height="${s}" xlink:href="data:image/svg+xml;base64,${tile}"/></svg>`,
    w, h, resolve(out, "splash", launchImage(size)));
}
console.log(`wrote the icons and ${LAUNCH_SIZES.length} launch images to ${out}, in ${palette}`);

// The Android launcher icon's layers: the glyph as a vector drawable on an adaptive icon's 108dp
// layer, over the ground as a colour.
const argb = (hex) => "#FF" + hex.slice(1);
// The glyph on an adaptive icon's 108dp layer, 33dp across: near its share of the web's tile, of the
// 72dp a launcher shows, and well inside the middle two thirds every launcher keeps.
const scale = 33 / 24;
const offset = 54 - 12 * scale;
const writeIn = (res) => (rel, text) => {
  mkdirSync(dirname(resolve(res, rel)), { recursive: true });
  writeFileSync(resolve(res, rel), text);
};
const foreground = (ink, of) => {
  const paths = mark.map((p) => {
    const d = androidPathData(typeof p === "string" ? p : p.d);
    const fill = typeof p === "object" && p.fill ? ` android:fillColor="${argb(ink)}"` : "";
    return `    <path${fill} android:strokeColor="${argb(ink)}" android:strokeWidth="${STROKE}" android:strokeLineCap="round" android:strokeLineJoin="round"\n        android:pathData="${d}" />`;
  }).join("\n");
  return `<?xml version="1.0" encoding="utf-8"?>
<!-- Written by krystal-icons from the site's identity: its glyph in the accent of ${of}. -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">
  <group android:scaleX="${+scale.toFixed(4)}" android:scaleY="${+scale.toFixed(4)}" android:translateX="${+offset.toFixed(4)}" android:translateY="${+offset.toFixed(4)}">
${paths}
  </group>
</vector>
`;
};
const adaptive = (suffix) => `<?xml version="1.0" encoding="utf-8"?>
<!-- Written by krystal-icons: a launcher icon, and the splash Android draws from it while the app
     starts; the glyph alone is the themed icon Android draws in the person's colours. -->
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
  <background android:drawable="@color/icon_background${suffix}" />
  <foreground android:drawable="@drawable/icon_foreground${suffix}" />
  <monochrome android:drawable="@drawable/icon_foreground${suffix}" />
</adaptive-icon>
`;
const groundColour = (ground, of, says) => `<?xml version="1.0" encoding="utf-8"?>
<resources>
  <!-- Written by krystal-icons: the accent's tint over the canvas of ${of}, ${says} -->
  <color name="icon_background">${argb(ground)}</color>
</resources>
`;

if (android) {
  const res = resolve(here, android);
  const write = writeIn(res);
  write("drawable/icon_foreground.xml", foreground(c.ink, palette));
  write("values/colors.xml", groundColour(c.ground, palette, `the ground of the icon,
       of the splash Android draws from it and of the window the site opens into.`));
  write("mipmap-anydpi/icon.xml", adaptive(""));

  // With `androidPalettes`, an icon per palette the site offers as well, `icon_<palette>`, which the
  // TKS shell makes a launcher entry each and switches to the palette the page shows; `icon_default`
  // names the one a fresh install shows. Without it, none, and a run removes any an earlier one wrote.
  const entry = (id) => id.replace(/-/g, "_");
  for (const [dir, pattern] of [["mipmap-anydpi", /^icon_[a-z0-9_]+\.xml$/], ["drawable", /^icon_foreground_[a-z0-9_]+\.xml$/], ["values", /^icon_palettes\.xml$/]]) {
    if (!existsSync(resolve(res, dir))) continue;
    for (const f of readdirSync(resolve(res, dir))) if (pattern.test(f)) rmSync(resolve(res, dir, f));
  }
  if (identity.androidPalettes) {
    const ids = themeConfig().ids.filter((id) => colours[id]);
    for (const id of ids) {
      write(`drawable/icon_foreground_${entry(id)}.xml`, foreground(colours[id].ink, id));
      write(`mipmap-anydpi/icon_${entry(id)}.xml`, adaptive("_" + entry(id)));
    }
    write("values/icon_palettes.xml", `<?xml version="1.0" encoding="utf-8"?>
<!-- Written by krystal-icons: each palette's icon ground, and the palette a fresh install's icon is in. -->
<resources>
  <string name="icon_default" translatable="false">${entry(palette)}</string>
${ids.map((id) => `  <color name="icon_background_${entry(id)}">${argb(colours[id].ground)}</color>`).join("\n")}
</resources>
`);
    console.log(`wrote the launcher icon and one for each of ${ids.length} palettes to ${res}`);
  } else {
    console.log(`wrote the launcher icon to ${res}`);
  }
}

if (tv) {
  const res = resolve(here, tv);
  const write = writeIn(res);
  // The launcher icon as Android TV's guidelines ask: adaptive, the ground and the glyph as its two
  // layers and no monochrome one (a television draws no themed icons), with the tile as PNGs at
  // 160 and 320 px for a television older than adaptive icons.
  write("drawable/icon_foreground.xml", foreground(c.ink, palette));
  write("values/colors.xml", groundColour(c.ground, palette, "the ground of the launcher icon."));
  write("mipmap-anydpi-v26/icon.xml", `<?xml version="1.0" encoding="utf-8"?>
<!-- Written by krystal-icons: the television app's launcher icon. -->
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
  <background android:drawable="@color/icon_background" />
  <foreground android:drawable="@drawable/icon_foreground" />
</adaptive-icon>
`);
  for (const [dpi, px] of [["xhdpi", 160], ["xxxhdpi", 320]]) render(MARK, px, px, resolve(res, `mipmap-${dpi}`, "icon.png"));
  // The banner a television's home row shows: the tile above the name, centred on the canvas. The name
  // is set in Inter, the package's typeface, which rsvg-convert takes from the machine's installed fonts
  // (it cannot shape the package's own woff2 files), so a machine without it stops here rather than
  // drawing the name in a substitute.
  const face = execFileSync("fc-match", ["-f", "%{family}", "Inter:bold"], { encoding: "utf8" });
  if (!face.split(",").includes("Inter")) throw new Error(`the television banner needs the Inter font installed (fc-match gives ${face})`);
  const [w, h] = [640, 360];
  const side = 150;
  const top = 64;
  const label = name.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const banner = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`
    + `<rect width="${w}" height="${h}" fill="${c.canvas}"/>`
    + `<clipPath id="tile"><rect x="${(w - side) / 2}" y="${top}" width="${side}" height="${side}" rx="${side * 0.22}"/></clipPath>`
    + `<image clip-path="url(#tile)" x="${(w - side) / 2}" y="${top}" width="${side}" height="${side}" xlink:href="data:image/svg+xml;base64,${tile}"/>`
    + `<text x="${w / 2}" y="${top + side + 70}" text-anchor="middle" font-family="Inter" font-weight="700" font-size="60" fill="${c.text}">${label}</text></svg>`;
  for (const [dpi, scale] of [["xhdpi", 0.5], ["xxxhdpi", 1]]) {
    render(banner, w * scale, h * scale, resolve(res, `mipmap-${dpi}`, "banner.png"));
  }
  console.log(`wrote the television icon and banner to ${res}`);
}

rmSync(TMP, { force: true });
