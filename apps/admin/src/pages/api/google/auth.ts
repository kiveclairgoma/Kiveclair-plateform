import type { APIRoute } from "astro";
import { newOAuthState } from "../../../lib/google-auth";

/**
 * GET /api/google/auth — Redirige vers Google OAuth 2.0
 * Query params :
 *   returnPath (optionnel) — page de retour après connexion
 */
export const prerender = false;

export const GET: APIRoute = async ({ locals, url, cookies, redirect }) => {
  const membre = locals.membre;
  if (!membre) return new Response("Authentification requise", { status: 401 });

  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) {
    return new Response(
      JSON.stringify({ error: "GOOGLE_CLIENT_ID non configuré côté serveur" }),
      { status: 503, headers: { "content-type": "application/json" } },
    );
  }

  const returnPath = url.searchParams.get("returnPath") ?? "/rapport";

  // Construire l'URI de redirection à partir de l'URL de la requête
  const redirectUri = `${url.origin}/api/google/callback`;

  const scope = [
    "openid",
    "https://www.googleapis.com/auth/userinfo.email",
    "https://www.googleapis.com/auth/userinfo.profile",
    "https://www.googleapis.com/auth/gmail.readonly",
    "https://www.googleapis.com/auth/drive.readonly",
    "https://www.googleapis.com/auth/documents.readonly",
    "https://www.googleapis.com/auth/spreadsheets.readonly",
    "https://www.googleapis.com/auth/gmail.send",
  ].join(" ");

  const state = newOAuthState(membre.id, returnPath);

  // Cookie anti-CSRF (15 minutes)
  cookies.set("google_oauth_nonce", state, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 900,
    secure: import.meta.env.PROD,
  });

  const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", scope);
  authUrl.searchParams.set("access_type", "offline");
  authUrl.searchParams.set("prompt", "consent");
  authUrl.searchParams.set("state", state);

  return redirect(authUrl.toString(), 302);
};
