import type { APIRoute } from "astro";
import { getRessourceBySlug, enregistrerAbonne, RESSOURCES_COOKIE } from "../../../../lib/ressources";

export const prerender = false;

/**
 * POST /api/ressources/[slug]/acces
 * Enregistre l'email du visiteur (idempotent), pose le cookie jeton et
 * redirige vers la page de la ressource, désormais accessible.
 */
export const POST: APIRoute = async ({ params, request, cookies, redirect }) => {
  const slug = params.slug ?? "";
  const ressource = await getRessourceBySlug(slug);
  if (!ressource) return redirect("/ressources");

  const form = await request.formData();
  const email = String(form.get("email") ?? "").trim();

  const jeton = await enregistrerAbonne(email);
  if (!jeton) {
    return redirect(`/ressources/${slug}?erreur=1`);
  }

  cookies.set(RESSOURCES_COOKIE, jeton, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    maxAge: 365 * 24 * 3600,
    secure: import.meta.env.PROD,
  });

  return redirect(`/ressources/${slug}?ok=1`);
};
