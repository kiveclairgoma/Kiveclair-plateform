import type { APIRoute } from "astro";
import { createSession } from "@kiveclair/auth";

/**
 * GET /api/google/login-callback — Gère le retour de Google OAuth pour connexion
 */
export const prerender = false;

const SESSION_COOKIE = "kv_session";
const SESSION_TTL = 30 * 24 * 3600;
const ADMIN_ROLES = new Set(["hq", "admin", "lead"]);

export const GET: APIRoute = async ({ url, cookies, redirect }) => {
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const error = url.searchParams.get("error");

  if (error || !code) {
    return redirect("/login?erreur=google", 303);
  }

  const savedNonce = cookies.get("google_login_nonce")?.value;
  if (!savedNonce || savedNonce !== state) {
    return redirect("/login?erreur=google", 303);
  }
  cookies.delete("google_login_nonce", { path: "/" });

  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    return redirect("/login?erreur=google", 303);
  }

  const redirectUri = `${url.origin}/api/google/login-callback`;
  let idToken: string;
  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
    });
    if (!tokenRes.ok) return redirect("/login?erreur=google", 303);
    const tokenData = await tokenRes.json();
    idToken = tokenData.id_token;
    if (!idToken) return redirect("/login?erreur=google", 303);
  } catch {
    return redirect("/login?erreur=google", 303);
  }

  // Extraire l'email du id_token (JWT payload)
  let email: string;
  try {
    const payload = JSON.parse(Buffer.from(idToken.split(".")[1], "base64url").toString());
    email = String(payload.email ?? "").trim().toLowerCase();
    if (!email) return redirect("/login?erreur=google", 303);
  } catch {
    return redirect("/login?erreur=google", 303);
  }

  // Chercher le membre par email
  try {
    const { db } = await import("@kiveclair/db");
    const { membre } = await import("@kiveclair/db/schema");
    const { eq } = await import("drizzle-orm");
    const rows = await db
      .select({ id: membre.id, role: membre.role, statut: membre.statut })
      .from(membre)
      .where(eq(membre.email, email))
      .limit(1);

    if (rows.length === 0) {
      return redirect("/login?erreur=inconnu", 303);
    }

    const { id, role, statut } = rows[0];
    if (!ADMIN_ROLES.has(role) || statut !== "approved") {
      return redirect("/login?erreur=acces", 303);
    }

    const sessionId = await createSession(id);
    cookies.set(SESSION_COOKIE, sessionId, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_TTL,
      secure: import.meta.env.PROD,
    });

    return redirect("/", 303);
  } catch {
    return redirect("/login?erreur=google", 303);
  }
};
