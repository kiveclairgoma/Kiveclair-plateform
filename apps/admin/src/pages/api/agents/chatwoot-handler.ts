import { timingSafeEqual } from "node:crypto";
import type { APIRoute } from "astro";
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
    const conversationId = Number(body.conversation?.id ?? 0);
    const accountId = Number(body.account?.id ?? 1);
    const sender = body.sender ?? {};
    if (!content || !conversationId) return json({ ok: false, error: "Contenu ou conversation manquant" }, 400);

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

    const startedAt = performance.now();
    let replyText = "Le support Kiveclair est disponible. Précisez votre question sur l’Academy, un événement, Bitcoin ou l’open source.";
    let metrics: unknown = { provider: "fallback", latencyMs: 0 };
    try {
      const completion = await Promise.race([
        runHermesGateway({
          audience: "public",
          actor: { role: "visitor", label: String(sender.name ?? "Visiteur") },
          instruction: content,
          timeoutMs: 900,
        }),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error("SUPPORT_DEADLINE")), 1_100)),
      ]);
      replyText = completion.content;
      metrics = completion.metrics;
    } catch (error) {
      console.warn("[chatwoot] Repli support:", error instanceof Error ? error.message : error);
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
      metrics,
    });
  } catch (error) {
    console.error("[chatwoot] Webhook invalide:", error);
    return json({ ok: false, error: "Erreur interne" }, 500);
  }
};