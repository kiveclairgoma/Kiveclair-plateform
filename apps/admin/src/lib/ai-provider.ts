import { resolveDeepSeekModel, resolveOpenAiModel, resolveOpenRouterModel } from "./ai-model-policy.mjs";

export interface AiCompletionMetrics {
  provider: "hermes" | "deepseek" | "openai" | "openrouter" | "database";
  model: string;
  runtime?: "hermes-docker";
  sessionId?: string | null;
  latencyMs: number;
  promptTokens: number | null;
  completionTokens: number | null;
  totalTokens: number | null;
}

export interface AiCompletionResult {
  content: string;
  metrics: AiCompletionMetrics;
  toolCalls: AiToolCall[];
}

export interface AiToolCall {
  id: string;
  name: string;
  arguments: string;
}

export interface AiChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_call_id?: string;
  tool_calls?: Array<{
    id: string;
    type: "function";
    function: { name: string; arguments: string };
  }>;
}

export interface AiToolDefinition {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

interface ProviderConfig {
  provider: "deepseek" | "openai" | "openrouter";
  apiKey: string;
  url: string;
  model: string;
}

function configuredProviders(): ProviderConfig[] {
  const providers: ProviderConfig[] = [];
  if (process.env.DEEPSEEK_API_KEY) {
    providers.push({
      provider: "deepseek",
      apiKey: process.env.DEEPSEEK_API_KEY,
      url: "https://api.deepseek.com/v1/chat/completions",
      model: resolveDeepSeekModel(process.env.DEEPSEEK_MODEL),
    });
  }
  if (process.env.OPENAI_API_KEY) {
    providers.push({
      provider: "openai",
      apiKey: process.env.OPENAI_API_KEY,
      url: "https://api.openai.com/v1/chat/completions",
      model: resolveOpenAiModel(process.env.OPENAI_MODEL),
    });
  }
  if (process.env.OPENROUTER_API_KEY) {
    providers.push({
      provider: "openrouter",
      apiKey: process.env.OPENROUTER_API_KEY,
      url: "https://openrouter.ai/api/v1/chat/completions",
      model: resolveOpenRouterModel(process.env.OPENROUTER_MODEL),
    });
  }
  return providers;
}

export function parseAiCompletionPayload(payload: unknown): {
  content: string;
  toolCalls: AiToolCall[];
  usage: { promptTokens: number | null; completionTokens: number | null; totalTokens: number | null };
} {
  const data = payload as {
    choices?: Array<{ message?: {
      content?: string | null;
      tool_calls?: Array<{ id?: string; function?: { name?: string; arguments?: string } }>;
    } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
  };
  const message = data?.choices?.[0]?.message;
  const toolCalls = (message?.tool_calls ?? []).flatMap((call) => {
    const id = String(call.id ?? "").trim();
    const name = String(call.function?.name ?? "").trim();
    if (!id || !name) return [];
    return [{ id, name, arguments: String(call.function?.arguments ?? "{}") }];
  });
  return {
    content: typeof message?.content === "string" ? message.content.trim() : "",
    toolCalls,
    usage: {
      promptTokens: data?.usage?.prompt_tokens ?? null,
      completionTokens: data?.usage?.completion_tokens ?? null,
      totalTokens: data?.usage?.total_tokens ?? null,
    },
  };
}

export async function requestAiCompletion(params: {
  systemPrompt?: string;
  userContent?: string;
  messages?: AiChatMessage[];
  tools?: AiToolDefinition[];
  timeoutMs?: number;
  maxTokens?: number;
}): Promise<AiCompletionResult> {
  const providers = configuredProviders();
  if (providers.length === 0) throw new Error("AI_NOT_CONFIGURED");

  const errors: string[] = [];
  for (const config of providers) {
    const startedAt = performance.now();
    try {
      const response = await fetch(config.url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          "Content-Type": "application/json",
          ...(config.provider === "openrouter"
            ? { "HTTP-Referer": "https://admin.kiveclair.com", "X-Title": "Kiveclair Admin" }
            : {}),
        },
        body: JSON.stringify({
          model: config.model,
          messages: params.messages ?? [
            { role: "system", content: params.systemPrompt ?? "" },
            { role: "user", content: params.userContent ?? "" },
          ],
          ...(params.tools?.length ? { tools: params.tools, tool_choice: "auto" } : {}),
          max_tokens: Math.max(params.maxTokens ?? 800, config.provider === "deepseek" ? 800 : 1),
          temperature: 0.3,
        }),
        signal: AbortSignal.timeout(params.timeoutMs ?? 7_000),
      });

      if (!response.ok) {
        errors.push(`${config.provider}:${response.status}`);
        continue;
      }

      const parsed = parseAiCompletionPayload(await response.json());
      if (!parsed.content && parsed.toolCalls.length === 0) {
        errors.push(`${config.provider}:empty`);
        continue;
      }

      return {
        content: parsed.content,
        toolCalls: parsed.toolCalls,
        metrics: {
          provider: config.provider,
          model: config.model,
          latencyMs: Math.round(performance.now() - startedAt),
          promptTokens: parsed.usage.promptTokens,
          completionTokens: parsed.usage.completionTokens,
          totalTokens: parsed.usage.totalTokens,
        },
      };
    } catch (error) {
      errors.push(`${config.provider}:${error instanceof Error ? error.name : "unknown"}`);
    }
  }

  throw new Error(`AI_UNAVAILABLE:${errors.join(",")}`);
}
