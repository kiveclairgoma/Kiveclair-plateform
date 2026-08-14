import type { APIRoute } from "astro";
import { db, schema } from "@kiveclair/db";
import { canModerateKind } from "../../../lib/moderation";
import { isSameOriginRequest } from "../../../lib/security";
import { readBoundedForm } from "../../../lib/teem";
import { articlePublicationErrors } from "../../../lib/article-publication.mjs";

/**
 * POST /api/article/create — Crée un nouvel article (statut pending)
 */
export const prerender = false;

export const POST: APIRoute = async ({ request, locals, redirect }) => {
  const membre = locals.membre;
  if (!membre) return new Response("Authentification requise", { status: 401 });
  if (!isSameOriginRequest(request.url, request.headers.get("origin"))) return new Response("Origine refusée", { status: 403 });
  if (!(await canModerateKind(membre.id, membre.role ?? "", "article"))) return new Response("Permission insuffisante", { status: 403 });

  const form = await readBoundedForm(request, 262_144);
  const titre = String(form.get("titre") ?? "").trim().slice(0, 240);
  const contenu = String(form.get("contenu") ?? "").trim();
  const categorie = String(form.get("categorie") ?? "").trim().slice(0, 80) || null;
  const coverImage = String(form.get("coverImage") ?? "").trim();

  if (titre.length < 3) return new Response("Titre trop court (min 3 caractères)", { status: 400 });
  if (contenu.length < 10) return new Response("Contenu trop court (min 10 caractères)", { status: 400 });
  const publicationErrors = articlePublicationErrors({ coverImage, contenu });
  if (publicationErrors.includes("IMAGE_COUVERTURE_REQUISE")) return new Response("Image de couverture HTTPS ou chemin Media requis", { status: 400 });
  if (publicationErrors.includes("LIEN_HTTPS_REQUIS")) return new Response("Ajoutez au moins une source ou ressource HTTPS au format Markdown", { status: 400 });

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
      coverImage,
      auteurId: membre.id,
      statut: "pending" as any,
    });
  } catch (err) {
    console.error("[article/create]", err);
    return new Response("Échec de création de l'article", { status: 500 });
  }

  return redirect("/moderation/articles?created=1", 302);
};
