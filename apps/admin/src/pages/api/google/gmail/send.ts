import type { APIRoute } from "astro";
import { getValidAccessToken } from "../../../../lib/google-auth";

/**
 * POST /api/google/gmail/send — Envoie un email via l'API Gmail du membre connecté
 */
export const prerender = false;

export const POST: APIRoute = async ({ request, locals }) => {
  const membre = locals.membre;
  if (!membre) return json({ ok: false, error: "Authentification requise" }, 401);

  let payload: Record<string, string>;
  try {
    payload = await request.json() as Record<string, string>;
  } catch {
    return json({ ok: false, error: "JSON invalide" }, 400);
  }

  const to = (payload.to ?? "").trim();
  const subject = (payload.subject ?? "").trim();
  const body = (payload.body ?? "").trim();

  if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
    return json({ ok: false, error: "Destinataire invalide" }, 400);
  }
  if (!subject || subject.length < 2) {
    return json({ ok: false, error: "Sujet requis (min 2 caractères)" }, 400);
  }
  if (!body || body.length < 2) {
    return json({ ok: false, error: "Corps du message requis" }, 400);
  }

  // Récupérer le token Gmail
  const token = await getValidAccessToken(membre.id);
  if (!token) {
    return json({ ok: false, error: "Compte Google non connecté. Allez dans Google Workspace pour vous connecter." }, 401);
  }

  // Construire l'email au format RFC 2822 encodé base64
  const fromEmail = membre.email || "admin@kiveclair.com";
  const rawEmail = [
    `From: ${fromEmail}`,
    `To: ${to}`,
    `Subject: =?UTF-8?B?${Buffer.from(subject).toString("base64")}?=`,
    "Content-Type: text/plain; charset=UTF-8",
    "MIME-Version: 1.0",
    "",
    body,
  ].join("\r\n");

  const encoded = Buffer.from(rawEmail).toString("base64url");

  try {
    const res = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ raw: encoded }),
    });

    if (!res.ok) {
      const err = await res.text();
      console.error("[gmail/send] échec", { status: res.status, error: err.slice(0, 300) });
      return json({ ok: false, error: `Erreur Gmail: ${res.status}` }, 502);
    }

    const data = await res.json();

    // Journaliser l'envoi
    try {
      const { db, schema } = await import("@kiveclair/db");
      await db.insert(schema.automationRun).values({
        jobName: "email:send",
        idempotencyKey: `email:${membre.id}:${data.id ?? Date.now()}`,
        statut: "completed",
        input: { to, subject, body: body.slice(0, 200), messageId: data.id },
        startedAt: new Date(),
        finishedAt: new Date(),
      } as any);
    } catch (logErr) {
      console.error("[gmail/send] échec audit", logErr);
    }

    return json({ ok: true, messageId: data.id, threadId: data.threadId });
  } catch (err) {
    console.error("[gmail/send] exception", err);
    return json({ ok: false, error: "Erreur réseau" }, 502);
  }
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}
