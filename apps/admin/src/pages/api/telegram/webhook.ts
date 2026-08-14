import type { APIRoute } from "astro";
import { randomUUID } from "node:crypto";
import { and, db, desc, eq, lt, or, schema, sql } from "@kiveclair/db";
import { parseTelegramDeliveryReceipt, telegramRequestSucceeded } from "../../../lib/chatwoot-gateway";
import {
  canEnrollTelegramAccount,
  parseTelegramBinding,
  parseTelegramEnrollmentMap,
  resolveTelegramBinding,
  telegramBindingKey,
} from "../../../lib/telegram-identity.mjs";
import { buildTelegramRunContext } from "../../../lib/telegram-conversation";
import { telegramHtmlFromMarkdown } from "../../../lib/telegram-presentation.mjs";
import { classifyTelegramRun, TELEGRAM_RUN_RETRY_AFTER_MS } from "../../../lib/telegram-run-state.mjs";
import { assertAgenticActor } from "../../../lib/agentic-actor.mjs";
import { telegramWebhookSecretStatus, validateTelegramUpdatePayload } from "../../../lib/telegram-webhook-policy.mjs";
import { requestAgenticCompletion } from "../../../lib/ai-direct";
import { buildGhostApprovalKeyboard, parseGhostApprovalCallback } from "../../../lib/ghost-approval.mjs";
import { buildGhostAutomationOutput } from "../../../lib/ghost-automation-state.mjs";
import { publishGhostArticle, type GhostAdminArticleInput } from "../../../lib/ghost-admin";
import { generateAndPublishGhostArticle, parseArticleTelegramCommand } from "../../../lib/ghost-telegram";
import { requiredGatewayReadTarget, summarizeFinances, summarizeTasks } from "../../../lib/hermes-gateway-policy";
import { createHermesCapabilityRuntime } from "../../../lib/hermes-capability-runtime";
import { canModerateKind } from "../../../lib/moderation";

export const prerender = false;

// ── Types ──

interface TelegramMessage {
  message_id: number;
  from?: { id: number; first_name?: string; last_name?: string; username?: string };
  chat: { id: number };
  text?: string;
}

interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessage;
  callback_query?: {
    id: string;
    from: { id: number; username?: string };
    data?: string;
    message?: TelegramMessage;
  };
}

type InlineKeyboard = Array<Array<{ text: string; callback_data?: string; url?: string }>>;
type TelegramRequestResult = { ok: boolean; messageId: number | null; uncertain?: boolean };

// ── Telegram API ──

async function telegramRequest(method: string, payload: Record<string, unknown>): Promise<TelegramRequestResult> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return { ok: false, messageId: null, uncertain: false };
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(8_000),
    });
    const result = await response.json().catch(() => ({}));
    const receipt = parseTelegramDeliveryReceipt(result);
    const ok = response.ok && telegramRequestSucceeded(method, result);
    const hasProviderOk = Boolean(result && typeof result === "object" && "ok" in result);
    if (!ok) console.error(`[telegram] ${method} HTTP ${response.status} ou reçu absent`);
    return {
      ok,
      messageId: receipt.messageId,
      uncertain: !ok && response.ok && (!hasProviderOk || (result as { ok?: unknown }).ok === true),
    };
  } catch (err) {
    console.error(`[telegram] ${method} non bloquant:`, err);
    return { ok: false, messageId: null, uncertain: true };
  }
}

async function sendTelegramReply(chatId: number, text: string, keyboard?: InlineKeyboard) {
  return telegramRequest("sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    ...(keyboard ? { reply_markup: { inline_keyboard: keyboard } } : {}),
  });
}

function telegramDeliveryAudit(delivery: TelegramRequestResult): { delivered: boolean; messageId?: number; uncertain?: boolean } {
  const delivered = isConfirmedTelegramDelivery(delivery);
  return delivered
    ? { delivered: true, messageId: delivery.messageId as number }
    : { delivered: false, ...(delivery.uncertain ? { uncertain: true } : {}) };
}

function isConfirmedTelegramDelivery(delivery: TelegramRequestResult): boolean {
  return delivery.ok && Number.isSafeInteger(delivery.messageId) && (delivery.messageId as number) > 0;
}

async function assertAutomationRunUpdate(
  result: PromiseLike<Array<{ id: number }>>,
): Promise<void> {
  const updated = await result;
  if (updated.length !== 1) throw new Error("TELEGRAM_RUN_PERSISTENCE_FAILED");
}

async function tryAutomationRunUpdate(
  result: PromiseLike<Array<{ id: number }>>,
): Promise<boolean> {
  try {
    await assertAutomationRunUpdate(result);
    return true;
  } catch (error) {
    console.error("[telegram] persistance du run non confirmée", {
      error: error instanceof Error ? error.message : "TELEGRAM_RUN_PERSISTENCE_FAILED",
    });
    return false;
  }
}

function mergeAutomationRunOutput(patch: Record<string, unknown>) {
  return sql`coalesce(${schema.automationRun.output}, '{}'::jsonb) || ${JSON.stringify(patch)}::jsonb`;
}

async function persistTelegramDelivery(
  runId: number,
  callbackReceipt: TelegramRequestResult | null,
  delivery: TelegramRequestResult,
): Promise<void> {
  const delivered = isConfirmedTelegramDelivery(delivery);
  await assertAutomationRunUpdate(db.update(schema.automationRun).set({
    output: mergeAutomationRunOutput({
      ...(callbackReceipt ? {
        telegramCallback: {
          acknowledged: callbackReceipt.ok,
          ...(callbackReceipt.uncertain ? { uncertain: true } : {}),
        },
      } : {}),
      telegramDelivery: telegramDeliveryAudit(delivery),
    }),
    ...(delivered ? {} : {
      statut: "reconciliation",
      erreur: "TELEGRAM_DELIVERY_UNCONFIRMED",
      startedAt: new Date(),
      finishedAt: null,
    }),
  }).where(eq(schema.automationRun.id, runId)).returning({ id: schema.automationRun.id }));
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value as Record<string, unknown>).sort().map((key) => `${JSON.stringify(key)}:${stableJson((value as Record<string, unknown>)[key])}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

async function claimTelegramRun(params: {
  jobName: string;
  idempotencyKey: string;
  input: Record<string, unknown>;
}): Promise<number | null> {
  const inserted = await db.insert(schema.automationRun).values({
    jobName: params.jobName,
    idempotencyKey: params.idempotencyKey,
    statut: "running",
    input: params.input,
  }).onConflictDoNothing().returning({ id: schema.automationRun.id });
  if (inserted.length === 1) return inserted[0].id;

  const rows = await db.select({
    id: schema.automationRun.id,
    jobName: schema.automationRun.jobName,
    statut: schema.automationRun.statut,
    input: schema.automationRun.input,
    startedAt: schema.automationRun.startedAt,
  }).from(schema.automationRun)
    .where(eq(schema.automationRun.idempotencyKey, params.idempotencyKey)).limit(1);
  const existing = rows[0];
  if (!existing) return null;
  if (existing.jobName !== params.jobName || stableJson(existing.input) !== stableJson(params.input)) {
    throw new Error("TELEGRAM_IDEMPOTENCY_CONFLICT");
  }

  const action = classifyTelegramRun(existing);
  if (action !== "retry") return null;
  const now = new Date();
  const reset = {
    statut: "running",
    input: params.input,
    output: null,
    erreur: null,
    startedAt: now,
    finishedAt: null,
  } as const;
  const failed = await db.update(schema.automationRun).set(reset)
    .where(and(
      eq(schema.automationRun.idempotencyKey, params.idempotencyKey),
      or(
        eq(schema.automationRun.statut, "failed"),
        eq(schema.automationRun.statut, "reconciliation"),
      ),
    )).returning({ id: schema.automationRun.id });
  if (failed.length === 1) return failed[0].id;

  const leaseCutoff = new Date(now.getTime() - TELEGRAM_RUN_RETRY_AFTER_MS);
  const expired = await db.update(schema.automationRun).set(reset)
    .where(and(
      eq(schema.automationRun.idempotencyKey, params.idempotencyKey),
      eq(schema.automationRun.statut, "running"),
      lt(schema.automationRun.startedAt, leaseCutoff),
    )).returning({ id: schema.automationRun.id });
  return expired[0]?.id ?? null;
}

// ── Identité & RBAC ──

type TelegramActor = { id: number; role: "admin" | "hq" | "lead"; label: string };

async function approvedMemberActor(membreId: number, requestedRole: TelegramActor["role"], label: string): Promise<TelegramActor | null> {
  const rows = await db.select({ id: schema.membre.id, role: schema.membre.role, statut: schema.membre.statut })
    .from(schema.membre).where(eq(schema.membre.id, membreId)).limit(1);
  const member = rows[0];
  if (!member || member.statut !== "approved" || !["admin", "hq", "lead"].includes(member.role)) return null;
  const role = member.role as TelegramActor["role"];
  if (role !== requestedRole) return null;
  return { id: member.id, role, label };
}

async function resolveTelegramActor(chatId: number, userId: number, username: string | undefined, text: string): Promise<{ actor: TelegramActor; enrolled: boolean } | null> {
  if (!Number.isSafeInteger(chatId) || !Number.isSafeInteger(userId) || chatId !== userId) return null;
  const primaryChatId = Number(process.env.TELEGRAM_ADMIN_CHAT_ID ?? 0);
  const primaryMemberId = Number(process.env.TELEGRAM_ADMIN_MEMBER_ID ?? 0);
  if (chatId === primaryChatId && userId === primaryChatId && primaryMemberId > 0) {
    const actor = await approvedMemberActor(primaryMemberId, "admin", username ?? "Telegram Admin");
    return actor ? { actor, enrolled: false } : null;
  }
  const settingRows = await db.select({ key: schema.teemSetting.key, value: schema.teemSetting.value })
    .from(schema.teemSetting).limit(250);
  const bindings = settingRows.filter((row) => row.key.startsWith("telegram.identity."))
    .map((row) => parseTelegramBinding(row.value)).filter(Boolean);
  const binding = resolveTelegramBinding({ chatId, userId, bindings });
  if (binding) {
    const actor = await approvedMemberActor(binding.membreId, binding.role, username ?? "Membre Telegram");
    return actor ? { actor, enrolled: false } : null;
  }
  const enrollmentMap = parseTelegramEnrollmentMap(process.env.TELEGRAM_ENROLLMENT_ACCOUNTS ?? "");
  const candidate = canEnrollTelegramAccount({ chatId, userId, username, text, enrollmentMap });
  if (!candidate) return null;
  const actor = await approvedMemberActor(candidate.membreId, candidate.role, `@${candidate.username}`);
  if (!actor) return null;
  const key = telegramBindingKey(candidate.username);
  const value = JSON.stringify({ telegramUserId: userId, chatId, membreId: actor.id, role: actor.role });
  await db.insert(schema.teemSetting).values({ id: randomUUID(), key, value, updatedAt: new Date() })
    .onConflictDoUpdate({ target: schema.teemSetting.key, set: { value, updatedAt: new Date() } });
  return { actor, enrolled: true };
}

// ── Clavier modération ──

const ACTION_KEYBOARD: InlineKeyboard = [[
  { text: " Approuver", callback_data: "decision:approve" },
  { text: " Rejeter", callback_data: "decision:reject" },
], [
  { text: " Répondre au membre", callback_data: "decision:reply" },
]];

// ── Prompt système Hermes ──

const TELEGRAM_SYSTEM_PROMPT = `Tu es Oip, le cerveau agentique interne de Kiveclair, une plateforme educative basee a Goma (RDC).

Kiveclair forme les Africains au Bitcoin, a l'IA, aux logiciels libres et a l'entrepreneuriat numerique via sept espaces interconnectes : vitrine (kiveclair.com), academie (academy.kiveclair.com), hub open source (hub.kiveclair.com), evenements (events.kiveclair.com), media, communaute, et admin interne.

Tu travailles sous la direction de Fenelon LAMSASIRI, le Directeur. Ton role : assister l'equipe dans toutes les taches.

CAPACITES :
- read : rechercher le Web, lire une URL, ou consulter la base PostgreSQL (taches, finances, brouillons, membres, articles, evenements, documents, analytics, moderation)
- create : creer un artefact (article, message, rapport)
- persist : sauvegarder dans PostgreSQL (article_draft, task, event, document)
- distribute : envoyer sur Telegram ou preparer un brouillon Postiz

REGLES :
- Reponds en francais, direct et professionnel. Pas d'emojis, pas de cliches.
- Enchaine plusieurs outils si necessaire (ex: recherche → redaction → persistance).
- Quand tu persistes un article, utilise la collection "article_draft".
- Quand on te demande un suivi ("ou en est le post"), lis la base article_drafts.
- Quand on te parle de budget ou finances, lis la base finances.
- Pour une question simple, reponds directement sans outil.
- Reste concis : 2-4 phrases sauf si on te demande de developper.`;

function jsonRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function ghostArticleFromRun(output: unknown): GhostAdminArticleInput | null {
  const root = jsonRecord(output);
  const article = jsonRecord(root?.article);
  if (!article || typeof article.title !== "string" || typeof article.slug !== "string" || typeof article.html !== "string") {
    return null;
  }
  const sourceUrl = typeof article.sourceUrl === "string"
    ? article.sourceUrl
    : (typeof root?.sourceUrl === "string" ? root.sourceUrl : "");
  if (!sourceUrl.trim()) return null;
  return {
    title: article.title,
    slug: article.slug,
    html: article.html,
    sourceUrl,
    excerpt: typeof article.excerpt === "string" ? article.excerpt : null,
    featureImage: typeof article.featureImage === "string" ? article.featureImage : null,
    featureImageAlt: typeof article.featureImageAlt === "string" ? article.featureImageAlt : null,
    metaTitle: typeof article.metaTitle === "string" ? article.metaTitle : null,
    metaDescription: typeof article.metaDescription === "string" ? article.metaDescription : null,
    tags: Array.isArray(article.tags) ? article.tags.map(String) : [],
    status: article.status === "published" ? "published" : "draft",
  };
}

function ghostIdFromRun(output: unknown): string | null {
  const ghost = jsonRecord(jsonRecord(output)?.ghost);
  return typeof ghost?.id === "string" && ghost.id.trim() ? ghost.id : null;
}

async function canHandleGhostArticle(actor: TelegramActor): Promise<boolean> {
  try {
    return await canModerateKind(actor.id, actor.role, "articleDraft");
  } catch {
    return false;
  }
}

async function processGhostApproval(params: {
  action: "publish" | "reject";
  runId: number;
  actor: TelegramActor;
}): Promise<string> {
  if (!(await canHandleGhostArticle(params.actor))) return "Droits insuffisants pour cette décision.";

  const rows = await db.select().from(schema.automationRun)
    .where(eq(schema.automationRun.id, params.runId)).limit(1);
  let run = rows[0];
  if (!run || run.jobName !== "telegram:article") return "Ce brouillon Ghost est introuvable.";

  const output = jsonRecord(run.output) ?? {};
  const ghost = jsonRecord(output.ghost);
  const approval = jsonRecord(output.approval);
  if (params.action === "publish" && (ghost?.status === "published" || approval?.action === "publish")) {
    return "Cet article Ghost est déjà publié.";
  }
  if (params.action === "reject" && approval?.action === "reject") {
    return "Ce brouillon Ghost est déjà rejeté.";
  }
  if (params.action === "reject" && run.statut !== "completed") {
    return "Ce brouillon Ghost n’est pas prêt pour un rejet.";
  }
  let recoveredPublishing = false;
  if (run.statut === "publishing" || run.statut === "reconciliation") {
    const startedAt = new Date(run.startedAt).getTime();
    const leaseCutoff = new Date(Date.now() - TELEGRAM_RUN_RETRY_AFTER_MS);
    if (!Number.isFinite(startedAt) || startedAt >= leaseCutoff.getTime()) {
      return "Cette publication est encore en cours de réconciliation.";
    }
    const reclaimed = await db.update(schema.automationRun).set({
      statut: "publishing",
      startedAt: new Date(),
      finishedAt: null,
      erreur: null,
    }).where(and(
      eq(schema.automationRun.id, params.runId),
      eq(schema.automationRun.statut, run.statut),
      lt(schema.automationRun.startedAt, leaseCutoff),
    )).returning({ id: schema.automationRun.id });
    if (reclaimed.length !== 1) return "Cette publication est déjà en cours de réconciliation.";
    run = { ...run, statut: "publishing", startedAt: new Date(), finishedAt: null, erreur: null };
    recoveredPublishing = true;
  }
  if (run.statut !== "completed" && run.statut !== "publishing") return "Ce brouillon Ghost n’est pas prêt pour une décision.";

  const decidedAt = new Date().toISOString();
  if (params.action === "reject") {
    const rejected = await db.update(schema.automationRun).set({
      statut: "rejected",
      output: { ...output, approval: { action: "reject", actorId: params.actor.id, decidedAt } },
      finishedAt: new Date(),
    }).where(and(
      eq(schema.automationRun.id, params.runId),
      eq(schema.automationRun.statut, "completed"),
    )).returning({ id: schema.automationRun.id });
    return rejected.length === 1 ? "Brouillon Ghost rejeté." : "Ce brouillon a déjà été traité.";
  }

  const article = ghostArticleFromRun(output);
  const ghostId = ghostIdFromRun(output);
  if (!article || !ghostId) return "Le brouillon Ghost ne contient pas de référence publiable.";

  if (!recoveredPublishing) {
    const claimed = await db.update(schema.automationRun).set({
      statut: "publishing",
      startedAt: new Date(),
      finishedAt: null,
      erreur: null,
    })
      .where(and(
        eq(schema.automationRun.id, params.runId),
        eq(schema.automationRun.statut, "completed"),
      )).returning({ id: schema.automationRun.id });
    if (claimed.length !== 1) return "Ce brouillon est déjà en cours de traitement ou a été traité.";
  }

  let published: Awaited<ReturnType<typeof publishGhostArticle>>;
  try {
    published = await publishGhostArticle(article, ghostId);
  } catch {
    await tryAutomationRunUpdate(db.update(schema.automationRun).set({
      statut: "reconciliation",
      output: { ...output, approval: { action: "publish_reconciliation", actorId: params.actor.id, decidedAt } },
      erreur: "GHOST_APPROVAL_REMOTE_UNCERTAIN",
      finishedAt: null,
      startedAt: new Date(),
    }).where(eq(schema.automationRun.id, params.runId)).returning({ id: schema.automationRun.id }));
    return "La réponse Ghost n’est pas suffisamment certaine. La publication reste en réconciliation et pourra être rejouée après vérification.";
  }

  const persisted = await tryAutomationRunUpdate(db.update(schema.automationRun).set({
    statut: "completed",
    output: {
      ...output,
      ghost: published,
      approval: { action: "publish", actorId: params.actor.id, decidedAt },
    },
    erreur: null,
    finishedAt: new Date(),
  }).where(eq(schema.automationRun.id, params.runId)).returning({ id: schema.automationRun.id }));
  if (persisted) return `Article publié sur Media : ${published.url}`;

  await tryAutomationRunUpdate(db.update(schema.automationRun).set({
    statut: "reconciliation",
    output: {
      ...output,
      ghost: published,
      approval: { action: "publish_reconciliation", actorId: params.actor.id, decidedAt },
    },
    erreur: "GHOST_APPROVAL_LOCAL_PERSISTENCE_FAILED",
    finishedAt: null,
    startedAt: new Date(),
  }).where(eq(schema.automationRun.id, params.runId)).returning({ id: schema.automationRun.id }));
  return "Ghost a confirmé la publication, mais la persistance locale doit encore être réconciliée.";
}

// ── Handler principal ──

export const POST: APIRoute = async ({ request }) => {
  // Validation webhook
  const secretStatus = telegramWebhookSecretStatus(
    process.env.TELEGRAM_WEBHOOK_SECRET,
    request.headers.get("x-telegram-bot-api-secret-token"),
  );
  if (!secretStatus.ok) {
    return new Response(
      secretStatus.reason === "TELEGRAM_WEBHOOK_SECRET_MISSING" ? "Webhook non configuré" : "Non autorisé",
      { status: secretStatus.status },
    );
  }

  let update: TelegramUpdate;
  try { update = await request.json(); } catch { return new Response("JSON invalide", { status: 400 }); }

  const payloadValidation = validateTelegramUpdatePayload(update);
  if (!payloadValidation.valid) {
    return new Response(`Update Telegram invalide: ${payloadValidation.error}`, { status: 400 });
  }

  const callback = update.callback_query;
  const callbackReceipt = callback
    ? await telegramRequest("answerCallbackQuery", {
      callback_query_id: callback.id,
      text: "Traitement en cours.",
    })
    : null;
  if (callback && !callbackReceipt?.ok) {
    console.error("[telegram] callback acknowledgement not confirmed", { updateId: update.update_id });
  }
  const message = update.message ?? callback?.message;
  if (!message) return new Response("OK", { status: 200 });
  if (!message.chat || !Number.isSafeInteger(message.chat.id) || !Number.isSafeInteger(message.message_id) || message.message_id <= 0) {
    return new Response("Message Telegram invalide", { status: 400 });
  }
  const chatId = message.chat.id;
  const from = callback?.from ?? update.message?.from;
  const userId = Number(from?.id ?? 0);
  const userText = update.message?.text?.trim() ?? "";

  // RBAC
  const identity = await resolveTelegramActor(chatId, userId, from?.username, userText);
  if (!identity) {
    if (userText === "/start") {
      const refusalDelivery = await sendTelegramReply(chatId, "<b>Accès refusé.</b>\nCe compte Telegram n’est pas autorisé sur Kiveclair.");
      if (!refusalDelivery.ok) console.error("[telegram] rbac refusal delivery failed", { chatId });
    }
    return new Response("OK", { status: 200 });
  }
  if (identity.enrolled) {
    const enrollDelivery = await sendTelegramReply(chatId, `<b>Compte relié.</b>\n@${from?.username} est maintenant connecté à Kiveclair (${identity.actor.role}).`);
    if (!enrollDelivery.ok) console.error("[telegram] enrollment delivery failed", { chatId });
    return new Response("OK", { status: 200 });
  }

  // Callback queries (modération)
  if (callback?.data) {
    const ghostApproval = parseGhostApprovalCallback(callback.data);
    if (ghostApproval) {
      const decision = await processGhostApproval({
        ...ghostApproval,
        actor: identity.actor,
      });
      const delivery = await sendTelegramReply(chatId, `<b>${decision}</b>`);
      if (!delivery.ok || !delivery.messageId) {
        console.error("[telegram] ghost approval notification not confirmed", { runId: ghostApproval.runId });
      }
      try {
        await persistTelegramDelivery(ghostApproval.runId, callbackReceipt, delivery);
      } catch {
        await tryAutomationRunUpdate(db.update(schema.automationRun).set({
          statut: "reconciliation",
          output: mergeAutomationRunOutput({
            telegramCallback: { acknowledged: Boolean(callbackReceipt?.ok), ...(callbackReceipt?.uncertain ? { uncertain: true } : {}) },
            telegramDelivery: telegramDeliveryAudit(delivery),
            reconciliation: { reason: "GHOST_APPROVAL_TELEGRAM_AUDIT_FAILED" },
          }),
          erreur: "GHOST_APPROVAL_TELEGRAM_AUDIT_FAILED",
          startedAt: new Date(),
          finishedAt: null,
        }).where(eq(schema.automationRun.id, ghostApproval.runId)).returning({ id: schema.automationRun.id }));
      }
      return new Response("OK", { status: 200 });
    }
    const action = callback.data.replace("decision:", "");
    if (!["approve", "reject", "reply"].includes(action)) return new Response("OK", { status: 200 });
    const decisionInput = { chatId, callbackId: callback.id, sourceMessageId: message.message_id, action };
    const decisionRunId = await claimTelegramRun({
      jobName: `telegram:decision:${action}`,
      idempotencyKey: `telegram:update:${update.update_id}`,
      input: decisionInput,
    });
    if (decisionRunId === null) return new Response("OK", { status: 200 });
    const labels: Record<string, string> = {
      approve: "Décision approuvée et journalisée.",
      reject: "Rejet journalisé. Ajoutez le motif dans votre prochain message.",
      reply: "Envoyez maintenant la réponse destinée au membre.",
    };
    let delivery: TelegramRequestResult | null = null;
    try {
      delivery = await sendTelegramReply(chatId, `<b>${labels[action]}</b>`);
      const deliveryConfirmed = isConfirmedTelegramDelivery(delivery);
      const deliveryUncertain = Boolean(delivery.uncertain);
      const persisted = await tryAutomationRunUpdate(db.update(schema.automationRun).set({
        statut: deliveryConfirmed ? "completed" : deliveryUncertain ? "reconciliation" : "failed",
        output: { action, queued: true, callbackAcknowledged: Boolean(callbackReceipt?.ok), telegramDelivery: telegramDeliveryAudit(delivery) },
        ...(deliveryConfirmed ? {} : { erreur: deliveryUncertain ? "DECISION_REMOTE_DELIVERY_UNCERTAIN" : "TELEGRAM_DELIVERY_UNCONFIRMED" }),
        finishedAt: deliveryUncertain ? null : new Date(),
        ...(deliveryUncertain ? { startedAt: new Date() } : {}),
      }).where(eq(schema.automationRun.id, decisionRunId)).returning({ id: schema.automationRun.id }));
      if (!persisted) {
        await tryAutomationRunUpdate(db.update(schema.automationRun).set({
          statut: "reconciliation",
          output: { action, queued: true, callbackAcknowledged: Boolean(callbackReceipt?.ok), telegramDelivery: telegramDeliveryAudit(delivery), reconciliation: { reason: "DECISION_DELIVERY_AUDIT_FAILED" } },
          erreur: "DECISION_DELIVERY_AUDIT_FAILED",
          startedAt: new Date(),
          finishedAt: null,
        }).where(eq(schema.automationRun.id, decisionRunId)).returning({ id: schema.automationRun.id }));
      }
    } catch (error) {
      const remotelyUncertain = Boolean(delivery?.ok || delivery?.uncertain);
      await tryAutomationRunUpdate(db.update(schema.automationRun).set({
        statut: remotelyUncertain ? "reconciliation" : "failed",
        ...(remotelyUncertain ? { erreur: "DECISION_REMOTE_DELIVERY_UNCERTAIN" } : { erreur: error instanceof Error ? error.message : "TELEGRAM_CALLBACK_FAILED" }),
        output: { action, queued: true, callbackAcknowledged: Boolean(callbackReceipt?.ok), telegramDelivery: delivery ? telegramDeliveryAudit(delivery) : { delivered: false }, ...(remotelyUncertain ? { reconciliation: { reason: "DECISION_REMOTE_DELIVERY_UNCERTAIN" } } : {}) },
        finishedAt: remotelyUncertain ? null : new Date(),
        startedAt: remotelyUncertain ? new Date() : undefined,
      }).where(eq(schema.automationRun.id, decisionRunId)).returning({ id: schema.automationRun.id }));
    }
    return new Response("OK", { status: 200 });
  }

  if (!update.message?.text) return new Response("OK", { status: 200 });

  // ── Rédaction Ghost explicite ──
  // La publication n'est jamais déduite d'un texte conversationnel ordinaire.
  const articleCommand = parseArticleTelegramCommand(userText);
  if (articleCommand.error) {
    const errDelivery = await sendTelegramReply(chatId, telegramHtmlFromMarkdown(articleCommand.error));
    if (!errDelivery.ok) console.error("[telegram] article command error delivery failed", { chatId });
    return new Response("OK", { status: 200 });
  }
  if (articleCommand.command) {
    const command = articleCommand.command;
    if (!(await canHandleGhostArticle(identity.actor))) {
      const deniedDelivery = await sendTelegramReply(chatId, "Droits insuffisants pour rédiger ou publier un article Media.");
      if (!deniedDelivery.ok) console.error("[telegram] article permission denied delivery failed", { chatId });
      return new Response("OK", { status: 200 });
    }
    const articleInput = {
      chatId,
      telegramMessageId: update.message.message_id,
      telegramUserId: update.message.from?.id,
      telegramUsername: update.message.from?.username,
      membreId: identity.actor.id,
      subject: command.subject,
      sourceUrl: command.sourceUrl,
      mode: command.mode,
    };
    const articleRunId = await claimTelegramRun({
      jobName: "telegram:article",
      idempotencyKey: `telegram:update:${update.update_id}`,
      input: articleInput,
    });
    if (articleRunId === null) return new Response("OK", { status: 200 });
    const modeLabel = "brouillon";
    const startDelivery = await sendTelegramReply(chatId, `Traitement de la demande (${modeLabel}). La source sera vérifiée avant génération.`);
    await tryAutomationRunUpdate(db.update(schema.automationRun).set({
      output: { telegramDelivery: telegramDeliveryAudit(startDelivery) },
    }).where(eq(schema.automationRun.id, articleRunId)).returning({ id: schema.automationRun.id }));

    let generated: Awaited<ReturnType<typeof generateAndPublishGhostArticle>>;
    try {
      generated = await generateAndPublishGhostArticle({ command, actor: identity.actor });
    } catch (error) {
      const reason = error instanceof Error ? error.message : "ARTICLE_AUTOMATION_FAILED";
      const delivery = await sendTelegramReply(chatId, "La rédaction Ghost a échoué. Vérifie le lien source et réessaie.");
      await assertAutomationRunUpdate(db.update(schema.automationRun).set({
        statut: "failed",
        erreur: reason,
        output: { telegramDelivery: telegramDeliveryAudit(delivery) },
        finishedAt: new Date(),
      }).where(eq(schema.automationRun.id, articleRunId)).returning({ id: schema.automationRun.id }));
      return new Response("OK", { status: 200 });
    }

    const persistedOutput = buildGhostAutomationOutput(generated);
    // Persister le run avant d'envoyer le bouton : un clic Telegram ne doit
    // jamais observer un run encore « running ».
    const persisted = await tryAutomationRunUpdate(db.update(schema.automationRun).set({
      statut: "completed",
      output: persistedOutput,
      finishedAt: new Date(),
    }).where(eq(schema.automationRun.id, articleRunId)).returning({ id: schema.automationRun.id }));

    if (!persisted) {
      const reconciliationOutput = {
        ...persistedOutput,
        reconciliation: {
          reason: "ARTICLE_REMOTE_SUCCESS_LOCAL_PERSISTENCE_UNCONFIRMED",
          remoteId: generated.result.id,
        },
      };
      await tryAutomationRunUpdate(db.update(schema.automationRun).set({
        statut: "reconciliation",
        output: reconciliationOutput,
        erreur: "ARTICLE_REMOTE_SUCCESS_LOCAL_PERSISTENCE_FAILED",
        startedAt: new Date(),
        finishedAt: null,
      }).where(eq(schema.automationRun.id, articleRunId)).returning({ id: schema.automationRun.id }));
      await sendTelegramReply(chatId, "Ghost a confirmé le traitement, mais la journalisation locale est en réconciliation. Aucune nouvelle publication automatique ne sera lancée.");
      return new Response("OK", { status: 200 });
    }

    const delivery = await sendTelegramReply(
      chatId,
      telegramHtmlFromMarkdown(
        `${command.mode === "published" ? "Article publié" : "Brouillon Ghost créé"} : **${generated.article.title}**\n\n` +
        `Statut : ${generated.result.status}\n` +
        `URL : ${generated.result.url}\n` +
        `Source : ${generated.sourceUrl}`,
      ),
      command.mode === "draft" ? buildGhostApprovalKeyboard(articleRunId) : undefined,
    );
    try {
      await persistTelegramDelivery(articleRunId, null, delivery);
    } catch {
      await tryAutomationRunUpdate(db.update(schema.automationRun).set({
        statut: "reconciliation",
        output: {
          ...persistedOutput,
          telegramDelivery: telegramDeliveryAudit(delivery),
          reconciliation: { reason: "ARTICLE_TELEGRAM_DELIVERY_AUDIT_UNCONFIRMED" },
        },
        erreur: "ARTICLE_TELEGRAM_DELIVERY_AUDIT_FAILED",
        startedAt: new Date(),
        finishedAt: null,
      }).where(eq(schema.automationRun.id, articleRunId)).returning({ id: schema.automationRun.id }));
    }
    return new Response("OK", { status: 200 });
  }

  // ── Audit ──
  const startedAt = new Date();
  const instructionInput = {
    chatId,
    telegramMessageId: update.message.message_id,
    telegramUserId: update.message.from?.id,
    telegramUsername: update.message.from?.username,
    membreId: identity.actor.id,
    instruction: userText,
  };
  const runId = await claimTelegramRun({
    jobName: "telegram:instruction",
    idempotencyKey: `telegram:update:${update.update_id}`,
    input: instructionInput,
  });
  if (runId === null) return new Response("OK", { status: 200 });

  try {
    // Coalescence multi-message
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    const recentRuns = await db.select({
      id: schema.automationRun.id,
      statut: schema.automationRun.statut,
      input: schema.automationRun.input,
      output: schema.automationRun.output,
      startedAt: schema.automationRun.startedAt,
    }).from(schema.automationRun)
      .where(eq(schema.automationRun.jobName, "telegram:instruction"))
      .orderBy(desc(schema.automationRun.id)).limit(40);
    const context = buildTelegramRunContext(recentRuns, runId, identity.actor.id, chatId);
    if (context.supersededBy) {
      await db.update(schema.automationRun).set({
        statut: "completed", output: { supersededBy: context.supersededBy, replySuppressed: true }, finishedAt: new Date(),
      }).where(eq(schema.automationRun.id, runId));
      return new Response("OK", { status: 200 });
    }

    // ── 1. Lectures PostgreSQL déterministes (instantané, pas d'appel Hermes) ──
    const readTarget = requiredGatewayReadTarget(userText, ["read", "create", "persist", "distribute"]);
    if (readTarget) {
      const runtime = createHermesCapabilityRuntime({ actor: identity.actor, instruction: userText });
      const result = await runtime.execute("read", { source: "database", target: readTarget, limit: 100 });
      const formatted = (result as { formatted?: string }).formatted ?? "Lecture PostgreSQL terminée.";
      const delivery = await sendTelegramReply(chatId, telegramHtmlFromMarkdown(formatted));
    const deliveryConfirmed = isConfirmedTelegramDelivery(delivery);
    const deliveryUncertain = Boolean(delivery.uncertain);
    const persisted = await tryAutomationRunUpdate(db.update(schema.automationRun).set({
      statut: deliveryConfirmed ? "completed" : deliveryUncertain ? "reconciliation" : "failed",
      output: { reply: formatted, readTarget, telegramDelivery: telegramDeliveryAudit(delivery) },
      ...(deliveryConfirmed ? {} : { erreur: deliveryUncertain ? "TELEGRAM_DELIVERY_UNCERTAIN" : "TELEGRAM_DELIVERY_UNCONFIRMED" }),
      finishedAt: deliveryUncertain ? null : new Date(),
      ...(deliveryUncertain ? { startedAt: new Date() } : {}),
    }).where(eq(schema.automationRun.id, runId)).returning({ id: schema.automationRun.id }));
    if (!persisted) {
      await tryAutomationRunUpdate(db.update(schema.automationRun).set({
        statut: "reconciliation",
        output: {
          reply: formatted,
          readTarget,
          telegramDelivery: telegramDeliveryAudit(delivery),
          reconciliation: { reason: "TELEGRAM_READ_REMOTE_DELIVERY_LOCAL_PERSISTENCE_FAILED" },
        },
        erreur: "TELEGRAM_READ_LOCAL_PERSISTENCE_FAILED",
        startedAt: new Date(),
        finishedAt: null,
      }).where(eq(schema.automationRun.id, runId)).returning({ id: schema.automationRun.id }));
    }
    return new Response("OK", { status: 200 });
    }

    // ── 2. Agent IA direct (DeepSeek avec outils, pas Hermes) ──
    const { content } = await requestAgenticCompletion({
      instruction: userText,
      history: context.history,
      systemPrompt: TELEGRAM_SYSTEM_PROMPT,
      timeoutMs: 30_000,
      correlationId: `telegram:update:${update.update_id}`,
      actor: identity.actor,
    });

    if (!content) throw new Error("HERMES_EMPTY_RESPONSE");
    const delivery = await sendTelegramReply(chatId, telegramHtmlFromMarkdown(content));
    const deliveryConfirmed = isConfirmedTelegramDelivery(delivery);
    const deliveryUncertain = Boolean(delivery.uncertain);
    if (!deliveryConfirmed) {
      await tryAutomationRunUpdate(db.update(schema.automationRun).set({
        statut: deliveryUncertain ? "reconciliation" : "failed",
        erreur: deliveryUncertain ? "TELEGRAM_DELIVERY_UNCERTAIN" : "TELEGRAM_DELIVERY_UNCONFIRMED",
        output: { reply: content, telegramDelivery: telegramDeliveryAudit(delivery) },
        finishedAt: deliveryUncertain ? null : new Date(),
        ...(deliveryUncertain ? { startedAt: new Date() } : {}),
      }).where(eq(schema.automationRun.id, runId)).returning({ id: schema.automationRun.id }));
      return new Response("OK", { status: 200 });
    }

    const persisted = await tryAutomationRunUpdate(db.update(schema.automationRun).set({
      statut: "completed",
      output: { reply: content, telegramDelivery: telegramDeliveryAudit(delivery) },
      finishedAt: new Date(),
    }).where(eq(schema.automationRun.id, runId)).returning({ id: schema.automationRun.id }));
    if (!persisted) {
      await tryAutomationRunUpdate(db.update(schema.automationRun).set({
        statut: "reconciliation",
        output: {
          reply: content,
          telegramDelivery: telegramDeliveryAudit(delivery),
          reconciliation: { reason: "TELEGRAM_AI_REMOTE_DELIVERY_LOCAL_PERSISTENCE_FAILED" },
        },
        erreur: "TELEGRAM_AI_LOCAL_PERSISTENCE_FAILED",
        startedAt: new Date(),
        finishedAt: null,
      }).where(eq(schema.automationRun.id, runId)).returning({ id: schema.automationRun.id }));
    }

  } catch (error) {
    const reason = error instanceof Error ? error.message : "AI_UNAVAILABLE";
    const failureMessage = /timeout|aborted/i.test(reason)
      ? "Hermes a dépassé le délai de traitement. Réessaie dans quelques secondes."
      : "Hermes n'a pas pu répondre. Réessaie.";
    const fallbackDelivery = await sendTelegramReply(chatId, failureMessage);
    const fallbackUncertain = Boolean(fallbackDelivery.uncertain);
    await tryAutomationRunUpdate(db.update(schema.automationRun).set({
      statut: fallbackUncertain ? "reconciliation" : "failed",
      erreur: reason,
      output: {
        fallback: true,
        startedAt,
        telegramDelivery: telegramDeliveryAudit(fallbackDelivery),
        ...(fallbackUncertain ? { reconciliation: { reason: "TELEGRAM_FALLBACK_DELIVERY_UNCERTAIN" } } : {}),
      },
      finishedAt: fallbackUncertain ? null : new Date(),
      ...(fallbackUncertain ? { startedAt: new Date() } : {}),
    }).where(eq(schema.automationRun.id, runId)).returning({ id: schema.automationRun.id }));
  }

  return new Response("OK", { status: 200 });
};
