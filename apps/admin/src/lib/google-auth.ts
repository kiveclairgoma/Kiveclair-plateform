import { randomBytes } from "node:crypto";
import { encryptGoogleTokens, decryptGoogleTokens, type GoogleTokenCiphertext } from "./google-crypto";

/**
 * OAuth 2.0 Google — gestion du flux de connexion, stockage et rafraîchissement
 * des tokens par membre Kiveclair.
 *
 * Stockage : `teemSetting` avec `key = "google_tokens:{membreId}"`.
 * La valeur est chiffrée en AES-256-GCM via la VAULT_ENCRYPTION_KEY.
 *
 * Variables d'environnement requises :
 *   GOOGLE_CLIENT_ID
 *   GOOGLE_CLIENT_SECRET
 */

export interface GoogleTokens {
  access_token: string;
  refresh_token: string;
  scope: string;
  token_type: string;
  expiry_date: number; // timestamp ms
  id_token?: string;
}

export interface GoogleTokenInfo {
  email: string;
  picture?: string;
  scopes: string[];
  expiresAt: number; // timestamp ms
}

// ——— OAuth state (anti-CSRF, nonce unique stocké en cookie) ———
export interface OAuthState {
  nonce: string;
  membreId: number;
  returnPath: string;
}

export function newOAuthState(membreId: number, returnPath: string): string {
  const payload: OAuthState = {
    nonce: randomBytes(24).toString("hex"),
    membreId,
    returnPath: returnPath || "/rapport",
  };
  return Buffer.from(JSON.stringify(payload)).toString("base64url");
}

export function parseOAuthState(encoded: string): OAuthState | null {
  try {
    return JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

// ——— Stockage / lecture des tokens chiffrés ———
const SETTINGS_KEY_PREFIX = "google_tokens:";

function settingsKey(membreId: number): string {
  return `${SETTINGS_KEY_PREFIX}${membreId}`;
}

export async function storeGoogleTokens(
  membreId: number,
  tokens: GoogleTokens,
): Promise<void> {
  const { db, schema, eq } = await import("@kiveclair/db");
  const key = settingsKey(membreId);
  const encrypted = encryptGoogleTokens(JSON.stringify(tokens));
  const value = JSON.stringify(encrypted);

  const existing = await db
    .select({ id: schema.teemSetting.id })
    .from(schema.teemSetting)
    .where(eq(schema.teemSetting.key as never, key as never))
    .limit(1);

  if (existing.length > 0) {
    await db
      .update(schema.teemSetting)
      .set({ value, updatedAt: new Date() } as never)
      .where(eq(schema.teemSetting.key as never, key as never));
  } else {
    await db.insert(schema.teemSetting).values({
      key,
      value,
      createdAt: new Date(),
    } as never);
  }
}

export async function loadGoogleTokens(
  membreId: number,
): Promise<GoogleTokens | null> {
  const { db, schema, eq } = await import("@kiveclair/db");
  const key = settingsKey(membreId);
  const rows = await db
    .select({ value: schema.teemSetting.value })
    .from(schema.teemSetting)
    .where(eq(schema.teemSetting.key as never, key as never))
    .limit(1);

  const raw = rows[0]?.value as string | null;
  if (!raw) return null;

  try {
    const encrypted = JSON.parse(raw) as GoogleTokenCiphertext;
    return JSON.parse(decryptGoogleTokens(encrypted)) as GoogleTokens;
  } catch {
    return null;
  }
}

export async function deleteGoogleTokens(membreId: number): Promise<void> {
  const { db, schema, eq } = await import("@kiveclair/db");
  const key = settingsKey(membreId);
  await db.delete(schema.teemSetting).where(eq(schema.teemSetting.key as never, key as never));
}

// ——— Rafraîchissement du token ———
export async function refreshGoogleTokens(
  membreId: number,
): Promise<GoogleTokens | null> {
  const tokens = await loadGoogleTokens(membreId);
  if (!tokens?.refresh_token) return null;

  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) return null;

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: tokens.refresh_token,
      grant_type: "refresh_token",
    }),
  });

  if (!res.ok) {
    console.error("[google] échec refresh token", { status: res.status });
    await deleteGoogleTokens(membreId);
    return null;
  }

  const data = await res.json();
  const refreshed: GoogleTokens = {
    access_token: data.access_token,
    refresh_token: tokens.refresh_token, // Google ne renvoie pas toujours
    scope: data.scope ?? tokens.scope,
    token_type: data.token_type ?? "Bearer",
    expiry_date: Date.now() + (data.expires_in ?? 3600) * 1000,
    id_token: data.id_token ?? tokens.id_token,
  };

  await storeGoogleTokens(membreId, refreshed);
  return refreshed;
}

// ——— Récupération garantie d'un access_token valide ———
export async function getValidAccessToken(
  membreId: number,
): Promise<string | null> {
  const tokens = await loadGoogleTokens(membreId);
  if (!tokens) return null;

  // Marge de 60 secondes
  if (tokens.expiry_date > Date.now() + 60_000) {
    return tokens.access_token;
  }

  const refreshed = await refreshGoogleTokens(membreId);
  return refreshed?.access_token ?? null;
}

// ——— Extraction des infos visibles (email, photo) depuis les tokens ———
export async function getTokenInfo(membreId: number): Promise<GoogleTokenInfo | null> {
  const tokens = await loadGoogleTokens(membreId);
  if (!tokens) return null;

  let email = "";
  let picture: string | undefined;

  // Décoder le id_token JWT (sans vérification de signature ici, juste lecture)
  if (tokens.id_token) {
    try {
      const payload = JSON.parse(
        Buffer.from(tokens.id_token.split(".")[1], "base64url").toString("utf8"),
      );
      email = payload.email ?? "";
      picture = payload.picture;
    } catch { /* ignore */ }
  }

  // Fallback : appeler l'API userinfo
  if (!email && tokens.access_token) {
    try {
      const res = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
        headers: { Authorization: `Bearer ${tokens.access_token}` },
      });
      if (res.ok) {
        const info = await res.json();
        email = info.email ?? "";
        picture = info.picture;
      }
    } catch { /* ignore */ }
  }

  return {
    email,
    picture,
    scopes: (tokens.scope ?? "").split(" ").filter(Boolean),
    expiresAt: tokens.expiry_date,
  };
}
