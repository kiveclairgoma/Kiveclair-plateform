import type { APIRoute } from "astro";
import { isPreviewTokenValid } from "../../../lib/ghost";

export const prerender = false;

const NO_INDEX_HEADERS = {
  "cache-control": "no-store, private",
  "x-robots-tag": "noindex, nofollow, noarchive, nosnippet",
};

/**
 * Établit une session de preview httpOnly à partir d'un jeton signé transmis
 * par en-tête. Le jeton n'est jamais accepté dans l'URL et n'est pas renvoyé.
 *
 * Exemple d'utilisation côté outil de vérification :
 * GET /api/preview/ghost?slug=<slug>
 * X-Kiveclair-Preview-Token: <jeton signé>
 *
 * Une fois le cookie posé, l'URL de navigation reste propre :
 * /article/<slug>?preview=ghost
 */
export const POST: APIRoute = async ({ request, cookies, url }) => {
  const slug = url.searchParams.get("slug")?.trim() ?? "";
  const token = request.headers.get("x-kiveclair-preview-token");

  if (!slug || !isPreviewTokenValid(token, slug)) {
    return new Response("Prévisualisation non autorisée", {
      status: 404,
      headers: NO_INDEX_HEADERS,
    });
  }

  cookies.set("kv_ghost_preview", token as string, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: 900,
  });

  return new Response(null, {
    status: 204,
    headers: {
      ...NO_INDEX_HEADERS,
      vary: "X-Kiveclair-Preview-Token",
    },
  });
};

export const ALL: APIRoute = async () =>
  new Response("Méthode non autorisée", {
    status: 405,
    headers: { ...NO_INDEX_HEADERS, allow: "POST" },
  });
