// The form that asks the assistant for a picture: a popover over the composer, a bottom sheet on a phone.
// It is built from what the assistant says a job may be (`GET /images/presets`: the presets with their
// three sizes, and the limits), sends nothing they refuse, and shows each refusal at the field that
// caused it. The assistant checks the job again and its answer is the rule, so a refusal that comes back
// from the submit is shown in the form, which stays open.
//
// Fields: the prompt, the preset, the shape (the preset's square, landscape and portrait, or a size of the
// person's own), the seed, the steps and the cfg. The sampler, the LoRAs and the negative prompt belong
// to the preset and are not offered. `initial` opens the form on a job as it ran, seed included, which is
// what the button on a picture does. The submit is `onSubmit(job)`, a Promise: the form closes when it
// resolves and states the refusal when it rejects.

import React from "react";

import {
  Button, Drawer, Field, Icon, IconButton, Input, Popover, RadioGroup, Select, Slider, Textarea, usePhone,
} from "@thekrystalship/krystal";

const SHAPES = ["square", "landscape", "portrait"];

/** @param {import("./types.js").ImagePreset | undefined} preset @param {string} shape */
const sizeOfShape = (preset, shape) => (preset && preset[shape]) || null;

/** The pixel count as a figure with thin spaces, `393 216`. */
const figure = (/** @type {number} */ n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");

/**
 * The state a form opens in.
 * @param {import("./types.js").ImagePresets} presets
 * @param {import("./types.js").ImageJob | null | undefined} initial
 * @param {string} [prompt] the composer's text, when the form opens from it
 */
function openingState(presets, initial, prompt) {
  const list = presets.presets;
  const preset = (initial && list.find((p) => p.id === initial.preset)) || list[0];
  let shape = "square";
  let width = "";
  let height = "";
  if (initial && initial.width > 0 && initial.height > 0 && preset) {
    const named = SHAPES.find((s) => sizeOfShape(preset, s) && sizeOfShape(preset, s).width === initial.width
      && sizeOfShape(preset, s).height === initial.height);
    if (named) shape = named;
    else { shape = "size"; width = String(initial.width); height = String(initial.height); }
  } else if (initial && initial.aspect && SHAPES.includes(initial.aspect)) {
    shape = initial.aspect;
  }
  if (shape === "size" && !width) {
    const base = sizeOfShape(preset, "square");
    width = base ? String(base.width) : "";
    height = base ? String(base.height) : "";
  }
  return {
    prompt: initial ? initial.prompt : (prompt || ""),
    preset: preset ? preset.id : "",
    shape,
    width,
    height,
    seed: initial && initial.seed !== undefined && initial.seed !== null ? String(initial.seed) : "",
    steps: initial && initial.steps > 0 ? initial.steps : (preset ? preset.defaultSteps : 20),
    cfg: initial && initial.cfg > 0 ? initial.cfg : (preset ? preset.defaultCfg : 7),
    stepsTouched: !!(initial && initial.steps > 0),
    cfgTouched: !!(initial && initial.cfg > 0),
  };
}

/**
 * What is wrong with a form, by field; empty when it can be submitted.
 * @param {ReturnType<typeof openingState>} form
 * @param {import("./types.js").ImagePreset | undefined} preset
 * @param {import("./types.js").ImageLimits} limits
 */
function problems(form, preset, limits) {
  /** @type {Record<string, string>} */
  const out = {};
  if (!form.prompt.trim()) out.prompt = "Say what to draw.";
  else if (form.prompt.length > limits.maxPromptLength) out.prompt = "At most " + limits.maxPromptLength + " characters.";
  if (form.shape === "size") {
    const side = (/** @type {string} */ raw) => {
      const n = Number(raw);
      if (raw === "" || !Number.isInteger(n)) return "A whole number of pixels.";
      if (n < limits.minSide || n > limits.maxSide) return "A side is between " + limits.minSide + " and " + limits.maxSide + " pixels.";
      if (n % limits.sideMultiple !== 0) return "A side is a multiple of " + limits.sideMultiple + ".";
      return "";
    };
    const w = side(form.width);
    const h = side(form.height);
    if (w) out.width = w;
    if (h) out.height = h;
    if (!w && !h && preset && Number(form.width) * Number(form.height) > preset.maxPixels) {
      out.size = Number(form.width) * Number(form.height) + " of " + preset.maxPixels + " pixels at most.";
    }
  }
  if (form.seed !== "") {
    const n = Number(form.seed);
    if (!Number.isInteger(n) || n < 0 || n > limits.maxSeed) out.seed = "A whole number from 0 to " + limits.maxSeed + ".";
  }
  return out;
}

/**
 * The job a form describes.
 * @param {ReturnType<typeof openingState>} form
 * @returns {import("./types.js").ImageJobBody}
 */
function jobOf(form) {
  /** @type {import("./types.js").ImageJobBody} */
  const job = { prompt: form.prompt.trim(), preset: form.preset };
  if (form.shape === "size") { job.width = Number(form.width); job.height = Number(form.height); }
  else job.aspect = form.shape;
  if (form.seed !== "") job.seed = Number(form.seed);
  job.steps = form.steps;
  job.cfg = form.cfg;
  return job;
}

/** A seed from the platform's randomness, within the bound the assistant allows. */
function randomSeed(/** @type {number} */ max) {
  const bound = Math.min(max, Number.MAX_SAFE_INTEGER);
  const c = globalThis.crypto;
  if (c && typeof c.getRandomValues === "function") {
    const two = c.getRandomValues(new Uint32Array(2));
    return Number((BigInt(two[0]) * 4294967296n + BigInt(two[1])) % BigInt(bound + 1));
  }
  return Math.floor(Math.random() * (bound + 1));
}

/**
 * The form's fields and actions.
 * @param {object} props
 * @param {import("./types.js").ImagePresets} props.presets
 * @param {import("./types.js").ImageJob | null} [props.initial]
 * @param {string} [props.prompt]
 * @param {number} [props.running] the person's jobs that have not ended
 * @param {(job: import("./types.js").ImageJobBody) => Promise<unknown>} props.onSubmit
 * @param {() => void} props.onClose
 */
function ImageFormBody({ presets, initial, prompt, running = 0, onSubmit, onClose }) {
  const { limits } = presets;
  const [form, setForm] = React.useState(() => openingState(presets, initial, prompt));
  const [busy, setBusy] = React.useState(false);
  const [refusal, setRefusal] = React.useState(/** @type {string | null} */ (null));
  const preset = presets.presets.find((p) => p.id === form.preset);
  const set = (/** @type {Partial<ReturnType<typeof openingState>>} */ patch) => { setRefusal(null); setForm((f) => ({ ...f, ...patch })); };
  const wrong = problems(form, preset, limits);
  const full = limits.maxJobs > 0 && running >= limits.maxJobs;
  const dims = form.shape === "size"
    ? (form.width && form.height ? form.width + "×" + form.height : "")
    : (() => { const s = sizeOfShape(preset, form.shape); return s ? s.width + "×" + s.height : ""; })();

  const pickPreset = (/** @type {string} */ id) => {
    const next = presets.presets.find((p) => p.id === id);
    set({
      preset: id,
      ...(next && !form.stepsTouched ? { steps: next.defaultSteps } : {}),
      ...(next && !form.cfgTouched ? { cfg: next.defaultCfg } : {}),
    });
  };

  const submit = async (/** @type {{ preventDefault?: () => void }} */ e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (busy || full || Object.keys(wrong).length) return;
    setBusy(true);
    setRefusal(null);
    try {
      await onSubmit(jobOf(form));
      onClose();
    } catch (err) {
      setRefusal((err && /** @type {any} */ (err).userMessage) || "That didn’t go through.");
    } finally {
      setBusy(false);
    }
  };

  const shapes = SHAPES.map((s) => {
    const size = sizeOfShape(preset, s);
    return {
      value: s,
      label: (
        <span className="k-chat-image-form__shape">
          <span>{s.charAt(0).toUpperCase() + s.slice(1)}</span>
          {size && <span className="k-chat-image-form__dims">{size.width + "×" + size.height}</span>}
        </span>
      ),
    };
  }).concat({ value: "size", label: <span className="k-chat-image-form__shape"><span>Size</span></span> });

  return (
    <form className="k-chat-image-form" onSubmit={submit} noValidate>
      <div className="k-chat-image-form__head">
        <span className="k-chat-image-form__mark" aria-hidden="true"><Icon name="image-plus" size={13} strokeWidth={2.2} /></span>
        <b className="k-chat-image-form__title">Generate image</b>
        {dims && <span className="k-chat-image-form__size">{dims}</span>}
        <IconButton icon="x" label="Close" variant="ghost" size="xs" onClick={onClose} />
      </div>
      <div className="k-chat-image-form__body">
        <Field label="Prompt" aside={form.prompt.length + " / " + limits.maxPromptLength} error={wrong.prompt && form.prompt ? wrong.prompt : undefined}>
          <Textarea rows={3} value={form.prompt} data-autofocus="" invalid={!!wrong.prompt && !!form.prompt}
            onChange={(e) => set({ prompt: e.target.value })} />
        </Field>
        {presets.presets.length > 1 && (
          <Field label="Preset">
            <Select value={form.preset} onChange={(e) => pickPreset(e.target.value)}
              options={presets.presets.map((p) => ({ value: p.id, label: p.label }))} />
          </Field>
        )}
        <Field label="Shape" group>
          <RadioGroup label="Shape" variant="segmented" size="sm" fill options={shapes} value={form.shape}
            onChange={(v) => set({ shape: String(v) })} />
        </Field>
        {form.shape === "size" && (
          <div className="k-chat-image-form__pair">
            <Field label="Width" error={wrong.width}>
              <Input mono wide inputMode="numeric" value={form.width} invalid={!!wrong.width} suffix="px"
                onChange={(e) => set({ width: e.target.value.trim() })} />
            </Field>
            <Field label="Height" error={wrong.height}>
              <Input mono wide inputMode="numeric" value={form.height} invalid={!!wrong.height} suffix="px"
                onChange={(e) => set({ height: e.target.value.trim() })} />
            </Field>
            {wrong.size && <p className="k-chat-image-form__wrong" role="alert">{wrong.size}</p>}
            {!wrong.size && preset && Number(form.width) > 0 && Number(form.height) > 0 && (
              <p className="k-chat-image-form__fits">{figure(Number(form.width) * Number(form.height)) + " / " + figure(preset.maxPixels) + " px"}</p>
            )}
          </div>
        )}
        <Field label="Seed" aside="random when empty" error={wrong.seed}>
          <span className="k-chat-image-form__seed">
            <Input mono wide inputMode="numeric" value={form.seed} placeholder="random" invalid={!!wrong.seed}
              onChange={(e) => set({ seed: e.target.value.trim() })} />
            <IconButton icon="shuffle" label="Pick a seed" variant="outline" size="md"
              onClick={() => set({ seed: String(randomSeed(limits.maxSeed)) })} />
          </span>
        </Field>
        <Field label="Steps" group>
          <Slider label="Steps" showValue min={limits.minSteps} max={limits.maxSteps} step={1} value={form.steps}
            onChange={(v) => set({ steps: v, stepsTouched: true })} />
        </Field>
        <Field label="Cfg" group>
          <Slider label="Cfg" showValue min={limits.minCfg} max={limits.maxCfg} step={0.5} value={form.cfg}
            onChange={(v) => set({ cfg: v, cfgTouched: true })} />
        </Field>
        {refusal && <p className="k-chat-image-form__wrong" role="alert">{refusal}</p>}
      </div>
      <div className="k-chat-image-form__foot">
        <span className="k-chat-image-form__running">{running > 0 ? running + " running" : ""}</span>
        <Button variant="ghost" size="md" onClick={onClose}>Cancel</Button>
        <Button variant="primary" size="md" icon="image-plus" type="submit" busy={busy}
          disabled={full || Object.keys(wrong).length > 0}>
          Generate
        </Button>
      </div>
    </form>
  );
}

/**
 * The picture form, a popover over the composer and a sheet on a phone.
 * @param {object} props
 * @param {boolean} props.open
 * @param {() => void} props.onClose
 * @param {import("react").RefObject<HTMLElement>} props.anchorRef the composer's box, which the popover stands over
 * @param {import("./types.js").ImagePresets | null} props.presets what the assistant says a job may be; the form is not drawn without it
 * @param {import("./types.js").ImageJob | null} [props.initial] the job the form opens on; absent, the preset's defaults
 * @param {string} [props.prompt] the text the prompt opens with, when there is no `initial`
 * @param {number} [props.running] the person's jobs that have not ended
 * @param {(job: import("./types.js").ImageJobBody) => Promise<unknown>} props.onSubmit
 * @param {number} [props.nonce] changes each time the form is opened, so it opens on a fresh job
 */
function ChatImageForm({ open, onClose, anchorRef, presets, initial, prompt, running = 0, onSubmit, nonce = 0 }) {
  const phone = usePhone();
  if (!open || !presets) return null;
  const body = (
    <ImageFormBody key={nonce} presets={presets} initial={initial} prompt={prompt} running={running}
      onSubmit={onSubmit} onClose={onClose} />
  );
  if (phone) {
    return <Drawer side="bottom" head={<></>} label="Generate image" onClose={onClose} className="k-chat-image-sheet">{body}</Drawer>;
  }
  return (
    <Popover open onOpenChange={(o) => { if (!o) onClose(); }} anchorRef={anchorRef} placement="top-start"
      label="Generate image" className="k-chat-image-popover">
      {body}
    </Popover>
  );
}

export { ChatImageForm, openingState, problems, jobOf };
