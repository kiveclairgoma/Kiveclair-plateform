import type { APIRoute } from "astro";
import { isAgentAction } from "../../../lib/agents";
import { queueAgentCommand } from "../../../lib/agent-control";
import { signedN8nHeaders } from "../../../lib/n8n-auth";
import { isSameOriginRequest } from "../../../lib/security";

export const prerender = false;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.membre) return json({ ok: false, error: "Authentification requise" }, 401);
  if (!isSameOriginRequest(request.url, request.headers.get("origin"))) {
    return json({ ok: false, error: "Origine refusée" }, 403);
  }
  let payload: Record<string, unknown>;
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("invalid");
    payload = parsed as Record<string, unknown>;
  } catch {
    return json({ ok: false, error: "JSON invalide" }, 400);
  }
  const agentSlug = String(payload.agentSlug ?? "");
  const actionValue = String(payload.action ?? "");
  if (!/^[a-z0-9-]{2,80}$/.test(agentSlug) || !isAgentAction(actionValue)) {
    return json({ ok: false, error: "Commande invalide" }, 422);
  }

  try {
    const queued = await queueAgentCommand({
      actorId: locals.membre.id,
      actorRole: locals.membre.role,
      agentSlug,
      action: actionValue,
      source: "ui",
    });
    const webhookUrl = process.env.N8N_AGENT_CONTROL_WEBHOOK_URL ?? process.env.N8N_AGENT_CHAT_WEBHOOK_URL ?? "";
    const secret = process.env.N8N_WEBHOOK_SECRET ?? "";
    let dispatched = false;
    if (webhookUrl && secret) {
      try {
        const parsedUrl = new URL(webhookUrl);
        const allowedProtocol = parsedUrl.protocol === "https:" || (parsedUrl.protocol === "http:" && ["localhost", "127.0.0.1"].includes(parsedUrl.hostname));
        if (allowedProtocol) {
          const body = JSON.stringify({
            eventType: "agent.command.authorized",
            runId: queued.runId,
            actorId: locals.membre.id,
            agentSlug,
            cronjobId: queued.agent.cronjobId,
            action: actionValue,
          });
          const response = await fetch(webhookUrl, {
            method: "POST",
            headers: signedN8nHeaders(body, secret, queued.idempotencyKey),
            body,
            signal: AbortSignal.timeout(10_000),
          });
          dispatched = response.ok;
        }
      } catch {
        dispatched = false;
      }
    }
    return json({ ok: true, queued: true, dispatched, runId: queued.runId }, 202);
  } catch (error) {
    const code = error instanceof Error ? error.message : "UNKNOWN";
    if (code === "AGENT_FORBIDDEN" || code === "AGENT_UNKNOWN") {
      return json({ ok: false, error: "Agent hors de votre périmètre" }, 403);
    }
    return json({ ok: false, error: "Impossible d’enregistrer la commande" }, 500);
  }
};
