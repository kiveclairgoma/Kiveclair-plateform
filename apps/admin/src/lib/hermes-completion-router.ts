import { requestAiCompletion, type AiChatMessage, type AiCompletionResult, type AiToolDefinition } from "./ai-provider.ts";
import { requestHermesCompletion } from "./hermes-api-client.ts";
import type { GatewayAudience } from "./hermes-gateway-policy.ts";

export interface GatewayCompletionParams {
  messages: AiChatMessage[];
  tools?: AiToolDefinition[];
  timeoutMs?: number;
  maxTokens?: number;
  correlationId?: string;
}

type CompletionFn = (params: GatewayCompletionParams) => Promise<AiCompletionResult>;

export function completionRuntimeForAudience(audience: GatewayAudience): "hermes-docker" | "direct-provider" {
  return audience === "telegram" ? "hermes-docker" : "direct-provider";
}

export function createCompletionRouter(dependencies: { direct: CompletionFn; hermes: CompletionFn }) {
  return (audience: GatewayAudience, params: GatewayCompletionParams): Promise<AiCompletionResult> => {
    if (completionRuntimeForAudience(audience) === "hermes-docker") return dependencies.hermes(params);
    return dependencies.direct(params);
  };
}

export const requestGatewayCompletion = createCompletionRouter({
  direct: requestAiCompletion,
  hermes: (params) => requestHermesCompletion({
    messages: params.messages,
    tools: params.tools ?? [],
    timeoutMs: params.timeoutMs,
    correlationId: params.correlationId,
  }),
});
