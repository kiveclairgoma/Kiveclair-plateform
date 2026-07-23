import type { APIRoute } from "astro";
import { db } from "@kiveclair/db";
import { outil } from "@kiveclair/db/schema";

export const POST: APIRoute = async ({ request }) => {
  const form = await request.formData();
  const nom = String(form.get("nom") ?? "").trim();
  const type = String(form.get("type") ?? "").trim();
  const langage = String(form.get("langage") ?? "").trim();
  const description = String(form.get("description") ?? "").trim();
  const licence = String(form.get("licence") ?? "").trim();
  const githubUrl = String(form.get("github_url") ?? "").trim();
  const auteurEmail = String(form.get("auteur_email") ?? "").trim();

  if (!nom || !type || !description) {
    return new Response(JSON.stringify({ ok: false, error: "Nom, type et description requis." }), {
      status: 400,
      headers: { "content-type": "application/json" },
    });
  }

  // Contribution en attente de modération (vue dans HQ /moderation/outil)
  await db.insert(outil).values({
    nom,
    type,
    langage: langage || null,
    description,
    licence: licence || null,
    githubUrl: githubUrl || null,
    auteurEmail: auteurEmail || null,
    statut: "pending",
  });

  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
};

export const prerender = false;
