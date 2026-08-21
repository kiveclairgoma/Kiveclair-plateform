import type { APIRoute } from "astro";
import { getRessourceBySlug, jetonValide, lireFichier, RESSOURCES_COOKIE } from "../../../../lib/ressources";

export const prerender = false;

/**
 * GET /api/ressources/[slug]/html
 * Sert l'aperçu HTML de la présentation — uniquement après le gate email
 * (cookie jeton valide). Les fichiers vivent hors de `public/`.
 */
export const GET: APIRoute = async ({ params, cookies }) => {
  const slug = params.slug ?? "";
  const ressource = await getRessourceBySlug(slug);
  if (!ressource) return new Response("Ressource introuvable", { status: 404 });

  const jeton = cookies.get(RESSOURCES_COOKIE)?.value ?? "";
  if (!(await jetonValide(jeton))) {
    return new Response("Accès réservé : renseigne ton email sur la page de la ressource.", { status: 403 });
  }

  const fichier = await lireFichier(ressource.htmlPath);
  if (!fichier) return new Response("Fichier introuvable", { status: 404 });

  return new Response(fichier.contenu, {
    status: 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "content-disposition": "inline",
      "cache-control": "private, max-age=300",
    },
  });
};
