import assert from "node:assert/strict";
import test from "node:test";
import {
  ALLOWED_DEEPSEEK_MODELS,
  ALLOWED_OPENAI_MODELS,
  ALLOWED_OPENROUTER_MODELS,
  resolveDeepSeekModel,
  resolveOpenAiModel,
  resolveOpenRouterModel,
} from "./ai-model-policy.mjs";

test("les modèles IA sont strictement bornés aux listes approuvées", () => {
  assert.deepEqual(ALLOWED_DEEPSEEK_MODELS, ["deepseek-v4-flash", "deepseek-v4-pro"]);
  assert.equal(resolveDeepSeekModel(""), "deepseek-v4-flash");
  assert.equal(resolveDeepSeekModel("deepseek-v4-pro"), "deepseek-v4-pro");
  assert.throws(() => resolveDeepSeekModel("deepseek-chat"), /DEEPSEEK_MODEL_INVALID/);

  assert.deepEqual(ALLOWED_OPENAI_MODELS, ["gpt-4o-mini", "gpt-4o"]);
  assert.equal(resolveOpenAiModel(""), "gpt-4o-mini");
  assert.equal(resolveOpenAiModel("gpt-4o"), "gpt-4o");
  assert.throws(() => resolveOpenAiModel("gpt-3.5-turbo"), /OPENAI_MODEL_INVALID/);

  assert.ok(ALLOWED_OPENROUTER_MODELS.includes("deepseek/deepseek-v4-flash"));
  assert.equal(resolveOpenRouterModel(""), "deepseek/deepseek-v4-flash");
  assert.equal(resolveOpenRouterModel("deepseek/deepseek-v4-pro"), "deepseek/deepseek-v4-pro");
  assert.throws(() => resolveOpenRouterModel("deepseek/deepseek-chat"), /OPENROUTER_MODEL_INVALID/);
  assert.throws(() => resolveOpenRouterModel("unauthorized/model"), /OPENROUTER_MODEL_INVALID/);
});
