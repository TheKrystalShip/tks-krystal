// A turn played into a transcript: what the assistant says of it (`lib/acpSays`), taken as the chat takes it.
import { applyMessage } from "../src/chat/turn.js";

/** What a person asked, and the answer that is about to be written. */
export const asking = (content = "go") => [{ role: "user", content }, { role: "assistant", content: "" }];

/** The same, as the chat holds it while the turn runs. */
export const running = (content = "go") => asking(content).map((m) => ({ ...m, live: true }));

export const play = (said, messages = asking(), profile = undefined) => said.reduce((m, message) => applyMessage(m, message, profile), messages);
