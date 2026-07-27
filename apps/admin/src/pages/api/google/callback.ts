import type { APIRoute } from "astro";
import { parseOAuthState, storeGoogleTokens, type GoogleTokens } from "../../../lib/google-auth";

/**
 * GET /api/google/callback — Gère le callback OAuth 2.0 Google
 */
export const prerender = false;

export const GET: APIRoute = async ({ url, cookies, redirect }) => {
  const error = url.searchParams.get("error");
  if (error) {
    return redirect(`/rapport?google_error=${encodeURIComponent(error)}`, 302);
  }

  const code = url.searchParams.get("code");
  const stateParam = url.searchParams.get("state");

  if (!code || !stateParam) {
    return redirect("/rapport?google_error=missing_params", 302);
  }

  // Vérifier l'état anti-CSRF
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

  // Échanger le code contre des tokens
  let tokens: GoogleTokens;
  try {
    const res = await fetch("https://oauth2.googleapis.com/token", {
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

    if (!res.ok) {
      const err = await res.text();
      console.error("[google] échec échange code → token", { status: res.status, error: err.slice(0, 500) });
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
      console.warn("[google] Aucun refresh_token reçu — le consentement 'offline' a peut-être déjà été donné");
    }
  } catch (err) {
    console.error("[google] exception échange code", err);
    return redirect("/rapport?google_error=network_error", 302);
  }

  // Stocker les tokens chiffrés
  try {
    await storeGoogleTokens(state.membreId, tokens);
  } catch (err) {
    console.error("[google] échec stockage tokens", err);
    return redirect("/rapport?google_error=storage_failed", 302);
  }

  return redirect(state.returnPath || "/rapport?google_connected=1", 302);
};
