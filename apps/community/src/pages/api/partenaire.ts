import type { APIRoute } from "astro";
import { db } from "@kiveclair/db";
import { partenaire } from "@kiveclair/db/schema";

export const POST: APIRoute = async ({ request }) => {
  const form = await request.formData();
  const nom = String(form.get("nom") ?? "").trim();
  const type = String(form.get("type") ?? "").trim();
  const thematique = String(form.get("thematique") ?? "").trim();
  const description = String(form.get("description") ?? "").trim();

  if (!nom || !type || !thematique || !description) {
    return new Response(JSON.stringify({ ok: false, error: "Tous les champs sont requis." }), {
      status: 400,
      headers: { "content-type": "application/json" },
    });
  }

  // Contribution en attente de modération (vue dans HQ /moderation/partenaire)
  await db.insert(partenaire).values({
    nom,
    type,
    thematique,
    description,
    statut: "pending",
  });

  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
};

export const prerender = false;
