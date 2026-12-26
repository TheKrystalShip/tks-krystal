import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ChatForm } from "../src/chat/ChatForm.jsx";
import { ChatThread } from "../src/chat/ChatThread.jsx";
import { reduceTurnFrame, settleForm } from "../src/chat/conversation.js";
import { answerWords, contentOf, isReady, problemOf, siteOf, startValues } from "../src/chat/forms.js";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const FIELDS = [
  { name: "name", kind: "text", label: "Name", value: "staging" },
  { name: "port", kind: "number", label: "Port", min: 1024, max: 65535, whole: true },
  { name: "region", kind: "one", label: "Region", options: [{ value: "fra", label: "Frankfurt" }, { value: "par", label: "Paris" }] },
  { name: "day", kind: "day", label: "Goes live on", optional: true },
  { name: "data", kind: "yesno", label: "Copy the production data" },
];
const FORM = { role: "form", id: "f1", requestId: "f1", title: "Set up the staging deploy", state: "open", fields: FIELDS };
const PAGE = { role: "form", id: "p1", requestId: "p1", title: "Connect your GitHub account", state: "open", url: "https://github.com/login/device" };

describe("what a form holds", () => {
  it("starts with what the agent suggests, and a yes or no starts at no", () => {
    expect(startValues(FIELDS)).toEqual({ name: "staging", port: "", region: null, day: "", data: false });
  });

  it("says what is wrong with a value, and nothing of an empty one", () => {
    const [, port] = FIELDS;
    expect(problemOf(port, "")).toBeNull();
    expect(problemOf(port, "80")).toBe("Between 1024 and 65535");
    expect(problemOf(port, "80.5")).toBe("A whole number");
    expect(problemOf(port, "8080")).toBeNull();
    expect(problemOf({ name: "m", kind: "text", label: "Mail", format: "email" }, "ada")).toBe("An email address");
    expect(problemOf({ name: "s", kind: "several", label: "Some", min: 2 }, ["a"])).toBe("At least 2 of these");
  });

  it("is ready when what must be filled in is, and sends each value as its kind with the empty ones left out", () => {
    const values = { ...startValues(FIELDS), port: "8080" };
    expect(isReady(FIELDS, values)).toBe(false);
    const whole = { ...values, region: "fra" };
    expect(isReady(FIELDS, whole)).toBe(true);
    expect(contentOf(FIELDS, whole)).toEqual({ name: "staging", port: 8080, region: "fra", data: false });
    expect(answerWords(FIELDS, contentOf(FIELDS, whole))).toBe("staging · 8080 · Frankfurt · Copy the production data: no");
  });

  it("names a page's site, and none for an address that is no page", () => {
    expect(siteOf(PAGE.url)).toBe("github.com");
    expect(siteOf("javascript:alert(1)")).toBeNull();
    expect(siteOf("file:///etc/passwd")).toBeNull();
  });
});

describe("a form in the transcript", () => {
  const live = [{ role: "user", content: "deploy" }, { role: "assistant", content: "", live: true }];

  it("stands ahead of the answer being written, once, and is moved on by its reply", () => {
    const asked = { type: "form.asked", request: { requestId: "f1", message: "Set up the staging deploy", fields: FIELDS } };
    const once = reduceTurnFrame(live, asked);
    expect(once.map((m) => m.role)).toEqual(["user", "form", "assistant"]);
    expect(reduceTurnFrame(once, asked)).toHaveLength(3);
    const done = reduceTurnFrame(once, { type: "form.replied", requestId: "f1", action: "accept", content: { name: "staging" } });
    expect(done[1]).toMatchObject({ state: "accept", given: { name: "staging" } });
    expect(reduceTurnFrame(once, { type: "form.replied", requestId: "f1", action: "cancel" })[1].state).toBe("ended");
  });

  it("goes from opened to done for a page", () => {
    const opened = settleForm([PAGE], "p1", "opened");
    expect(opened[0].state).toBe("opened");
    expect(settleForm(opened, "p1", "done")[0].state).toBe("done");
  });
});

describe("the form's card", () => {
  it("cannot be sent until it is filled in, then sends what stands in it", async () => {
    const onAnswer = vi.fn(() => Promise.resolve());
    render(<ChatForm msg={FORM} assistantName="Claude Code" onAnswer={onAnswer} />);
    expect(screen.getByText("Claude Code is waiting for your answer")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Answer" }).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Port"), { target: { value: "8080" } });
    fireEvent.click(screen.getByRole("radio", { name: /Paris/ }));
    fireEvent.click(screen.getByRole("button", { name: "Answer" }));
    await waitFor(() => expect(onAnswer).toHaveBeenCalledWith(FORM, { action: "accept", content: { name: "staging", port: 8080, region: "par", data: false } }));
  });

  it("says why an answer did not go through, and keeps what was written", async () => {
    const onAnswer = vi.fn(() => Promise.reject(Object.assign(new Error(), { userMessage: "The agent has gone" })));
    render(<ChatForm msg={FORM} onAnswer={onAnswer} />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "blue" } });
    fireEvent.click(screen.getByRole("button", { name: "Decline" }));
    expect((await screen.findByRole("alert")).textContent).toBe("The agent has gone");
    expect(screen.getByLabelText("Name").value).toBe("blue");
  });

  it("opens a page without a way back to this one, tells the agent, and has no Decline once it is open", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const onAnswer = vi.fn(() => Promise.resolve());
    const { rerender } = render(<ChatForm msg={PAGE} onAnswer={onAnswer} />);
    fireEvent.click(screen.getByRole("button", { name: "Open github.com" }));
    expect(open).toHaveBeenCalledWith(PAGE.url, "_blank", "noopener,noreferrer");
    await waitFor(() => expect(onAnswer).toHaveBeenCalledWith(PAGE, { action: "accept" }));
    rerender(<ChatForm msg={{ ...PAGE, state: "opened" }} onAnswer={onAnswer} />);
    expect(screen.getByText("Waiting for github.com")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Decline" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Open again" }));
    expect(open).toHaveBeenCalledTimes(2);
    expect(onAnswer).toHaveBeenCalledTimes(1);
  });

  it("offers no way to open an address that is no page", () => {
    render(<ChatForm msg={{ ...PAGE, url: "javascript:alert(1)" }} onAnswer={() => {}} />);
    expect(screen.queryByRole("button", { name: /Open/ })).toBeNull();
    expect(screen.getByText("Its address cannot be opened")).toBeTruthy();
  });

  it("is one line once it is answered, and where nothing can answer it", () => {
    const { rerender } = render(<ChatForm msg={{ ...FORM, state: "accept", given: { name: "blue", data: true } }} onAnswer={() => {}} />);
    expect(screen.getByText("blue · Copy the production data: yes")).toBeTruthy();
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    rerender(<ChatForm msg={FORM} />);
    expect(screen.getByText("Ended before you answered")).toBeTruthy();
  });
});

describe("the answer a form holds up", () => {
  it("is not said to be thinking until the form is answered", () => {
    const live = { role: "assistant", content: "", live: true };
    const { rerender } = render(<ChatThread messages={[FORM, live]} onAnswerForm={() => {}} />);
    expect(screen.queryByText("Thinking")).toBeNull();
    rerender(<ChatThread messages={[{ ...FORM, state: "decline" }, live]} onAnswerForm={() => {}} />);
    expect(screen.getByText("Thinking")).toBeTruthy();
  });
});
