import { count, db, eq, schema } from "@kiveclair/db";
import { OIP_EXECUTIVE_SYSTEM_PROMPT } from "./agents";
import {
  type AiChatMessage,
  type AiCompletionMetrics,
  type AiToolDefinition,
} from "./ai-provider";
import { requestGatewayCompletion } from "./hermes-completion-router";
import { ALL_KINDS, allowedKinds, countPending, listPending, type PendingKind } from "./moderation";
import {
  formatTaskSnapshotResponse,
  gatewayToolsForAudience,
  requiredGatewayReadTarget,
  requiredGatewayTools,
  routeGatewayIntent,
  summarizeTasks,
  type GatewayAudience,
  type GatewaySpecialist,
  type GatewayToolName,
} from "./hermes-gateway-policy";
import { groundAgenticContent, runAgenticToolLoop } from "./hermes-capabilities";
import { createHermesCapabilityRuntime } from "./hermes-capability-runtime";
import type { CapabilityActor } from "./hermes-capability-runtime";
import { assertGatewayActor } from "./agentic-actor.mjs";

export interface GatewayActor {
  id?: number;
  role: string;
  label?: string;
}

export interface OipGatewayTrace {
  tool: GatewayToolName;
  ok: boolean;
  summary: string;
  result?: unknown;
}

export interface OipGatewayResult {
  content: string;
  specialist: GatewaySpecialist;
  agentSlug?: string;
  routeReason: string;
  traces: OipGatewayTrace[];
  metrics: AiCompletionMetrics & { rounds: number };
}

const SPECIALIST_PROMPTS: Record<GatewaySpecialist, string> = {
  oip: "Tu pilotes la mission de bout en bout et délègues mentalement les étapes aux spécialistes adéquats.",
  content: "Tu es le Sub-Agent Content. Produis un contenu complet, ses métadonnées SEO et un brief visuel précis. Si une création est demandée et que l'outil est disponible, enregistre un brouillon pending.",
  code: "Tu es le Sub-Agent Code/Dev. Inspecte ou corrige uniquement le code fourni dans la conversation. N'affirme jamais avoir lu ou modifié un dépôt sans contenu ou outil le prouvant. N'exécute aucune commande système.",
  moderation: "Tu es le Sub-Agent Modération. Analyse les files et candidatures sans prendre de décision finale. Donne critères, risques et présélection argumentée.",
  analytics: "Tu es le Sub-Agent Analytics. Utilise les chiffres PostgreSQL retournés par les outils, explicite la période et n'invente aucune métrique.",
};

const PUBLIC_PROMPT = `Tu es Oip Concierge, la passerelle de support public de Kiveclair a Goma (RDC).
Reponds chaleureusement et sans jargon, en trois phrases maximum.
Perimetre: Bitcoin et Lightning, Academy (academy.kiveclair.com), evenements (events.kiveclair.com), open source (hub.kiveclair.com).
Tu n'as aucun acces aux outils internes ni aux donnees privees. N'invente jamais une inscription, un paiement, une date ou une action.`;

const TOOL_DEFINITIONS: Record<GatewayToolName, AiToolDefinition> = {
  read: {
    type: "function",
    function: {
      name: "read",
      description: "Capacité universelle de lecture et recherche. Recherche le Web, lit une URL HTTPS publique, un fichier texte du dépôt, ou une ressource PostgreSQL autorisée. Ne fournit jamais de SQL, shell ou secret.",
      parameters: {
        type: "object", required: ["source", "target"], additionalProperties: false,
        properties: {
          source: { type: "string", enum: ["web", "url", "code", "database"] },
          target: { type: "string", description: "Requête Web, URL, chemin relatif du dépôt, ou ressource: tasks/events/members/articles/documents/ideas/analytics/moderation" },
          query: { type: "string", maxLength: 300 }, limit: { type: "integer", minimum: 1, maximum: 100 },
        },
      },
    },
  },
  create: {
    type: "function",
    function: {
      name: "create",
      description: "Crée dans le run un artefact général (article, cours, code, script, rapport, résumé ou message) à partir du contenu que tu as rédigé.",
      parameters: {
        type: "object", required: ["kind", "title", "content"], additionalProperties: false,
        properties: { kind: { type: "string", maxLength: 80 }, title: { type: "string", maxLength: 300 }, content: { type: "string", maxLength: 50000 }, format: { type: "string", enum: ["markdown", "text", "code", "json"] } },
      },
    },
  },
  persist: {
    type: "function",
    function: {
      name: "persist",
      description: "Persiste un artefact ou un contenu dans une collection Kiveclair autorisée, sans SQL libre. Les contenus éditoriaux restent pending.",
      parameters: {
        type: "object", required: ["collection"], additionalProperties: false,
        properties: { collection: { type: "string", enum: ["task", "event", "idea", "document", "article_draft"] }, artifactId: { type: "string" }, title: { type: "string", maxLength: 300 }, content: { type: "string", maxLength: 30000 }, metadata: { type: "object" } },
      },
    },
  },
  distribute: {
    type: "function",
    function: {
      name: "distribute",
      description: "Envoie explicitement sur Telegram ou prépare des brouillons Postiz pending audités. Postiz ne constitue jamais une preuve de publication avant approbation et reçu vérifié.",
      parameters: {
        type: "object", required: ["channel", "mode"], additionalProperties: false,
        properties: { channel: { type: "string", enum: ["telegram", "postiz"] }, mode: { type: "string", enum: ["send", "draft", "schedule"], description: "telegram exige send; postiz accepte draft ou schedule" }, artifactId: { type: "string" }, content: { type: "string", maxLength: 10000 }, targets: { type: "array", items: { type: "string", enum: ["facebook", "instagram", "linkedin", "x"] }, maxItems: 4 }, scheduledAt: { type: "string", description: "ISO-8601 obligatoire pour postiz/schedule" } },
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

async function tasksSnapshot(actor: GatewayActor) {
  const [rows, identities] = await Promise.all([
    db.select({
      id: schema.teemTask.id,
      titre: schema.teemTask.titre,
      responsable: schema.teemTask.responsable,
      deadline: schema.teemTask.deadline,
      urgent: schema.teemTask.urgent,
      statut: schema.teemTask.statut,
      createdBy: schema.teemTask.createdBy,
    }).from(schema.teemTask),
    actor.id
      ? db.select({ legacyId: schema.teemLegacyIdentity.id, name: schema.teemLegacyIdentity.name })
        .from(schema.teemLegacyIdentity)
        .where(eq(schema.teemLegacyIdentity.membreId, actor.id))
        .limit(1)
      : Promise.resolve([]),
  ]);
  return {
    generatedAt: new Date().toISOString(),
    source: "teem_task",
    ...summarizeTasks(rows, identities[0]),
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

/* Ancienne boucle spécialisée, neutralisée pendant la migration vers les quatre capacités universelles.
async function executeTool(name: GatewayToolName, actor: GatewayActor, args: Record<string, unknown>) {
  if (name === "tasks_snapshot") return tasksSnapshot(actor);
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
  history?: AiChatMessage[];
  requestedAgentSlug?: string;
  timeoutMs?: number;
}): Promise<OipGatewayResult> {
  const gatewayStartedAt = performance.now();
  const route = routeGatewayIntent(params.instruction, params.requestedAgentSlug);
  const allowedTools = gatewayToolsForAudience(params.audience, params.actor.role);
  const requiredTools = requiredGatewayTools(params.instruction, allowedTools);
  const systemPrompt = params.audience === "public"
    ? PUBLIC_PROMPT
    : `${OIP_EXECUTIVE_SYSTEM_PROMPT} ${SPECIALIST_PROMPTS[route.specialist]} Tu es Oip AI Gateway: utilise uniquement les outils fournis, annonce ce qui a réellement été exécuté et distingue un brouillon pending d'une publication.`;
  const messages: AiChatMessage[] = [
    { role: "system", content: systemPrompt },
    ...(params.history ?? []).filter((message) => message.role === "user" || message.role === "assistant").slice(-20),
    { role: "user", content: params.instruction },
  ];
  const traces: OipGatewayTrace[] = [];
  let deterministicTaskContent = "";
  if (requiredTools.length > 0) {
    const requiredCalls = requiredTools.map((name, index) => ({
      id: `required_${name}_${index}`,
      type: "function" as const,
      function: { name, arguments: "{}" },
    }));
    messages.push({ role: "assistant", content: null, tool_calls: requiredCalls });
    for (const call of requiredCalls) {
      try {
        const result = await executeTool(call.function.name, params.actor, {});
        traces.push({ tool: call.function.name, ok: true, summary: "Lecture PostgreSQL temps réel exécutée", result });
        if (call.function.name === "tasks_snapshot") {
          deterministicTaskContent = formatTaskSnapshotResponse(result as ReturnType<typeof summarizeTasks>);
        }
        messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify({ ok: true, result }) });
      } catch (error) {
        const reason = error instanceof Error ? error.message : "TOOL_FAILED";
        traces.push({ tool: call.function.name, ok: false, summary: reason });
        messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify({ ok: false, error: reason }) });
      }
    }
  }
  if (deterministicTaskContent) {
    return {
      content: deterministicTaskContent,
      specialist: "analytics",
      agentSlug: route.agentSlug,
      routeReason: "outil-taches-obligatoire",
      traces,
      metrics: {
        provider: "database",
        model: "teem_task-live",
        latencyMs: Math.round(performance.now() - gatewayStartedAt),
        promptTokens: null,
        completionTokens: null,
        totalTokens: null,
        rounds: 1,
      },
    };
  }
  const first = await requestAiCompletion({
    messages,
    tools: allowedTools.filter((name) => !requiredTools.includes(name)).map((name) => TOOL_DEFINITIONS[name]),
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
      traces,
      metrics: mergeMetrics(first.metrics),
    };
  }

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
*/

function mergeAgenticMetrics(items: AiCompletionMetrics[]): AiCompletionMetrics & { rounds: number } {
  const last = items.at(-1);
  if (!last) throw new Error("AI_METRICS_MISSING");
  const sum = (key: "promptTokens" | "completionTokens" | "totalTokens") => {
    const values = items.map((item) => item[key]).filter((value): value is number => typeof value === "number");
    return values.length ? values.reduce((total, value) => total + value, 0) : null;
  };
  return {
    provider: last.provider,
    model: last.model,
    ...(last.runtime ? { runtime: last.runtime } : {}),
    ...(last.sessionId ? { sessionId: last.sessionId } : {}),
    latencyMs: items.reduce((total, item) => total + item.latencyMs, 0),
    promptTokens: sum("promptTokens"),
    completionTokens: sum("completionTokens"),
    totalTokens: sum("totalTokens"),
    rounds: items.length,
  };
}

function isTaskOnlyInstruction(instruction: string): boolean {
  return !/\b(et|puis|ensuite|apr[eè]s|r[eé]dige|pr[eé]pare|cr[eé]e|sauvegarde|envoie|diffuse|publie|analyse le march[eé])\b/i.test(instruction);
}

export async function runHermesGateway(params: {
  audience: GatewayAudience;
  actor: GatewayActor;
  instruction: string;
  history?: AiChatMessage[];
  requestedAgentSlug?: string;
  timeoutMs?: number;
  correlationId?: string;
}): Promise<OipGatewayResult> {
  const startedAt = performance.now();
  const validatedActor = assertGatewayActor(params.audience, params.actor);
  const capabilityActor = params.audience === "public" ? null : validatedActor as CapabilityActor;
  const route = routeGatewayIntent(params.instruction, params.requestedAgentSlug);
  const allowedTools = gatewayToolsForAudience(params.audience, validatedActor.role);
  const requiredTools = requiredGatewayTools(params.instruction, allowedTools);
  const requiredReadTarget = requiredGatewayReadTarget(params.instruction, allowedTools);
  const runtime = params.audience === "public"
    ? null
    : createHermesCapabilityRuntime({ actor: capabilityActor as CapabilityActor, instruction: params.instruction });
  const systemPrompt = params.audience === "public"
    ? PUBLIC_PROMPT
    : `${OIP_EXECUTIVE_SYSTEM_PROMPT} ${SPECIALIST_PROMPTS[route.specialist]}
Tu es Oip, cerveau agentique central de Kiveclair. Comprends l'objectif global, construis un plan mental et execute-le de bout en bout.
Tu disposes uniquement de quatre primitives universelles : read, create, persist, distribute.
read observe une URL, le code ou les donnees autorisees. create materialise tout artefact que tu sais rediger : cours, article, code, rapport ou message. persist le sauvegarde dans Kiveclair. distribute l'envoie ou prepare sa diffusion.
Enchaine plusieurs appels et plusieurs tours si necessaire. Reutilise les artifactId retournes. N'invente jamais un effet : cite les identifiants et statuts reels des outils. Aucun SQL libre, shell libre ou secret.`;
  const messages: AiChatMessage[] = [
    { role: "system", content: systemPrompt },
    ...(params.history ?? []).filter((message) => message.role === "user" || message.role === "assistant").slice(-20),
    { role: "user", content: params.instruction },
  ];
  const traces: OipGatewayTrace[] = [];

  if (requiredTools.includes("read") && requiredReadTarget) {
    try {
      if (!runtime) throw new Error("TOOL_FORBIDDEN");
      const result = await runtime.execute("read", { source: "database", target: requiredReadTarget, limit: 100 });
      traces.push({ tool: "read", ok: true, summary: `Lecture déterministe PostgreSQL : ${requiredReadTarget}`, result });
      if (isTaskOnlyInstruction(params.instruction)) {
        const deterministicResult = result as { formatted?: string };
        return {
          content: deterministicResult.formatted || "Lecture PostgreSQL terminée.",
          specialist: "analytics",
          agentSlug: route.agentSlug,
          routeReason: `lecture-${requiredReadTarget}-obligatoire`,
          traces,
          metrics: { provider: "database", model: `universal-read:${requiredReadTarget}`, latencyMs: Math.round(performance.now() - startedAt), promptTokens: null, completionTokens: null, totalTokens: null, rounds: 1 },
        };
      }
      const callId = `required_read_${requiredReadTarget}`;
      messages.push({ role: "assistant", content: null, tool_calls: [{ id: callId, type: "function", function: { name: "read", arguments: JSON.stringify({ source: "database", target: requiredReadTarget }) } }] });
      messages.push({ role: "tool", tool_call_id: callId, content: JSON.stringify({ ok: true, result }) });
    } catch (error) {
      const reason = error instanceof Error ? error.message : "READ_FAILED";
      traces.push({ tool: "read", ok: false, summary: reason });
    }
  }

  let completionRound = 0;
  const loop = await runAgenticToolLoop<AiCompletionMetrics>({
    messages,
    toolNames: allowedTools,
    maxRounds: params.audience === "telegram" ? 3 : 6,
    complete: async (currentMessages, toolNames) => {
      completionRound += 1;
      return requestGatewayCompletion(params.audience, {
        messages: currentMessages as AiChatMessage[],
        tools: toolNames.map((name) => TOOL_DEFINITIONS[name as GatewayToolName]),
        timeoutMs: params.timeoutMs ?? (params.audience === "telegram" ? 90_000 : 12_000),
        maxTokens: 1_600,
        correlationId: params.correlationId ? `${params.correlationId}:round:${completionRound}` : undefined,
      });
    },
    execute: async (name, args) => {
      if (!runtime) throw new Error("TOOL_FORBIDDEN");
      const result = await runtime.execute(name as GatewayToolName, args);
      // Truncate large tool results to prevent context explosion in subsequent rounds
      const serialized = JSON.stringify(result);
      if (serialized.length > 8_000) {
        return { truncated: true, preview: serialized.slice(0, 8_000), fullLength: serialized.length, ...result };
      }
      return result;
    },
  });
  traces.push(...loop.executions.map((execution) => ({
    tool: execution.tool as GatewayToolName,
    ok: execution.ok,
    summary: execution.ok ? "Capacité universelle exécutée" : (execution.error ?? "TOOL_FAILED"),
    ...(execution.ok ? { result: execution.result } : {}),
  })));
  return {
    content: groundAgenticContent(loop.content, loop.executions),
    specialist: route.specialist,
    agentSlug: route.agentSlug,
    routeReason: route.reason,
    traces,
    metrics: mergeAgenticMetrics(loop.metrics),
  };
}
