/**
 * Logique pure du gate email des ressources meetups — sans dépendance DB,
 * testable directement avec `node --test`.
 */
import { createHash, randomBytes } from "node:crypto";
import { join, normalize } from "node:path";

export const RESSOURCES_COOKIE = "kv_ressources";
export const JETON_COOKIE_MAX_AGE = 365 * 24 * 3600; // 1 an

export function validerEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

/** Jeton d'accès : 32 octets aléatoires en hexadécimal. */
export function genererJeton(): string {
  return randomBytes(32).toString("hex");
}

/** Empreinte d'un jeton pour stockage (ne jamais stocker le jeton brut). */
export function empreinteJeton(jeton: string): string {
  return createHash("sha256").update(jeton).digest("hex");
}

/** Chemin sûr sous presentations/ (anti traversal). */
export function cheminRessource(relatif: string, baseDossier: string): string {
  const p = normalize(relatif).replace(/^(\.\.(\/|\\|$))+/, "");
  return join(baseDossier, p);
}

/** Cookie HttpOnly SameSite=Lax valable un an. */
export function cookieJeton(jeton: string, secure: boolean): string {
  return `${RESSOURCES_COOKIE}=${jeton}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${JETON_COOKIE_MAX_AGE}${secure ? "; Secure" : ""}`;
}
