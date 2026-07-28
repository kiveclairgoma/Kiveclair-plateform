import type { APIRoute } from "astro";
import { db, eq, schema } from "@kiveclair/db";
import { runHermesGateway } from "../../../lib/hermes-gateway";

export const prerender = false;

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

async function telegramRequest(method: string, payload: Record<string, unknown>): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return false;
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(2_000),
    });
    if (!response.ok) console.error(`[telegram] ${method} HTTP ${response.status}`);
    return response.ok;
  } catch (err) {
    console.error(`[telegram] ${method} non bloquant:`, err);
    return false;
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

function isAuthorized(chatId: number): boolean {
  const configured = [process.env.TELEGRAM_ADMIN_CHAT_ID, ...(process.env.TELEGRAM_ALLOWED_CHAT_IDS ?? "").split(",")]
    .map((value) => value?.trim())
    .filter(Boolean);
  return configured.length > 0 && configured.includes(String(chatId));
}

const ACTION_KEYBOARD: InlineKeyboard = [[
  { text: "✅ Approuver", callback_data: "decision:approve" },
  { text: "❌ Rejeter", callback_data: "decision:reject" },
], [
  { text: "💬 Répondre au membre", callback_data: "decision:reply" },
]];

function escapeHtml(value: string): string {
  return value.replace(/[&<>]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[char] ?? char);
}

export const POST: APIRoute = async ({ request }) => {
  const webhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET ?? "";
  const suppliedSecret = request.headers.get("x-telegram-bot-api-secret-token") ?? "";
  if (webhookSecret && suppliedSecret !== webhookSecret) return new Response("Non autorisé", { status: 401 });
  if (!webhookSecret && process.env.NODE_ENV === "production") return new Response("Webhook non configuré", { status: 503 });

  let update: TelegramUpdate;
  try {
    update = await request.json();
  } catch {
    return new Response("JSON invalide", { status: 400 });
  }

  const callback = update.callback_query;
  const message = update.message ?? callback?.message;
  if (!message) return new Response("OK", { status: 200 });
  const chatId = message.chat.id;
  if (!isAuthorized(chatId)) return new Response("Non autorisé", { status: 403 });

  if (callback?.data) {
    const action = callback.data.replace("decision:", "");
    if (!["approve", "reject", "reply"].includes(action)) return new Response("OK", { status: 200 });

    // L'action est journalisée avant toute tentative de réponse Telegram.
    await db.insert(schema.automationRun).values({
      jobName: `telegram:decision:${action}`,
      idempotencyKey: `telegram:update:${update.update_id}`,
      statut: "completed",
      input: { chatId, callbackId: callback.id, sourceMessageId: message.message_id },
      output: { action, queued: true },
      finishedAt: new Date(),
    }).onConflictDoNothing();

    const labels: Record<string, string> = {
      approve: "Décision approuvée et journalisée.",
      reject: "Rejet journalisé. Ajoutez le motif dans votre prochain message.",
      reply: "Envoyez maintenant la réponse destinée au membre.",
    };
    void telegramRequest("answerCallbackQuery", { callback_query_id: callback.id, text: labels[action] });
    void sendTelegramReply(chatId, `<b>${labels[action]}</b>`);
    return new Response("OK", { status: 200 });
  }

  if (!update.message?.text) return new Response("OK", { status: 200 });
  const userText = update.message.text.trim();
  const startedAt = new Date();
  const inserted = await db.insert(schema.automationRun).values({
    jobName: "telegram:instruction",
    idempotencyKey: `telegram:update:${update.update_id}`,
    statut: "running",
    input: {
      chatId,
      telegramMessageId: update.message.message_id,
      telegramUserId: update.message.from?.id,
      instruction: userText,
    },
  }).onConflictDoNothing().returning({ id: schema.automationRun.id });

  if (inserted.length === 0) return new Response("OK", { status: 200 });
  try {
    const isPrimaryAdmin = String(chatId) === String(process.env.TELEGRAM_ADMIN_CHAT_ID ?? "");
    const gateway = await runHermesGateway({
      audience: "telegram",
      actor: {
        id: isPrimaryAdmin ? Number(process.env.TELEGRAM_ADMIN_MEMBER_ID ?? 0) || undefined : undefined,
        role: isPrimaryAdmin ? "admin" : "lead",
        label: update.message.from?.username ?? "Telegram Admin",
      },
      instruction: userText,
      timeoutMs: 7_000,
    });
    await db.update(schema.automationRun).set({
      statut: "completed",
      output: {
        reply: gateway.content,
        specialist: gateway.specialist,
        traces: gateway.traces,
        metrics: gateway.metrics,
      },
      finishedAt: new Date(),
    }).where(eq(schema.automationRun.id, inserted[0].id));
    const executionSummary = gateway.traces.length
      ? `\n\n<b>Exécution</b> : ${gateway.traces.map((trace) => `${trace.ok ? "✅" : "❌"} ${escapeHtml(trace.tool)}`).join(" · ")}`
      : "";
    void sendTelegramReply(chatId, `${escapeHtml(gateway.content)}${executionSummary}`, ACTION_KEYBOARD);
  } catch (error) {
    await db.update(schema.automationRun).set({
      statut: "failed",
      erreur: error instanceof Error ? error.message : "AI_UNAVAILABLE",
      output: { fallback: true, startedAt },
      finishedAt: new Date(),
    }).where(eq(schema.automationRun.id, inserted[0].id));
    void sendTelegramReply(chatId, "Le moteur IA est temporairement indisponible. L’instruction est journalisée et peut être relancée.", ACTION_KEYBOARD);
  }

  return new Response("OK", { status: 200 });
};
