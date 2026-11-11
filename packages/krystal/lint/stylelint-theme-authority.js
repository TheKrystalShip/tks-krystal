// stylelint-theme-authority.js — the rule behind `krystal/theme-authority`: a custom property a palette
// owns (see theme-tokens.js) is given a value only in a palette sheet, a `[data-theme="<id>"]` block, which
// is how a site adds a palette. Any other rule that sets one re-values what the person's palette defines.
import stylelint from "stylelint";
import { isArtInk, isThemeToken } from "./theme-tokens.js";

export const ruleName = "krystal/theme-authority";
export const messages = stylelint.utils.ruleMessages(ruleName, {
  rejected: (prop) => `${prop} belongs to the palette: it takes its value in a [data-theme="<id>"] block, never in a component's or a page's rule`,
});

const PALETTE = /^(?::root|html)?\[data-theme=(?:"[^"]+"|'[^']+')\](?:\[data-[\w-]+\])*$/;
const BASE = /^(?::root|html)$/;

/** A rule is a palette block when every selector of it is a `[data-theme="<id>"]` scope. */
const inPalette = (rule) => rule.selectors.every((s) => PALETTE.test(s.trim()));

const rule = (primary) => (root, result) => {
  if (!primary) return;
  root.walkDecls(/^--/, (decl) => {
    if (!isThemeToken(decl.prop) || isArtInk(decl.value)) return;
    const parent = decl.parent;
    if (parent?.type === "rule" && inPalette(parent)) return;
    if (parent?.type === "rule" && parent.selectors.every((s) => BASE.test(s.trim())) && decl.source?.input.file && /[\\/]tokens\.css$/.test(decl.source.input.file)) return;
    stylelint.utils.report({ ruleName, result, node: decl, message: messages.rejected(decl.prop), word: decl.prop });
  });
};
rule.ruleName = ruleName;
rule.messages = messages;

export default stylelint.createPlugin(ruleName, rule);
