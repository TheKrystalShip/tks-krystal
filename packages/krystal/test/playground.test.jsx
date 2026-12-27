// The documentation finds its examples by name, and a name that is wrong shows only when somebody opens the page.
import { describe, expect, it } from "vitest";
import * as builtIn from "../../../playground/examples.jsx";
import { BUILT_IN } from "../../../playground/docs/AllView.jsx";
import { EXAMPLES } from "../../../playground/docs/examples.jsx";
import { GROUPS, PAGES } from "../../../playground/docs/pages.js";

describe("the documentation's pages", () => {
  it("name only examples that exist", () => {
    const missing = PAGES.flatMap((p) => p.examples.filter((key) => typeof EXAMPLES[key] !== "function").map((key) => p.id + ": " + key));
    expect(missing).toEqual([]);
  });

  it("stand in a group of the navigation", () => {
    expect(PAGES.filter((p) => !GROUPS.includes(p.group)).map((p) => p.id)).toEqual([]);
  });
});

describe("the page of every example, which the browser suites go through", () => {
  it("draws every example of examples.jsx", () => {
    const drawn = new Set(BUILT_IN.flatMap(([, , parts]) => parts));
    expect(Object.entries(builtIn).filter(([name, part]) => name.endsWith("Examples") && !drawn.has(part)).map(([name]) => name)).toEqual([]);
  });
});
