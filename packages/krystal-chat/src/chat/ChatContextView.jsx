// The Context view: what the conversation's context window holds, line by line, as the harness measures it.
// It stands in the conversation's place, opened from the ring row of the chat options menu.

import React from "react";
import { Notice, Spinner } from "@thekrystalship/krystal";
import { contextRows, isContextReport, totalWords, usedPercent } from "./contextView.js";

// The fewest milliseconds between two reads while the figures keep moving.
const MIN_GAP = 1000;

/**
 * Reads a conversation's context report, again whenever `signal` changes: at most one request in flight and one
 * read a second, and the last figures stay up while the next are fetched.
 * @param {{ context: (id: string) => Promise<any> } | null | undefined} client
 * @param {string | null} conversationId
 * @param {string} signal
 * @returns {{ report: import("./contextView.js").ContextReport | null, failed: boolean }}
 */
function useContextReport(client, conversationId, signal) {
  const [report, setReport] = React.useState(null);
  const [failed, setFailed] = React.useState(false);
  const gate = React.useRef({ inFlight: false, dirty: false, last: 0, timer: 0, alive: true });

  const run = React.useCallback(() => {
    const g = gate.current;
    if (!client || !conversationId || !g.alive) return;
    if (g.inFlight) { g.dirty = true; return; }
    const wait = g.last + MIN_GAP - Date.now();
    if (wait > 0) {
      if (!g.timer) g.timer = setTimeout(() => { g.timer = 0; run(); }, wait);
      return;
    }
    g.inFlight = true;
    g.dirty = false;
    g.last = Date.now();
    client.context(conversationId).then((body) => {
      if (!g.alive) return;
      if (isContextReport(body)) { setReport(body); setFailed(false); } else setFailed(true);
    }, () => { if (g.alive) setFailed(true); }).finally(() => {
      g.inFlight = false;
      if (g.alive && g.dirty) run();
    });
  }, [client, conversationId]);

  React.useEffect(() => {
    const g = gate.current;
    g.alive = true;
    return () => { g.alive = false; if (g.timer) { clearTimeout(g.timer); g.timer = 0; } };
  }, []);
  React.useEffect(() => { setReport(null); setFailed(false); }, [conversationId]);
  React.useEffect(() => { run(); }, [run, signal]);
  return { report, failed };
}

/**
 * @param {object} props
 * @param {{ context: (id: string) => Promise<any> } | null | undefined} props.client the assistant's client
 * @param {string | null} props.conversationId
 * @param {string} props.signal changes when the figures should be read again
 * @param {import("react").ReactNode} [props.unavailable] drawn when there is no client
 */
function ChatContextView({ client, conversationId, signal, unavailable }) {
  const { report, failed } = useContextReport(client, conversationId, signal);
  if (!client) return <div className="k-chat-ctx">{unavailable}</div>;
  if (!report) {
    return (
      <div className="k-chat-ctx">
        {failed
          ? <Notice tone="warn">The context can’t be read right now.</Notice>
          : <div className="k-chat-ctx__wait"><Spinner size={16} /></div>}
      </div>
    );
  }
  if (!report.countAvailable) {
    return (
      <div className="k-chat-ctx" aria-busy={report.running ? "true" : undefined}>
        <div className="k-chat-ctx__head">
          <span className="k-chat-ctx__total">{totalWords(report)}</span>
        </div>
        <p className="k-chat-ctx__none">This model can’t count its context</p>
      </div>
    );
  }
  const rows = contextRows(report);
  const pct = usedPercent(report);
  return (
    <div className="k-chat-ctx" aria-busy={report.running ? "true" : undefined}>
      <div className="k-chat-ctx__head">
        <span className="k-chat-ctx__total">{totalWords(report)}</span>
        <span className="k-chat-ctx__pct">{pct}% used</span>
      </div>
      {failed && <Notice tone="warn">The figures may be behind: the last read failed.</Notice>}
      <div className="k-chat-ctx__bar" role="img" aria-label={"Context " + pct + "% used"}>
        {rows.filter((r) => r.width > 0).map((r) => (
          <span key={r.key} className={"k-chat-ctx__seg k-chat-ctx__seg--" + r.swatch} style={{ width: r.width + "%" }} />
        ))}
      </div>
      <ul className="k-chat-ctx__rows">
        {rows.map((r) => (
          <li key={r.key} className="k-chat-ctx__row">
            <span className={"k-chat-ctx__swatch k-chat-ctx__swatch--" + r.swatch} aria-hidden="true" />
            <span className="k-chat-ctx__label">{r.label}{r.note ? " " + r.note : ""}</span>
            <span className="k-chat-ctx__tokens">{r.tokens}</span>
            <span className="k-chat-ctx__share">{r.pct}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export { ChatContextView, useContextReport };
