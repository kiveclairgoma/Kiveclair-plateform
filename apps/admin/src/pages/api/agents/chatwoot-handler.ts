import { timingSafeEqual } from "node:crypto";
import type { APIRoute } from "astro";
import { db, eq, schema } from "@kiveclair/db";
import { getChatwootAiEnabled } from "../../../lib/chatwoot-control";
import { buildChatwootIdempotencyKey, extractChatwootSenderIdentity, resolveChatwootGatewayAccess } from "../../../lib/chatwoot-gateway";
import { runHermesGateway } from "../../../lib/hermes-gateway";

export const prerender = false;


function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

function safeSecretMatch(actual: string, expected: string): boolean {
  const left = Buffer.from(actual);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char] ?? char);
}

async function chatwootRequest(url: string, apiToken: string, body: unknown, method = "POST") {
  return fetch(url, {
    method,
    headers: { api_access_token: apiToken, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(700),
  });
}

export const POST: APIRoute = async ({ request, url }) => {
  try {
    const webhookSecret = process.env.CHATWOOT_WEBHOOK_SECRET ?? "";
    const suppliedSecret = request.headers.get("x-kiveclair-webhook-secret") ?? url.searchParams.get("token") ?? "";
    if (webhookSecret && !safeSecretMatch(suppliedSecret, webhookSecret)) return json({ ok: false, error: "Signature refusée" }, 401);
    if (!webhookSecret && process.env.NODE_ENV === "production") return json({ ok: false, error: "Webhook non configuré" }, 503);

    const body = await request.json();
    if (body.event !== "message_created" || body.message_type !== "incoming") {
      return json({ ok: true, ignored: true });
    }

    const content = String(body.content ?? "").trim();
    const messageId = Number(body.id ?? body.message?.id ?? 0);
    const conversationId = Number(body.conversation?.id ?? 0);
    const accountId = Number(body.account?.id ?? 1);
    const sender = body.sender ?? {};
    const senderIdentity = extractChatwootSenderIdentity(body);
    if (!content || !conversationId || !messageId) return json({ ok: false, error: "Message Chatwoot incomplet" }, 400);

    const chatwootUrl = process.env.PUBLIC_CHATWOOT_URL || "https://support.kiveclair.com";
    const apiToken = process.env.CHATWOOT_BOT_TOKEN;
    const needsHuman = /\b(humain|administrateur|urgence|remboursement|plainte|r[eé]clamation|litige|responsable|conseiller|partenariat|partenaire)\b/i.test(content);

    if (needsHuman) {
      const botToken = process.env.TELEGRAM_BOT_TOKEN;
      const chatId = process.env.TELEGRAM_ADMIN_CHAT_ID;
      const conversationUrl = `${chatwootUrl}/app/accounts/${accountId}/conversations/${conversationId}`;

      if (botToken && chatId) {
        const alertMsg = `⚠️ <b>INTERVENTION HUMAINE — CHATWOOT</b>\n\n` +
          `👤 <b>Contact</b> : ${escapeHtml(sender.name || "Visiteur")} (${escapeHtml(sender.email || "Email non fourni")})\n` +
          `💬 <b>Message</b> :\n“${escapeHtml(content)}”`;
        void fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: chatId,
            text: alertMsg,
            parse_mode: "HTML",
            reply_markup: { inline_keyboard: [[{ text: "💬 Prendre en main", url: conversationUrl }]] },
          }),
          signal: AbortSignal.timeout(900),
        }).catch((error) => console.error("[chatwoot] Alerte Telegram non bloquante:", error));
      }

      if (apiToken) {
        void Promise.allSettled([
          chatwootRequest(`${chatwootUrl}/api/v1/accounts/${accountId}/conversations/${conversationId}/toggle_status`, apiToken, { status: "open" }),
          chatwootRequest(`${chatwootUrl}/api/v1/accounts/${accountId}/conversations/${conversationId}`, apiToken, { custom_attributes: { ai_paused: true, escalation_reason: "human_requested" } }, "PUT"),
        ]);
      }
      return json({ ok: true, escalated: true, aiPaused: true });
    }

    const aiEnabled = await getChatwootAiEnabled().catch(() => false);
    if (!aiEnabled) return json({ ok: true, ignored: true, aiPaused: true });

    const candidateMemberId = Number(senderIdentity.identifier ?? 0);
    const members = Number.isSafeInteger(candidateMemberId) && candidateMemberId > 0 && senderIdentity.email
      ? await db.select({
          id: schema.membre.id,
          nom: schema.membre.nom,
          email: schema.membre.email,
          role: schema.membre.role,
          statut: schema.membre.statut,
        }).from(schema.membre).where(eq(schema.membre.id, candidateMemberId)).limit(1)
      : [];
    const gatewayAccess = resolveChatwootGatewayAccess(senderIdentity, members[0]);
    const inserted = await db.insert(schema.automationRun).values({
      jobName: "chatwoot:instruction",
      idempotencyKey: buildChatwootIdempotencyKey(accountId, conversationId, messageId),
      statut: "running",
      input: {
        accountId,
        conversationId,
        messageId,
        instruction: content,
        audience: gatewayAccess.audience,
        actorId: gatewayAccess.actor.id,
      },
    }).onConflictDoNothing().returning({ id: schema.automationRun.id });
    if (inserted.length === 0) return json({ ok: true, ignored: true, duplicate: true });
    const runId = inserted[0].id;

    const startedAt = performance.now();
    let replyText = "Le support Kiveclair est disponible. Précisez votre question sur l’Academy, un événement, Bitcoin ou l’open source.";
    let metrics: unknown = { provider: "fallback", latencyMs: 0 };
    try {
      const completion = await Promise.race([
        runHermesGateway({
          audience: gatewayAccess.audience,
          actor: gatewayAccess.actor,
          instruction: content,
          timeoutMs: 12_000,
        }),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error("SUPPORT_DEADLINE")), 60_000)),
      ]);
      replyText = completion.content;
      metrics = completion.metrics;
      await db.update(schema.automationRun).set({
        statut: "completed",
        output: {
          reply: completion.content,
          specialist: completion.specialist,
          traces: completion.traces,
          metrics: completion.metrics,
          audience: gatewayAccess.audience,
        },
        finishedAt: new Date(),
      }).where(eq(schema.automationRun.id, runId));
    } catch (error) {
      console.warn("[chatwoot] Repli support:", error instanceof Error ? error.message : error);
      await db.update(schema.automationRun).set({
        statut: "failed",
        erreur: error instanceof Error ? error.message : "HERMES_GATEWAY_UNAVAILABLE",
        output: { fallback: true, audience: gatewayAccess.audience },
        finishedAt: new Date(),
      }).where(eq(schema.automationRun.id, runId));
    }

    if (apiToken) {
      await chatwootRequest(
        `${chatwootUrl}/api/v1/accounts/${accountId}/conversations/${conversationId}/messages`,
        apiToken,
        { content: replyText, message_type: "outgoing", private: false },
      ).catch((error) => console.error("[chatwoot] Réponse non publiée:", error));
    }

    return json({
      ok: true,
      replied: Boolean(apiToken),
      latencyMs: Math.round(performance.now() - startedAt),
      gatewayAudience: gatewayAccess.audience,
      authenticatedMember: gatewayAccess.authenticated,
      metrics,
    });
  } catch (error) {
    console.error("[chatwoot] Webhook invalide:", error);
    return json({ ok: false, error: "Erreur interne" }, 500);
  }
};