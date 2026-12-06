import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AssistantModels } from "../src/assistant/AssistantModels.jsx";

afterEach(() => cleanup());

const LIVE = {
  jobs: [
    { job: "language", plugin: "llama.cpp", model: "gemma4:12b", available: true },
    { job: "embedding", plugin: "host", model: "embeddinggemma-2-q8_0", available: true },
    { job: "image-reader", plugin: "language-model", model: "gemma4:12b", available: true },
    { job: "image-generator", plugin: "tks-vision", available: false, reason: "Needs 2,114 MiB; the card has 1,664 beside the models it always holds." },
    { job: "speech-recognition", plugin: "tks-voice" },
    { job: "voice", plugin: "tks-voice" },
    { job: "music-generator", plugin: "none", available: false },
    { job: "lights", plugin: "x", available: false, reason: "The daemon is down." },
  ],
  card: {
    capacityMiB: 11928, headroomMiB: 128,
    tenants: [
      { id: "model-server", policy: "resident", budgetMiB: 10136, heldMiB: 10136 },
      { id: "voice", policy: "queued", budgetMiB: 1488, heldMiB: 0 },
      { id: "vision", policy: "queued", budgetMiB: 2114, heldMiB: 0 },
      { id: "embedding", policy: "queued", budgetMiB: 544, heldMiB: 544 },
    ],
  },
};

const rowOf = (name) => screen.getByRole("rowheader", { name }).closest("tr");

describe("AssistantModels", () => {
  it("shows unavailable when there is no client", () => {
    render(<AssistantModels client={null} unavailable={<p>Nothing here</p>} />);
    expect(screen.getByText("Nothing here")).toBeTruthy();
  });

  it("names each job in plain words with what fills it and its status now", async () => {
    render(<AssistantModels client={{ models: vi.fn(() => Promise.resolve(LIVE)) }} />);
    await screen.findByRole("rowheader", { name: "Language model" });
    expect(within(rowOf("Language model")).getByText("Available")).toBeTruthy();
    expect(within(rowOf("Language model")).getByText("gemma4:12b")).toBeTruthy();
    expect(within(rowOf("Image generator")).getByText("Doesn't fit")).toBeTruthy();
    expect(within(rowOf("Image generator")).getByText(/Needs 2,114 MiB/)).toBeTruthy();
    // A job with no model says why in its place.
    expect(within(rowOf("Image generator")).queryByText("—")).toBeNull();
    expect(within(rowOf("Music generator")).getByText("—")).toBeTruthy();
    expect(within(rowOf("Speech recognition")).getByText("Unknown")).toBeTruthy();
    expect(within(rowOf("Music generator")).getByText("Off")).toBeTruthy();
    expect(within(rowOf("lights")).getByText("Unavailable")).toBeTruthy();
    expect(within(rowOf("Voice")).queryByText(/Loads when/)).toBeNull();
  });

  it("draws Change disabled on every row, with the reason in its tooltip", async () => {
    render(<AssistantModels client={{ models: () => Promise.resolve(LIVE) }} />);
    const buttons = await screen.findAllByRole("button", { name: /^Change / });
    expect(buttons).toHaveLength(LIVE.jobs.length);
    for (const b of buttons) {
      expect(b.disabled).toBe(true);
      expect(b.title).toMatch(/not offered yet/);
    }
  });

  it("divides the card into held tenants, free and headroom", async () => {
    render(<AssistantModels client={{ models: () => Promise.resolve(LIVE) }} />);
    await screen.findByText(/11,928 MiB on this card/);
    expect(screen.getByText("model-server, always held").nextSibling.textContent).toBe("10,136 MiB");
    expect(screen.getByText("embedding, loaded now").nextSibling.textContent).toBe("544 MiB");
    expect(screen.getByText("Free").nextSibling.textContent).toBe("1,120 MiB");
    expect(screen.getByText("Headroom").nextSibling.textContent).toBe("128 MiB");
    expect(screen.queryByText("voice, loaded now")).toBeNull();
  });

  it("says the card is unknown, with no meter, when the broker did not read its size", async () => {
    const data = { jobs: LIVE.jobs, card: { headroomMiB: 128, tenants: [] } };
    render(<AssistantModels client={{ models: () => Promise.resolve(data) }} />);
    await screen.findByText(/is unknown/);
    expect(screen.queryByRole("meter")).toBeNull();
  });

  it("reads again on refresh and reports a failure", async () => {
    const models = vi.fn().mockResolvedValueOnce(LIVE).mockRejectedValueOnce({ userMessage: "Not allowed." });
    render(<AssistantModels client={{ models }} />);
    await screen.findByText(/Read from the harness/);
    fireEvent.click(screen.getByRole("button", { name: "Read again" }));
    await waitFor(() => expect(models).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("Not allowed.")).toBeTruthy();
  });
});
