import { randomUUID } from "node:crypto";
import { lookup } from "node:dns/promises";
import { readFile, stat } from "node:fs/promises";
import { isIP } from "node:net";
import { resolve, sep } from "node:path";
import { db, eq, schema } from "@kiveclair/db";
import {
  ArtifactStore,
  hasExplicitDistributionIntent,
  normalizeDistributeRequest,
  normalizePersistRequest,
  normalizeReadRequest,
  type AgenticCapabilityName,
  type AgenticArtifact,
} from "./hermes-capabilities";
import { formatTaskSnapshotResponse, summarizeTasks } from "./hermes-gateway-policy";
import { activeTeemScopes, canWriteTeem, validateTeemPayload, type TeemOperation, type TeemScope } from "./teem";

export interface CapabilityActor {
  id?: number;
  role: string;
  label?: string;
}

const TEXT_CODE_EXTENSIONS = /\.(?:astro|css|html|js|jsx|json|md|mjs|sql|ts|tsx|txt|yaml|yml)$/i;

function privateAddress(address: string): boolean {
  const normalized = address.replace(/^::ffff:/, "").toLowerCase();
  if (normalized === "::1" || normalized === "::" || normalized.startsWith("fc") || normalized.startsWith("fd") || normalized.startsWith("fe80:")) return true;
  if (isIP(normalized) !== 4) return false;
  const [a, b] = normalized.split(".").map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

async function assertPublicHostname(url: URL): Promise<void> {
  if (isIP(url.hostname) && privateAddress(url.hostname)) throw new Error("READ_URL_PRIVATE_HOST");
  const addresses = await lookup(url.hostname, { all: true });
  if (!addresses.length || addresses.some(({ address }) => privateAddress(address))) throw new Error("READ_URL_PRIVATE_HOST");
}

function readableHtml(raw: string): string {
  return raw
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
}

async function readUrl(target: string) {
  let current = new URL(target);
  for (let redirect = 0; redirect < 4; redirect += 1) {
    await assertPublicHostname(current);
    const response = await fetch(current, {
      redirect: "manual",
      headers: { "user-agent": "Kiveclair-Hermes/1.0", accept: "text/html,text/plain,application/json" },
      signal: AbortSignal.timeout(8_000),
    });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get("location");
      if (!location) throw new Error("READ_URL_REDIRECT_INVALID");
      current = new URL(location, current);
      if (current.protocol !== "https:") throw new Error("READ_URL_HTTPS_REQUIRED");
      continue;
    }
    if (!response.ok) throw new Error(`READ_URL_HTTP_${response.status}`);
    const declaredSize = Number(response.headers.get("content-length") ?? 0);
    if (declaredSize > 1_000_000) throw new Error("READ_URL_TOO_LARGE");
    const contentType = response.headers.get("content-type") ?? "";
    if (!/(text|json|xml|html)/i.test(contentType)) throw new Error("READ_URL_CONTENT_TYPE_FORBIDDEN");
    const raw = (await response.text()).slice(0, 100_000);
    return { source: current.toString(), contentType, content: readableHtml(raw).slice(0, 50_000), truncated: raw.length > 50_000 };
  }
  throw new Error("READ_URL_TOO_MANY_REDIRECTS");
}

async function searchWeb(query: string, limit: number) {
  const braveKey = process.env.BRAVE_SEARCH_API_KEY;
  if (braveKey) {
    const url = new URL("https://api.search.brave.com/res/v1/web/search");
    url.searchParams.set("q", query);
    url.searchParams.set("count", String(Math.min(limit, 20)));
    const response = await fetch(url, {
      headers: { accept: "application/json", "x-subscription-token": braveKey },
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) throw new Error(`READ_WEB_HTTP_${response.status}`);
    const payload = await response.json() as { web?: { results?: Array<{ title?: string; url?: string; description?: string }> } };
    return {
      provider: "brave",
      query,
      results: (payload.web?.results ?? []).slice(0, limit).map((item) => ({ title: item.title ?? "", url: item.url ?? "", snippet: item.description ?? "" })),
    };
  }
  const url = new URL("https://html.duckduckgo.com/html/");
  url.searchParams.set("q", query);
  const page = await readUrl(url.toString());
  return { provider: "duckduckgo", query, content: page.content.slice(0, Math.max(limit, 1) * 2_000) };
}

async function readCode(target: string, limit: number) {
  if (!TEXT_CODE_EXTENSIONS.test(target)) throw new Error("READ_CODE_TYPE_FORBIDDEN");
  const root = resolve(process.env.HERMES_REPO_ROOT || process.cwd());
  const absolute = resolve(root, target);
  if (absolute !== root && !absolute.startsWith(`${root}${sep}`)) throw new Error("READ_CODE_PATH_FORBIDDEN");
  const info = await stat(absolute);
  if (!info.isFile() || info.size > 500_000) throw new Error("READ_CODE_FILE_FORBIDDEN");
  const lines = (await readFile(absolute, "utf8")).split(/\r?\n/);
  return { path: target, totalLines: lines.length, content: lines.slice(0, limit).join("\n"), truncated: lines.length > limit };
}

async function legacyIdentity(actor: CapabilityActor) {
  if (!actor.id) return null;
  const [identity] = await db.select({ id: schema.teemLegacyIdentity.id, name: schema.teemLegacyIdentity.name })
    .from(schema.teemLegacyIdentity).where(eq(schema.teemLegacyIdentity.membreId, actor.id)).limit(1);
  return identity ?? null;
}

async function taskSnapshot(actor: CapabilityActor) {
  const [rows, identity] = await Promise.all([
    db.select({
      id: schema.teemTask.id, titre: schema.teemTask.titre, responsable: schema.teemTask.responsable,
      deadline: schema.teemTask.deadline, urgent: schema.teemTask.urgent, statut: schema.teemTask.statut,
      createdBy: schema.teemTask.createdBy,
    }).from(schema.teemTask),
    legacyIdentity(actor),
  ]);
  const snapshot = summarizeTasks(rows, identity ? { legacyId: identity.id, name: identity.name } : undefined);
  return { generatedAt: new Date().toISOString(), source: "teem_task", ...snapshot, formatted: formatTaskSnapshotResponse(snapshot) };
}

async function readDatabase(target: string, actor: CapabilityActor, limit: number) {
  if (target === "tasks") return taskSnapshot(actor);
  if (target === "analytics") {
    const [members, events, articles, tasks] = await Promise.all([
      db.select({ id: schema.membre.id }).from(schema.membre),
      db.select({ id: schema.evenement.id }).from(schema.evenement),
      db.select({ id: schema.article.id }).from(schema.article),
      db.select({ id: schema.teemTask.id }).from(schema.teemTask),
    ]);
    return { generatedAt: new Date().toISOString(), members: members.length, events: events.length, articles: articles.length, tasks: tasks.length };
  }
  if (target === "events") return db.select({ id: schema.evenement.id, title: schema.evenement.titre, type: schema.evenement.type, city: schema.evenement.ville, date: schema.evenement.date, status: schema.evenement.statut }).from(schema.evenement).limit(limit);
  if (target === "members") return db.select({ id: schema.membre.id, name: schema.membre.nom, role: schema.membre.role, poles: schema.membre.poles, status: schema.membre.statut }).from(schema.membre).limit(limit);
  if (target === "articles") return db.select({ id: schema.article.id, title: schema.article.titre, slug: schema.article.slug, category: schema.article.categorie, status: schema.article.statut, publishedAt: schema.article.datePub }).from(schema.article).limit(limit);
  if (target === "documents") {
    const rows = await db.select({ id: schema.teemDocument.id, title: schema.teemDocument.title, category: schema.teemDocument.category, fileName: schema.teemDocument.fileName, visibleTo: schema.teemDocument.visibleTo, createdAt: schema.teemDocument.createdAt }).from(schema.teemDocument).limit(limit);
    return rows.filter((row) => row.visibleTo.includes("all") || row.visibleTo.includes(actor.role));
  }
  if (target === "ideas") return db.select({ id: schema.teemProposition.id, title: schema.teemProposition.titre, description: schema.teemProposition.description, status: schema.teemProposition.statut, createdAt: schema.teemProposition.createdAt }).from(schema.teemProposition).limit(limit);
  if (target === "moderation") {
    const [members, events, articles] = await Promise.all([
      db.select({ id: schema.membre.id }).from(schema.membre).where(eq(schema.membre.statut, "pending")),
      db.select({ id: schema.evenement.id }).from(schema.evenement).where(eq(schema.evenement.statut, "pending")),
      db.select({ id: schema.articleDraft.id }).from(schema.articleDraft).where(eq(schema.articleDraft.statut, "pending")),
    ]);
    return { pendingMembers: members.length, pendingEvents: events.length, pendingArticleDrafts: articles.length };
  }
  throw new Error("READ_DATABASE_TARGET_FORBIDDEN");
}

function artifactPayload(request: { title: string; content: string; artifactId: string | null }, store: ArtifactStore) {
  const artifact = request.artifactId ? store.get(request.artifactId) : undefined;
  const title = request.title || artifact?.title || "";
  const content = request.content || artifact?.content || "";
  if (!title || !content) throw new Error("PERSIST_CONTENT_REQUIRED");
  return { title, content, artifact };
}

function assertValidTeemPayload(operation: TeemOperation, values: Record<string, unknown>) {
  const validation = validateTeemPayload(operation, { get: (name: string) => values[name] });
  if (!validation.ok) throw new Error(`PERSIST_PAYLOAD_INVALID:${validation.error ?? "INVALID"}`);
}

async function persist(args: Record<string, unknown>, actor: CapabilityActor, store: ArtifactStore) {
  if (!actor.id) throw new Error("PERSIST_IDENTITY_REQUIRED");
  const request = normalizePersistRequest(args);
  if (request.collection === "article_draft") {
    if (actor.role !== "admin" && actor.role !== "hq") throw new Error("PERSIST_FORBIDDEN");
  } else {
    const scopeByCollection: Record<string, TeemScope> = { task: "tasks", event: "events", idea: "ideas", document: "documents" };
    const scope = scopeByCollection[request.collection];
    const scopes = await activeTeemScopes(actor.id);
    if (!scope || !canWriteTeem(actor.role, scopes, scope)) throw new Error("PERSIST_FORBIDDEN");
  }
  const { title, content } = artifactPayload(request, store);
  const identity = await legacyIdentity(actor);
  const now = new Date();
  if (request.collection === "task") {
    assertValidTeemPayload("task.create", { titre: title, detail: content, deadline: request.metadata.deadline ?? "" });
    return db.transaction(async (tx) => {
      const [row] = await tx.insert(schema.teemTask).values({ id: randomUUID(), titre: title, detail: content, responsable: String(request.metadata.responsible ?? actor.label ?? ""), deadline: String(request.metadata.deadline ?? "") || null, urgent: Boolean(request.metadata.urgent), statut: "todo", createdAt: now, createdBy: identity?.id ?? null }).returning({ id: schema.teemTask.id });
      await tx.insert(schema.auditLog).values({ actorType: "agent", actorId: actor.id, action: "hermes.persist.task", resourceType: "teemTask", resourceId: null, after: { title, status: "todo" }, metadata: { resourceUuid: row.id } });
      return { collection: "task", id: row.id, status: "todo" };
    });
  }
  if (request.collection === "idea") {
    assertValidTeemPayload("idea.create", { titre: title, description: content });
    return db.transaction(async (tx) => {
      const [row] = await tx.insert(schema.teemProposition).values({ id: randomUUID(), titre: title, description: content, statut: "pending", createdAt: now, createdBy: identity?.id ?? null }).returning({ id: schema.teemProposition.id });
      await tx.insert(schema.auditLog).values({ actorType: "agent", actorId: actor.id, action: "hermes.persist.idea", resourceType: "teemProposition", resourceId: null, after: { title, status: "pending" }, metadata: { resourceUuid: row.id } });
      return { collection: "idea", id: row.id, status: "pending" };
    });
  }
  if (request.collection === "event") {
    const eventValues = { sujet: title, dateStr: String(request.metadata.date ?? now.toISOString()), pole: String(request.metadata.pole ?? "ia") };
    assertValidTeemPayload("event.create", eventValues);
    return db.transaction(async (tx) => {
      const [row] = await tx.insert(schema.teemEvent).values({ id: randomUUID(), dateStr: eventValues.dateStr, pole: eventValues.pole, sujet: title, intervenant: String(request.metadata.speaker ?? "") || null, lieu: String(request.metadata.location ?? "Goma"), statut: "planned", createdAt: now, createdBy: identity?.id ?? null }).returning({ id: schema.teemEvent.id });
      await tx.insert(schema.auditLog).values({ actorType: "agent", actorId: actor.id, action: "hermes.persist.event", resourceType: "teemEvent", resourceId: null, after: { title, status: "planned", date: eventValues.dateStr, pole: eventValues.pole }, metadata: { resourceUuid: row.id } });
      return { collection: "event", id: row.id, status: "planned" };
    });
  }
  if (request.collection === "document") {
    const documentId = randomUUID();
    const storageKey = `hermes_artifact:${documentId}`;
    assertValidTeemPayload("document.create", { title, storageKey: `hermes-artifacts/${documentId}.json` });
    return db.transaction(async (tx) => {
      await tx.insert(schema.teemSetting).values({ id: randomUUID(), key: storageKey, value: JSON.stringify({ title, content, format: request.metadata.format ?? "markdown" }), updatedAt: now });
      await tx.insert(schema.teemDocument).values({ id: documentId, title, category: String(request.metadata.category ?? "Hermes").slice(0, 60), filePath: `db://teem_setting/${storageKey}`, fileName: `${documentId}.json`, visibleTo: Array.isArray(request.metadata.visibleTo) ? request.metadata.visibleTo.map(String) : [actor.role], uploadedBy: identity?.id ?? null, createdAt: now });
      await tx.insert(schema.auditLog).values({ actorType: "agent", actorId: actor.id, action: "hermes.persist.document", resourceType: "teemDocument", resourceId: null, after: { title, category: String(request.metadata.category ?? "Hermes").slice(0, 60) }, metadata: { resourceUuid: documentId } });
      return { collection: "document", id: documentId, status: "saved" };
    });
  }
  const slug = title.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 280);
  return db.transaction(async (tx) => {
    const [row] = await tx.insert(schema.articleDraft).values({ langue: String(request.metadata.language ?? "fr"), titre: title, slug, contenuMarkdown: content, metaTitre: String(request.metadata.metaTitle ?? title).slice(0, 100), metaDesc: String(request.metadata.metaDescription ?? content.replace(/[#*_`]/g, " ")).slice(0, 300), statut: "pending", version: 1 }).returning({ id: schema.articleDraft.id });
    await tx.insert(schema.auditLog).values({ actorType: "agent", actorId: actor.id, action: "hermes.persist.article_draft", resourceType: "articleDraft", resourceId: row.id, after: { title, slug, status: "pending" }, metadata: { version: 1 } });
    return { collection: "article_draft", id: row.id, status: "pending", moderationUrl: "/moderation/articleDraft" };
  });
}

async function distribute(args: Record<string, unknown>, actor: CapabilityActor, store: ArtifactStore, allowExternalEffects: boolean) {
  if (!actor.id || (actor.role !== "admin" && actor.role !== "hq")) throw new Error("DISTRIBUTE_FORBIDDEN");
  const request = normalizeDistributeRequest(args);
  const artifact = request.artifactId ? store.get(request.artifactId) : undefined;
  const content = request.content || artifact?.content || "";
  if (!content) throw new Error("DISTRIBUTE_CONTENT_REQUIRED");
  if (!allowExternalEffects) throw new Error("DISTRIBUTE_EXPLICIT_INSTRUCTION_REQUIRED");
  if (request.channel === "telegram") {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    const chatId = process.env.TELEGRAM_ADMIN_CHAT_ID;
    if (!token || !chatId) throw new Error("TELEGRAM_NOT_CONFIGURED");
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: chatId, text: content.slice(0, 4_000) }), signal: AbortSignal.timeout(7_000) });
    const payload = await response.json().catch(() => ({})) as { ok?: boolean; result?: { message_id?: number } };
    const messageId = payload.result?.message_id;
    if (!response.ok || payload.ok !== true || !Number.isInteger(messageId)) throw new Error(`TELEGRAM_SEND_FAILED_${response.status}`);
    return { channel: "telegram", status: "telegram_sent", messageId };
  }
  const targets = request.targets.length ? request.targets : ["facebook"];
  return db.transaction(async (tx) => {
    const rows = [];
    for (const platform of targets) {
      const [row] = await tx.insert(schema.socialDraft).values({ plateforme: platform, texte: content, horaireRecommande: request.scheduledAt ? new Date(request.scheduledAt) : null, statut: "pending", version: 1 }).returning({ id: schema.socialDraft.id });
      await tx.insert(schema.auditLog).values({ actorType: "agent", actorId: actor.id, action: "hermes.distribute.postiz_draft", resourceType: "socialDraft", resourceId: row.id, after: { platform, status: "pending", requestedMode: request.mode, scheduledAt: request.scheduledAt }, metadata: { version: 1 } });
      rows.push({ id: row.id, version: 1, platform, status: "pending" });
    }
    return { channel: "postiz", status: "needs_approval", drafts: rows, requestedMode: request.mode, published: false };
  });
}

export function createHermesCapabilityRuntime(params: {
  actor: CapabilityActor;
  instruction: string;
  repoRoot?: string;
}) {
  const store = new ArtifactStore();
  const allowExternalEffects = hasExplicitDistributionIntent(params.instruction);
  if (params.repoRoot) process.env.HERMES_REPO_ROOT = params.repoRoot;
  return {
    async execute(name: AgenticCapabilityName, args: Record<string, unknown>): Promise<unknown> {
      if (name === "create") return store.create(args);
      if (name === "persist") return persist(args, params.actor, store);
      if (name === "distribute") return distribute(args, params.actor, store, allowExternalEffects);
      const request = normalizeReadRequest(args);
      if (request.source === "url") return readUrl(request.target);
      if (request.source === "web") return searchWeb(request.target, request.limit);
      if (request.source === "code") return readCode(request.target, request.limit);
      return readDatabase(request.target, params.actor, request.limit);
    },
    artifactStore: store,
  };
}
