import { createHmac, timingSafeEqual } from "node:crypto";
import type { GatewayActor } from "./hermes-gateway";
import type { GatewayAudience } from "./hermes-gateway-policy";

export interface ChatwootSenderIdentity {
  identifier?: string | number | null;
  email?: string | null;
  name?: string | null;
}

export interface ChatwootMemberIdentity {
  id: number;
  nom: string;
  email: string;
  role: string;
  statut: string;
}

export interface ChatwootGatewayAccess {
  audience: GatewayAudience;
  actor: GatewayActor;
  authenticated: boolean;
}

export function buildChatwootIdempotencyKey(accountId: number, conversationId: number, messageId: number): string {
  return `chatwoot:account:${accountId}:conversation:${conversationId}:message:${messageId}`;
}

export function requiresHumanEscalation(content: string): boolean {
  return /\b(humain(?:e|s|es)?|administrateur|urgence|remboursement|plainte|r[eé]clamation|litige|responsable|conseiller|partenariat|partenaire)\b/i.test(content);
}

export function parseTelegramDeliveryReceipt(payload: unknown): { delivered: boolean; messageId: number | null } {
  const root = asRecord(payload);
  const result = asRecord(root.result);
  const messageId = result.message_id;
  return root.ok === true && typeof messageId === "number" && Number.isSafeInteger(messageId) && messageId > 0
    ? { delivered: true, messageId }
    : { delivered: false, messageId: null };
}

export function telegramRequestSucceeded(method: string, payload: unknown): boolean {
  const root = asRecord(payload);
  if (root.ok !== true) return false;
  if (method === "answerCallbackQuery") return root.result === true;
  return parseTelegramDeliveryReceipt(payload).delivered;
}

function safeMatch(actual: string, expected: string): boolean {
  const left = Buffer.from(actual);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function verifyChatwootWebhook(input: {
  rawBody: string;
  secret: string;
  querySecret?: string | null;
  signature?: string | null;
}): boolean {
  if (!input.secret) return false;
  if (input.querySecret) return safeMatch(input.querySecret, input.secret);
  if (!input.signature || !/^[a-f0-9]{64}$/i.test(input.signature)) return false;
  const expected = createHmac("sha256", input.secret).update(input.rawBody).digest("hex");
  return safeMatch(input.signature.toLowerCase(), expected);
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function extractChatwootSenderIdentity(payload: unknown): ChatwootSenderIdentity {
  const root = asRecord(payload);
  const direct = asRecord(root.sender);
  const conversation = asRecord(root.conversation);
  const metaSender = asRecord(asRecord(conversation.meta).sender);
  const contact = asRecord(asRecord(conversation.contact_inbox).contact);
  const pick = (key: "identifier" | "email" | "name") => direct[key] ?? metaSender[key] ?? contact[key] ?? null;
  return {
    identifier: pick("identifier") as string | number | null,
    email: pick("email") as string | null,
    name: pick("name") as string | null,
  };
}

export function resolveChatwootGatewayAccess(
  sender: ChatwootSenderIdentity,
  member?: ChatwootMemberIdentity | null,
): ChatwootGatewayAccess {
  const identifier = Number(sender.identifier ?? 0);
  const email = String(sender.email ?? "").trim().toLowerCase();
  const isVerifiedMember = Boolean(
    member
    && ["admin", "hq", "lead"].includes(member.role)
    && member.statut === "approved"
    && Number.isSafeInteger(identifier)
    && identifier > 0
    && member.id === identifier
    && email.length > 0
    && member.email.trim().toLowerCase() === email,
  );

  if (isVerifiedMember && member) {
    return {
      audience: "chatwoot",
      actor: { id: member.id, role: member.role, label: member.nom },
      authenticated: true,
    };
  }

  return {
    audience: "public",
    actor: { role: "visitor", label: String(sender.name ?? "Visiteur") },
    authenticated: false,
  };
}
