import { AGENT_REGISTRY } from "./agents.ts";

export type GatewayAudience = "internal" | "telegram" | "public";
export type GatewaySpecialist = "hermes" | "content" | "code" | "moderation" | "analytics";
export type GatewayToolName = "analytics_snapshot" | "moderation_queue_summary" | "content_draft_create";

export interface GatewayRoute {
  specialist: GatewaySpecialist;
  agentSlug?: string;
  reason: string;
}

export interface RawGatewayToolCall {
  id: string;
  name: string;
  arguments: string;
}

export interface SafeGatewayToolCall {
  id: string;
  name: GatewayToolName;
  arguments: Record<string, unknown>;
}

const SPECIALIST_BY_AGENT: Record<string, GatewaySpecialist> = {
  blog: "content",
  "social-producer": "content",
  correcteur: "content",
  traduction: "content",
  veille: "content",
  "hub-analyzer": "code",
  "hub-response": "code",
  "pre-moderation": "moderation",
  speakers: "moderation",
  organisateurs: "moderation",
  performance: "analytics",
  "events-intelligence": "analytics",
};

const INTENT_PATTERNS: Array<{ specialist: GatewaySpecialist; pattern: RegExp }> = [
  { specialist: "moderation", pattern: /\b(mod[eé]r|pr[eé]s[eé]lection|candidature|speaker|organisateur|approuv|rejet)\w*/i },
  { specialist: "analytics", pattern: /\b(analytique|statistique|m[eé]trique|fr[eé]quentation|inscription|performance|kpi|tableau de bord|calcule?)\w*/i },
  { specialist: "code", pattern: /\b(code|script|typescript|javascript|python|sql|bug|debug|corrige|inspecte|refactor|api)\w*/i },
  { specialist: "content", pattern: /\b(article|blog|seo|contenu|r[eé]dige|visuel|image|post|publication|newsletter|meta)\w*/i },
];

export function routeGatewayIntent(instruction: string, requestedAgentSlug?: string): GatewayRoute {
  if (requestedAgentSlug && AGENT_REGISTRY.some((agent) => agent.slug === requestedAgentSlug)) {
    return {
      specialist: SPECIALIST_BY_AGENT[requestedAgentSlug] ?? "hermes",
      agentSlug: requestedAgentSlug,
      reason: "agent-explicite",
    };
  }
  const detected = INTENT_PATTERNS.find((entry) => entry.pattern.test(instruction));
  return {
    specialist: detected?.specialist ?? "hermes",
    reason: detected ? "intention-detectee" : "orchestration-generale",
  };
}

export function gatewayToolsForAudience(audience: GatewayAudience, actorRole: string): GatewayToolName[] {
  if (audience === "public") return [];
  if (!["lead", "admin", "hq"].includes(actorRole)) return [];
  const tools: GatewayToolName[] = ["analytics_snapshot", "moderation_queue_summary"];
  if (actorRole === "admin" || actorRole === "hq") tools.push("content_draft_create");
  return tools;
}

export function sanitizeGatewayToolCalls(
  calls: readonly RawGatewayToolCall[],
  allowedTools: readonly GatewayToolName[],
): SafeGatewayToolCall[] {
  const allowed = new Set(allowedTools);
  const safe: SafeGatewayToolCall[] = [];
  for (const call of calls.slice(0, 4)) {
    if (!allowed.has(call.name as GatewayToolName)) continue;
    try {
      const parsed = JSON.parse(call.arguments || "{}");
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) continue;
      safe.push({ id: call.id, name: call.name as GatewayToolName, arguments: parsed as Record<string, unknown> });
    } catch {
      continue;
    }
  }
  return safe;
}
