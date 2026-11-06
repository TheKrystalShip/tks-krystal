import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import {
  Chat, ChatActivity, ChatImageForm, ChatMessage, ChatPictureCard, ChatPictureTile, ChatChangesDock,
  jobBody, pictureState, reduceTurnFrame, scaffoldHistory,
} from "@thekrystalship/krystal-chat";
import { advanceTranscript } from "../src/chat/pictures.js";
import { conversationsKey } from "../src/chat/conversation.js";

const LATER = "2999-01-01T00:00:00Z";
const PAST = "2000-01-01T00:00:00Z";

const JOB = { preset: "photo", prompt: "A lighthouse at dusk", width: 768, height: 512, seed: 7, steps: 25, cfg: 7 };
const image = (id = "i1", extra = {}) => ({
  id, conversationId: "c1", state: "undecided", createdAt: "2026-11-06T10:00:00Z", expiresAt: LATER, job: JOB,
  mimeType: "image/png", size: 1000, ...extra,
});
const listOf = (...images) => new Map(images.map((i) => [i.id, i]));

describe("the picture tool in a turn", () => {
  const live = () => [{ role: "assistant", content: "", live: true }];

  it("is a picture from the moment the call starts, named by the first frame about it", () => {
    let m = reduceTurnFrame(live(), { type: "tool.start", id: "t1", tool: "generate_image", arguments: { prompt: "A lighthouse", aspect: "landscape" } });
    expect(m[0].pictures).toEqual([{ id: null, callId: "t1", job: { prompt: "A lighthouse", aspect: "landscape" }, status: "pending" }]);
    m = reduceTurnFrame(m, { type: "image.queued", imageId: "i1", conversationId: "c1", place: 2 });
    expect(m[0].pictures[0]).toMatchObject({ id: "i1", status: "queued", place: 2 });
    m = reduceTurnFrame(m, { type: "image.progress", imageId: "i1", conversationId: "c1", step: 0, of: 25 });
    expect(m[0].pictures[0]).toMatchObject({ status: "drawing", step: 0, of: 25 });
    m = reduceTurnFrame(m, { type: "image.progress", imageId: "i1", conversationId: "c1", step: 14, of: 25 });
    expect(m[0].pictures[0]).toMatchObject({ step: 14, of: 25 });
  });

  it("is settled by the call's result: the picture, drawn, and no product's card", () => {
    const adaptCard = vi.fn(() => ({ kind: "other" }));
    let m = reduceTurnFrame(live(), { type: "tool.start", id: "t1", tool: "generate_image", arguments: { prompt: "A lighthouse" } });
    m = reduceTurnFrame(m, { type: "tool.result", id: "t1", tool: "generate_image", summary: "Generated", result: image() }, { adaptCard });
    expect(m[0].pictures[0]).toMatchObject({ id: "i1", status: "ready" });
    expect(m[0].pictures[0].image.job.width).toBe(768);
    expect(m[0].pendingCards).toBeUndefined();
    expect(adaptCard).not.toHaveBeenCalled();
  });

  it("fails with the harness's words when the call drew nothing, or with the reason a frame gave", () => {
    let m = reduceTurnFrame(live(), { type: "tool.start", id: "t1", tool: "generate_image", arguments: { prompt: "x" } });
    m = reduceTurnFrame(m, { type: "tool.result", id: "t1", tool: "generate_image", isError: true, summary: "Failed: The image program failed.\nTell the person." });
    expect(m[0].pictures[0]).toMatchObject({ status: "failed", message: "The image program failed." });

    let framed = reduceTurnFrame(live(), { type: "tool.start", id: "t2", tool: "generate_image", arguments: { prompt: "x" } });
    framed = reduceTurnFrame(framed, { type: "image.failed", imageId: "i2", conversationId: "c1", reason: "busy", message: "The card is busy." });
    framed = reduceTurnFrame(framed, { type: "tool.result", id: "t2", tool: "generate_image", isError: true, summary: "Failed: busy" });
    expect(framed[0].pictures[0]).toMatchObject({ status: "failed", reason: "busy", message: "The card is busy." });
  });

  it("is restated from the history: a call's card is the picture, and a form job is the person's own entry", () => {
    const call = { tool: "generate_image", arguments: { prompt: "A lighthouse" }, summary: "Generated", card: image() };
    const out = scaffoldHistory([
      { kind: "turn", createdAt: "2026-11-06T10:00:00Z", turn: { prompt: "draw a lighthouse", final: "Here it is.", tools: [call] } },
      { kind: "turn", createdAt: "2026-11-06T10:05:00Z", turn: { prompt: "A lighthouse at dusk", tools: [{ ...call, arguments: { prompt: "A lighthouse at dusk" }, card: image("i2") }] } },
    ]);
    expect(out.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
    expect(out[1].pictures[0]).toMatchObject({ id: "i1", status: "ready" });
    expect(out[1].cards).toBeUndefined();
    expect(out[2].picture).toMatchObject({ id: "i2", status: "ready" });
    expect(out[2].content).toBe("A lighthouse at dusk");
  });

  it("is a failed picture in the history when the stored call has no card", () => {
    const out = scaffoldHistory([
      { kind: "turn", turn: { prompt: "draw", final: "Sorry.", tools: [{ tool: "generate_image", arguments: { prompt: "x" }, summary: "Failed: nothing was drawn." }] } },
    ]);
    expect(out[1].pictures[0]).toMatchObject({ status: "failed", message: "nothing was drawn." });
  });

  it("follows a submitted job on the event stream, by the picture's id", () => {
    const messages = [{ role: "user", content: "x", picture: { id: "i9", job: { prompt: "x" }, status: "pending" } }, { role: "assistant", content: "" }];
    const queued = advanceTranscript(messages, { type: "image.queued", imageId: "i9", conversationId: "c1", place: 1 });
    expect(queued[0].picture).toMatchObject({ status: "queued", place: 1 });
    const other = advanceTranscript(messages, { type: "image.queued", imageId: "zz", conversationId: "c1", place: 1 });
    expect(other).toBe(messages);
    const ready = advanceTranscript(queued, { type: "image.ready", imageId: "i9", conversationId: "c1", image: image("i9") });
    expect(ready[0].picture).toMatchObject({ status: "ready", image: { id: "i9" } });
  });
});

describe("where a picture stands", () => {
  const ref = (extra) => ({ id: "i1", job: JOB, status: "ready", image: image(), ...extra });

  it("reads a job's course", () => {
    expect(pictureState({ id: null, job: JOB, status: "pending" }, null)).toBe("queued");
    expect(pictureState(ref({ status: "queued", place: 2 }), null)).toBe("queued");
    expect(pictureState(ref({ status: "drawing", step: 0, of: 25 }), null)).toBe("starting");
    expect(pictureState(ref({ status: "drawing", step: 3, of: 25 }), null)).toBe("drawing");
    expect(pictureState(ref({ status: "failed", reason: "busy" }), null)).toBe("busy");
    expect(pictureState(ref({ status: "failed", reason: "invalid-job" }), null)).toBe("invalid");
    expect(pictureState(ref({ status: "failed", reason: "cancelled" }), null)).toBe("cancelled");
    expect(pictureState(ref({ status: "failed", reason: "unavailable" }), null)).toBe("failed");
  });

  it("reads a drawn picture against the conversation's list: kept, discarded, or removed when its days ran out", () => {
    expect(pictureState(ref(), null)).toBe("ready");
    expect(pictureState(ref(), listOf(image()))).toBe("ready");
    expect(pictureState(ref(), listOf(image("i1", { state: "kept" })))).toBe("kept");
    expect(pictureState(ref(), listOf())).toBe("discarded");
    expect(pictureState(ref({ image: image("i1", { expiresAt: PAST }) }), listOf())).toBe("expired");
  });
});

describe("the job a form sends", () => {
  it("names a size only when the person chose one, and leaves out what they left to the preset", () => {
    expect(jobBody({ prompt: "x", preset: "photo", aspect: "portrait" })).toEqual({ prompt: "x", preset: "photo", aspect: "portrait" });
    expect(jobBody({ prompt: "x", width: 512, height: 768, seed: 0, steps: 20, cfg: 6.5 }))
      .toEqual({ prompt: "x", width: 512, height: 768, seed: 0, steps: 20, cfg: 6.5 });
  });
});

describe("the assistant's picture, a card", () => {
  const picture = (extra = {}) => ({ id: "i1", job: JOB, status: "ready", image: image(), ...extra });
  const load = () => Promise.resolve(new Blob(["x"], { type: "image/png" }));

  beforeEach(() => { globalThis.URL.createObjectURL = vi.fn(() => "blob:picture"); });
  afterEach(cleanup);

  it("names the job, its size and how it was drawn, with one button that opens the form on it", () => {
    const onAgain = vi.fn();
    render(<ChatPictureCard picture={picture()} pictures={{ listed: null, load, onAgain }} />);
    expect(screen.getByText("A lighthouse at dusk")).toBeTruthy();
    expect(screen.getByText("photo · 768×512")).toBeTruthy();
    expect(screen.getByText("seed 7 · 25 steps · cfg 7")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Generate again" }));
    expect(onAgain).toHaveBeenCalledWith(JOB);
    expect(screen.queryByRole("button", { name: "Keep" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Discard" })).toBeNull();
  });

  it("reads the bytes with the person's credential and opens them full size", async () => {
    const reader = vi.fn(load);
    render(<ChatPictureCard picture={picture({ id: "read1", image: image("read1") })} pictures={{ listed: null, load: reader }} />);
    const open = await screen.findByRole("button", { name: "Open A lighthouse at dusk" });
    expect(reader).toHaveBeenCalledWith(expect.objectContaining({ id: "read1" }));
    fireEvent.click(open);
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("says where it stands by its mark, not a sentence, and offers no button while it is pending", () => {
    const onCancel = vi.fn();
    const { rerender } = render(<ChatPictureCard picture={picture({ status: "queued", place: 2, image: undefined })} pictures={{ listed: null, onAgain: () => {}, onCancel }} />);
    expect(screen.getByRole("img", { name: "Waiting" })).toBeTruthy();
    expect(screen.getByText("2")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Generate again" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledWith("i1");

    rerender(<ChatPictureCard picture={picture({ status: "drawing", step: 14, of: 25, image: undefined })} pictures={{ listed: null }} />);
    expect(screen.getByRole("progressbar", { name: "Drawing" }).getAttribute("aria-valuenow")).toBe("14");
    expect(screen.queryByText("14 / 25")).toBeNull();

    rerender(<ChatPictureCard picture={picture()} pictures={{ listed: listOf(image("i1", { state: "kept" })), load }} />);
    expect(screen.getByRole("img", { name: "Kept" })).toBeTruthy();
    rerender(<ChatPictureCard picture={picture()} pictures={{ listed: listOf(), load }} />);
    expect(screen.getByRole("img", { name: "Discarded" })).toBeTruthy();
    expect(screen.getByText("A lighthouse at dusk")).toBeTruthy();
  });

  it("states a refusal in the harness's words, one line per field", () => {
    render(<ChatPictureCard picture={picture({ status: "failed", reason: "invalid-job", message: "width: A side is a multiple of 8.\nheight: A side is between 256 and 1024 pixels.", image: undefined })}
      pictures={{ listed: null, onAgain: () => {} }} />);
    expect(screen.getByText("width: A side is a multiple of 8.")).toBeTruthy();
    expect(screen.getByText("height: A side is between 256 and 1024 pixels.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Generate again" })).toBeTruthy();
  });

  it("is drawn under the answer that made it, and the Activity line counts it as drawn", () => {
    const msg = {
      role: "assistant", content: "Here it is.", startedAt: 1000, endedAt: 7000,
      tools: [{ id: "t1", tool: "generate_image", label: "Generate image", values: [], state: "done", summary: "Generated", cls: "write", durationMs: 6000 }],
      pictures: [picture()],
    };
    render(<ChatMessage msg={msg} pictures={{ listed: null, load }} />);
    expect(screen.getByText("A lighthouse at dusk")).toBeTruthy();
    expect(screen.getByText(/Drew 1 picture/)).toBeTruthy();
    expect(screen.queryByText(/1 change/)).toBeNull();
  });

  it("names the step on the Activity line while a picture draws", () => {
    const msg = {
      role: "assistant", content: "", live: true, startedAt: Date.now(),
      tools: [{ id: "t1", tool: "generate_image", label: "Generate image", values: [], state: "pending", startedAt: Date.now() }],
      pictures: [picture({ status: "drawing", step: 14, of: 25, image: undefined, callId: "t1" })],
    };
    render(<ChatActivity msg={msg} />);
    expect(screen.getByText(/14 \/ 25/)).toBeTruthy();
  });
});

describe("a form job's tile, under the person's bubble", () => {
  afterEach(cleanup);

  it("is shaped as the picture is, with the one button on its corner and the cancel while it is pending", () => {
    const onAgain = vi.fn();
    const onCancel = vi.fn();
    const { rerender } = render(<ChatPictureTile picture={{ id: "i1", job: JOB, status: "queued", place: 1 }} pictures={{ listed: null, onAgain, onCancel }} />);
    const tile = screen.getByRole("group", { name: "A lighthouse at dusk" });
    expect(tile.style.aspectRatio).toBe("768 / 512");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledWith("i1");
    expect(screen.queryByRole("button", { name: "Generate again" })).toBeNull();

    rerender(<ChatPictureTile picture={{ id: "i1", job: JOB, status: "ready", image: image() }} pictures={{ listed: listOf(image()), onAgain }} />);
    fireEvent.click(screen.getByRole("button", { name: "Generate again" }));
    expect(onAgain).toHaveBeenCalledWith(JOB);
  });
});

describe("the dock with pictures", () => {
  afterEach(cleanup);
  const pictures = (extra = {}) => ({
    undecided: [image("i1"), image("i2", { job: { ...JOB, prompt: "A fox" } })], kept: [], onKeep: vi.fn(), onDiscard: vi.fn(), onAgain: vi.fn(), ...extra,
  });
  const dock = (p, open = false) => (
    <ChatChangesDock changes={[]} onKeep={() => {}} onUndo={() => {}} open={open} onOpenChange={() => {}} pictures={p} />
  );

  it("stands while a picture is undecided, counting them with how long they last", () => {
    render(dock(pictures()));
    expect(screen.getByRole("button", { name: /2 pictures/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Keep all" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Discard all" })).toBeTruthy();
  });

  it("is not drawn when every picture is decided", () => {
    const { container } = render(dock(pictures({ undecided: [] })));
    expect(container.querySelector(".k-chat-changes")).toBeNull();
  });

  it("keeps and discards them all", async () => {
    const p = pictures();
    render(dock(p));
    fireEvent.click(screen.getByRole("button", { name: "Keep all" }));
    await waitFor(() => expect(p.onKeep).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByRole("button", { name: "Discard all" }));
    await waitFor(() => expect(p.onDiscard).toHaveBeenCalledTimes(2));
  });

  it("holds a row for each picture in the sheet, with Keep, Discard and the one button", async () => {
    const p = pictures({ kept: [image("i3", { state: "kept", job: { ...JOB, prompt: "A kept one" } })] });
    render(dock(p, true));
    const row = await screen.findByRole("group", { name: "A fox" });
    fireEvent.click(within(row).getByRole("button", { name: "Keep" }));
    expect(p.onKeep).toHaveBeenCalledWith(expect.objectContaining({ id: "i2" }));
    fireEvent.click(within(row).getByRole("button", { name: "Discard" }));
    expect(p.onDiscard).toHaveBeenCalledWith(expect.objectContaining({ id: "i2" }));
    fireEvent.click(within(row).getByRole("button", { name: "Generate again" }));
    expect(p.onAgain).toHaveBeenCalledWith(expect.objectContaining({ prompt: "A fox" }));
    const kept = screen.getByRole("group", { name: "A kept one" });
    expect(within(kept).getByText("Kept")).toBeTruthy();
    expect(within(kept).queryByRole("button", { name: "Discard" })).toBeNull();
  });
});

const PRESETS = {
  available: true, undecidedDays: 30,
  presets: [{
    id: "photo", label: "Photograph", square: { width: 512, height: 512 }, landscape: { width: 768, height: 512 },
    portrait: { width: 512, height: 768 }, maxPixels: 393216, defaultSteps: 25, defaultCfg: 7,
  }],
  limits: { maxPromptLength: 1000, minSteps: 1, maxSteps: 50, minCfg: 1, maxCfg: 15, minSide: 256, maxSide: 1024, sideMultiple: 8, maxSeed: 4294967295, maxJobs: 2 },
};

describe("the picture form", () => {
  afterEach(cleanup);
  const anchor = { current: document.body };
  const form = (props = {}) => (
    <ChatImageForm open onClose={() => {}} anchorRef={anchor} presets={PRESETS} onSubmit={() => Promise.resolve()} {...props} />
  );
  // The popover is drawn once it has its place.
  const shown = () => screen.findByRole("dialog");

  it("opens on the preset's defaults with the composer's words, and sends the shape it names", async () => {
    const onSubmit = vi.fn(() => Promise.resolve({ imageId: "i1" }));
    const onClose = vi.fn();
    render(form({ prompt: "a lighthouse", onSubmit, onClose }));
    await shown();
    const generate = screen.getByRole("button", { name: "Generate" });
    expect((screen.getByRole("textbox", { name: /Prompt/ })).value).toBe("a lighthouse");
    fireEvent.click(screen.getByRole("radio", { name: /Landscape/ }));
    fireEvent.click(generate);
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0]).toEqual({ prompt: "a lighthouse", preset: "photo", aspect: "landscape", steps: 25, cfg: 7 });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("opens on a picture's job as it ran, seed included", async () => {
    const onSubmit = vi.fn(() => Promise.resolve());
    render(form({ initial: JOB, onSubmit }));
    await shown();
    expect(screen.getByRole("radio", { name: /Landscape/ }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByDisplayValue("7")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ prompt: "A lighthouse at dusk", aspect: "landscape", seed: 7, steps: 25 });
  });

  it("shows what is wrong at the field and holds Generate off", async () => {
    render(form({ initial: { ...JOB, width: 770, height: 512 } }));
    await shown();
    expect(screen.getByRole("radio", { name: "Size" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByText("A side is a multiple of 8.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Generate" }).hasAttribute("disabled")).toBe(true);
    fireEvent.change(screen.getByLabelText(/Width/), { target: { value: "2000" } });
    expect(screen.getByText("A side is between 256 and 1024 pixels.")).toBeTruthy();
  });

  it("holds Generate off at the jobs the assistant allows at once, and says how many run", async () => {
    render(form({ initial: JOB, running: 2 }));
    await shown();
    expect(screen.getByText("2 running")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Generate" }).hasAttribute("disabled")).toBe(true);
  });

  it("stays open with the assistant's refusal when the submit is refused", async () => {
    const onClose = vi.fn();
    const refused = Object.assign(new Error("no"), { userMessage: "You already have two pictures drawing." });
    render(form({ initial: JOB, onClose, onSubmit: () => Promise.reject(refused) }));
    await shown();
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    expect(await screen.findByText("You already have two pictures drawing.")).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("is not drawn without presets", () => {
    const { container } = render(form({ presets: null }));
    expect(container.querySelector(".k-chat-image-form")).toBeNull();
    expect(document.querySelector(".k-chat-image-form")).toBeNull();
  });
});

describe("Chat and pictures", () => {
  beforeEach(() => localStorage.clear());
  afterEach(cleanup);

  function chatWith({ presets, images = [] } = {}) {
    const person = "p" + Math.random();
    localStorage.setItem(conversationsKey(person, "a"), JSON.stringify([{
      id: "c1", title: "Lighthouse", loaded: true,
      messages: [
        { role: "user", content: "draw a lighthouse", ts: 1 },
        { role: "assistant", content: "Here it is.", ts: 2, pictures: [{ id: "i1", callId: "t1", job: JOB, status: "ready", image: image() }] },
      ],
    }]));
    const submitImage = vi.fn(() => Promise.resolve({ imageId: "i7" }));
    const keepImage = vi.fn(() => Promise.resolve(null));
    const impl = {
      health: () => Promise.resolve({ status: "ok", registered: true }),
      attachmentLimits: () => Promise.resolve({ images: true, maxImages: 4, maxImageBytes: 1e6, maxImagePixels: 1e6, imageTokens: 100, maxTextTokens: 1000, maxTextBytes: 1e5 }),
      uploadAttachment: () => Promise.resolve({}),
      imagePresets: presets === "forbidden"
        ? () => Promise.reject(Object.assign(new Error("forbidden"), { status: 403 }))
        : () => Promise.resolve(presets),
      conversationImages: () => Promise.resolve(images),
      image: () => Promise.resolve(new Blob(["x"], { type: "image/png" })),
      submitImage, keepImage,
      discardImage: () => Promise.resolve(null),
    };
    const client = new Proxy(impl, {
      get: (target, prop) => (prop in target ? target[prop] : prop === "declines" || prop === "then" ? undefined : () => new Promise(() => {})),
    });
    globalThis.URL.createObjectURL = vi.fn(() => "blob:picture");
    render(<Chat docked user={{ userId: person }} assistantHost={{ id: "a", name: "Assistant" }} clientFor={() => client} authed />);
    return { submitImage, keepImage };
  }

  it("offers Attach file and Generate image in the + menu, and nothing else", async () => {
    chatWith({ presets: PRESETS });
    const plus = await screen.findByRole("button", { name: "Attach a file or generate an image" });
    fireEvent.click(plus);
    const menu = await screen.findByRole("menu", { name: "Attach" });
    expect(within(menu).getAllByRole("menuitem").map((i) => i.textContent)).toEqual(["Attach file", "Generate image"]);
  });

  it("offers only Attach file to a person the product does not let draw", async () => {
    chatWith({ presets: "forbidden" });
    const plus = await screen.findByRole("button", { name: "Attach a file" });
    fireEvent.click(plus);
    const menu = await screen.findByRole("menu", { name: "Attach" });
    expect(within(menu).getAllByRole("menuitem").map((i) => i.textContent)).toEqual(["Attach file"]);
  });

  it("keeps Generate image in the menu, disabled, while the host has no daemon answering", async () => {
    chatWith({ presets: { ...PRESETS, available: false, presets: [] } });
    fireEvent.click(await screen.findByRole("button", { name: "Attach a file or generate an image" }));
    const item = await screen.findByRole("menuitem", { name: "Generate image" });
    expect(item.hasAttribute("disabled")).toBe(true);
  });

  it("opens the form from the menu and puts the person's job in the thread when it is sent", async () => {
    const { submitImage } = chatWith({ presets: PRESETS });
    fireEvent.click(await screen.findByRole("button", { name: "Attach a file or generate an image" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Generate image" }));
    const prompt = await screen.findByRole("textbox", { name: /Prompt/ });
    fireEvent.change(prompt, { target: { value: "A fox in the snow" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    await waitFor(() => expect(submitImage).toHaveBeenCalledTimes(1));
    expect(submitImage.mock.calls[0][0]).toMatchObject({ conversationId: "c1", job: { prompt: "A fox in the snow", preset: "photo" } });
    expect(await screen.findByText("A fox in the snow")).toBeTruthy();
  });

  it("draws the answer's picture as a card whose one button opens the form on its job", async () => {
    chatWith({ presets: PRESETS, images: [image()] });
    fireEvent.click(await screen.findByRole("button", { name: "Generate again" }));
    const prompt = await screen.findByRole("textbox", { name: /Prompt/ });
    expect(prompt.value).toBe("A lighthouse at dusk");
    expect(screen.getByDisplayValue("7")).toBeTruthy();
  });

  it("keeps an undecided picture from the dock", async () => {
    const { keepImage } = chatWith({ presets: PRESETS, images: [image()] });
    fireEvent.click(await screen.findByRole("button", { name: "Keep all" }));
    await waitFor(() => expect(keepImage).toHaveBeenCalledWith("c1", "i1"));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Keep all" })).toBeNull());
  });
});
