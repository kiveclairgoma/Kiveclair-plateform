import { db } from "@kiveclair/db";
import { outil } from "@kiveclair/db/schema";
import { eq } from "drizzle-orm";
import { seedOutils, type OutilSeed } from "./seed";
import { t, type Lang } from "../i18n/utils";

/**
 * Couche d'accès aux outils/skills de l'Open Hub.
 *
 * Toute lecture DB est encapsulée dans un try/catch : si Postgres est
 * indisponible (build hors-ligne, migrations non jouées, DB éteinte),
 * on bascule silencieusement sur les données seed. Le build reste vert.
 *
 * Note : `@kiveclair/db` est marqué noExternal dans astro.config.mjs, donc
 * il est bundlé. postgres.js ne ouvre la connexion qu'à la 1re requête,
 * et la requête est dans le try/catch → aucune exception ne fuit au build.
 */

export type Outil = OutilSeed;

/**
 * Récupère tous les outils/skills approuvés.
 * Garantit toujours un tableau (jamais `undefined`, jamais d'exception).
 */
export async function getOutilsApprouves(): Promise<Outil[]> {
  try {
    const rows = await db
      .select()
      .from(outil)
      .where(eq(outil.statut, "approved"));

    if (rows && rows.length > 0) return rows as unknown as Outil[];
    // DB accessible mais vide → on affiche quand même le seed
    // pour ne pas livrer une grille vide.
    return seedOutils;
  } catch (err) {
    if (process.env.NODE_ENV !== "production") {
      console.warn(
        "[hub] DB indisponible — utilisation du seed :",
        (err as Error)?.message ?? err,
      );
    }
    return seedOutils;
  }
}

/**
 * Récupère un outil par son `slug` (id numérique OU nom slugifié).
 * Renvoie `null` si introuvable (DB ou seed).
 */
export async function getOutilParSlug(slug: string): Promise<Outil | null> {
  const tous = await getOutilsApprouves();
  const slugLower = slug.toLowerCase();
  return (
    tous.find(
      (o) => String(o.id) === slug || slugify(o.nom) === slugLower,
    ) ?? null
  );
}

/** Slugifie un nom d'outil pour l'URL (ex: "BTC-Lightning-Wallet" → "btc-lightning-wallet"). */
export function slugify(nom: string): string {
  return nom
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Libellé d'affichage « repo » selon le type. Sensible à la langue. */
export function typeLabel(type: Outil["type"], lang: Lang = "fr"): string {
  const o = type === "skill"
    ? "repo.typeSkill"
    : type === "agent"
      ? "repo.typeAgent"
      : "repo.typeOutil";
  const tr = t(lang, o);
  return typeof tr === "string" ? tr : type === "skill" ? "Skill" : type === "agent" ? "Agent" : "Outil";
}
