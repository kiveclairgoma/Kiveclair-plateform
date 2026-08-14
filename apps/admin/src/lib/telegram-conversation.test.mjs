import assert from "node:assert/strict";
import test from "node:test";
import { buildTelegramRunContext } from "./telegram-conversation.ts";

test("un message Telegram fractionné est traité une seule fois avec le début de la mission", () => {
  const rows = [
    {
      id: 101,
      statut: "running",
      input: { membreId: 1, chatId: 10, instruction: "Fais des recherches poussées, rédige un article et mets-le en attente" },
      output: null,
      startedAt: new Date("2026-07-30T05:51:08Z"),
    },
    {
      id: 102,
      statut: "running",
      input: { membreId: 1, chatId: 10, instruction: "https://x.com/source/status/1\n\nTether lance une IA" },
      output: null,
      startedAt: new Date("2026-07-30T05:51:09Z"),
    },
  ];

  assert.deepEqual(buildTelegramRunContext(rows, 101, 1, 10), {
    supersededBy: 102,
    history: [],
  });
  assert.deepEqual(buildTelegramRunContext(rows, 102, 1, 10), {
    supersededBy: null,
    history: [{ role: "user", content: "Fais des recherches poussées, rédige un article et mets-le en attente" }],
  });
});
