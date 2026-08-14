import assert from "node:assert/strict";
import test from "node:test";
import { requestHermesPlainText } from "./hermes-api-client.ts";

test("Hermes texte brut reçoit un message et retourne du contenu sans JSON", async () => {
  const result = await requestHermesPlainText({
    instruction: "Réponds uniquement OK",
    timeoutMs: 10_000,
    config: { url: "http://hermes-runtime:8642", secret: "test-key", model: "kiveclair" },
    fetchImpl: async (_url, _init) => new Response(JSON.stringify({
      choices: [{ message: { content: "OK" } }],
      usage: { prompt_tokens: 5, completion_tokens: 1, total_tokens: 6 },
    }), { status: 200, headers: { "Content-Type": "application/json" } }),
  });
  assert.equal(result.content, "OK");
  assert.ok(result.latencyMs >= 0);
});

test("Hermes texte brut envoie l'historique et un prompt système", async () => {
  let seenBody;
  const result = await requestHermesPlainText({
    instruction: "Question",
    history: [{ role: "user", content: "Contexte" }],
    systemPrompt: "Tu es Oip.",
    config: { url: "http://hermes-runtime:8642", secret: "test-key", model: "kiveclair" },
    fetchImpl: async (_url, init) => {
      seenBody = JSON.parse(String(init?.body));
      return new Response(JSON.stringify({ choices: [{ message: { content: "Réponse" } }] }), { status: 200 });
    },
  });
  const body = seenBody;
  assert.equal(body.messages.length, 3, "system + history + user");
  assert.equal(body.messages[0].role, "system");
  assert.equal(body.messages[1].role, "user");
  assert.equal(body.messages[1].content, "Contexte");
  assert.equal(body.messages[2].role, "user");
  assert.equal(result.content, "Réponse");
});

test("Hermes texte brut échoue proprement sur indisponibilité", async () => {
  await assert.rejects(
    requestHermesPlainText({
      instruction: "Test",
      config: { url: "http://hermes-runtime:8642", secret: "test-key", model: "kiveclair" },
      fetchImpl: async () => new Response("down", { status: 503 }),
    }),
    /HERMES_API_UNAVAILABLE:503/,
  );
});
