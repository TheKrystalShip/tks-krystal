import { describe, expect, it } from "vitest";
import { keepVoiceLines, voiceLine } from "../src/chat/voiceLines.js";

describe("the lines of a session that does not speak", () => {
  it("is an assistant message marked as a voice line", () => {
    const m = voiceLine("Yes or no?");
    expect(m).toMatchObject({ role: "assistant", content: "Yes or no?", voiceLine: true });
    expect(typeof m.ts).toBe("number");
  });

  it("returns to a conversation read again, where its time falls", () => {
    const line = { role: "assistant", content: "On it.", ts: 150, voiceLine: true };
    const read = [{ role: "user", content: "a", ts: 100 }, { role: "assistant", content: "b", ts: 200 }];
    expect(keepVoiceLines(read, [...read, line]).map((m) => m.content)).toEqual(["a", "On it.", "b"]);
    expect(keepVoiceLines(read, read)).toBe(read);
  });
});
