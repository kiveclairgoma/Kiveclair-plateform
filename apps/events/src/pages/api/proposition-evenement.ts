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

  // Candidature en attente de modération (vue dans HQ /moderation/evenement)
  await db.insert(candidatureEvt).values({
    region,
    ville,
    thematique: theme,
    typeEvent,
    publicCible,
    date: date as string | null,
    dossier,
    statut: "pending",
  });

  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
};

export const prerender = false;
