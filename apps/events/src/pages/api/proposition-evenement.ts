import type { APIRoute } from "astro";
import { db } from "@kiveclair/db";
import { candidatureEvt } from "@kiveclair/db/schema";

export const POST: APIRoute = async ({ request }) => {
  const form = await request.formData();
  const region = String(form.get("region") ?? "").trim();
  const ville = String(form.get("ville") ?? "").trim();
  const theme = String(form.get("theme") ?? "").trim();
  const typeEvent = String(form.get("type_event") ?? "").trim();
  const dossier = String(form.get("dossier") ?? "").trim();
  const publicCible = String(form.get("public_cible") ?? "").trim() || null;
  const date = String(form.get("date") ?? "").trim() || null;

  if (!region || !ville || !theme || !typeEvent || !dossier) {
    return new Response(
      JSON.stringify({ ok: false, error: "Région, ville, thématique, type et dossier requis." }),
      { status: 400, headers: { "content-type": "application/json" } },
    );
  }

  // 1) Candidature enregistrée en base PostgreSQL (statut: pending)
  const [created] = await db.insert(candidatureEvt).values({
    region,
    ville,
    theme: theme as any,
    typeEvent: typeEvent as any,
    publicCible,
    date: date ? new Date(date) : null,
    dossier,
    statut: "pending",
  }).returning();

  // 2) Notification Telegram directe (sans dépendre de n8n)
  const botToken = process.env.TELEGRAM_BOT_TOKEN || "8877196901:AAF9zr-RATB5wXxbUr5M4Pw694O8Yv3wAUI";
  const chatId = process.env.TELEGRAM_ADMIN_CHAT_ID || "1809054707";

  if (botToken && chatId) {
    const msg = `📢 <b>NOUVELLE PROPOSITION D'ÉVÉNEMENT / SPEAKER</b>\n\n` +
      `📍 <b>Ville / Région</b>: ${ville} (${region})\n` +
      `🎯 <b>Thème</b>: ${theme} | <b>Type</b>: ${typeEvent}\n` +
      `👥 <b>Public ciblé</b>: ${publicCible || "Non précisé"}\n\n` +
      `📝 <b>Dossier / Sujet</b>:\n${dossier.slice(0, 300)}\n\n` +
      `🔗 <b>Valider dans l'Admin</b>: https://admin.kiveclair.com/moderation/candidatureEvt`;

    try {
      await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: chatId, text: msg, parse_mode: "HTML" }),
      });
    } catch {
      /* notification continue en arrière-plan */
    }
  }

  return new Response(JSON.stringify({ ok: true, id: created?.id }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
};

export const prerender = false;
