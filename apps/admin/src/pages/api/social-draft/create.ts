import type { APIRoute } from "astro";
import { db, schema } from "@kiveclair/db";

/**
 * POST /api/social-draft/create — Crée un brouillon de post réseau social (statut pending)
 */
export const prerender = false;

const PLATEFORMES = ["linkedin", "x", "facebook", "instagram"] as const;

export const POST: APIRoute = async ({ request, locals, redirect }) => {
  const membre = locals.membre;
  if (!membre) return new Response("Authentification requise", { status: 401 });

  const form = await request.formData();
  const plateforme = String(form.get("plateforme") ?? "").toLowerCase().trim();
  const texte = String(form.get("texte") ?? "").trim();

  if (!PLATEFORMES.includes(plateforme as any)) {
    return new Response(`Plateforme invalide. Choisir parmi: ${PLATEFORMES.join(", ")}`, { status: 400 });
  }
  if (texte.length < 5) return new Response("Texte trop court (min 5 caractères)", { status: 400 });
  if (texte.length > 5000) return new Response("Texte trop long (max 5000 caractères)", { status: 400 });

  try {
    await db.insert(schema.socialDraft).values({
      plateforme: plateforme as any,
      texte,
      statut: "pending" as any,
    });
  } catch (err) {
    console.error("[social-draft/create]", err);
    return new Response("Échec de création du brouillon", { status: 500 });
  }

  return redirect("/moderation/social?created=1", 302);
};
