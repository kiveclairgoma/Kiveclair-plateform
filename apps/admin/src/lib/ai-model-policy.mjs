export const ALLOWED_DEEPSEEK_MODELS = Object.freeze(["deepseek-v4-flash", "deepseek-v4-pro"]);
export const ALLOWED_OPENAI_MODELS = Object.freeze(["gpt-4o-mini", "gpt-4o"]);
export const ALLOWED_OPENROUTER_MODELS = Object.freeze([
  "deepseek/deepseek-v4-flash",
  "deepseek/deepseek-v4-pro",
  "openai/gpt-4o-mini",
  "openai/gpt-4o",
]);

export function resolveDeepSeekModel(value) {
  const requested = String(value ?? "").trim();
  if (!requested) return "deepseek-v4-flash";
  if (!ALLOWED_DEEPSEEK_MODELS.includes(requested)) throw new Error("DEEPSEEK_MODEL_INVALID");
  return requested;
}

export function resolveOpenAiModel(value) {
  const requested = String(value ?? "").trim();
  if (!requested) return "gpt-4o-mini";
  if (!ALLOWED_OPENAI_MODELS.includes(requested)) throw new Error("OPENAI_MODEL_INVALID");
  return requested;
}

export function resolveOpenRouterModel(value) {
  const requested = String(value ?? "").trim();
  if (!requested) return "deepseek/deepseek-v4-flash";
  if (!ALLOWED_OPENROUTER_MODELS.includes(requested)) throw new Error("OPENROUTER_MODEL_INVALID");
  return requested;
}
