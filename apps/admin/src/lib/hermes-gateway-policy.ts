import { AGENT_REGISTRY } from "./agents.ts";
import type { AgenticCapabilityName } from "./hermes-capabilities.ts";

export type GatewayAudience = "internal" | "telegram" | "chatwoot" | "public";
export type GatewaySpecialist = "oip" | "content" | "code" | "moderation" | "analytics";
export type GatewayToolName = AgenticCapabilityName;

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

export interface TaskSnapshotRow {
  id: string;
  titre: string;
  responsable: string | null;
  deadline: string | null;
  urgent: boolean | null;
  statut: string | null;
  createdBy: string | null;
}

function normalized(value: string | null | undefined): string {
  return String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
}

export function summarizeTasks(
  rows: readonly TaskSnapshotRow[],
  identity?: { legacyId?: string | null; name?: string | null },
) {
  const byStatus = { todo: 0, in_progress: 0, done: 0, other: 0 };
  for (const task of rows) {
    const rawStatus = task.statut === "progress" ? "in_progress" : task.statut;
    const status = rawStatus === "todo" || rawStatus === "in_progress" || rawStatus === "done" ? rawStatus : "other";
    byStatus[status] += 1;
  }
  const memberName = normalized(identity?.name);
  const isAssigned = (task: TaskSnapshotRow) => {
    if (identity?.legacyId && task.createdBy === identity.legacyId) return true;
    const owner = normalized(task.responsable);
    return Boolean(owner && memberName && (owner.includes(memberName) || memberName.includes(owner)));
  };
  const concise = (task: TaskSnapshotRow) => ({
    id: task.id,
    title: task.titre,
    status: task.statut === "progress" ? "in_progress" : (task.statut ?? "todo"),
    urgent: Boolean(task.urgent),
    deadline: task.deadline,
    owner: task.responsable,
  });
  return {
    total: rows.length,
    byStatus,
    priorities: rows.filter((task) => task.statut !== "done" && Boolean(task.urgent)).map(concise),
    assignedToCurrentMember: rows.filter(isAssigned).map(concise),
  };
}

export function formatTaskSnapshotResponse(snapshot: ReturnType<typeof summarizeTasks>): string {
  const statusLine = `${snapshot.byStatus.todo} à faire, ${snapshot.byStatus.in_progress} en cours, ${snapshot.byStatus.done} terminées`;
  const priorityLines = snapshot.priorities.length
    ? snapshot.priorities.map((task) => `- **${task.title}**${task.deadline ? ` — échéance ${task.deadline}` : ""}${task.owner ? ` — ${task.owner}` : ""}`).join("\n")
    : "- Aucune tâche urgente ouverte.";
  const memberLines = snapshot.assignedToCurrentMember.length
    ? snapshot.assignedToCurrentMember.slice(0, 10).map((task) => `- ${task.title} — ${task.status}`).join("\n")
    : "- Aucune tâche directement rattachée à ce compte.";
  return `La base PostgreSQL contient **${snapshot.total} tâches** : ${statusLine}.\n\n### Priorités actuelles\n${priorityLines}\n\n### Tâches du membre connecté\n${memberLines}`;
}

export function summarizeFinances(
  transactions: ReadonlyArray<{ montant: string | number; type: string }>,
  swaps: ReadonlyArray<{ btcAmount: string | number; usdtAmount: string | number }>,
) {
  const amount = (value: string | number) => Number.isFinite(Number(value)) ? Number(value) : 0;
  const isIncome = (type: string) => /^(income|entree|entrée|recette|depot|dépôt)$/i.test(type.trim());
  const income = transactions.filter((row) => isIncome(row.type)).reduce((total, row) => total + amount(row.montant), 0);
  const expense = transactions.filter((row) => !isIncome(row.type)).reduce((total, row) => total + amount(row.montant), 0);
  const balance = income - expense;
  const btcSwapped = swaps.reduce((total, row) => total + amount(row.btcAmount), 0);
  const usdtSwapped = swaps.reduce((total, row) => total + amount(row.usdtAmount), 0);
  return {
    transactionCount: transactions.length,
    income,
    expense,
    balance,
    swapCount: swaps.length,
    btcSwapped,
    usdtSwapped,
    formatted: `Budget Kiveclair en base : ${transactions.length} transaction(s), entrées ${income}, sorties ${expense}, solde ${balance}. Swaps : ${swaps.length}, ${btcSwapped} BTC contre ${usdtSwapped} USDT.`,
  };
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
  { specialist: "analytics", pattern: /\b(analytique|statistique|m[eé]trique|fr[eé]quentation|inscription|performance|kpi|tableau de bord|calcule?|t[aâ]che|priorit[eé])\w*/i },
  { specialist: "code", pattern: /\b(code|script|typescript|javascript|python|sql|bug|debug|corrige|inspecte|refactor|api)\w*/i },
  { specialist: "content", pattern: /\b(article|blog|seo|contenu|r[eé]dige|visuel|image|post|publication|newsletter|meta)\w*/i },
];

export function routeGatewayIntent(instruction: string, requestedAgentSlug?: string): GatewayRoute {
  if (requestedAgentSlug && AGENT_REGISTRY.some((agent) => agent.slug === requestedAgentSlug)) {
    return {
      specialist: SPECIALIST_BY_AGENT[requestedAgentSlug] ?? "oip",
      agentSlug: requestedAgentSlug,
      reason: "agent-explicite",
    };
  }
  const detected = INTENT_PATTERNS.find((entry) => entry.pattern.test(instruction));
  return {
    specialist: detected?.specialist ?? "oip",
    reason: detected ? "intention-detectee" : "orchestration-generale",
  };
}

export function gatewayToolsForAudience(audience: GatewayAudience, actorRole: string): GatewayToolName[] {
  if (audience === "public") return [];
  if (!["lead", "admin", "hq"].includes(actorRole)) return [];
  const tools: GatewayToolName[] = ["read", "create", "persist"];
  if (actorRole === "admin" || actorRole === "hq") tools.push("distribute");
  return tools;
}

export function requiredGatewayTools(
  instruction: string,
  allowedTools: readonly GatewayToolName[],
): GatewayToolName[] {
  return requiredGatewayReadTarget(instruction, allowedTools) ? ["read"] : [];
}

export function requiredGatewayReadTarget(
  instruction: string,
  allowedTools: readonly GatewayToolName[],
): "tasks" | "finances" | "article_drafts" | null {
  if (!allowedTools.includes("read")) return null;
  if (/\b(budget|finances?|tr[eé]sorerie|solde|transaction|d[eé]pense|recette)\w*/i.test(instruction)) return "finances";
  if (/\b(o[uù] en est|on en est|statut|suivi)\b[^\n]{0,100}\b(post|article|brouillon)\b/i.test(instruction)) return "article_drafts";
  if (/\b(t[aâ]ches?|tasks?|priorit[eé]s?)\b/i.test(instruction)) return "tasks";
  return null;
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
