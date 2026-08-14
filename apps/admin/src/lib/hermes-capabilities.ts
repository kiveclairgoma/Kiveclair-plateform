export const AGENTIC_CAPABILITY_NAMES = ["read", "create", "persist", "distribute"] as const;
export type AgenticCapabilityName = typeof AGENTIC_CAPABILITY_NAMES[number];

export type ReadSource = "url" | "web" | "code" | "database";
export interface ReadRequest {
  source: ReadSource;
  target: string;
  query: string;
  limit: number;
}

const DATABASE_TARGETS = new Set(["tasks", "events", "members", "articles", "article_drafts", "documents", "ideas", "analytics", "moderation", "finances"]);
const PERSIST_COLLECTIONS = new Set(["task", "event", "idea", "document", "article_draft"]);
const PRIVATE_HOST = /^(localhost|0\.0\.0\.0|127(?:\.\d{1,3}){3}|10(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2}|169\.254(?:\.\d{1,3}){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}|\[?::1\]?)$/i;
const CODE_SECRET = /(^|\/)(\.env(?:\..*)?|id_[a-z0-9_-]+|[^/]+\.(?:pem|key|p12|pfx))$/i;

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export function normalizeReadRequest(args: Record<string, unknown>): ReadRequest {
  const source = String(args.source ?? "") as ReadSource;
  if (!["url", "web", "code", "database"].includes(source)) throw new Error("READ_SOURCE_FORBIDDEN");
  let target = text(args.target, 2_000);
  if (!target) throw new Error("READ_TARGET_REQUIRED");
  if (source === "url") {
    let url: URL;
    try { url = new URL(target); } catch { throw new Error("READ_URL_INVALID"); }
    if (url.protocol !== "https:") throw new Error("READ_URL_HTTPS_REQUIRED");
    if (url.username || url.password) throw new Error("READ_URL_CREDENTIALS_FORBIDDEN");
    if (url.port && url.port !== "443") throw new Error("READ_URL_PORT_FORBIDDEN");
    if (PRIVATE_HOST.test(url.hostname)) throw new Error("READ_URL_PRIVATE_HOST");
    target = url.toString();
  }
  if (source === "code") {
    target = target.replace(/\\/g, "/").replace(/^\.\//, "");
    if (!target || target.startsWith("/") || target.split("/").includes("..")) throw new Error("READ_CODE_PATH_FORBIDDEN");
    if (CODE_SECRET.test(target)) throw new Error("READ_CODE_SECRET_FORBIDDEN");
  }
  if (source === "database" && !DATABASE_TARGETS.has(target)) throw new Error("READ_DATABASE_TARGET_FORBIDDEN");
  return {
    source,
    target,
    query: text(args.query, 300),
    limit: Math.min(Math.max(Number(args.limit) || 20, 1), source === "code" ? 500 : 100),
  };
}

export interface PersistRequest {
  collection: "task" | "event" | "idea" | "document" | "article_draft";
  title: string;
  content: string;
  artifactId: string | null;
  metadata: Record<string, unknown>;
}

export function normalizePersistRequest(args: Record<string, unknown>): PersistRequest {
  const collection = String(args.collection ?? "");
  if (!PERSIST_COLLECTIONS.has(collection)) throw new Error("PERSIST_COLLECTION_FORBIDDEN");
  return {
    collection: collection as PersistRequest["collection"],
    title: text(args.title, 300),
    content: text(args.content, 30_000),
    artifactId: text(args.artifactId, 100) || null,
    metadata: args.metadata && typeof args.metadata === "object" && !Array.isArray(args.metadata)
      ? args.metadata as Record<string, unknown>
      : {},
  };
}

export interface DistributeRequest {
  channel: "telegram" | "postiz";
  mode: "send" | "draft" | "schedule";
  content: string;
  artifactId: string | null;
  targets: Array<"facebook" | "instagram" | "linkedin" | "x">;
  scheduledAt: string | null;
}

export function normalizeDistributeRequest(args: Record<string, unknown>): DistributeRequest {
  const channel = String(args.channel ?? "");
  const mode = String(args.mode ?? "");
  if (channel !== "telegram" && channel !== "postiz") throw new Error("DISTRIBUTE_CHANNEL_FORBIDDEN");
  if ((channel === "telegram" && mode !== "send") || (channel === "postiz" && mode !== "draft" && mode !== "schedule")) {
    throw new Error("DISTRIBUTE_MODE_FORBIDDEN");
  }
  const rawScheduledAt = text(args.scheduledAt, 80);
  if (mode === "schedule" && (!rawScheduledAt || !Number.isFinite(Date.parse(rawScheduledAt)))) throw new Error("DISTRIBUTE_SCHEDULE_INVALID");
  return {
    channel,
    mode: mode as DistributeRequest["mode"],
    content: text(args.content, 10_000),
    artifactId: text(args.artifactId, 100) || null,
    targets: Array.isArray(args.targets)
      ? [...new Set(args.targets.map((target) => String(target).toLowerCase()))]
        .filter((target): target is DistributeRequest["targets"][number] => ["facebook", "instagram", "linkedin", "x"].includes(target))
        .slice(0, 4)
      : [],
    scheduledAt: mode === "schedule" ? new Date(rawScheduledAt).toISOString() : null,
  };
}

export function hasExplicitDistributionIntent(instruction: string): boolean {
  const normalized = instruction.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (/\b(envoie|envoyer|diffuse|diffuser|publie|publier|poste|poster|programme|programmer|planifie|planifier)\b/.test(normalized)) return true;
  return /\b(prepare|preparer|cree|creer)\b[^.\n]{0,80}\b(brouillon|postiz|telegram|publication|post|reseaux?)\b/.test(normalized);
}

export interface AgenticArtifact {
  id: string;
  kind: string;
  title: string;
  content: string;
  format: string;
}

export function groundAgenticContent(
  generated: string,
  executions: Array<{ tool: string; ok: boolean; result?: unknown }>,
): string {
  const postiz = [...executions].reverse().find((execution) => {
    const result = execution.result as { channel?: unknown; status?: unknown } | undefined;
    return execution.ok && result?.channel === "postiz" && result.status === "needs_approval";
  });
  if (!postiz) return generated;
  const result = postiz.result as { drafts?: Array<{ id?: unknown }> };
  const ids = (result.drafts ?? []).map((draft) => Number(draft.id)).filter(Number.isInteger);
  const references = ids.length ? ids.map((id) => `#${id}`).join(", ") : "créé(s)";
  return `Brouillon${ids.length === 1 ? "" : "s"} Postiz ${references} enregistré${ids.length === 1 ? "" : "s"}. Publication en attente d’approbation humaine vérifiable.`;
}

export class ArtifactStore {
  #artifacts = new Map<string, AgenticArtifact>();
  #nextId = 1;

  create(args: Record<string, unknown>): AgenticArtifact {
    const title = text(args.title, 300);
    const content = text(args.content, 50_000);
    if (!title || !content) throw new Error("CREATE_ARTIFACT_INVALID");
    const artifact: AgenticArtifact = {
      id: `artifact-${this.#nextId++}`,
      kind: text(args.kind, 80) || "document",
      title,
      content,
      format: text(args.format, 40) || "markdown",
    };
    this.#artifacts.set(artifact.id, artifact);
    return artifact;
  }

  get(id: string): AgenticArtifact | undefined {
    return this.#artifacts.get(id);
  }
}

interface AgenticLoopMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_call_id?: string;
  tool_calls?: Array<{ id: string; type: "function"; function: { name: string; arguments: string } }>;
}

interface AgenticLoopCompletion<TMetrics> {
  content: string;
  toolCalls: Array<{ id: string; name: string; arguments: string }>;
  metrics: TMetrics;
}

export async function runAgenticToolLoop<TMetrics>(params: {
  messages: AgenticLoopMessage[];
  toolNames: readonly string[];
  complete: (messages: AgenticLoopMessage[], toolNames: readonly string[]) => Promise<AgenticLoopCompletion<TMetrics>>;
  execute: (name: string, args: Record<string, unknown>) => Promise<unknown>;
  maxRounds?: number;
}) {
  const allowed = new Set(params.toolNames);
  const metrics: TMetrics[] = [];
  const executions: Array<{ tool: string; ok: boolean; result?: unknown; error?: string }> = [];
  const maxRounds = Math.min(Math.max(params.maxRounds ?? 6, 1), 8);

  for (let round = 1; round <= maxRounds; round += 1) {
    const completion = await params.complete(params.messages, params.toolNames);
    metrics.push(completion.metrics);
    const calls = completion.toolCalls.flatMap((call) => {
      if (!allowed.has(call.name)) return [];
      try {
        const args = JSON.parse(call.arguments || "{}");
        if (!args || typeof args !== "object" || Array.isArray(args)) return [];
        return [{ ...call, args: args as Record<string, unknown> }];
      } catch { return []; }
    }).slice(0, 4);

    if (calls.length === 0) return { content: completion.content, rounds: round, metrics, executions, messages: params.messages };
    params.messages.push({
      role: "assistant",
      content: completion.content || null,
      tool_calls: calls.map((call) => ({
        id: call.id,
        type: "function",
        function: { name: call.name, arguments: JSON.stringify(call.args) },
      })),
    });
    for (const call of calls) {
      try {
        const result = await params.execute(call.name, call.args);
        executions.push({ tool: call.name, ok: true, result });
        params.messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify({ ok: true, result }) });
      } catch (error) {
        const reason = error instanceof Error ? error.message : "TOOL_FAILED";
        executions.push({ tool: call.name, ok: false, error: reason });
        params.messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify({ ok: false, error: reason }) });
      }
    }
  }
  const finalCompletion = await params.complete(params.messages, []);
  metrics.push(finalCompletion.metrics);
  return {
    content: finalCompletion.content || "La limite d’exécution a été atteinte. Les actions réalisées figurent dans les traces.",
    rounds: maxRounds + 1,
    metrics,
    executions,
    messages: params.messages,
  };
}
