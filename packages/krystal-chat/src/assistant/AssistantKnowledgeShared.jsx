import React from "react";
import { Button, Notice, Skeleton } from "@thekrystalship/krystal";

// What the pages of the agent's knowledge share: the sentence a refusal carries, a read that keeps what it held while it
// asks again, the details list, the loading mark and the notice that says a read failed.

/**
 * The sentence the assistant's refusal carries, or `fallback` for a failure that carries none.
 * @param {any} e
 * @param {string} fallback
 */
const sentence = (e, fallback) => (e && (e.userMessage || e.message)) || fallback;

/**
 * A read of the assistant, asked on mount and again when `deps` change or `reload` is called. What an earlier read held
 * stays while the next is asked, and a read that fails keeps it and gives `error`.
 * @template T
 * @param {() => Promise<T>} load
 * @param {unknown[]} deps what the read depends on
 * @returns {{ data: T | null, error: string, loading: boolean, reload: () => void, set: (next: T | ((prev: T | null) => T)) => void }}
 */
function useRead(load, deps) {
  const [state, setState] = React.useState(/** @type {{ data: T | null, error: string, loading: boolean }} */ ({ data: null, error: "", loading: true }));
  const [reads, setReads] = React.useState(0);
  React.useEffect(() => {
    let live = true;
    setState((s) => ({ ...s, loading: true }));
    Promise.resolve().then(load).then(
      (data) => { if (live) setState({ data, error: "", loading: false }); },
      (e) => { if (live) setState((s) => ({ data: s.data, error: sentence(e, "Couldn't read the knowledge."), loading: false })); },
    );
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `load` is the caller's closure over `deps`
  }, [...deps, reads]);
  const reload = React.useCallback(() => setReads((n) => n + 1), []);
  const set = React.useCallback((next) => setState((s) => ({
    ...s, data: typeof next === "function" ? /** @type {(prev: T | null) => T} */ (next)(s.data) : next,
  })), []);
  return { ...state, reload, set };
}

/**
 * Details as a list of label and value; a row with no value is not drawn.
 * @param {object} props
 * @param {{ label: string, children: import("react").ReactNode }[]} props.rows
 */
function Facts({ rows }) {
  return (
    <dl className="k-assistant-knowledge__facts">
      {rows.filter((r) => r.children).map((r) => (
        <React.Fragment key={r.label}>
          <dt>{r.label}</dt>
          <dd>{r.children}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}

function Loading() {
  return (
    <div className="k-assistant-panel">
      <Skeleton w={220} h={20} />
      <Skeleton w="100%" h={80} />
    </div>
  );
}

/**
 * Why a read failed, with the control that reads it again.
 * @param {object} props
 * @param {string} props.error
 * @param {() => void} props.onRead
 */
function Unread({ error, onRead }) {
  return (
    <Notice tone="danger"
      action={<Button variant="outline" size="sm" icon="refresh-cw" onClick={onRead}>Read again</Button>}>
      {error}
    </Notice>
  );
}

export { Facts, Loading, Unread, sentence, useRead };
