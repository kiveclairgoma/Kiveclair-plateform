import { timingSafeEqual } from "node:crypto";

function sameSecret(actual, expected) {
  const left = Buffer.from(String(actual ?? ""));
  const right = Buffer.from(String(expected ?? ""));
  return left.length === right.length && timingSafeEqual(left, right);
}

export function telegramWebhookSecretStatus(configured, supplied) {
  const expected = String(configured ?? "");
  if (!expected) return { ok: false, status: 503, reason: "TELEGRAM_WEBHOOK_SECRET_MISSING" };
  return sameSecret(supplied, expected)
    ? { ok: true, status: 200, reason: null }
    : { ok: false, status: 401, reason: "TELEGRAM_WEBHOOK_SECRET_INVALID" };
}

export function validateTelegramUpdatePayload(update) {
  if (!update || typeof update !== "object" || Array.isArray(update)) return { valid: false, error: "UPDATE_NOT_AN_OBJECT" };
  if (!Number.isSafeInteger(update.update_id) || update.update_id <= 0) return { valid: false, error: "UPDATE_ID_INVALID" };
  const message = update.message ?? update.callback_query?.message;
  if (message) {
    if (!message.chat || !Number.isSafeInteger(message.chat.id)) return { valid: false, error: "CHAT_ID_INVALID" };
    if (!Number.isSafeInteger(message.message_id) || message.message_id <= 0) return { valid: false, error: "MESSAGE_ID_INVALID" };
  }
  return { valid: true, error: null };
}
