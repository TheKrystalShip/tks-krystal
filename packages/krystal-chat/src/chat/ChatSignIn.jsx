// ChatSignIn — the agent wants the person signed in before it works, and says in which ways. Each way is a button; while it
// is under way the screen waits for it and may be left with Cancel. A way the agent offers only in a terminal shows the
// command to run there and Continue. What did not work is said, with the ways again.

import React from "react";

import { Button, CopyField, Icon, Spinner } from "@thekrystalship/krystal";

import { siteOf } from "./forms.js";

/**
 * @param {object} props
 * @param {import("./types.js").SignInAsk} props.ask Who asks, and the ways it takes.
 * @param {(methodId: string) => Promise<unknown>} props.onStart Signs in one way; it resolves once the person is, and is refused with why not.
 * @param {() => void} [props.onCancel] Gives up the way under way.
 */
function ChatSignIn({ ask, onStart, onCancel }) {
  const [under, setUnder] = React.useState(/** @type {import("./types.js").SignInMethod | null} */ (null));
  const [typed, setTyped] = React.useState(/** @type {import("./types.js").SignInMethod | null} */ (null));
  const [failed, setFailed] = React.useState(/** @type {string | null} */ (null));
  const turn = React.useRef(0);
  const only = ask.methods.length === 1 ? ask.methods[0] : null;
  const terminal = typed || (only && only.command ? only : null);

  const start = (method) => {
    const mine = ++turn.current;
    setUnder(method);
    setFailed(null);
    onStart(method.id).then(
      () => { if (mine === turn.current) setUnder(null); },
      (e) => { if (mine === turn.current) { setUnder(null); setFailed("Not signed in" + (e && e.userMessage ? ": " + e.userMessage : "")); } },
    );
  };
  const cancel = () => { turn.current++; setUnder(null); if (onCancel) onCancel(); };
  const title = "Sign in to " + ask.name;
  const site = ask.page ? siteOf(ask.page.url) : null;

  if (under) {
    return (
      <div className="k-chat-signin" role="status">
        <Spinner size={18} />
        <h3 className="k-chat-signin__title">{"Waiting for " + under.name}</h3>
        {site && (
          <Button variant="primary" icon="external-link" onClick={() => { window.open(ask.page.url, "_blank", "noopener,noreferrer"); ask.page.open(); }}>
            {"Open " + site}
          </Button>
        )}
        <Button variant="ghost" size="xs" onClick={cancel}>Cancel</Button>
      </div>
    );
  }
  return (
    <div className="k-chat-signin" role="group" aria-label={title}>
      <span className="k-chat-signin__tile" aria-hidden="true"><Icon name="key-round" size={18} strokeWidth={2} /></span>
      <h3 className="k-chat-signin__title">{title}</h3>
      {failed && <p className="k-chat-signin__failed" role="alert">{failed}</p>}
      {terminal ? (
        <>
          <p className="k-chat-signin__about">Run this in a terminal</p>
          <div className="k-chat-signin__ways">
            <CopyField value={terminal.command} label="Copy the command" mono wide />
            <Button variant="primary" wide onClick={() => start(terminal)}>{failed ? "Try again" : "Continue"}</Button>
            {!only && <Button variant="ghost" size="xs" onClick={() => { setTyped(null); setFailed(null); }}>Another way</Button>}
          </div>
        </>
      ) : (
        <div className="k-chat-signin__ways">
          {ask.methods.map((m, i) => (
            <Button key={m.id} variant={i === 0 ? "primary" : "outline"} wide title={m.description || undefined}
              onClick={() => { if (m.command) { setTyped(m); setFailed(null); } else start(m); }}>
              {failed && only ? "Try again" : m.name}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}

export { ChatSignIn };
