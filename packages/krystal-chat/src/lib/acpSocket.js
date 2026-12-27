// The messages of the Agent Client Protocol between a page and the assistant's front, over one websocket after another
// (authority: `kgsm-docs/reference/assistant-wire-contract.md`, "The agent client protocol"). Each side counts what it
// was given. A page that comes back says its count, is given what it missed, and sends again what never arrived, so a phone
// that slept or changed its network goes on where it was, and the protocol above knows nothing of it.

const RETRY_MS = [300, 700, 1500, 3000, 5000, 8000];
// A page hidden for longer than this may hold a socket that is dead and does not know it.
const ASLEEP_MS = 5000;

/** Whether asking again could not help: the front refused, and did not fail. */
const refused = (error) => error?.status >= 400 && error.status < 500;

/**
 * A connection as the protocol's library takes one.
 * @param {object} options
 * @param {(body: { link: string | null, received: number }) => Promise<{ link: string, ticket: string, resumed: boolean, received: number }>} options.ask
 *   asks the front for a ticket, signed as the person
 * @param {(ticket: string) => string} options.address where a ticket opens its socket
 * @param {typeof WebSocket} [options.Socket]
 * @returns {{ readable: ReadableStream<any>, writable: WritableStream<any> }}
 */
export function createAcpSocket({ ask, address, Socket = globalThis.WebSocket }) {
  let link = null;
  let received = 0;
  // What was sent, from the message after the first `arrived` on: those are at the front for certain.
  let sent = [];
  let arrived = 0;
  /** @type {(WebSocket & { letGo?: () => void }) | null} */
  let socket = null;
  let over = false;
  let wake = null;            // ends the wait between two attempts
  let attempt = 0;
  let hiddenAt = 0;
  let reader;

  /** Opens a socket and answers once it is gone. */
  const carry = (ticket) => new Promise((resolve) => {
    const mine = /** @type {WebSocket & { letGo?: () => void }} */ (new Socket(address(ticket)));
    const gone = () => { if (socket === mine) socket = null; resolve(); };
    socket = mine;
    mine.onopen = () => {
      if (socket !== mine) return;
      attempt = 0;
      for (const message of sent) mine.send(message);
    };
    mine.onmessage = ({ data }) => {
      if (socket !== mine) return;
      received++;
      reader.enqueue(JSON.parse(data));
    };
    mine.onclose = gone;
    mine.letGo = () => { mine.close(); gone(); };
  });

  const letGo = () => socket?.letGo();

  const pause = () => new Promise((resolve) => {
    const timer = setTimeout(resolve, RETRY_MS[Math.min(attempt, RETRY_MS.length - 1)]);
    wake = () => { clearTimeout(timer); resolve(); };
  });

  const end = (error) => {
    if (over) return;
    over = true;
    letGo();
    wake?.();
    document.removeEventListener("visibilitychange", seen);
    window.removeEventListener("online", back);
    if (error) reader.error(error); else reader.close();
  };

  const run = async () => {
    while (!over) {
      try {
        const answer = await ask({ link, received });
        if (over) return;
        // The front no longer holds what this page missed. The protocol begins again on a connection of its own.
        if (link && !answer.resumed) { end(); return; }
        link = answer.link;
        sent = sent.slice(answer.received - arrived);
        arrived = answer.received;
        await carry(answer.ticket);
      } catch (error) {
        if (refused(error)) { end(error); return; }
      }
      if (over) return;
      // Hidden, a page waits for as long as it takes: nobody is there to be told that it gave up.
      if (attempt >= RETRY_MS.length && !document.hidden) { end(new Error("The assistant cannot be reached.")); return; }
      await pause();
      wake = null;
      attempt++;
    }
  };

  // Back on the screen or on a network, there is nothing to wait for.
  const back = () => { attempt = 0; if (wake) wake(); else letGo(); };
  const seen = () => {
    if (document.hidden) hiddenAt = Date.now();
    else if (wake || Date.now() - hiddenAt > ASLEEP_MS) back();
  };

  const readable = new ReadableStream({
    start: (controller) => { reader = controller; },
    cancel: () => { over = true; letGo(); },
  });
  const writable = new WritableStream({
    write: (message) => {
      if (over) throw new Error("The connection is closed.");
      const text = JSON.stringify(message);
      sent.push(text);
      if (socket?.readyState === 1) socket.send(text);
    },
    close: () => end(),
    abort: () => end(),
  });
  document.addEventListener("visibilitychange", seen);
  window.addEventListener("online", back);
  run();
  return { readable, writable };
}
