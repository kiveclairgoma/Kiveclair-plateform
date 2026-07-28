import type { APIRoute } from "astro";
import { parseOAuthState, storeGoogleTokens, type GoogleTokens } from "../../../lib/google-auth";
import { createSession } from "@kiveclair/auth";

/**
 * GET /api/google/callback — Gère le callback OAuth Google (Workspace ET Login)
 */
export const prerender = false;

const SESSION_COOKIE = "kv_session";
const SESSION_TTL = 30 * 24 * 3600;
const ADMIN_ROLES = new Set(["hq", "admin", "lead"]);

export const GET: APIRoute = async ({ url, cookies, redirect }) => {
  const error = url.searchParams.get("error");
  if (error) {
    return redirect("/rapport?google_error=" + encodeURIComponent(error), 302);
  }

  const code = url.searchParams.get("code");
  const stateParam = url.searchParams.get("state");

  if (!code || !stateParam) {
    return redirect("/rapport?google_error=missing_params", 302);
  }

  // ── Flux LOGIN (google_login_nonce présent) ──
  const loginNonce = cookies.get("google_login_nonce")?.value;
  if (loginNonce) {
    if (loginNonce !== stateParam) {
      return redirect("/login?erreur=google", 303);
    }
    cookies.delete("google_login_nonce", { path: "/" });

    const clientId = process.env.GOOGLE_CLIENT_ID;
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
    if (!clientId || !clientSecret) {
      return redirect("/login?erreur=google", 303);
    }

    const redirectUri = `${url.origin}/api/google/callback`;
    let idToken: string;
    try {
      const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code, client_id: clientId, client_secret: clientSecret,
          redirect_uri: redirectUri, grant_type: "authorization_code",
        }),
      });
      if (!tokenRes.ok) return redirect("/login?erreur=google", 303);
      const tokenData = await tokenRes.json();
      idToken = tokenData.id_token;
      if (!idToken) return redirect("/login?erreur=google", 303);
    } catch {
      return redirect("/login?erreur=google", 303);
    }

    let email: string;
    try {
      const payload = JSON.parse(Buffer.from(idToken.split(".")[1], "base64url").toString());
      email = String(payload.email ?? "").trim().toLowerCase();
      if (!email) return redirect("/login?erreur=google", 303);
    } catch {
      return redirect("/login?erreur=google", 303);
    }

    try {
      const { db } = await import("@kiveclair/db");
      const { membre } = await import("@kiveclair/db/schema");
      const { eq } = await import("drizzle-orm");
      const rows = await db
        .select({ id: membre.id, role: membre.role, statut: membre.statut })
        .from(membre)
        .where(eq(membre.email, email))
        .limit(1);

      if (rows.length === 0) return redirect("/login?erreur=inconnu", 303);
      const { id, role, statut } = rows[0];
      if (!ADMIN_ROLES.has(role) || statut !== "approved") {
        return redirect("/login?erreur=acces", 303);
      }

      const sessionId = await createSession(id);
      cookies.set(SESSION_COOKIE, sessionId, {
        httpOnly: true, sameSite: "lax", path: "/",
        maxAge: SESSION_TTL, secure: import.meta.env.PROD,
      });
      return redirect("/", 303);
    } catch {
      return redirect("/login?erreur=google", 303);
    }
  }

  // ── Flux WORKSPACE (google_oauth_nonce présent) ──
  const savedNonce = cookies.get("google_oauth_nonce")?.value;
  if (!savedNonce || savedNonce !== stateParam) {
    return redirect("/rapport?google_error=csrf_mismatch", 302);
  }
  cookies.delete("google_oauth_nonce", { path: "/" });

  const state = parseOAuthState(stateParam);
  if (!state) {
    return redirect("/rapport?google_error=invalid_state", 302);
  }

  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    return redirect("/rapport?google_error=server_config", 302);
  }

  const redirectUri = `${url.origin}/api/google/callback`;

  let tokens: GoogleTokens;
  try {
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code, client_id: clientId, client_secret: clientSecret,
        redirect_uri: redirectUri, grant_type: "authorization_code",
      }),
    });
    if (!res.ok) {
      const err = await res.text();
      console.error("[google] échec token", { status: res.status, error: err.slice(0, 500) });
      return redirect("/rapport?google_error=token_exchange_failed", 302);
    }
    const data = await res.json();
    tokens = {
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      scope: data.scope ?? "",
      token_type: data.token_type ?? "Bearer",
      expiry_date: Date.now() + (data.expires_in ?? 3600) * 1000,
      id_token: data.id_token,
    };
    if (!tokens.refresh_token) {
      console.warn("[google] Aucun refresh_token reçu");
    }
  } catch (err) {
    console.error("[google] exception token", err);
    return redirect("/rapport?google_error=network_error", 302);
  }

  try {
    await storeGoogleTokens(state.membreId, tokens);
  } catch (err) {
    console.error("[google] échec stockage", err);
    return redirect("/rapport?google_error=storage_failed", 302);
  }

  return redirect(state.returnPath || "/rapport?google_connected=1", 302);
};
