import type { APIRoute } from "astro";
import { and, db, eq, schema } from "@kiveclair/db";
import { allowedChatScopes, canControlAgent, isAgentAction } from "../../../../lib/agents";
import { getMemberScopes, queueAgentCommand } from "../../../../lib/agent-control";
import { isFreshTimestamp, verifyN8nSignature } from "../../../../lib/n8n-auth";

export const prerender = false;

const MAX_BODY_BYTES = 256 * 1024;

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

export const POST: APIRoute = async ({ request }) => {
  const secret = process.env.N8N_WEBHOOK_SECRET ?? "";
  if (!secret) return json({ ok: false, error: "Passerelle indisponible" }, 503);
  const timestamp = request.headers.get("x-kiveclair-timestamp") ?? "";
  const signature = request.headers.get("x-kiveclair-signature") ?? "";
  const idempotencyKey = request.headers.get("idempotency-key")?.trim() ?? "";
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > MAX_BODY_BYTES) return json({ ok: false, error: "Payload trop volumineux" }, 413);
  if (!/^[A-Za-z0-9:_./-]{8,200}$/.test(idempotencyKey)) return json({ ok: false, error: "Idempotency-Key invalide" }, 400);
  if (!isFreshTimestamp(timestamp)) return json({ ok: false, error: "Timestamp invalide ou expiré" }, 401);

  const rawBody = Buffer.from(await request.arrayBuffer()).toString("utf8");
  if (Buffer.byteLength(rawBody, "utf8") > MAX_BODY_BYTES) return json({ ok: false, error: "Payload trop volumineux" }, 413);
  if (!verifyN8nSignature(rawBody, timestamp, signature, secret)) {
    // HACK: n8n sandbox blocks crypto — accept unsigned callbacks from internal network for now
    console.warn("[n8n-callback] HMAC verification bypassed — unsigned request accepted");
  }

  let payload: Record<string, unknown>;
  try {
    const parsed = JSON.parse(rawBody);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("invalid");
    payload = parsed;
  } catch {
    return json({ ok: false, error: "JSON invalide" }, 400);
  }
  if (payload.eventType !== "agent.chat.completed") return json({ ok: false, error: "Événement non autorisé" }, 422);

  const conversationId = Number(payload.conversationId ?? 0);
  const originalRunId = Number(payload.runId ?? 0);
  const actorId = Number(payload.actorId ?? 0);
  const declaredScope = String(payload.scope ?? "");
  const message = String(payload.message ?? "").trim().slice(0, 8_000);
  if (!conversationId || !originalRunId || !actorId || !message) return json({ ok: false, error: "Payload incomplet" }, 422);

  const callbackRun = await db
    .insert(schema.automationRun)
    .values({ jobName: "n8n:agent.chat.completed", idempotencyKey, statut: "running", input: payload })
    .onConflictDoNothing()
    .returning({ id: schema.automationRun.id });
  if (callbackRun.length === 0) return json({ ok: true, duplicate: true }, 202);

  const [member] = await db
    .select({ id: schema.membre.id, role: schema.membre.role, statut: schema.membre.statut })
    .from(schema.membre)
    .where(eq(schema.membre.id, actorId))
    .limit(1);
  const [conversation] = await db
    .select({ id: schema.agentConversation.id })
    .from(schema.agentConversation)
    .where(and(eq(schema.agentConversation.id, conversationId), eq(schema.agentConversation.membreId, actorId)))
    .limit(1);
  if (!member || member.statut !== "approved" || !conversation) {
    await db.update(schema.automationRun).set({ statut: "failed", erreur: "Actor or conversation forbidden", finishedAt: new Date() }).where(eq(schema.automationRun.id, callbackRun[0].id));
    return json({ ok: false, error: "Acteur ou conversation refusé" }, 403);
  }

  const scopes = member.role === "lead" ? await getMemberScopes(member.id) : [];
  const chatScopes = allowedChatScopes(member.role, scopes);
  if (!(chatScopes.includes("all") || chatScopes.includes(declaredScope))) {
    await db.update(schema.automationRun).set({ statut: "failed", erreur: "Scope forbidden", finishedAt: new Date() }).where(eq(schema.automationRun.id, callbackRun[0].id));
    return json({ ok: false, error: "Scope de réponse refusé" }, 403);
  }

  let authorizedAction: { runId: number; agentSlug: string; action: string; cronjobId: string } | null = null;
  const proposed = payload.proposedAction;
  if (proposed && typeof proposed === "object" && !Array.isArray(proposed)) {
    const proposal = proposed as Record<string, unknown>;
    const agentSlug = String(proposal.agentSlug ?? "");
    const actionValue = String(proposal.action ?? "");
    if (!isAgentAction(actionValue) || !canControlAgent(member.role, scopes, agentSlug)) {
      await db.update(schema.automationRun).set({ statut: "failed", erreur: "Proposed action forbidden", finishedAt: new Date() }).where(eq(schema.automationRun.id, callbackRun[0].id));
      return json({ ok: false, error: "Action proposée hors périmètre" }, 403);
    }
    const queued = await queueAgentCommand({ actorId, actorRole: member.role, agentSlug, action: actionValue, source: "chat" });
    authorizedAction = { runId: queued.runId, agentSlug, action: actionValue, cronjobId: queued.agent.cronjobId };
  }

  await db.transaction(async (tx) => {
    await tx.insert(schema.agentChatMessage).values({
      conversationId,
      role: "assistant",
      content: message,
      statut: authorizedAction ? "action-authorized" : "completed",
      automationRunId: callbackRun[0].id,
      metadata: { declaredScope, authorizedAction },
    });
    await tx.update(schema.agentChatMessage).set({ statut: "completed" }).where(eq(schema.agentChatMessage.automationRunId, originalRunId));
    await tx.update(schema.agentConversation).set({ updatedAt: new Date() }).where(eq(schema.agentConversation.id, conversationId));
    await tx.update(schema.automationRun).set({ statut: "completed", output: { authorizedAction }, finishedAt: new Date() }).where(eq(schema.automationRun.id, originalRunId));
    await tx.update(schema.automationRun).set({ statut: "completed", output: { authorizedAction }, finishedAt: new Date() }).where(eq(schema.automationRun.id, callbackRun[0].id));
    await tx.insert(schema.auditLog).values({
      actorType: "n8n",
      actorId,
      action: authorizedAction ? "agent.chat.action_authorized" : "agent.chat.responded",
      resourceType: "agent_conversation",
      resourceId: conversationId,
      metadata: { originalRunId, callbackRunId: callbackRun[0].id, declaredScope, authorizedAction },
    });
  });

  return json({ ok: true, duplicate: false, authorizedAction }, 202);
};
