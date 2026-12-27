// The stand-in a site's tests put in the assistant's place: the site's own client is told by it what a test tells it.
import { afterEach, expect, it, vi } from "vitest";

import { createAcpAssistantClient } from "../src/lib/acpAssistantClient.js";
import { createAcpStandIn } from "../src/lib/acpStandIn.js";

afterEach(() => vi.unstubAllGlobals());

it("tells the client a turn as the test tells it", async () => {
  const asked = [];
  const FRAMES = [
    { type: "turn.admitted" }, { type: "memory.used", entries: [{ key: "k" }] }, { type: "text.delta", text: "Hm" },
    { type: "tool.started", callId: "a", tool: "shell", title: "Run ls", class: "shell", arguments: { command: "ls" } },
    { type: "permission.asked", request: { requestId: "r1", callId: "a", title: "Run ls" } },
    { type: "tool.success", callId: "a", tool: "shell", text: "a.txt", card: { kind: "x" }, durationMs: 5 },
    { type: "question", callId: "a", questions: [{ question: "Which?" }] },
    { type: "turn.final", text: "Hm", recordId: 7, outcome: "ok" },
  ];
  const standIn = createAcpStandIn({
    onMessage: (message) => { asked.push(message); setTimeout(() => FRAMES.slice(0, 5).forEach((f) => standIn.tell("c1", "t1", f)), 0); return "t1"; },
    onReply: (...answer) => { asked.push(answer); FRAMES.slice(5).forEach((f) => standIn.tell("c1", "t1", f)); },
  });
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify(standIn.ticket()), { status: 200, headers: { "Content-Type": "application/json" } }));
  vi.stubGlobal("WebSocket", class {
    constructor() {
      this.readyState = 0;
      this.receive = standIn.connect({ send: (data) => queueMicrotask(() => this.onmessage?.({ data })) });
      queueMicrotask(() => { this.readyState = 1; this.onopen(); });
    }
    send(data) { this.receive(data); }
    close() { this.readyState = 3; }
  });
  const client = createAcpAssistantClient({ baseUrl: "https://assistant.example", session: { fresh: async () => "b" } });
  const heard = [];
  await client.turn({ conversationId: "c1", prompt: "Go", messageId: "m1", attachments: ["f 1"], speak: true }, { onEvent: (frame) => {
    heard.push(frame);
    if (frame.type === "permission.asked") client.reply("t1", "r1", { reply: "reject", message: "No" });
  } });
  expect(asked).toEqual([{ conversationId: "c1", prompt: "Go", messageId: "m1", attachments: ["f 1"], speak: true }, ["r1", { reply: "reject", message: "No" }]]);
  expect(JSON.parse(JSON.stringify(heard))).toMatchObject(FRAMES);
});
