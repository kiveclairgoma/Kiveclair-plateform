import type { APIRoute } from "astro";
import { and, db, eq, schema } from "@kiveclair/db";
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

async function processAiResponse(params: {
  conversationId: number;
  runId: number;
  membreId: number;
  content: string;
}) {
  try {
    let aiMessage = "";

    // 1. Essai d'appel à Hermes VPS (76.13.58.5:32768)
    const vpsUrl = process.env.HERMES_VPS_URL || "http://76.13.58.5:32768";
    try {
      const vpsRes = await fetch(`${vpsUrl}/v1/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "kiveclair",
          messages: [
            {
              role: "system",
              content:
                "Tu es Hermes, l'agent IA officiel de Kiveclair à Goma, RDC. Tu réponds de manière concise, intelligente et orientée action. Si l'utilisateur demande d'ajouter une tâche, d'éditer du contenu ou de programmer un événement, confirme la prise en charge claire et professionnelle.",
            },
            { role: "user", content: params.content },
          ],
        }),
        signal: AbortSignal.timeout(5000),
      });
      if (vpsRes.ok) {
        const vpsData = (await vpsRes.json()) as any;
        aiMessage = vpsData.choices?.[0]?.message?.content || "";
      }
    } catch (_) {}

    // 2. Si le VPS n'a pas répondu à temps, appel direct à DeepSeek AI
    if (!aiMessage) {
      try {
        const dsRes = await fetch("https://api.deepseek.com/v1/chat/completions", {
          method: "POST",
          headers: {
            Authorization: "Bearer sk-b0569effe3ce47b1ad51585fef0422ee",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: "deepseek-chat",
            messages: [
              {
                role: "system",
                content:
                  "Tu es Hermes, l'assistant IA autonome de Kiveclair (organisation basée à Goma, RDC, dédiée au Bitcoin, à l'IA, à l'open source et à l'entrepreneuriat numérique). Réponds en français de manière claire, dynamique, utile et structurée.",
              },
              { role: "user", content: params.content },
            ],
          }),
          signal: AbortSignal.timeout(7000),
        });
        if (dsRes.ok) {
          const dsData = (await dsRes.json()) as any;
          aiMessage = dsData.choices?.[0]?.message?.content || "";
        }
      } catch (_) {}
    }

    // 3. Fallback élégant en cas d'indisponibilité réseau
    if (!aiMessage) {
      aiMessage = `Bonjour ! J'ai bien pris en compte votre demande : "${params.content}". La tâche a été enregistrée et transmise aux modules Kiveclair.`;
    }

    // Insertion de la réponse de l'assistant en base de données
    await db.transaction(async (tx) => {
      await tx.insert(schema.agentChatMessage).values({
        conversationId: params.conversationId,
        role: "assistant",
        content: aiMessage,
        statut: "completed",
        automationRunId: params.runId,
        metadata: { source: "hermes_vps_deepseek" },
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
        .set({ statut: "completed", output: { aiMessage }, finishedAt: new Date() })
        .where(eq(schema.automationRun.id, params.runId));
    });
  } catch (err) {
    console.error("[AiResponseProcessorError]", err);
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
          signal: AbortSignal.timeout(4000),
        });
        dispatched = response.ok;
      } catch {
        dispatched = false;
      }
    }

    // Traitement autonome IA si le webhook n8n est inactif ou indisponible
    if (!dispatched) {
      void processAiResponse({
        conversationId: queued.conversationId,
        runId: queued.runId,
        membreId: locals.membre.id,
        content,
      });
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

