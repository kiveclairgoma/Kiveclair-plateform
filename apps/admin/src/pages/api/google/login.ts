import type { APIRoute } from "astro";
import { createSession } from "@kiveclair/auth";

/**
 * GET /api/google/login — Redirige vers Google OAuth pour connexion membre
 * Utilise le redirect_uri /api/google/callback (déjà autorisé dans Google Cloud Console)
 */
export const prerender = false;

export const GET: APIRoute = async ({ url, cookies, redirect }) => {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) {
    return redirect("/login?erreur=google", 303);
  }

  const redirectUri = `${url.origin}/api/google/callback`;

  const scope = ["openid", "email", "profile"].join(" ");

  const nonce = crypto.randomUUID();
  cookies.set("google_login_nonce", nonce, {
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
  authUrl.searchParams.set("state", nonce);
  authUrl.searchParams.set("access_type", "online");
  authUrl.searchParams.set("prompt", "select_account");

  return redirect(authUrl.toString(), 302);
};
