import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { buildChatwootIdempotencyKey, parseTelegramDeliveryReceipt, requiresHumanEscalation, resolveChatwootGatewayAccess, telegramRequestSucceeded, extractChatwootSenderIdentity, verifyChatwootWebhook } from "./chatwoot-gateway.ts";

const member = {
  id: 42,
  nom: "Fénelon LAMSASIRI",
  email: "admin@kiveclair.com",
  role: "admin",
  statut: "approved",
};

test("un contact Chatwoot SSO vérifié reçoit les facultés Gateway internes", () => {
  const access = resolveChatwootGatewayAccess(
    { identifier: "42", email: "ADMIN@KIVECLAIR.COM", name: "Fénelon" },
    member,
  );
  assert.deepEqual(access, {
    audience: "chatwoot",
    actor: { id: 42, role: "admin", label: "Fénelon LAMSASIRI" },
    authenticated: true,
  });
});

test("un visiteur sans identité SSO reste dans l’audience publique", () => {
  const access = resolveChatwootGatewayAccess(
    { identifier: "42", email: "intrus@example.com", name: "Intrus" },
    member,
  );
  assert.equal(access.audience, "public");
  assert.equal(access.authenticated, false);
  assert.equal(access.actor.role, "visitor");
});

test("un membre non approuvé ne reçoit aucun outil interne", () => {
  const access = resolveChatwootGatewayAccess(
    { identifier: "42", email: "admin@kiveclair.com" },
    { ...member, statut: "pending" },
  );
  assert.equal(access.audience, "public");
  assert.equal(access.authenticated, false);
});

test("l’identité SSO est extraite du sender Chatwoot ou des métadonnées de conversation", () => {
  assert.deepEqual(extractChatwootSenderIdentity({
    sender: { identifier: "42", email: "admin@kiveclair.com", name: "Fénelon" },
  }), { identifier: "42", email: "admin@kiveclair.com", name: "Fénelon" });
  assert.deepEqual(extractChatwootSenderIdentity({
    sender: { name: "Fénelon" },
    conversation: { meta: { sender: { identifier: "42", email: "admin@kiveclair.com" } } },
  }), { identifier: "42", email: "admin@kiveclair.com", name: "Fénelon" });
});

test("chaque message Chatwoot possède une clé d’idempotence stable", () => {
  assert.equal(buildChatwootIdempotencyKey(1, 78, 912), "chatwoot:account:1:conversation:78:message:912");
});

test("les demandes humaines et litiges déclenchent une escalade", () => {
  assert.equal(requiresHumanEscalation("Je veux parler à un humain"), true);
  assert.equal(requiresHumanEscalation("Je demande une intervention humaine"), true);
  assert.equal(requiresHumanEscalation("Il s’agit d’un litige de remboursement"), true);
  assert.equal(requiresHumanEscalation("Comment rejoindre l’Academy ?"), false);
});

test("une alerte Telegram n’est confirmée qu’avec ok=true et message_id", () => {
  assert.deepEqual(parseTelegramDeliveryReceipt({ ok: true, result: { message_id: 91 } }), { delivered: true, messageId: 91 });
  assert.deepEqual(parseTelegramDeliveryReceipt({ ok: false }), { delivered: false, messageId: null });
  assert.deepEqual(parseTelegramDeliveryReceipt({ ok: true, result: {} }), { delivered: false, messageId: null });
  assert.equal(telegramRequestSucceeded("sendMessage", { ok: true, result: { message_id: 91 } }), true);
  assert.equal(telegramRequestSucceeded("sendMessage", { ok: true, result: {} }), false);
  assert.equal(telegramRequestSucceeded("sendMessage", { ok: true, result: { message_id: "91" } }), false);
  assert.equal(telegramRequestSucceeded("answerCallbackQuery", { ok: true, result: true }), true);
  assert.equal(telegramRequestSucceeded("answerCallbackQuery", { ok: true, result: {} }), false);
  assert.equal(telegramRequestSucceeded("answerCallbackQuery", { ok: true, result: false }), false);
});

test("le secret query Chatwoot reste distinct d’une signature HMAC hexadécimale", () => {
  const secret = "a".repeat(64);
  const rawBody = '{"event":"webhook_test"}';
  assert.equal(verifyChatwootWebhook({ rawBody, secret, querySecret: secret }), true);
  assert.equal(verifyChatwootWebhook({ rawBody, secret, querySecret: "wrong" }), false);
  const signature = createHmac("sha256", secret).update(rawBody).digest("hex");
  assert.equal(verifyChatwootWebhook({ rawBody, secret, signature }), true);
});
