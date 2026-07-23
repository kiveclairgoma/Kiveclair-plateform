import type { APIRoute } from "astro";
import { createHmac, timingSafeEqual } from "node:crypto";
import { db, schema } from "@kiveclair/db";

export const prerender = false;

const MAX_BODY_BYTES = 256 * 1024;
const MAX_CLOCK_SKEW_SECONDS = 5 * 60;
const ALLOWED_EVENTS = new Set([
  "external.source.discovered",
  "social.metrics.collected",
  "event.metrics.collected",
  "publication.receipt",
  "email.receipt",
]);

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

function validSignature(rawBody: string, timestamp: string, supplied: string, secret: string): boolean {
  const expected = createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex");
  const normalized = supplied.startsWith("sha256=") ? supplied.slice(7) : supplied;
  if (!/^[a-f0-9]{64}$/i.test(normalized)) return false;
  return timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(normalized, "hex"));
}

export const POST: APIRoute = async ({ request }) => {
  const secret = process.env.N8N_WEBHOOK_SECRET;
  if (!secret) return json({ ok: false, error: "Passerelle n8n indisponible" }, 503);

  const timestamp = request.headers.get("x-kiveclair-timestamp") ?? "";
  const signature = request.headers.get("x-kiveclair-signature") ?? "";
  const idempotencyKey = request.headers.get("idempotency-key")?.trim() ?? "";
  const contentLength = Number(request.headers.get("content-length") ?? 0);

  if (contentLength > MAX_BODY_BYTES) return json({ ok: false, error: "Payload trop volumineux" }, 413);
  if (!/^[A-Za-z0-9:_./-]{8,200}$/.test(idempotencyKey)) {
    return json({ ok: false, error: "Idempotency-Key invalide" }, 400);
  }

  const timestampSeconds = Number(timestamp);
  if (!Number.isFinite(timestampSeconds) || Math.abs(Date.now() / 1000 - timestampSeconds) > MAX_CLOCK_SKEW_SECONDS) {
    return json({ ok: false, error: "Timestamp invalide ou expiré" }, 401);
  }

  const rawBody = Buffer.from(await request.arrayBuffer()).toString("utf8");
  if (Buffer.byteLength(rawBody, "utf8") > MAX_BODY_BYTES) {
    return json({ ok: false, error: "Payload trop volumineux" }, 413);
  }
  if (!validSignature(rawBody, timestamp, signature, secret)) {
    return json({ ok: false, error: "Signature invalide" }, 401);
  }

  let payload: Record<string, unknown>;
  try {
    const parsed = JSON.parse(rawBody);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("invalid");
    payload = parsed;
  } catch {
    return json({ ok: false, error: "JSON invalide" }, 400);
  }

  const eventType = String(payload.eventType ?? "");
  if (!ALLOWED_EVENTS.has(eventType)) {
    return json({ ok: false, error: "Type d’événement non autorisé" }, 422);
  }

  const inserted = await db
    .insert(schema.automationRun)
    .values({
      jobName: `n8n:${eventType}`,
      idempotencyKey,
      statut: "pending",
      input: payload,
    } as any)
    .onConflictDoNothing()
    .returning({ id: schema.automationRun.id });

  if (inserted.length === 0) return json({ ok: true, accepted: true, duplicate: true }, 202);

  await db.insert(schema.auditLog).values({
    actorType: "n8n",
    action: "n8n.event.accepted",
    resourceType: "automation_run",
    resourceId: inserted[0].id,
    metadata: { eventType, idempotencyKey },
  } as any);

  return json({ ok: true, accepted: true, duplicate: false, runId: inserted[0].id }, 202);
};
