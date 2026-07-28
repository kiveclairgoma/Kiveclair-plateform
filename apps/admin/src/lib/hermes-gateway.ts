import { count, db, eq, schema } from "@kiveclair/db";
import { HERMES_EXECUTIVE_SYSTEM_PROMPT } from "./agents";
import {
  requestAiCompletion,
  type AiChatMessage,
  type AiCompletionMetrics,
  type AiToolDefinition,
} from "./ai-provider";
import { ALL_KINDS, allowedKinds, countPending, listPending, type PendingKind } from "./moderation";
import {
  gatewayToolsForAudience,
  routeGatewayIntent,
  sanitizeGatewayToolCalls,
  type GatewayAudience,
  type GatewaySpecialist,
  type GatewayToolName,
} from "./hermes-gateway-policy";

interface GatewayActor {
  id?: number;
  role: string;
  label?: string;
}

export interface HermesGatewayTrace {
  tool: GatewayToolName;
  ok: boolean;
  summary: string;
  result?: unknown;
}

export interface HermesGatewayResult {
  content: string;
  specialist: GatewaySpecialist;
  agentSlug?: string;
  routeReason: string;
  traces: HermesGatewayTrace[];
  metrics: AiCompletionMetrics & { rounds: number };
}

const SPECIALIST_PROMPTS: Record<GatewaySpecialist, string> = {
  hermes: "Tu pilotes la mission de bout en bout et délègues mentalement les étapes aux spécialistes adéquats.",
  content: "Tu es le Sub-Agent Content. Produis un contenu complet, ses métadonnées SEO et un brief visuel précis. Si une création est demandée et que l'outil est disponible, enregistre un brouillon pending.",
  code: "Tu es le Sub-Agent Code/Dev. Inspecte ou corrige uniquement le code fourni dans la conversation. N'affirme jamais avoir lu ou modifié un dépôt sans contenu ou outil le prouvant. N'exécute aucune commande système.",
  moderation: "Tu es le Sub-Agent Modération. Analyse les files et candidatures sans prendre de décision finale. Donne critères, risques et présélection argumentée.",
  analytics: "Tu es le Sub-Agent Analytics. Utilise les chiffres PostgreSQL retournés par les outils, explicite la période et n'invente aucune métrique.",
};

const PUBLIC_PROMPT = `Tu es Hermes Concierge, la passerelle de support public de Kiveclair a Goma (RDC).
Reponds chaleureusement et sans jargon, en trois phrases maximum.
Perimetre: Bitcoin et Lightning, Academy (academy.kiveclair.com), evenements (events.kiveclair.com), open source (hub.kiveclair.com).
Tu n'as aucun acces aux outils internes ni aux donnees privees. N'invente jamais une inscription, un paiement, une date ou une action.`;

const TOOL_DEFINITIONS: Record<GatewayToolName, AiToolDefinition> = {
  analytics_snapshot: {
    type: "function",
    function: {
      name: "analytics_snapshot",
      description: "Retourne les statistiques réelles PostgreSQL: membres, événements, inscriptions, articles et brouillons.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  moderation_queue_summary: {
    type: "function",
    function: {
      name: "moderation_queue_summary",
      description: "Retourne les volumes pending autorisés et, si demandé, un échantillon non sensible d'une file.",
      parameters: {
        type: "object",
        properties: {
          kind: { type: "string", enum: ALL_KINDS },
          limit: { type: "integer", minimum: 1, maximum: 10 },
        },
        additionalProperties: false,
      },
    },
  },
  content_draft_create: {
    type: "function",
    function: {
      name: "content_draft_create",
      description: "Enregistre dans PostgreSQL un brouillon d'article complet au statut pending; ne publie jamais.",
      parameters: {
        type: "object",
        required: ["title", "markdown", "metaTitle", "metaDescription", "visualBrief"],
        properties: {
          title: { type: "string", minLength: 8, maxLength: 300 },
          slug: { type: "string", maxLength: 300 },
          markdown: { type: "string", minLength: 300, maxLength: 30000 },
          metaTitle: { type: "string", maxLength: 100 },
          metaDescription: { type: "string", maxLength: 300 },
          visualBrief: { type: "string", minLength: 20, maxLength: 2000 },
          language: { type: "string", enum: ["fr", "en", "sw"] },
        },
        additionalProperties: false,
      },
    },
  },
};

function slugify(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 280);
}

function safeText(value: unknown, maxLength: number): string {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

async function analyticsSnapshot() {
  const [approvedMembers, pendingMembers, approvedEvents, registrations, approvedArticles, pendingDrafts] = await Promise.all([
    db.select({ value: count(schema.membre.id) }).from(schema.membre).where(eq(schema.membre.statut, "approved")),
    db.select({ value: count(schema.membre.id) }).from(schema.membre).where(eq(schema.membre.statut, "pending")),
    db.select({ value: count(schema.evenement.id) }).from(schema.evenement).where(eq(schema.evenement.statut, "approved")),
    db.select({ value: count(schema.inscriptionEvt.id) }).from(schema.inscriptionEvt),
    db.select({ value: count(schema.article.id) }).from(schema.article).where(eq(schema.article.statut, "approved")),
    db.select({ value: count(schema.articleDraft.id) }).from(schema.articleDraft).where(eq(schema.articleDraft.statut, "pending")),
  ]);
  return {
    generatedAt: new Date().toISOString(),
    members: { approved: Number(approvedMembers[0]?.value ?? 0), pending: Number(pendingMembers[0]?.value ?? 0) },
    events: { approved: Number(approvedEvents[0]?.value ?? 0), registrations: Number(registrations[0]?.value ?? 0) },
    media: { approvedArticles: Number(approvedArticles[0]?.value ?? 0), pendingArticleDrafts: Number(pendingDrafts[0]?.value ?? 0) },
  };
}

async function moderationSummary(actor: GatewayActor, args: Record<string, unknown>) {
  const kinds = actor.id ? await allowedKinds(actor.id, actor.role) : (actor.role === "admin" || actor.role === "hq" ? ALL_KINDS : []);
  const requested = safeText(args.kind, 80) as PendingKind;
  const selectedKinds = requested && kinds.includes(requested) ? [requested] : kinds;
  const counts = await countPending(selectedKinds);
  if (!requested || !selectedKinds.includes(requested)) return { counts };
  const rows = await listPending(requested, Math.min(Math.max(Number(args.limit) || 5, 1), 10));
  return {
    counts,
    sample: rows.map((row) => ({
      id: row.id,
      title: safeText(row.titre ?? row.nom ?? row.theme ?? row.domaineExpertise ?? "", 180),
      city: safeText(row.ville ?? row.region ?? "", 100),
      submittedAt: row.dateSoumission ?? row.dateCreation ?? row.date ?? null,
    })),
  };
}

async function createContentDraft(actor: GatewayActor, args: Record<string, unknown>) {
  if (actor.role !== "admin" && actor.role !== "hq") throw new Error("TOOL_FORBIDDEN");
  const title = safeText(args.title, 300);
  const markdown = safeText(args.markdown, 30_000);
  const metaTitle = safeText(args.metaTitle, 100);
  const metaDescription = safeText(args.metaDescription, 300);
  const visualBrief = safeText(args.visualBrief, 2_000);
  if (title.length < 8 || markdown.length < 300 || !metaTitle || !metaDescription || visualBrief.length < 20) {
    throw new Error("DRAFT_PAYLOAD_INVALID");
  }
  const slug = slugify(safeText(args.slug, 300) || title);
  const [draft] = await db.insert(schema.articleDraft).values({
    langue: ["fr", "en", "sw"].includes(String(args.language)) ? String(args.language) : "fr",
    titre: title,
    slug,
    contenuMarkdown: `${markdown}\n\n---\n\n## Brief visuel\n${visualBrief}`,
    metaTitre: metaTitle,
    metaDesc: metaDescription,
    statut: "pending",
    version: 1,
  }).returning({ id: schema.articleDraft.id });
  return { draftId: draft.id, status: "pending", slug, moderationUrl: `/moderation/articleDraft` };
}

async function executeTool(name: GatewayToolName, actor: GatewayActor, args: Record<string, unknown>) {
  if (name === "analytics_snapshot") return analyticsSnapshot();
  if (name === "moderation_queue_summary") return moderationSummary(actor, args);
  return createContentDraft(actor, args);
}

function mergeMetrics(first: AiCompletionMetrics, second?: AiCompletionMetrics): AiCompletionMetrics & { rounds: number } {
  return {
    provider: second?.provider ?? first.provider,
    model: second?.model ?? first.model,
    latencyMs: first.latencyMs + (second?.latencyMs ?? 0),
    promptTokens: (first.promptTokens ?? 0) + (second?.promptTokens ?? 0) || null,
    completionTokens: (first.completionTokens ?? 0) + (second?.completionTokens ?? 0) || null,
    totalTokens: (first.totalTokens ?? 0) + (second?.totalTokens ?? 0) || null,
    rounds: second ? 2 : 1,
  };
}

export async function runHermesGateway(params: {
  audience: GatewayAudience;
  actor: GatewayActor;
  instruction: string;
  requestedAgentSlug?: string;
  timeoutMs?: number;
}): Promise<HermesGatewayResult> {
  const route = routeGatewayIntent(params.instruction, params.requestedAgentSlug);
  const allowedTools = gatewayToolsForAudience(params.audience, params.actor.role);
  const systemPrompt = params.audience === "public"
    ? PUBLIC_PROMPT
    : `${HERMES_EXECUTIVE_SYSTEM_PROMPT} ${SPECIALIST_PROMPTS[route.specialist]} Tu es Hermes AI Gateway: utilise uniquement les outils fournis, annonce ce qui a réellement été exécuté et distingue un brouillon pending d'une publication.`;
  const messages: AiChatMessage[] = [
    { role: "system", content: systemPrompt },
    { role: "user", content: params.instruction },
  ];
  const first = await requestAiCompletion({
    messages,
    tools: allowedTools.map((name) => TOOL_DEFINITIONS[name]),
    timeoutMs: params.timeoutMs ?? 7_000,
    maxTokens: 800,
  });
  const safeCalls = sanitizeGatewayToolCalls(first.toolCalls, allowedTools);
  if (safeCalls.length === 0) {
    return {
      content: first.content,
      specialist: route.specialist,
      agentSlug: route.agentSlug,
      routeReason: route.reason,
      traces: [],
      metrics: mergeMetrics(first.metrics),
    };
  }

  const traces: HermesGatewayTrace[] = [];
  const assistantCalls = safeCalls.map((call) => ({
    id: call.id,
    type: "function" as const,
    function: { name: call.name, arguments: JSON.stringify(call.arguments) },
  }));
  messages.push({ role: "assistant", content: first.content || null, tool_calls: assistantCalls });
  for (const call of safeCalls) {
    try {
      const result = await executeTool(call.name, params.actor, call.arguments);
      traces.push({ tool: call.name, ok: true, summary: "Outil exécuté", result });
      messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify({ ok: true, result }) });
    } catch (error) {
      const reason = error instanceof Error ? error.message : "TOOL_FAILED";
      traces.push({ tool: call.name, ok: false, summary: reason });
      messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify({ ok: false, error: reason }) });
    }
  }
  const second = await requestAiCompletion({ messages, timeoutMs: params.timeoutMs ?? 7_000, maxTokens: 800 });
  return {
    content: second.content,
    specialist: route.specialist,
    agentSlug: route.agentSlug,
    routeReason: route.reason,
    traces,
    metrics: mergeMetrics(first.metrics, second.metrics),
  };
}
