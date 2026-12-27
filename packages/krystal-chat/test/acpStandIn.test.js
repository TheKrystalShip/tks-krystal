// The stand-in a site's tests put in the assistant's place: the site's own client is told by it what a test tells it.
import { afterEach, expect, it, vi } from "vitest";

import { createAssistantClient } from "../src/lib/assistantClient.js";
import { createAcpStandIn } from "../src/lib/acpStandIn.js";
import { asking, play } from "./play.js";

afterEach(() => vi.unstubAllGlobals());

it("tells the client a turn as the test tells it", async () => {
  const asked = [];
  let turn;
  const standIn = createAcpStandIn({
    onMessage: (message) => {
      asked.push(message);
      turn = standIn.turn("c1", "t1");
      setTimeout(() => { turn.wrote("Hm"); turn.called("a", "shell", { title: "Run ls" }); turn.asked({ requestId: "r1", callId: "a", title: "Run ls" }); }, 0);
      return "t1";
    },
    onReply: (...answer) => { asked.push(answer); turn.did("a", "shell", "a.txt"); turn.ended({ recordId: 7 }); },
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
  const client = createAssistantClient({ baseUrl: "https://assistant.example", session: { fresh: async () => "b" } });
  let messages = asking("Go");
  const taken = [];
  await client.turn({ conversationId: "c1", prompt: "Go", messageId: "m1", attachments: ["f 1"], speak: true }, {
    onTaken: (began) => taken.push(began),
    onMessage: (message) => {
      messages = play([message], messages);
      if (message.method === "session/request_permission") client.reply("t1", "r1", { reply: "reject", message: "No" });
    },
  });
  expect(taken).toEqual([{ turnId: "t1" }]);
  expect(asked).toEqual([{ conversationId: "c1", prompt: "Go", messageId: "m1", attachments: ["f 1"], speak: true }, ["r1", { reply: "reject", message: "No" }]]);
  expect(messages.map((m) => m.role)).toEqual(["user", "assistant", "ask"]);
  expect(messages[1]).toMatchObject({ content: "Hm", turnId: 7, tools: [{ label: "Run ls", state: "done", summary: "a.txt" }] });
});
