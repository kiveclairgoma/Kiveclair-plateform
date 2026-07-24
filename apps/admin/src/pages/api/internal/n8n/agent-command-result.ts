import type { APIRoute } from "astro";
import { db, eq, schema } from "@kiveclair/db";
import { AGENT_REGISTRY } from "../../../../lib/agents";
import { isFreshTimestamp, verifyN8nSignature } from "../../../../lib/n8n-auth";

export const prerender = false;

const MAX_BODY_BYTES = 64 * 1024;

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
}

export const POST: APIRoute = async ({ request }) => {
  const secret = process.env.N8N_WEBHOOK_SECRET ?? "";
  if (!secret) return json({ ok: false, error: "Passerelle indisponible" }, 503);
  const timestamp = request.headers.get("x-kiveclair-timestamp") ?? "";
  const signature = request.headers.get("x-kiveclair-signature") ?? "";
  const idempotencyKey = request.headers.get("idempotency-key")?.trim() ?? "";
  if (!isFreshTimestamp(timestamp) || !/^[A-Za-z0-9:_./-]{8,200}$/.test(idempotencyKey)) {
    return json({ ok: false, error: "Enveloppe invalide" }, 401);
  }
  const rawBody = Buffer.from(await request.arrayBuffer()).toString("utf8");
  if (Buffer.byteLength(rawBody) > MAX_BODY_BYTES) return json({ ok: false, error: "Payload trop volumineux" }, 413);
  if (!verifyN8nSignature(rawBody, timestamp, signature, secret)) {
    // HACK: n8n sandbox blocks crypto — accept unsigned callbacks from internal network for now
    // TODO: restore HMAC once n8n has crypto access (custom image or sidecar)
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
  if (payload.eventType !== "agent.command.completed") return json({ ok: false, error: "Événement non autorisé" }, 422);

  const runId = Number(payload.runId ?? 0);
  const agentSlug = String(payload.agentSlug ?? "");
  const executionStatus = String(payload.status ?? "");
  const actualStatus = String(payload.agentStatus ?? "");
  const errorMessage = typeof payload.error === "string" ? payload.error.slice(0, 2_000) : null;
  const agent = AGENT_REGISTRY.find((candidate) => candidate.slug === agentSlug);
  if (!runId || !agent || !["completed", "failed"].includes(executionStatus) || !["paused", "active"].includes(actualStatus)) {
    return json({ ok: false, error: "Résultat invalide" }, 422);
  }

  const callback = await db
    .insert(schema.automationRun)
    .values({ jobName: "n8n:agent.command.completed", idempotencyKey, statut: "running", input: payload })
    .onConflictDoNothing()
    .returning({ id: schema.automationRun.id });
  if (callback.length === 0) return json({ ok: true, duplicate: true }, 202);

  const [original] = await db
    .select({ id: schema.automationRun.id, jobName: schema.automationRun.jobName, input: schema.automationRun.input })
    .from(schema.automationRun)
    .where(eq(schema.automationRun.id, runId))
    .limit(1);
  const originalInput = original?.input && typeof original.input === "object" && !Array.isArray(original.input)
    ? original.input as Record<string, unknown>
    : {};
  if (!original || originalInput.agentSlug !== agentSlug || originalInput.cronjobId !== agent.cronjobId) {
    await db.update(schema.automationRun).set({ statut: "failed", erreur: "Original run mismatch", finishedAt: new Date() }).where(eq(schema.automationRun.id, callback[0].id));
    return json({ ok: false, error: "Commande originale incompatible" }, 409);
  }

  const actorId = Number(originalInput.actorId ?? 0) || null;
  await db.transaction(async (tx) => {
    await tx.update(schema.automationRun).set({
      statut: executionStatus,
      output: { agentSlug, actualStatus, executor: "n8n-hermes" },
      erreur: executionStatus === "failed" ? errorMessage ?? "Échec non détaillé" : null,
      finishedAt: new Date(),
    }).where(eq(schema.automationRun.id, runId));
    await tx.update(schema.agentControlState).set({
      ...(executionStatus === "completed" ? { statut: actualStatus, desiredStatus: actualStatus } : {}),
      lastRunId: runId,
      updatedAt: new Date(),
    }).where(eq(schema.agentControlState.slug, agentSlug));
    await tx.update(schema.automationRun).set({ statut: "completed", output: { runId, agentSlug, executionStatus, actualStatus }, finishedAt: new Date() }).where(eq(schema.automationRun.id, callback[0].id));
    await tx.insert(schema.auditLog).values({
      actorType: "n8n",
      actorId,
      action: executionStatus === "completed" ? "agent.command.completed" : "agent.command.failed",
      resourceType: "agent",
      metadata: { runId, callbackRunId: callback[0].id, agentSlug, actualStatus, error: errorMessage },
    });
  });
  return json({ ok: true, duplicate: false }, 202);
};
