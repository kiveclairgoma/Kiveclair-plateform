import type { APIRoute } from "astro";
import { createHash, createHmac } from "node:crypto";
import { db, schema, eq } from "@kiveclair/db";

export const prerender = false;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function response(success: boolean, message: string, status: number): Response {
  return new Response(JSON.stringify({ success, message }), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

export const POST: APIRoute = async ({ request }) => {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return response(false, "Origine refusée.", 403);
  }

  let data: FormData;
  try {
    data = await request.formData();
  } catch {
    return response(false, "Formulaire invalide.", 400);
  }

  // Champ honeypot : les navigateurs humains le laissent vide.
  if (String(data.get("website") ?? "").trim()) {
    return response(true, "Demande enregistrée.", 202);
  }

  const email = String(data.get("email") ?? "").trim().toLowerCase();
  const name = String(data.get("name") ?? "").trim();
  if (!EMAIL_PATTERN.test(email) || email.length > 200 || name.length < 2 || name.length > 120) {
    return response(false, "Le nom ou l’adresse email est invalide.", 400);
  }

  const emailHash = createHash("sha256").update(email).digest("hex");
  const idempotencyKey = `academy:defi-21:${emailHash}`;
  const payload = {
    eventType: "academy.subscription.requested",
    challenge: "defi-21-jours",
    name,
    email,
    locale: "fr",
    requestedAt: new Date().toISOString(),
  };

  const inserted = await db
    .insert(schema.automationRun)
    .values({
      jobName: "n8n:academy.subscription.requested",
      idempotencyKey,
      statut: "pending",
      input: payload,
    } as any)
    .onConflictDoNothing()
    .returning({ id: schema.automationRun.id });

  if (inserted.length === 0) {
    return response(true, "Cette demande est déjà enregistrée.", 200);
  }

  await db.insert(schema.auditLog).values({
    actorType: "public",
    action: "academy.subscription.requested",
    resourceType: "automation_run",
    resourceId: inserted[0].id,
    metadata: { challenge: "defi-21-jours", emailHash },
  } as any);

  const webhookUrl = process.env.N8N_ACADEMY_SUBSCRIBE_WEBHOOK_URL;
  const secret = process.env.N8N_WEBHOOK_SECRET;
  if (webhookUrl && secret) {
    const rawBody = JSON.stringify(payload);
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const signature = createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex");
    try {
      const n8nResponse = await fetch(webhookUrl, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-kiveclair-timestamp": timestamp,
          "x-kiveclair-signature": `sha256=${signature}`,
          "idempotency-key": idempotencyKey,
        },
        body: rawBody,
        signal: AbortSignal.timeout(10_000),
      });
      if (n8nResponse.ok) {
        await db
          .update(schema.automationRun)
          .set({ statut: "completed", finishedAt: new Date(), output: { acceptedByN8n: true } } as any)
          .where(eq(schema.automationRun.id, inserted[0].id));
      }
    } catch {
      // La demande reste pending et peut être reprise par le worker/n8n sans perte.
    }
  }

  return response(true, "Demande enregistrée. Vous recevrez la suite après traitement.", 202);
};
