import { describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { RETRY_MS, useChatKnowledge } from "../src/chat/useChatKnowledge.js";

const section = (key, heading, extra = {}) => ({
  key, heading, text: "Check its status first.", group: "Factorio troubleshooting", draft: false, writtenBy: "assistant",
  writtenAt: "2026-12-07T10:00:00", confirmedAt: "2026-12-07T10:00:00", ...extra,
});
const draft = (key, heading, extra = {}) => section(key, heading, { draft: true, writeUp: "w1", confirmedAt: undefined, ...extra });

const A = section("kn-a", "Factorio: friends cannot join");
const B = section("kn-b", "Factorio: lag");
const WRITE_UP = { id: "w1", title: "Factorio Wiki", writtenAt: "2026-12-07T11:00:00", sections: [draft("kn-d1", "Factorio: desync")] };

const failure = (status, userMessage = "") => Object.assign(new Error(userMessage || "HTTP " + status), { status, userMessage });

// A promise the test settles when it chooses.
function deferred() {
  let resolve, reject;
  const promise = new Promise((a, b) => { resolve = a; reject = b; });
  return { promise, resolve, reject };
}

function fake({ sections = [A, B], writeUps = [WRITE_UP] } = {}) {
  return {
    knowledge: vi.fn(() => Promise.resolve({ sections: sections.slice(), maxWords: 300 })),
    knowledgeDrafts: vi.fn(() => Promise.resolve({ writeUps: writeUps.slice() })),
    writeKnowledge: vi.fn((key, w) => Promise.resolve(section(key, w.heading, { text: w.text, group: w.group || "Notes", writtenBy: "person" }))),
    deleteKnowledge: vi.fn(() => Promise.resolve(null)),
    confirmWriteUp: vi.fn(() => Promise.resolve({ sections: [A, B, section("kn-d1", "Factorio: desync")], maxWords: 300 })),
    discardWriteUp: vi.fn(() => Promise.resolve(null)),
  };
}

const hook = (client) => renderHook((props) => useChatKnowledge(props), { initialProps: { client } });

// Waits for the reads the hook began `nth` (from 1) to answer, with what they change applied.
const answered = (client, nth) => act(async () => {
  await Promise.allSettled([client.knowledge.mock.results[nth - 1].value, client.knowledgeDrafts.mock.results[nth - 1].value]);
});

async function read(client) {
  const rendered = hook(client);
  await waitFor(() => expect(rendered.result.current.loaded && rendered.result.current.manages !== null).toBe(true));
  return rendered;
}

describe("what is known of the knowledge", () => {
  it("is unknown until each read answers", async () => {
    const list = deferred();
    const drafts = deferred();
    const client = fake();
    client.knowledge.mockReturnValueOnce(list.promise);
    client.knowledgeDrafts.mockReturnValueOnce(drafts.promise);
    const { result } = hook(client);
    expect(result.current).toMatchObject({ loaded: false, manages: null, error: "", sections: [], writeUps: [] });

    await act(async () => { list.resolve({ sections: [A], maxWords: 300 }); await list.promise; });
    expect(result.current).toMatchObject({ loaded: true, manages: null, sections: [A], maxWords: 300 });

    await act(async () => { drafts.resolve({ writeUps: [WRITE_UP] }); await drafts.promise; });
    expect(result.current).toMatchObject({ manages: true, writeUps: [WRITE_UP] });
  });

  it("takes a 403 on the drafts for a person who does not manage it, and keeps that through a later failure", async () => {
    const client = fake();
    client.knowledgeDrafts.mockRejectedValueOnce(failure(403));
    const { result } = await read(client);
    expect(result.current).toMatchObject({ manages: false, writeUps: [] });

    client.knowledgeDrafts.mockRejectedValueOnce(failure(500));
    act(() => result.current.refresh());
    await answered(client, 2);
    expect(result.current.manages).toBe(false);
  });

  it("gives the read's error while the list is unknown, and the list once a read answers", async () => {
    const client = fake();
    client.knowledge.mockRejectedValueOnce(failure(502, "The assistant is restarting."));
    const { result } = hook(client);
    await waitFor(() => expect(result.current.error).toBe("The assistant is restarting."));
    expect(result.current).toMatchObject({ loaded: false, sections: [], manages: true });

    act(() => result.current.refresh());
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current).toMatchObject({ error: "", sections: [A, B] });
  });

  it("keeps the list it has when a later read fails", async () => {
    const client = fake();
    const { result } = await read(client);
    client.knowledge.mockRejectedValueOnce(failure(502, "The assistant is restarting."));
    act(() => result.current.refresh());
    await answered(client, 2);
    expect(result.current).toMatchObject({ loaded: true, error: "", sections: [A, B] });
  });

  it("holds no knowledge, managed by nobody, for an assistant without the routes", async () => {
    const client = fake();
    client.knowledge.mockRejectedValue(failure(404));
    client.knowledgeDrafts.mockRejectedValue(failure(404));
    const { result } = await read(client);
    expect(result.current).toMatchObject({ loaded: true, error: "", sections: [], manages: false, writeUps: [] });
  });

  it("asks again for the drafts a first read could not get, and for a list it could not read", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const list = deferred();
      const drafts = deferred();
      const client = fake();
      client.knowledge.mockReturnValueOnce(list.promise);
      client.knowledgeDrafts.mockReturnValueOnce(drafts.promise);
      const { result } = hook(client);
      await act(async () => {
        list.reject(failure(500));
        drafts.reject(failure(500));
        await Promise.allSettled([list.promise, drafts.promise]);
      });
      expect(result.current).toMatchObject({ loaded: false, manages: null, error: "HTTP 500" });
      expect(client.knowledgeDrafts).toHaveBeenCalledTimes(1);

      const second = [];
      client.knowledge.mockImplementationOnce(() => { const p = Promise.resolve({ sections: [A], maxWords: 300 }); second.push(p); return p; });
      client.knowledgeDrafts.mockImplementationOnce(() => { const p = Promise.resolve({ writeUps: [WRITE_UP] }); second.push(p); return p; });
      await act(async () => { vi.advanceTimersByTime(RETRY_MS); });
      await act(async () => { await Promise.all(second); });
      expect(result.current).toMatchObject({ loaded: true, manages: true, error: "", sections: [A], writeUps: [WRITE_UP] });
    } finally {
      vi.useRealTimers();
    }
  });

  it("starts unknown with another client, whatever the one before held", async () => {
    const first = fake();
    const { result, rerender } = await read(first);
    expect(result.current).toMatchObject({ manages: true, sections: [A, B] });

    const list = deferred();
    const drafts = deferred();
    const second = fake({ sections: [], writeUps: [] });
    second.knowledge.mockReturnValueOnce(list.promise);
    second.knowledgeDrafts.mockReturnValueOnce(drafts.promise);
    rerender({ client: second });
    expect(result.current).toMatchObject({ loaded: false, manages: null, sections: [], writeUps: [], error: "" });

    await act(async () => {
      list.reject(failure(500, "Down."));
      drafts.reject(failure(500));
      await Promise.allSettled([list.promise, drafts.promise]);
    });
    expect(result.current).toMatchObject({ loaded: false, manages: null, sections: [], writeUps: [], error: "Down." });
  });
});

describe("a change to the knowledge", () => {
  it("is not overwritten by a read that began before it", async () => {
    const client = fake();
    const { result } = await read(client);

    const staleList = deferred();
    const staleDrafts = deferred();
    client.knowledge.mockReturnValueOnce(staleList.promise);
    client.knowledgeDrafts.mockReturnValueOnce(staleDrafts.promise);
    act(() => result.current.refresh());
    await waitFor(() => expect(client.knowledgeDrafts).toHaveBeenCalledTimes(2));

    await act(async () => { await result.current.confirm("w1"); });
    expect(result.current.sections.map((s) => s.key)).toEqual(["kn-a", "kn-b", "kn-d1"]);
    expect(result.current.writeUps).toEqual([]);

    // The reads that began before the confirm answer with what it replaced; what the assistant holds now is asked again.
    client.knowledge.mockResolvedValue({ sections: [A, B, section("kn-d1", "Factorio: desync")], maxWords: 300 });
    client.knowledgeDrafts.mockResolvedValue({ writeUps: [] });
    await act(async () => {
      staleList.resolve({ sections: [A, B], maxWords: 300 });
      staleDrafts.resolve({ writeUps: [WRITE_UP] });
      await Promise.all([staleList.promise, staleDrafts.promise]);
    });
    expect(result.current.sections.map((s) => s.key)).toEqual(["kn-a", "kn-b", "kn-d1"]);
    expect(result.current.writeUps).toEqual([]);
    await waitFor(() => expect(client.knowledgeDrafts).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(client.knowledge).toHaveBeenCalledTimes(3));
    expect(result.current.writeUps).toEqual([]);
  });

  it("reads the lists again when the write-up to confirm is not there, and says the refusal", async () => {
    const client = fake();
    const { result } = await read(client);
    client.confirmWriteUp.mockRejectedValueOnce(failure(404, "No write-up with that id waits for confirmation."));
    client.knowledgeDrafts.mockResolvedValue({ writeUps: [] });
    let refused = null;
    await act(async () => { await result.current.confirm("w1").catch((e) => { refused = e; }); });
    expect(refused.userMessage).toBe("No write-up with that id waits for confirmation.");
    await waitFor(() => expect(result.current.writeUps).toEqual([]));
    expect(client.knowledgeDrafts).toHaveBeenCalledTimes(2);
  });

  it("counts a section that is already gone as deleted, and reads the lists again", async () => {
    const client = fake();
    const { result } = await read(client);
    client.deleteKnowledge.mockRejectedValueOnce(failure(404, "No such section."));
    client.knowledge.mockResolvedValue({ sections: [B], maxWords: 300 });
    await act(async () => { await result.current.remove("kn-a"); });
    expect(client.knowledge).toHaveBeenCalledTimes(2);
    await answered(client, 2);
    expect(result.current.sections.map((s) => s.key)).toEqual(["kn-b"]);
  });

  it("keeps a section whose delete is refused", async () => {
    const client = fake();
    const { result } = await read(client);
    client.deleteKnowledge.mockRejectedValueOnce(failure(403, "You may not manage the assistant's knowledge."));
    let refused = null;
    await act(async () => { await result.current.remove("kn-a").catch((e) => { refused = e; }); });
    expect(refused.status).toBe(403);
    expect(result.current.sections.map((s) => s.key)).toEqual(["kn-a", "kn-b"]);
  });

  it("counts a write-up that is already gone as discarded, and reads the lists again", async () => {
    const client = fake();
    const { result } = await read(client);
    client.discardWriteUp.mockRejectedValueOnce(failure(404));
    client.knowledgeDrafts.mockResolvedValue({ writeUps: [] });
    await act(async () => { await result.current.discard("w1"); });
    expect(client.knowledgeDrafts).toHaveBeenCalledTimes(2);
    await answered(client, 2);
    expect(result.current.writeUps).toEqual([]);
  });

  it("writes a new section as a creation, under the next free key when the assistant holds the first", async () => {
    const client = fake();
    const { result } = await read(client);
    // Another person wrote a section under the same key after this page read the list.
    const theirs = section("kn-factorio-saves", "Factorio: saves");
    client.writeKnowledge.mockRejectedValueOnce(failure(409, "A section stands under that key."));
    client.knowledge.mockResolvedValue({ sections: [A, B, theirs], maxWords: 300 });

    let saved = null;
    await act(async () => { saved = await result.current.add({ heading: "Factorio: saves", text: "They are in the saves folder." }); });
    expect(client.writeKnowledge.mock.calls.map((c) => [c[0], c[1].create])).toEqual([
      ["kn-factorio-saves", true], ["kn-factorio-saves-2", true],
    ]);
    expect(saved.key).toBe("kn-factorio-saves-2");
    expect(result.current.sections.map((s) => s.key).sort()).toEqual(["kn-a", "kn-b", "kn-factorio-saves", "kn-factorio-saves-2"]);
  });

  it("does not try a third key", async () => {
    const client = fake();
    const { result } = await read(client);
    client.writeKnowledge.mockRejectedValue(failure(409, "A section stands under that key."));
    let refused = null;
    await act(async () => { await result.current.add({ heading: "Factorio: saves", text: "x" }).catch((e) => { refused = e; }); });
    expect(refused.status).toBe(409);
    expect(client.writeKnowledge).toHaveBeenCalledTimes(2);
  });

  it("reads the drafts again after a draft's source is saved, since it is every draft's of the write-up", async () => {
    const client = fake();
    const { result } = await read(client);
    const source = { address: "https://wiki.factorio.com/Multiplayer", licence: "CC BY-NC-SA 3.0" };
    client.writeKnowledge.mockImplementationOnce((key, w) => Promise.resolve(draft(key, w.heading, { source: { title: "Factorio Wiki", ...w.source } })));
    await act(async () => { await result.current.write("kn-d1", { heading: "Factorio: desync", text: "x", source }); });
    expect(client.knowledgeDrafts).toHaveBeenCalledTimes(2);
    await answered(client, 2);

    client.writeKnowledge.mockImplementationOnce((key, w) => Promise.resolve(draft(key, w.heading, { out: true })));
    await act(async () => { await result.current.write("kn-d1", { heading: "Factorio: desync", text: "x", out: true }); });
    expect(result.current.writeUps[0].sections[0].out).toBe(true);
    expect(client.knowledgeDrafts).toHaveBeenCalledTimes(2);
  });
});
