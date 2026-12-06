import React from "react";
import { Button, IconButton, Meter, Notice, Pill, SettingsSection, Skeleton, fmtRelative } from "@thekrystalship/krystal";

// AssistantModels — the operator's page of the models, drawn by the chat in the conversation's place: each job the
// assistant does (language, embedding, image reader and generator, speech recognition, voice, music), what fills it,
// whether it can run now, and how the card's memory is shared among the tenants the broker reports.
//
// `client` is the assistant client, stable across renders; its `models` reads the host's answer. With no client, or
// a client that does not offer `models`, there is nothing to read and the view shows `unavailable`.
// What it shows is what the harness reports: a job it was never asked about reads Unknown, and a card the broker
// cannot read has no meter, never a guessed share.

const JOB_NAMES = {
  "language": "Language model",
  "embedding": "Embedding model",
  "image-reader": "Image reader",
  "image-generator": "Image generator",
  "speech-recognition": "Speech recognition",
  "voice": "Voice",
  "music-generator": "Music generator",
};

const CHANGE_TIP = "Choosing another model is not offered yet.";

/** @param {number} n */
const mib = (n) => Math.round(n).toLocaleString("en-US") + " MiB";

/**
 * What a job's status reads as now, as a Pill's tone and words.
 * @param {import("../chat/types.js").ModelJobStatus} j
 * @returns {{ tone: "ok" | "danger" | "muted", text: string }}
 */
function nowOf(j) {
  if (j.available === true) return { tone: "ok", text: "Available" };
  if (j.available === false) {
    if (j.plugin === "none") return { tone: "muted", text: "Off" };
    const r = j.reason || "";
    if (/\bneeds\b/i.test(r) && /\bMiB\b/.test(r) && /\bcard\b/i.test(r)) return { tone: "danger", text: "Doesn't fit" };
    return { tone: "danger", text: "Unavailable" };
  }
  return { tone: "muted", text: "Unknown" };
}

/**
 * @param {import("../chat/types.js").ModelCard | undefined} card
 * @returns {{ value: number, tone: "accent" | "success" | "neutral", label: string, figure: string }[] | null}
 */
function cardSegments(card) {
  if (!card || typeof card.capacityMiB !== "number") return null;
  const held = (card.tenants || []).filter((t) => t.heldMiB > 0);
  const used = held.reduce((sum, t) => sum + t.heldMiB, 0);
  const headroom = card.headroomMiB || 0;
  const free = Math.max(0, card.capacityMiB - used - headroom);
  /** @type {"accent" | "success" | "neutral"} */
  const resident = "accent";
  /** @type {"accent" | "success" | "neutral"} */
  const queued = "success";
  /** @type {"accent" | "success" | "neutral"} */
  const plain = "neutral";
  return [
    ...held.map((t) => ({
      value: t.heldMiB, tone: t.policy === "resident" ? resident : queued,
      label: t.id + (t.policy === "resident" ? ", always held" : ", loaded now"), figure: mib(t.heldMiB),
    })),
    { value: free, tone: plain, label: "Free", figure: mib(free) },
    { value: headroom, tone: plain, label: "Headroom", figure: mib(headroom) },
  ];
}

/**
 * @param {object} props
 * @param {import("../chat/types.js").AssistantClient | null} props.client The assistant's client. Null shows `unavailable`.
 * @param {import("react").ReactNode} [props.unavailable] why there is nothing to show
 */
function AssistantModels({ client, unavailable = null }) {
  const [data, setData] = React.useState(/** @type {import("../chat/types.js").ModelJobList | null} */ (null));
  const [readAt, setReadAt] = React.useState(/** @type {number | null} */ (null));
  const [err, setErr] = React.useState(/** @type {string | null} */ (null));
  const [busy, setBusy] = React.useState(false);
  const [reads, setReads] = React.useState(0);
  const [now, setNow] = React.useState(() => Date.now());
  const offered = !!client && typeof client.models === "function";

  React.useEffect(() => {
    if (!offered) return undefined;
    let live = true;
    setBusy(true);
    client.models().then(
      (list) => { if (live) { setData(list); setReadAt(Date.now()); setNow(Date.now()); setErr(null); setBusy(false); } },
      (e) => { if (live) { setErr((e && e.userMessage) || "Couldn't read the models."); setBusy(false); } },
    );
    return () => { live = false; };
  }, [client, offered, reads]);

  React.useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  if (!offered) return <div className="k-assistant-panel">{unavailable}</div>;

  const segments = data ? cardSegments(data.card) : null;
  const capacity = data && data.card ? data.card.capacityMiB : undefined;

  return (
    <div className="k-assistant-panel">
      {err && <Notice tone="danger">{err}</Notice>}
      <SettingsSection icon="cpu" title="Models"
        meta={readAt != null ? "Read from the harness " + fmtRelative(new Date(readAt), new Date(now)) : undefined}
        action={<IconButton icon="refresh-cw" label="Read again" variant="ghost" size="sm" busy={busy}
          onClick={() => setReads((n) => n + 1)} />}>
        {!err && data === null && (
          <div className="k-assistant-models__loading">
            {[0, 1, 2].map((i) => <Skeleton key={i} h={36} />)}
          </div>
        )}
        {data && (
          <table className="k-assistant-models__table">
            <thead>
              <tr>
                <th scope="col">Job</th><th scope="col">Filled by</th><th scope="col">Model</th>
                <th scope="col">Now</th><th scope="col"><span className="k-assistant-models__sr">Change</span></th>
              </tr>
            </thead>
            <tbody>
              {data.jobs.map((j) => {
                const name = JOB_NAMES[j.job] || j.job;
                const now2 = nowOf(j);
                return (
                  <tr key={j.job} className="k-assistant-models__row">
                    <th scope="row" className="k-assistant-models__job">{name}</th>
                    <td className="k-assistant-models__plugin" data-label="Filled by">{j.plugin}</td>
                    <td className="k-assistant-models__model" data-label="Model">
                      {(j.model || !j.reason) && <span className="k-assistant-models__id">{j.model || "—"}</span>}
                      {j.reason && <span className="k-assistant-models__reason">{j.reason}</span>}
                    </td>
                    <td className="k-assistant-models__now" data-label="Now"><Pill tone={now2.tone}>{now2.text}</Pill></td>
                    <td className="k-assistant-models__change">
                      <Button variant="outline" size="sm" disabled title={CHANGE_TIP} aria-label={"Change " + name}>Change</Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </SettingsSection>
      {data && (
        <SettingsSection icon="memory-stick" title="The card">
          {segments ? (
            <div className="k-assistant-models__card">
              <Meter segments={segments} max={capacity} legend label="How the card's memory is shared" />
              <p className="k-assistant-models__foot">{mib(capacity)} on this card. From the broker's own status.</p>
            </div>
          ) : (
            <Notice>How the card is shared is unknown: the broker did not report the card's size.</Notice>
          )}
        </SettingsSection>
      )}
    </div>
  );
}

export { AssistantModels };
