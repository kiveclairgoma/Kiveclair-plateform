import type { AiChatMessage } from "./ai-provider.ts";

interface HermesApiConfig {
  url: string;
  secret: string;
  model: string;
}

const MAX_HTTP_BYTES = 256_000;

function env(name: string, fallback = ""): string {
  return process.env[name] ?? fallback;
}

function runtimeConfig(config?: HermesApiConfig): HermesApiConfig {
  const selected = config ?? {
    url: env("HERMES_API_URL"),
    secret: env("HERMES_API_KEY"),
    model: env("HERMES_API_MODEL", "kiveclair"),
  };
  if (!selected.url || !selected.secret) throw new Error("HERMES_API_NOT_CONFIGURED");
  let url: URL;
  try { url = new URL(selected.url); } catch { throw new Error("HERMES_API_URL_INVALID"); }
  if (url.protocol !== "http:" || url.username || url.password || url.search || url.hash) throw new Error("HERMES_API_URL_INVALID");
  return { ...selected, url: url.toString().replace(/\/$/, "") };
}

/**
 * Envoie un message texte brut a Hermes et retourne sa reponse texte brut.
 * Aucun protocole JSON, aucun wrapping. Hermes repond en langage naturel.
 */
export async function requestHermesPlainText(params: {
  instruction: string;
  history?: AiChatMessage[];
  systemPrompt?: string;
  timeoutMs?: number;
  correlationId?: string;
  config?: HermesApiConfig;
  fetchImpl?: typeof fetch;
}): Promise<{ content: string; latencyMs: number }> {
  const config = runtimeConfig(params.config);
  const fetchImpl = params.fetchImpl ?? fetch;
  const startedAt = performance.now();

  const messages: Array<{ role: string; content: string }> = [];
  if (params.systemPrompt) {
    messages.push({ role: "system", content: params.systemPrompt });
  }
  if (params.history?.length) {
    for (const msg of params.history.slice(-10)) {
      if (msg.role === "user" || msg.role === "assistant") {
        messages.push({ role: msg.role, content: msg.content ?? "" });
      }
    }
  }
  messages.push({ role: "user", content: params.instruction });

  const response = await fetchImpl(`${config.url}/v1/chat/completions`, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${config.secret}`,
      "Content-Type": "application/json",
      ...(params.correlationId ? { "Idempotency-Key": params.correlationId.slice(0, 180) } : {}),
    },
    body: JSON.stringify({ model: config.model, messages, stream: false }),
    signal: AbortSignal.timeout(params.timeoutMs ?? 10_000),
  });

  if (!response.ok) throw new Error(`HERMES_API_UNAVAILABLE:${response.status}`);
  const raw = await response.text();
  if (Buffer.byteLength(raw, "utf8") > MAX_HTTP_BYTES) throw new Error("HERMES_HTTP_RESPONSE_TOO_LARGE");

  let payload: unknown;
  try { payload = JSON.parse(raw); } catch { throw new Error("HERMES_API_JSON_INVALID"); }
  const data = payload as { choices?: Array<{ message?: { content?: string | null } }> };
  const content = String(data?.choices?.[0]?.message?.content ?? "").trim();

  return { content, latencyMs: Math.round(performance.now() - startedAt) };
}

export { requestHermesCompletion, parseHermesBrokerContent, buildHermesBrokerMessages } from "./hermes-api-client-legacy.ts";
