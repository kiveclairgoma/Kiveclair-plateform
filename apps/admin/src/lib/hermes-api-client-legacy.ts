import type { AiChatMessage, AiCompletionResult, AiToolDefinition } from "./ai-provider.ts";

const BROKER_TOOL_NAMES = new Set(["read", "create", "persist", "distribute"]);
const MAX_CONTENT_BYTES = 128_000;
const MAX_HTTP_BYTES = 256_000;

function env(name: string, fallback = ""): string { return process.env[name] ?? fallback; }

interface HermesApiConfig {
  url: string;
  secret: string;
  model: string;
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

function compactMessages(messages: AiChatMessage[]) {
  return messages.slice(-32).map((message) => ({
    role: message.role,
    content: message.content,
    ...(message.tool_call_id ? { tool_call_id: message.tool_call_id } : {}),
    ...(message.tool_calls?.length ? { tool_calls: message.tool_calls } : {}),
  }));
}

export function buildHermesBrokerMessages(params: { messages: AiChatMessage[]; tools: AiToolDefinition[] }): Array<{ role: "system" | "user"; content: string }> {
  const protocol = `Tu es le moteur de raisonnement Hermes de Kiveclair. L'application Admin reste l'unique courtier d'outils et l'unique autorite RBAC/PostgreSQL.
N'execute aucun outil interne Hermes. N'affirme jamais une action sans resultat serveur.
Retourne exactement un objet JSON strict, sans Markdown ni texte autour.
Si une capacite fournie est necessaire: {"type":"tool_calls","calls":[{"id":"identifiant","name":"nom_autorise","arguments":{}}]}.
Si la reponse est finale: {"type":"final","content":"reponse en francais"}.
Utilise seulement les outils fournis dans la requete. Avec une liste vide, retourne obligatoirement une reponse finale.`;
  return [
    { role: "system", content: protocol },
    { role: "user", content: JSON.stringify({ conversation: compactMessages(params.messages), brokerTools: params.tools }) },
  ];
}

export function parseHermesBrokerContent(content: string): { content: string; toolCalls: AiCompletionResult["toolCalls"] } {
  if (Buffer.byteLength(content, "utf8") > MAX_CONTENT_BYTES) throw new Error("HERMES_RESPONSE_TOO_LARGE");
  const trimmed = content.trim();
  let jsonContent = trimmed.startsWith("```json\n") && trimmed.endsWith("\n```")
    ? trimmed.slice(8, -4).trim()
    : trimmed;
  if (!jsonContent.startsWith("{")) {
    const objectStart = jsonContent.indexOf("{");
    if (objectStart < 1 || objectStart > 8_000) throw new Error("HERMES_PROTOCOL_INVALID");
    jsonContent = jsonContent.slice(objectStart).trim();
  }
  let payload: unknown;
  try { payload = JSON.parse(jsonContent); } catch { throw new Error("HERMES_PROTOCOL_INVALID"); }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("HERMES_PROTOCOL_INVALID");
  const record = payload as Record<string, unknown>;
  if (record.type === "final") {
    const finalContent = typeof record.content === "string" ? record.content.trim() : "";
    if (!finalContent || finalContent.length > 50_000) throw new Error("HERMES_PROTOCOL_INVALID");
    return { content: finalContent, toolCalls: [] };
  }
  if (record.type !== "tool_calls" || !Array.isArray(record.calls) || record.calls.length < 1 || record.calls.length > 4) {
    throw new Error("HERMES_PROTOCOL_INVALID");
  }
  const toolCalls = record.calls.map((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) throw new Error("HERMES_PROTOCOL_INVALID");
    const call = item as Record<string, unknown>;
    const name = typeof call.name === "string" ? call.name.trim() : "";
    if (!BROKER_TOOL_NAMES.has(name)) throw new Error("HERMES_TOOL_FORBIDDEN");
    const id = typeof call.id === "string" && /^[a-zA-Z0-9_-]{1,100}$/.test(call.id) ? call.id : `hermes_call_${index + 1}`;
    const args = call.arguments;
    if (!args || typeof args !== "object" || Array.isArray(args)) throw new Error("HERMES_PROTOCOL_INVALID");
    return { id, name, arguments: JSON.stringify(args) };
  });
  return { content: "", toolCalls };
}

export async function requestHermesCompletion(params: {
  messages: AiChatMessage[];
  tools: AiToolDefinition[];
  timeoutMs?: number;
  correlationId?: string;
  config?: HermesApiConfig;
  fetchImpl?: typeof fetch;
}): Promise<AiCompletionResult> {
  const config = runtimeConfig(params.config);
  const fetchImpl = params.fetchImpl ?? fetch;
  const startedAt = performance.now();
  const response = await fetchImpl(`${config.url}/v1/chat/completions`, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${config.secret}`,
      "Content-Type": "application/json",
      ...(params.correlationId ? { "Idempotency-Key": params.correlationId.slice(0, 180) } : {}),
    },
    body: JSON.stringify({ model: config.model, messages: buildHermesBrokerMessages(params), stream: false }),
    signal: AbortSignal.timeout(params.timeoutMs ?? 25_000),
  });
  if (!response.ok) throw new Error(`HERMES_API_UNAVAILABLE:${response.status}`);
  const raw = await response.text();
  if (Buffer.byteLength(raw, "utf8") > MAX_HTTP_BYTES) throw new Error("HERMES_HTTP_RESPONSE_TOO_LARGE");
  let payload: unknown;
  try { payload = JSON.parse(raw); } catch { throw new Error("HERMES_API_JSON_INVALID"); }
  const data = payload as { choices?: Array<{ message?: { content?: string | null } }>; usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number } };
  const broker = parseHermesBrokerContent(String(data?.choices?.[0]?.message?.content ?? ""));
  return {
    ...broker,
    metrics: {
      provider: "hermes",
      model: config.model,
      runtime: "hermes-docker",
      sessionId: response.headers.get("X-Hermes-Session-Id"),
      latencyMs: Math.round(performance.now() - startedAt),
      promptTokens: data.usage?.prompt_tokens ?? null,
      completionTokens: data.usage?.completion_tokens ?? null,
      totalTokens: data.usage?.total_tokens ?? null,
    },
  };
}
