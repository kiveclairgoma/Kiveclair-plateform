import type { APIRoute } from "astro";
import { deleteGoogleTokens } from "../../../lib/google-auth";

/**
 * POST /api/google/disconnect — Déconnecte le compte Google du membre
 */
export const prerender = false;

export const POST: APIRoute = async ({ locals, redirect }) => {
  const membre = locals.membre;
  if (!membre) return new Response("Authentification requise", { status: 401 });

  try {
    await deleteGoogleTokens(membre.id);
  } catch (err) {
    console.error("[google] échec suppression tokens", err);
    return redirect("/rapport?google_error=disconnect_failed", 302);
  }

  return redirect("/rapport?google_disconnected=1", 302);
};
