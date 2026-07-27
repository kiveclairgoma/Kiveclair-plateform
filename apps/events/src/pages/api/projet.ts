import type { APIRoute } from "astro";
import { db } from "@kiveclair/db";
import { projetCommunaute } from "@kiveclair/db/schema";

export const POST: APIRoute = async ({ request }) => {
  const form = await request.formData();
  const titre = String(form.get("titre") ?? "").trim();
  const thematique = String(form.get("thematique") ?? "").trim();
  const description = String(form.get("description") ?? "").trim();
  const impactVise = String(form.get("impact_vise") ?? "").trim() || null;
  const typeSoutienRaw = form.getAll("type_soutien").map(String).filter(Boolean);
  const coutEstime = Number(form.get("cout_estime_porteur") ?? "") || null;

  if (!titre || !thematique || !description) {
    return new Response(
      JSON.stringify({ ok: false, error: "Titre, thématique et description requis." }),
      { status: 400, headers: { "content-type": "application/json" } },
    );
  }

  // 1) Enregistrement en base PostgreSQL (statut: pending)
  const [created] = await db.insert(projetCommunaute).values({
    titre,
    thematique: thematique as any,
    description,
    impactVise,
    typeSoutien: typeSoutienRaw.length ? typeSoutienRaw : [],
    coutEstimePorteur: coutEstime,
    statut: "pending",
  }).returning();

  // 2) Notification Telegram directe (sans dépendre de n8n)
  const botToken = process.env.TELEGRAM_BOT_TOKEN || "8877196901:AAF9zr-RATB5wXxbUr5M4Pw694O8Yv3wAUI";
  const chatId = process.env.TELEGRAM_ADMIN_CHAT_ID || "1809054707";

  if (botToken && chatId) {
    const msg = `🚀 <b>NOUVEAU PROJET COMMUNAUTAIRE SOUMIS</b>\n\n` +
      `📌 <b>Titre</b>: ${titre}\n` +
      `🎯 <b>Thématique</b>: ${thematique}\n` +
      `💡 <b>Impact visé</b>: ${impactVise || "Non précisé"}\n\n` +
      `📝 <b>Description</b>:\n${description.slice(0, 300)}\n\n` +
      `🔗 <b>Valider dans l'Admin</b>: https://admin.kiveclair.com/moderation/projetCommunaute`;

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
