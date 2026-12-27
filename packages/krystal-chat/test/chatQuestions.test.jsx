import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ChatThread } from "@thekrystalship/krystal-chat";
import { assistantSays } from "../src/lib/acpSays.js";
import { play } from "./play.js";

afterEach(cleanup);

const says = assistantSays("t1");
const asked = () => play([says.questioned("q1", [
  { question: "Which kind of film tonight?", header: "Genre", multiple: false, custom: true, options: [{ label: "Thriller", description: "Tense, short." }, { label: "Comedy" }] },
  { question: "Which decade?", multiple: true, custom: false, options: [{ label: "1980s" }, { label: "1990s" }] },
]), says.ended()]);

describe("questions the assistant puts to the person", () => {
  it("are answered together: one choice, several, and the person's own words where they are taken", () => {
    const onAnswer = vi.fn();
    render(<ChatThread messages={asked()} onAnswer={onAnswer} />);
    expect(screen.getAllByRole("radio")).toHaveLength(2);
    expect(screen.getAllByRole("checkbox")).toHaveLength(2);
    const send = () => screen.getByRole("button", { name: /Send answers/ });
    expect(send().disabled).toBe(true);

    fireEvent.click(screen.getAllByRole("radio")[0]);
    screen.getAllByRole("checkbox").forEach((box) => fireEvent.click(box));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "nothing gory" } });
    fireEvent.click(send());
    expect(onAnswer.mock.calls[0][1]).toEqual([
      expect.objectContaining({ header: "Genre", question: "Which kind of film tonight?", labels: ["Thriller"], text: "nothing gory" }),
      expect.objectContaining({ question: "Which decade?", labels: ["1980s", "1990s"] }),
    ]);
  });

  it("are plain text once the person has said something else", () => {
    render(<ChatThread messages={[...asked(), { role: "user", content: "Comedy" }]} onAnswer={() => {}} />);
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
    expect(screen.getByText(/Which kind of film tonight\?/)).toBeTruthy();
  });
});
