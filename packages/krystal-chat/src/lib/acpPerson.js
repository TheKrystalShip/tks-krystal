// What happens to the person beside the conversation on screen, as one connection tells of it: how things stood when they were followed,
// kept as each thing happens, and those who listen (`kgsm-docs/systems/assistant/acp.md`, "The person").

/** The methods of ours that the protocol has none for. */
export const OURS = {
  follow: "_thekrystalship.com/person/follow",
  happened: "_thekrystalship.com/person",
  openVoice: "_thekrystalship.com/voice/open",
  hear: "_thekrystalship.com/voice/hear",
  closeVoice: "_thekrystalship.com/voice/close",
  decide: "_thekrystalship.com/change/decide",
};

export class Person {
  constructor() {
    /** The turns that have not ended, and what waits on the person, each by its id. @type {Map<string, any>} */
    this.turns = new Map();
    /** @type {Map<string, any>} */
    this.asks = new Map();
    /** @type {import("../chat/types.js").VoiceSession | null} */
    this.voice = null;
    this.listeners = new Set();
    /** What was told before how things stood was. @type {any[] | null} */
    this.early = [];
  }

  /** @param {{ turns?: any[], asks?: any[], voice?: any }} standing */
  begin({ turns = [], asks = [], voice = null }) {
    for (const turn of turns) this.turns.set(turn.turnId, turn);
    for (const ask of asks) this.asks.set(ask.request.requestId, { ...ask, type: "permission.asked" });
    this.voice = voice;
    const early = this.early ?? [];
    this.early = null;
    early.forEach((event) => this.tell(event));
  }

  /** @param {any} event */
  tell(event) {
    if (this.early) { this.early.push(event); return; }
    switch (event.type) {
      case "turn.started": this.turns.set(event.turnId, event); break;
      case "turn.ended":
        this.turns.delete(event.turnId);
        for (const [id, ask] of this.asks) if (ask.turnId === event.turnId) this.asks.delete(id);
        break;
      case "permission.asked": this.asks.set(event.request.requestId, event); break;
      case "permission.replied": this.asks.delete(event.requestId); break;
      case "voice.opened": this.voice = event.session; break;
      case "voice.closed": if (this.voice?.sessionId === event.sessionId) this.voice = null; break;
    }
    for (const listener of this.listeners) listener(event);
  }

  /** @param {(event: any) => void} listener */
  listen(listener) {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }
}
