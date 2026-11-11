import { describe, expect, it } from "vitest";
import { Linter } from "eslint";
import stylelint from "stylelint";
import eslintConfig from "../lint/eslint.js";
import stylelintConfig from "../lint/stylelint.js";
import { sourceProblems, styleProblems } from "../../../scripts/check-theme-authority.mjs";

const lintJs = (code) => new Linter({ configType: "flat" })
  .verify(code, [...eslintConfig, { languageOptions: { sourceType: "module" } }])
  .map((m) => m.message);
const lintCss = async (code) => (await stylelint.lint({ code, config: stylelintConfig, codeFilename: "site.css" }))
  .results[0].warnings.map((w) => w.text);

describe("the repository check", () => {
  it("fails a source that sets data-theme or takes a palette prop", () => {
    expect(sourceProblems("packages/krystal/src/components/X.jsx", '<div data-theme="dark" />')).toHaveLength(1);
    expect(sourceProblems("packages/krystal/src/components/X.jsx", " * @property {string} [theme] A palette.")).toHaveLength(1);
    expect(sourceProblems("packages/krystal/src/components/X.jsx", "<div {...rest} data-theme={undefined} />")).toHaveLength(0);
    expect(sourceProblems("packages/krystal/src/components/ThemePicker.jsx", '<span data-theme={theme} />')).toHaveLength(0);
  });

  it("fails a rule that re-values a palette token outside tokens.css, and allows a palette block", () => {
    expect(styleProblems("packages/krystal/styles/x.css", ".k-x { --canvas: #000; --r-sm: 2px; --edge: none; }")).toHaveLength(3);
    expect(styleProblems("packages/krystal/styles/x.css", ".k-x { --fg-1: var(--art-fg-1); --local: 1px; }")).toHaveLength(0);
    expect(styleProblems("packages/krystal/styles/x.css", '[data-theme="harbour"] { --canvas: #000; }')).toHaveLength(0);
    expect(styleProblems("packages/krystal/styles/tokens.css", ":root { --canvas: #000; }")).toHaveLength(0);
  });

});

describe("the site lint configs", () => {
  it("refuse a data-theme or palette attribute in JSX and on an element", () => {
    expect(lintJs('const a = <div data-theme="dark" />;').some((m) => /palette is the authority/.test(m))).toBe(true);
    expect(lintJs('const a = <Drawer theme="dark" />;').some((m) => /palette is the authority/.test(m))).toBe(true);
    expect(lintJs('el.setAttribute("data-theme", "dark");').some((m) => /palette is the authority/.test(m))).toBe(true);
    expect(lintJs('const a = <div className="x" />;')).toEqual([]);
  });

  it("refuse an inline style that sets a palette token", () => {
    expect(lintJs('const a = <div style={{ "--canvas": "red" }} />;').some((m) => /palette owns/.test(m))).toBe(true);
    expect(lintJs('const a = <div style={{ "--kc-poster": "1" }} />;')).toEqual([]);
  });

  it("refuse a rule outside a palette sheet that sets a palette token, and allow the palette block", async () => {
    expect((await lintCss(".queue { --surface-1: red; }")).some((t) => /belongs to the palette/.test(t))).toBe(true);
    expect((await lintCss(":root { --r-sm: 2px; }")).some((t) => /belongs to the palette/.test(t))).toBe(true);
    expect((await lintCss(".queue { --kc-surface: var(--surface-1); }")).some((t) => /belongs to the palette/.test(t))).toBe(false);
    expect((await lintCss('[data-theme="crimson"] { --surface-1: #101010; }')).some((t) => /belongs to the palette/.test(t))).toBe(false);
  });
});
