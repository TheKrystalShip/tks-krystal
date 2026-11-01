import { beforeEach, describe, expect, it } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createPathParser, createRouter } from "@thekrystalship/krystal";

const ROUTES = [
  { view: "home", pattern: "/" },
  { view: "items", pattern: "/items" },
  { view: "item", pattern: "/items/:id" },
  { view: "open", pattern: "/open", public: true },
];

const at = (to) => window.history.replaceState(null, "", to);

describe("createPathParser", () => {
  const parse = createPathParser(ROUTES);

  it("matches a literal path and keeps the query string", () => {
    const r = parse("/items?x=1");
    expect(r).toMatchObject({ view: "items", path: "/items", href: "/items?x=1", public: false });
    expect(r.query.get("x")).toBe("1");
  });

  it("reads a parameter, decoded, and drops a trailing slash", () => {
    expect(parse("/items/a%20b/")).toMatchObject({ view: "item", params: { id: "a b" }, path: "/items/a%20b" });
  });

  it("marks a public page", () => {
    expect(parse("/open").public).toBe(true);
  });

  it("keeps an unknown address as typed, notfound and public", () => {
    expect(parse("/nope?q=1")).toMatchObject({ view: "notfound", public: true, path: "/nope", href: "/nope?q=1" });
  });

  it("keeps a malformed escape as written", () => {
    expect(parse("/items/%E0%A4%A").params.id).toBe("%E0%A4%A");
  });
});

describe("createRouter", () => {
  beforeEach(() => at("/"));

  const make = (extra = {}) => createRouter({ parse: createPathParser(ROUTES), home: "/", ...extra });

  function Probe({ router }) {
    const route = router.useRoute();
    return (
      <div>
        <output data-testid="route">{route.view}|{route.move}|{route.href}</output>
        <a {...router.linkProps("/items")}>items</a>
      </div>
    );
  }

  it("opens on the address it loads at", () => {
    at("/items/7");
    const router = make();
    render(<Probe router={router} />);
    expect(screen.getByTestId("route").textContent).toBe("item|load|/items/7");
  });

  it("follows a link in place, pushing an entry", async () => {
    const router = make();
    render(<Probe router={router} />);
    await userEvent.click(screen.getByText("items"));
    expect(window.location.pathname).toBe("/items");
    expect(screen.getByTestId("route").textContent).toBe("items|push|/items");
  });

  it("leaves a modified click to the browser", async () => {
    const router = make();
    render(<Probe router={router} />);
    const link = screen.getByText("items");
    const e = new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true });
    link.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
    expect(window.location.pathname).toBe("/");
  });

  it("does not push the address it is already at", () => {
    const router = make();
    const before = window.history.length;
    router.navigate("/");
    expect(window.history.length).toBe(before);
  });

  it("replaces in place and reports the move", () => {
    const router = make();
    render(<Probe router={router} />);
    act(() => router.navigate("/items", { replace: true }));
    expect(screen.getByTestId("route").textContent).toBe("items|replace|/items");
  });

  it("goes to the fallback with replace when the page was opened directly", () => {
    const router = make();
    render(<Probe router={router} />);
    act(() => router.goBack("/open"));
    expect(screen.getByTestId("route").textContent).toBe("open|replace|/open");
  });

  it("goes back when this page pushed an entry", async () => {
    const router = make();
    render(<Probe router={router} />);
    act(() => router.navigate("/items"));
    act(() => router.goBack("/open"));
    await screen.findByText((_, el) => el?.tagName === "OUTPUT" && el.textContent === "home|pop|/");
  });

  it("rewrites an address to its canonical spelling on load and on navigate", () => {
    const canonical = (href) => href.replace(/^\/old/, "/items");
    at("/old");
    const router = make({ canonical });
    expect(window.location.pathname).toBe("/items");
    act(() => router.navigate("/old/3"));
    expect(window.location.pathname).toBe("/items/3");
  });

  it("gives every visit its own entry id", () => {
    const router = make();
    const seen = [];
    function Grab() { seen.push(router.useRoute().entry); return null; }
    render(<Grab />);
    act(() => router.navigate("/items"));
    act(() => router.navigate("/open", { replace: true }));
    expect(new Set(seen).size).toBe(2);
    expect(seen.at(-1)).toBe(seen.at(-2));
  });
});
