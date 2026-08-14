import assert from "node:assert/strict";
import test from "node:test";
import { telegramWebhookSecretStatus, validateTelegramUpdatePayload } from "./telegram-webhook-policy.mjs";

test("le webhook Telegram refuse une configuration absente ou incorrecte", () => {
  assert.deepEqual(telegramWebhookSecretStatus("", ""), { ok: false, status: 503, reason: "TELEGRAM_WEBHOOK_SECRET_MISSING" });
  assert.deepEqual(telegramWebhookSecretStatus("expected", "wrong"), { ok: false, status: 401, reason: "TELEGRAM_WEBHOOK_SECRET_INVALID" });
  assert.deepEqual(telegramWebhookSecretStatus("expected", "expected"), { ok: true, status: 200, reason: null });
});

test("le webhook Telegram valide strictement la structure runtime de l'update", () => {
  assert.deepEqual(validateTelegramUpdatePayload(null), { valid: false, error: "UPDATE_NOT_AN_OBJECT" });
  assert.deepEqual(validateTelegramUpdatePayload({}), { valid: false, error: "UPDATE_ID_INVALID" });
  assert.deepEqual(validateTelegramUpdatePayload({ update_id: -1 }), { valid: false, error: "UPDATE_ID_INVALID" });
  assert.deepEqual(validateTelegramUpdatePayload({ update_id: "42" }), { valid: false, error: "UPDATE_ID_INVALID" });
  assert.deepEqual(validateTelegramUpdatePayload({ update_id: 42, message: { chat: { id: 100 }, message_id: 0 } }), { valid: false, error: "MESSAGE_ID_INVALID" });
  assert.deepEqual(validateTelegramUpdatePayload({ update_id: 42, message: { chat: { id: 100 }, message_id: 10 } }), { valid: true, error: null });
});
