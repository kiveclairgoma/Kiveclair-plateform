import type { APIRoute } from "astro";
import { createChatRequest, listConversationMessages } from "../../../lib/agent-control";
import { isSameOriginRequest } from "../../../lib/security";
import { signedN8nHeaders } from "../../../lib/n8n-auth";

export const prerender = false;

const MAX_PROMPT_LENGTH = 4_000;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

function validWebhookUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || (url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname));
  } catch {
    return false;
  }
}

export const GET: APIRoute = async ({ locals, url }) => {
  if (!locals.membre) return json({ ok: false, error: "Authentification requise" }, 401);
  const rawConversationId = Number(url.searchParams.get("conversationId") ?? 0);
  const result = await listConversationMessages(locals.membre.id, rawConversationId > 0 ? rawConversationId : undefined);
  return json({ ok: true, ...result });
};

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.membre) return json({ ok: false, error: "Authentification requise" }, 401);
  if (!isSameOriginRequest(request.url, request.headers.get("origin"))) {
    return json({ ok: false, error: "Origine refusée" }, 403);
  }
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 16 * 1024) return json({ ok: false, error: "Requête trop volumineuse" }, 413);

  let payload: Record<string, unknown>;
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("invalid");
    payload = parsed as Record<string, unknown>;
  } catch {
    return json({ ok: false, error: "JSON invalide" }, 400);
  }
  const content = String(payload.content ?? "").trim();
  const conversationId = Number(payload.conversationId ?? 0);
  if (content.length < 2 || content.length > MAX_PROMPT_LENGTH) {
    return json({ ok: false, error: "Le message doit contenir entre 2 et 4 000 caractères" }, 422);
  }

  try {
    const queued = await createChatRequest({
      membreId: locals.membre.id,
      memberRole: locals.membre.role,
      content,
      conversationId: conversationId > 0 ? conversationId : undefined,
    });
    const webhookUrl = process.env.N8N_AGENT_CHAT_WEBHOOK_URL ?? "";
    const secret = process.env.N8N_WEBHOOK_SECRET ?? "";
    let dispatched = false;
    if (secret && validWebhookUrl(webhookUrl)) {
      const body = JSON.stringify({
        eventType: "agent.chat.requested",
        runId: queued.runId,
        conversationId: queued.conversationId,
        actor: {
          id: locals.membre.id,
          role: locals.membre.role,
          allowedAgents: queued.allowedAgents,
          allowedScopes: queued.allowedScopes,
        },
        instruction: content,
        callbackUrl: "/api/internal/n8n/agent-response",
      });
      try {
        const response = await fetch(webhookUrl, {
          method: "POST",
          headers: signedN8nHeaders(body, secret, queued.idempotencyKey),
          body,
          signal: AbortSignal.timeout(10_000),
        });
        dispatched = response.ok;
      } catch {
        dispatched = false;
      }
    }
    return json({ ok: true, queued: true, dispatched, ...queued }, 202);
  } catch (error) {
    const code = error instanceof Error ? error.message : "UNKNOWN";
    if (code === "CHAT_FORBIDDEN" || code === "CONVERSATION_FORBIDDEN") {
      return json({ ok: false, error: "Périmètre de conversation refusé" }, 403);
    }
    return json({ ok: false, error: "Impossible d’enregistrer la demande" }, 500);
  }
};
