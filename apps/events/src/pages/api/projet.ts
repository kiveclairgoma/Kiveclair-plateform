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

  // Projet communautaire en attente de modération (vu dans HQ /moderation/projet)
  await db.insert(projetCommunaute).values({
    titre,
    thematique,
    description,
    impactVise,
    typeSoutien: typeSoutienRaw.length ? typeSoutienRaw : [],
    coutEstimePorteur: coutEstime,
    statut: "pending",
  });

  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
};

export const prerender = false;
