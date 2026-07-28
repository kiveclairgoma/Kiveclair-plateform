import type { APIRoute } from "astro";
import { and, db, eq, schema } from "@kiveclair/db";
import { createChatRequest, listConversationMessages } from "../../../lib/agent-control";
import { isSameOriginRequest } from "../../../lib/security";
import { runHermesGateway } from "../../../lib/hermes-gateway";

export const prerender = false;

const MAX_PROMPT_LENGTH = 4_000;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

async function processAiResponse(params: {
  conversationId: number;
  messageId: number;
  runId: number;
  membreId: number;
  memberRole: string;
  content: string;
  agentSlug?: string;
}) {
  try {
    const context = await listConversationMessages(params.membreId, params.conversationId);
    const history = context.messages.flatMap((message) => {
      if (message.id === params.messageId || (message.role !== "user" && message.role !== "assistant")) return [];
      return [{ role: message.role as "user" | "assistant", content: message.content }];
    }).slice(-20);
    const result = await runHermesGateway({
      audience: "internal",
      actor: { id: params.membreId, role: params.memberRole },
      instruction: params.content,
      history,
      requestedAgentSlug: params.agentSlug,
      timeoutMs: 7_000,
    });

    await db.transaction(async (tx) => {
      await tx.insert(schema.agentChatMessage).values({
        conversationId: params.conversationId,
        role: "assistant",
        content: result.content,
        statut: "completed",
        automationRunId: params.runId,
        metadata: {
          source: "hermes-gateway",
          specialist: result.specialist,
          agentSlug: result.agentSlug,
          traces: result.traces,
          metrics: result.metrics,
        },
      });
      await tx
        .update(schema.agentChatMessage)
        .set({ statut: "completed" })
        .where(eq(schema.agentChatMessage.automationRunId, params.runId));
      await tx
        .update(schema.agentConversation)
        .set({ updatedAt: new Date() })
        .where(eq(schema.agentConversation.id, params.conversationId));
      await tx
        .update(schema.automationRun)
        .set({ statut: "completed", output: result, finishedAt: new Date() })
        .where(eq(schema.automationRun.id, params.runId));
    });
  } catch (err) {
    console.error("[AiResponseProcessorError]", err);
    await db
      .update(schema.automationRun)
      .set({
        statut: "failed",
        erreur: err instanceof Error ? err.message : "AI_PROCESSING_FAILED",
        finishedAt: new Date(),
      })
      .where(eq(schema.automationRun.id, params.runId))
      .catch(() => undefined);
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
  const agentSlug = typeof payload.agentSlug === "string" && /^[a-z0-9-]{2,80}$/.test(payload.agentSlug) ? payload.agentSlug : undefined;
  if (content.length < 2 || content.length > MAX_PROMPT_LENGTH) {
    return json({ ok: false, error: "Le message doit contenir entre 2 et 4 000 caractères" }, 422);
  }

  try {
    const queued = await createChatRequest({
      membreId: locals.membre.id,
      memberRole: locals.membre.role,
      content,
      conversationId: conversationId > 0 ? conversationId : undefined,
      agentSlug,
    });
    void processAiResponse({
      conversationId: queued.conversationId,
      messageId: queued.messageId,
      runId: queued.runId,
      membreId: locals.membre.id,
      memberRole: locals.membre.role,
      content,
      agentSlug,
    });

    return json({ ok: true, queued: true, gateway: "hermes-native", ...queued }, 202);
  } catch (error) {
    const code = error instanceof Error ? error.message : "UNKNOWN";
    if (code === "CHAT_FORBIDDEN" || code === "CONVERSATION_FORBIDDEN" || code === "AGENT_FORBIDDEN") {
      return json({ ok: false, error: "Périmètre de conversation refusé" }, 403);
    }
    return json({ ok: false, error: "Impossible d'enregistrer la demande" }, 500);
  }
};

export const DELETE: APIRoute = async ({ request, locals }) => {
  if (!locals.membre) return json({ ok: false, error: "Authentification requise" }, 401);
  if (!isSameOriginRequest(request.url, request.headers.get("origin"))) {
    return json({ ok: false, error: "Origine refusée" }, 403);
  }
  const url = new URL(request.url);
  const conversationId = Number(url.searchParams.get("conversationId") ?? 0);
  if (!conversationId || conversationId < 1) {
    return json({ ok: false, error: "ID de conversation invalide" }, 400);
  }
  try {
    await db.transaction(async (tx) => {
      await tx.delete(schema.agentChatMessage).where(eq(schema.agentChatMessage.conversationId, conversationId));
      await tx.delete(schema.agentConversation).where(eq(schema.agentConversation.id, conversationId));
    });
    return json({ ok: true, deleted: conversationId });
  } catch (error) {
    return json({ ok: false, error: "Impossible de supprimer la conversation" }, 500);
  }
};

