import assert from "node:assert/strict";
import test from "node:test";
import { completionRuntimeForAudience, createCompletionRouter } from "./hermes-completion-router.ts";

test("Telegram utilise exclusivement le runtime Hermes Docker", () => {
  assert.equal(completionRuntimeForAudience("telegram"), "hermes-docker");
  assert.equal(completionRuntimeForAudience("internal"), "direct-provider");
  assert.equal(completionRuntimeForAudience("chatwoot"), "direct-provider");
  assert.equal(completionRuntimeForAudience("public"), "direct-provider");
});

test("le routeur ne replie jamais Telegram vers un provider direct", async () => {
  let directCalls = 0;
  let hermesCalls = 0;
  const router = createCompletionRouter({
    direct: async () => { directCalls += 1; throw new Error("DIRECT_FORBIDDEN"); },
    hermes: async () => {
      hermesCalls += 1;
      throw new Error("HERMES_DOWN");
    },
  });
  await assert.rejects(router("telegram", { messages: [], tools: [] }), /HERMES_DOWN/);
  assert.equal(hermesCalls, 1);
  assert.equal(directCalls, 0);
});

test("les autres audiences conservent le provider commun existant", async () => {
  let directCalls = 0;
  const expected = { content: "ok", toolCalls: [], metrics: { provider: "openrouter" } };
  const router = createCompletionRouter({
    direct: async () => { directCalls += 1; return expected; },
    hermes: async () => { throw new Error("HERMES_UNEXPECTED"); },
  });
  assert.equal(await router("chatwoot", { messages: [], tools: [] }), expected);
  assert.equal(directCalls, 1);
});
