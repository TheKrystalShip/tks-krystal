import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AssistantPermissions } from "@thekrystalship/krystal-chat";

afterEach(cleanup);

const LIST = {
  rules: [{ permission: "shell", pattern: "*", action: "ask", title: "Run commands" }],
  approvals: [],
  always: [
    { rule: "push", title: "Push to a remote", folder: "/srv/work/tks-toolbox", asks: true },
    { rule: "publish", title: "Publish a package", asks: true },
  ],
};
const client = (setAlwaysAsk = vi.fn(() => Promise.resolve(null))) => ({ permissions: () => Promise.resolve(LIST), setAlwaysAsk });
const rowOf = (title) => screen.getByText(title).closest(".k-settings-row");

describe("what the assistant may do", () => {
  it("lists the commands that always ask, a push with a switch for its project", async () => {
    const c = client();
    render(<AssistantPermissions client={c} />);
    const push = await screen.findByRole("switch", { name: "Ask before a push in tks-toolbox" });
    expect(push.getAttribute("aria-checked")).toBe("true");
    expect(rowOf("Push to a remote").textContent).toContain("Ask in tks-toolbox");
    expect(rowOf("Publish a package").textContent).toContain("Asks you");
    expect(screen.getAllByRole("switch")).toHaveLength(1);

    await act(async () => { fireEvent.click(push); });
    expect(c.setAlwaysAsk).toHaveBeenCalledWith("push", false);
    expect(push.getAttribute("aria-checked")).toBe("false");
  });

  it("puts the switch back and says why when the change does not go through", async () => {
    render(<AssistantPermissions client={client(() => Promise.reject(Object.assign(new Error("no"), { userMessage: "Not now." })))} />);
    const push = await screen.findByRole("switch", { name: "Ask before a push in tks-toolbox" });
    await act(async () => { fireEvent.click(push); });
    expect(push.getAttribute("aria-checked")).toBe("true");
    expect(screen.getByText("Not now.")).toBeTruthy();
  });

  it("says what the open conversation allows, which none of the others follows", async () => {
    render(<AssistantPermissions client={client()} here={[{ permission: "*", title: "", allowed: true }]} />);
    await screen.findByText("Run commands");
    expect(rowOf("Run commands").textContent).toContain("Allowed here");
    expect(rowOf("Publish a package").textContent).toContain("Asks you");
  });
});
