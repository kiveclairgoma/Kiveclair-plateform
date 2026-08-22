/**
 * Espace ressources des meetups Kiveclair — gate email.
 *
 * Chaque présentation de meetup est publiée ici : pour y accéder (aperçu HTML
 * et téléchargement PDF), le visiteur renseigne son adresse email. L'email est
 * enregistré (table `abonne_email`) pour les futures campagnes emailing et
 * newsletters ; un jeton d'accès est posé en cookie pour ne redemander l'email
 * qu'une seule fois.
 *
 * Les fichiers sont stockés sous `apps/events/presentations/<slug>/` — HORS de
 * `public/` — et ne sont servis que par les routes API protégées par jeton.
 *
 * La logique pure (validation email, jeton, chemins, cookie) vit dans
 * `ressources-gate.ts` pour être testable sans DB avec `node --test`.
 */
import { db, eq, and, sql } from "@kiveclair/db";
import { ressourceMeetup, abonneEmail } from "@kiveclair/db/schema";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  validerEmail,
  genererJeton,
  empreinteJeton,
  cheminRessource as cheminRessourcePur,
  cookieJeton as cookieJetonPur,
  RESSOURCES_COOKIE,
} from "./ressources-gate";

export { RESSOURCES_COOKIE, validerEmail, empreinteJeton, genererJeton };

export interface RessourceRow {
  id: number;
  evenementId: number | null;
  slug: string;
  titre: string;
  description: string | null;
  htmlPath: string;
  pdfPath: string;
  datePub: Date;
}

export interface DataResult<T> {
  rows: T[];
  source: "db" | "seed";
}

const seedRessources: RessourceRow[] = [
  {
    id: 1,
    evenementId: 3,
    slug: "creer-son-premier-agent-ia",
    titre: "Créer son premier agent IA qui fonctionne vraiment",
    description:
      "Présentation du meetup du 8 août 2026 au Genesis Bar, Goma : agent IA vs chatbot, atelier pratique no-code, cas d'usage pour entrepreneurs.",
    htmlPath: "creer-son-premier-agent-ia/presentation.html",
    pdfPath: "creer-son-premier-agent-ia/presentation.pdf",
    datePub: new Date("2026-08-08T16:00:00Z"),
  },
];

async function safeQuery<T>(query: Promise<T[]>, fallback: T[]): Promise<DataResult<T>> {
  const timeout = new Promise<T[]>((resolve) => setTimeout(() => resolve([]), 8000));
  let rows: T[];
  try {
    rows = await Promise.race([query, timeout]);
  } catch {
    return { rows: fallback, source: "seed" };
  }
  if (!rows || rows.length === 0) {
    return { rows: fallback, source: "seed" };
  }
  return { rows, source: "db" };
}

/** Liste des ressources publiées, plus récentes en premier. */
export async function getRessources(): Promise<DataResult<RessourceRow>> {
  const query = db
    .select({
      id: ressourceMeetup.id,
      evenementId: ressourceMeetup.evenementId,
      slug: ressourceMeetup.slug,
      titre: ressourceMeetup.titre,
      description: ressourceMeetup.description,
      htmlPath: ressourceMeetup.htmlPath,
      pdfPath: ressourceMeetup.pdfPath,
      datePub: ressourceMeetup.datePub,
    })
    .from(ressourceMeetup)
    .where(eq(ressourceMeetup.statut, "approved"))
    .orderBy(sql`${ressourceMeetup.datePub} desc`);
  return safeQuery<RessourceRow>(query as any, seedRessources);
}

/** Une ressource par slug (uniquement si approuvée). */
export async function getRessourceBySlug(slug: string): Promise<RessourceRow | null> {
  const { rows } = await getRessources();
  return rows.find((r) => r.slug === slug) ?? null;
}

/** Ressource rattachée à un événement (uniquement si approuvée). */
export async function getRessourceByEvenementId(evenementId: number): Promise<RessourceRow | null> {
  const { rows } = await getRessources();
  return rows.find((r) => r.evenementId === evenementId) ?? null;
}

// ───────────────────────── Gate email / jeton ─────────────────────────

/**
 * Enregistre l'email (idempotent) et renvoie le jeton d'accès.
 * Un email déjà connu reçoit le même jeton (pas de doublon, pas de spam).
 */
export async function enregistrerAbonne(email: string): Promise<string | null> {
  const clean = email.trim().toLowerCase();
  if (!validerEmail(clean)) return null;

  try {
    const jeton = genererJeton();
    const empreinte = empreinteJeton(jeton);
    // On écrit uniquement si l'email est nouveau ; sinon on renvoie le jeton existant.
    await db
      .insert(abonneEmail)
      .values({ email: clean, source: "ressources", optinNewsletter: true, jeton: empreinte })
      .onConflictDoNothing();
    const [row] = await db
      .select({ jeton: abonneEmail.jeton })
      .from(abonneEmail)
      .where(eq(abonneEmail.email, clean))
      .limit(1);
    if (!row?.jeton) {
      // Échec : on régénère pour la ligne existante sans jeton.
      await db
        .update(abonneEmail)
        .set({ jeton: empreinte })
        .where(and(eq(abonneEmail.email, clean), sql`${abonneEmail.jeton} IS NULL`));
      return jeton;
    }
    return jeton;
  } catch {
    return null;
  }
}

/** Vérifie qu'un jeton (cookie) correspond à un abonné enregistré. */
export async function jetonValide(jeton: string): Promise<boolean> {
  if (!jeton || jeton.length < 16) return false;
  const empreinte = empreinteJeton(jeton);
  try {
    const rows = await db
      .select({ id: abonneEmail.id })
      .from(abonneEmail)
      .where(eq(abonneEmail.jeton, empreinte))
      .limit(1);
    return rows.length > 0;
  } catch {
    return false;
  }
}

// ─────────────────────────────── Fichiers ───────────────────────────────

const BASE_DOSSIER = process.env.RESSOURCES_DIR ?? join(process.cwd(), "presentations");

/** Chemin sûr sous presentations/ (anti traversal). */
export function cheminRessource(relatif: string): string {
  return cheminRessourcePur(relatif, BASE_DOSSIER);
}

export interface FichierRessource {
  contenu: Buffer;
  type: string;
  nom: string;
}

/** Lit un fichier de présentation (HTML ou PDF) depuis le disque. */
export async function lireFichier(relatif: string): Promise<FichierRessource | null> {
  const chemin = cheminRessource(relatif);
  if (!chemin.startsWith(BASE_DOSSIER)) return null;
  try {
    const contenu = await readFile(chemin);
    const estPdf = relatif.toLowerCase().endsWith(".pdf");
    return {
      contenu,
      type: estPdf ? "application/pdf" : "text/html; charset=utf-8",
      nom: relatif.split("/").pop() ?? "fichier",
    };
  } catch {
    return null;
  }
}

export function cookieJeton(jeton: string): string {
  return cookieJetonPur(jeton, process.env.NODE_ENV === "production");
}
