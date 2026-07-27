import type { APIRoute } from "astro";
import { db, schema } from "@kiveclair/db";

/**
 * POST /api/article/create — Crée un nouvel article (statut pending)
 */
export const prerender = false;

export const POST: APIRoute = async ({ request, locals, redirect }) => {
  const membre = locals.membre;
  if (!membre) return new Response("Authentification requise", { status: 401 });

  const form = await request.formData();
  const titre = String(form.get("titre") ?? "").trim().slice(0, 240);
  const contenu = String(form.get("contenu") ?? "").trim();
  const categorie = String(form.get("categorie") ?? "").trim().slice(0, 80) || null;

  if (titre.length < 3) return new Response("Titre trop court (min 3 caractères)", { status: 400 });
  if (contenu.length < 10) return new Response("Contenu trop court (min 10 caractères)", { status: 400 });

  // Générer un slug unique
  const slugBase = titre
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 200);
  const slug = `${slugBase}-${Date.now().toString(36)}`;

  try {
    await db.insert(schema.article).values({
      titre,
      slug,
      contenu,
      categorie: categorie as any,
      auteurId: membre.id,
      statut: "pending" as any,
    });
  } catch (err) {
    console.error("[article/create]", err);
    return new Response("Échec de création de l'article", { status: 500 });
  }

  return redirect("/moderation/articles?created=1", 302);
};
