import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AssistantProfile, Chat } from "@thekrystalship/krystal-chat";

const FIELDS = [
  { key: "name", label: "What to call you", type: "text", group: "core", question: "What should I call you?" },
  { key: "answers", label: "How you want answers", type: "choice", group: "core", options: ["short", "detailed"] },
  { key: "birthday", label: "Birthday", type: "date", group: "core" },
  { key: "people", label: "People close to you", type: "people", group: "core" },
  { key: "diet", label: "Diet", type: "text" },
];
const FACTS = [
  { key: "name", value: "Ana", writtenAt: "2026-11-01T10:00:00Z", plugin: "galley" },
  { key: "people", entries: [{ name: "Bea", relation: "sister" }], writtenAt: "2026-11-01T10:00:00Z", plugin: "galley" },
];

function fakeClient(over = {}) {
  return {
    profile: vi.fn(() => Promise.resolve({ fields: FIELDS, facts: FACTS })),
    writeProfileField: vi.fn((key, write) => Promise.resolve({ key, ...write })),
    clearProfileField: vi.fn(() => Promise.resolve(null)),
    ...over,
  };
}

// A field's label also holds its hint, so a field is found by where its label begins.
const field = (label) => screen.getByLabelText(new RegExp("^" + label));

async function drawn(client) {
  render(<AssistantProfile client={client} />);
  await screen.findByDisplayValue("Ana");
}

describe("AssistantProfile", () => {
  it("draws each field with the control of its type, holding what it holds", async () => {
    await drawn(fakeClient());
    expect(screen.getByText("The basics")).toBeTruthy();
    expect(screen.getByText("For this assistant")).toBeTruthy();
    expect(field("What to call you").value).toBe("Ana");
    const choice = field("How you want answers");
    expect(choice.tagName).toBe("SELECT");
    expect([...choice.options].map((o) => o.value)).toEqual(["", "short", "detailed"]);
    expect(screen.getByLabelText("People close to you, 1, name").value).toBe("Bea");
    expect(screen.getByLabelText("People close to you, 1, relation").value).toBe("sister");
    expect(screen.getByRole("button", { name: "Save" }).disabled).toBe(true);
  });

  it("writes only the fields that changed, a value as a value and a list as its entries", async () => {
    const client = fakeClient();
    await drawn(client);
    fireEvent.change(field("What to call you"), { target: { value: "Ana M" } });
    fireEvent.change(field("How you want answers"), { target: { value: "short" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    fireEvent.change(screen.getByLabelText("People close to you, 2, name"), { target: { value: "Carl" } });
    fireEvent.change(screen.getByLabelText("People close to you, 2, birthday"), { target: { value: "03-04" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText("Saved");
    expect(client.writeProfileField).toHaveBeenCalledTimes(3);
    expect(client.writeProfileField).toHaveBeenCalledWith("name", { value: "Ana M" });
    expect(client.writeProfileField).toHaveBeenCalledWith("answers", { value: "short" });
    expect(client.writeProfileField).toHaveBeenCalledWith("people", {
      entries: [{ name: "Bea", relation: "sister" }, { name: "Carl", birthday: "03-04" }],
    });
    expect(client.clearProfileField).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Save" }).disabled).toBe(true);
  });

  it("clears a field the person emptied, and an entry they removed from a list", async () => {
    const client = fakeClient();
    await drawn(client);
    fireEvent.change(field("What to call you"), { target: { value: "  " } });
    fireEvent.click(screen.getByRole("button", { name: "Remove people close to you 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText("Saved");
    expect(client.clearProfileField).toHaveBeenCalledWith("name");
    expect(client.clearProfileField).toHaveBeenCalledWith("people");
    expect(client.writeProfileField).not.toHaveBeenCalled();
    expect(field("What to call you").value).toBe("");
  });

  it("keeps a refused field open with the assistant's sentence and keeps what it accepted", async () => {
    const client = fakeClient({
      writeProfileField: vi.fn((key, write) => (key === "birthday"
        ? Promise.reject(Object.assign(new Error("x"), { userMessage: "A date is yyyy-MM-dd." }))
        : Promise.resolve({ key, ...write }))),
    });
    await drawn(client);
    fireEvent.change(field("What to call you"), { target: { value: "Ana M" } });
    fireEvent.change(field("Birthday"), { target: { value: "soon" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText("A date is yyyy-MM-dd.");
    expect(screen.queryByText("Saved")).toBeNull();
    expect(field("Birthday").value).toBe("soon");
    // The name is what stands now, so only the birthday is still to save.
    fireEvent.change(field("Birthday"), { target: { value: "2000-03-04" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(client.writeProfileField).toHaveBeenCalledTimes(3));
    expect(client.writeProfileField.mock.calls.filter((c) => c[0] === "name")).toHaveLength(1);
  });

  it("reverts to what stands", async () => {
    await drawn(fakeClient());
    fireEvent.change(field("What to call you"), { target: { value: "Zed" } });
    fireEvent.click(screen.getByRole("button", { name: "Revert" }));
    expect(field("What to call you").value).toBe("Ana");
  });

  it("says why when the profile cannot be read, and draws the unavailable node with no client", async () => {
    render(<AssistantProfile client={fakeClient({ profile: () => Promise.reject(Object.assign(new Error("x"), { userMessage: "No profile here." })) })} />);
    await screen.findByText("No profile here.");
    render(<AssistantProfile client={null} unavailable={<p>Not reachable</p>} />);
    expect(screen.getByText("Not reachable")).toBeTruthy();
  });
});

describe("Chat's About you", () => {
  const render_ = (client) => render(
    <Chat docked user={{ userId: "p" + Math.random() }} assistantHost={{ id: "a", name: "Assistant" }} clientFor={() => client} authed />,
  );
  const withHealth = (client) => new Proxy({ health: () => Promise.resolve({ status: "ok", registered: true }), ...client }, {
    get: (t, prop) => (prop in t ? t[prop] : ["declines", "then", "profile"].includes(prop) ? undefined : () => new Promise(() => {})),
  });

  it("is offered beside Memory when the client reads a profile, and opens in the conversation's place", async () => {
    render_(withHealth(fakeClient()));
    fireEvent.click(screen.getByRole("button", { name: "Options" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "About you" }));
    await screen.findByDisplayValue("Ana");
    expect(within(document.querySelector(".k-chat-head")).getByText("About you")).toBeTruthy();
    expect(document.querySelector(".k-chat-composer").hidden).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.queryByDisplayValue("Ana")).toBeNull();
  });

  it("is not offered by a client with no profile calls", async () => {
    render_(withHealth({}));
    fireEvent.click(screen.getByRole("button", { name: "Options" }));
    await screen.findByRole("menuitem", { name: "Memory" });
    expect(screen.queryByRole("menuitem", { name: "About you" })).toBeNull();
  });
});
