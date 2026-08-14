/**
 * Agent IA direct — appele DeepSeek V4 Pro avec function calling.
 * Memes capacites que Hermes, sans le protocole JSON broker.
 * Latence < 3s.
 */

import type { AiChatMessage } from "./ai-provider.ts";
import { createHermesCapabilityRuntime, type CapabilityActor } from "./hermes-capability-runtime.ts";
import { assertAgenticActor as assertAgenticActorPolicy } from "./agentic-actor.mjs";
import { resolveDeepSeekModel } from "./ai-model-policy.mjs";

// ── Outils ──

const TOOLS = [
  {
    type: "function" as const,
    function: {
      name: "read",
      description: "Lecture universelle : recherche Web (DuckDuckGo), lecture d'URL HTTPS, ou lecture base PostgreSQL (tasks, events, members, articles, article_drafts, documents, ideas, analytics, moderation, finances).",
      parameters: {
        type: "object" as const,
        required: ["source", "target"],
        properties: {
          source: { type: "string", enum: ["web", "url", "database"] },
          target: { type: "string" },
          query: { type: "string" },
          limit: { type: "integer", minimum: 1, maximum: 100 },
        },
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "create",
      description: "Crée un artefact (article, message, rapport). Retourne un artifactId.",
      parameters: {
        type: "object" as const,
        required: ["kind", "title", "content"],
        properties: {
          kind: { type: "string" },
          title: { type: "string", maxLength: 300 },
          content: { type: "string", maxLength: 50000 },
          format: { type: "string", enum: ["markdown", "text"] },
        },
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "persist",
      description: "Persiste dans PostgreSQL (article_draft, task, event, document).",
      parameters: {
        type: "object" as const,
        required: ["collection"],
        properties: {
          collection: { type: "string", enum: ["article_draft", "task", "event", "document"] },
          artifactId: { type: "string" },
          title: { type: "string", maxLength: 300 },
          content: { type: "string", maxLength: 30000 },
          metadata: { type: "object" },
        },
      },
    },
  },
];

// ── Implémentation outils ──

const ARTIFACT_STORE = new Map<string, { kind: string; title: string; content: string; format: string }>();

export function assertAgenticActor(actor: CapabilityActor | undefined): CapabilityActor {
  return assertAgenticActorPolicy(actor) as CapabilityActor;
}

export async function executeRead(
  source: string,
  target: string,
  _query: string | undefined,
  limit: number | undefined,
  actor: CapabilityActor,
): Promise<unknown> {
  try {
    const verifiedActor = assertAgenticActor(actor);
    const runtime = createHermesCapabilityRuntime({ actor: verifiedActor, instruction: `read ${source} ${target}` });
    return await runtime.execute("read", { source, target, limit: limit ?? 20 });
  } catch (e) {
    const prefix = source === "database" ? "Lecture base échouée" : source === "url" ? "URL inaccessible" : "Recherche échouée";
    return { error: `${prefix}: ${(e as Error).message}` };
  }
}

// ── Fonction principale ──

export interface AgenticResult {
  content: string;
  latencyMs: number;
  toolCalls?: Array<{ name: string; ok: boolean; summary: string }>;
}

export async function requestAgenticCompletion(params: {
  instruction: string;
  history?: AiChatMessage[];
  systemPrompt?: string;
  timeoutMs?: number;
  correlationId?: string;
  actor: CapabilityActor;
}): Promise<AgenticResult> {
  const actor = assertAgenticActor(params.actor);
  const key = process.env.DEEPSEEK_API_KEY;
  if (!key) throw new Error("DEEPSEEK_NOT_CONFIGURED");

  const startedAt = performance.now();
  const traces: Array<{ name: string; ok: boolean; summary: string }> = [];

  const messages: Array<{
    role: string; content: string | null;
    tool_calls?: Array<{ id: string; type: string; function: { name: string; arguments: string } }>;
    tool_call_id?: string; name?: string;
  }> = [];

  if (params.systemPrompt) messages.push({ role: "system", content: params.systemPrompt });
  if (params.history?.length) {
    for (const msg of params.history.slice(-8)) {
      if (msg.role === "user" || msg.role === "assistant") messages.push({ role: msg.role, content: msg.content ?? "" });
    }
  }
  messages.push({ role: "user", content: params.instruction });

  const headers = {
    "Authorization": `Bearer ${key}`,
    "Content-Type": "application/json",
  };

  const callApi = (msgs: typeof messages, timeout: number) =>
    fetch("https://api.deepseek.com/v1/chat/completions", {
      method: "POST", headers,
      body: JSON.stringify({ model: resolveDeepSeekModel(process.env.DEEPSEEK_MODEL), messages: msgs, tools: TOOLS, max_tokens: 800, stream: false }),
      signal: AbortSignal.timeout(timeout),
    });

  // Boucle agentique : jusqu'à 3 tours
  for (let round = 0; round < 3; round++) {
    const response = await callApi(messages, (params.timeoutMs ?? 15_000) + round * 5_000);
    if (!response.ok) throw new Error(`AI_UNAVAILABLE:${response.status}`);
    const data = await response.json() as {
      choices?: Array<{ message?: { content?: string | null; tool_calls?: Array<{ id: string; function: { name: string; arguments: string } }> } }>;
    };

    const choice = data?.choices?.[0]?.message;
    if (!choice) throw new Error("AI_EMPTY_RESPONSE");

    if (!choice.tool_calls?.length) {
      return { content: String(choice.content ?? "").trim(), latencyMs: Math.round(performance.now() - startedAt), toolCalls: traces };
    }

    // Exécuter les outils
    const tc = choice.tool_calls[0];
    const name = tc.function.name;
    let args: Record<string, unknown> = {};
    try { args = JSON.parse(tc.function.arguments); } catch { /* vide */ }

    messages.push({ role: "assistant", content: choice.content, tool_calls: [tc] });

    let toolResult: unknown;
    try {
      if (name === "read") {
        toolResult = await executeRead(String(args.source ?? "web"), String(args.target ?? ""), typeof args.query === "string" ? args.query : undefined, typeof args.limit === "number" ? args.limit : undefined, actor);
      } else if (name === "create") {
        const id = `artifact_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        ARTIFACT_STORE.set(id, { kind: String(args.kind ?? "article"), title: String(args.title ?? ""), content: String(args.content ?? ""), format: String(args.format ?? "markdown") });
        toolResult = { artifactId: id, kind: args.kind, title: args.title, stored: true };
      } else if (name === "persist") {
        try {
          const runtime = createHermesCapabilityRuntime({ actor, instruction: `persist ${args.collection}` });
          toolResult = await runtime.execute("persist", args);
        } catch (e) { toolResult = { error: `Persistance échouée: ${(e as Error).message}` }; }
      } else {
        toolResult = { error: `Outil inconnu: ${name}` };
      }
      const toolError = toolResult && typeof toolResult === "object" && !Array.isArray(toolResult)
        ? (toolResult as { error?: unknown }).error
        : undefined;
      traces.push({
        name,
        ok: typeof toolError !== "string",
        summary: typeof toolError === "string" ? toolError : `${name} exécuté`,
      });
    } catch (e) {
      toolResult = { error: `${name} échoué: ${(e as Error).message}` };
      traces.push({ name, ok: false, summary: (e as Error).message });
    }

    messages.push({ role: "tool", tool_call_id: tc.id, content: JSON.stringify(toolResult) });
  }

  // Synthèse finale
  const finalResponse = await callApi(messages, (params.timeoutMs ?? 15_000) + 10_000);
  if (!finalResponse.ok) throw new Error(`AI_UNAVAILABLE:${finalResponse.status}`);
  const finalData = await finalResponse.json() as { choices?: Array<{ message?: { content?: string | null } }> };
  return { content: String(finalData?.choices?.[0]?.message?.content ?? "").trim(), latencyMs: Math.round(performance.now() - startedAt), toolCalls: traces };
}
