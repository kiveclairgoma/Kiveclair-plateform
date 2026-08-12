/**
 * Couche d'accès aux données Media (Blog, Veille IA, Galerie).
 *
 * Le média public ne publie que les lignes approuvées issues des sources réelles.
 * Une base absente renvoie une collection vide plutôt que du contenu de démonstration.
 */
import { db, schema, eq, and, asc, desc } from "@kiveclair/db";


export type Pilier = "bitcoin" | "ia" | "open_source" | "entrepreneuriat";

export type ArticleContentFormat = "markdown" | "html";

export interface ArticleSeo {
  metaTitle?: string | null;
  metaDescription?: string | null;
  canonicalUrl?: string | null;
  ogImage?: string | null;
  ogTitle?: string | null;
  ogDescription?: string | null;
  twitterImage?: string | null;
  twitterTitle?: string | null;
  twitterDescription?: string | null;
}

export interface ArticleRow {
  id: number;
  titre: string;
  slug: string;
  contenu: string;
  categorie: string | null;
  auteurId: number | null;
  auteurNom?: string;
  auteurSlug?: string;
  auteurUrl?: string;
  datePub: Date;
  dateUpdated?: Date;
  statut: string;
  coverImage: string;
  contenuFormat?: ArticleContentFormat;
  contenuTexte?: string;
  extrait?: string | null;
  tags?: string[];
  coverImageAlt?: string | null;
  coverImageCaption?: string | null;
  seo?: ArticleSeo;
  ghost?: boolean;
  ghostId?: string;
  readTime?: string;
}

export interface VeilleRow {
  id: number;
  date: Date;
  source: string | null;
  titre: string;
  resume: string | null;
  liens: string[];
  statut: string;
}

export interface DataResult<T> {
  rows: T[];
  source: "db" | "seed" | "ghost";
}

/** Garde-fou : ne jamais laisser le build bloquer sur une base lente. */
async function safeQuery<T>(query: Promise<T[]>, fallback: T[]): Promise<DataResult<T>> {
  const timeout = new Promise<T[]>((resolve) => setTimeout(() => resolve([]), 1500));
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

function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

function normalizeArticleRow(row: ArticleRow): ArticleRow {
  return {
    ...row,
    datePub: new Date(row.datePub),
    dateUpdated: row.dateUpdated ? new Date(row.dateUpdated) : undefined,
    contenuFormat: row.contenuFormat ?? "markdown",
    tags: row.tags ?? (row.categorie ? [row.categorie] : []),
  };
}

const seedArticles: ArticleRow[] = [];

const seedVeille: VeilleRow[] = [];



// ───────────────────────── API publique (résiliente) ─────────────────────────

export async function getArticles(): Promise<DataResult<ArticleRow>> {
  // PostgreSQL est la source de vérité unique du Blog public.
  try {
    const query = db
      .select()
      .from(schema.article)
      .where(eq(schema.article.statut, "approved"))
      .orderBy(desc(schema.article.datePub)) as unknown as Promise<ArticleRow[]>;
    const result = await safeQuery(query, seedArticles);
    return { ...result, rows: result.rows.map(normalizeArticleRow) };
  } catch {
    return { rows: [], source: "seed" };
  }
}

export async function getArticleBySlug(
  slug: string,
): Promise<{ row: ArticleRow | null; source: "db" | "seed" }> {
  // PostgreSQL uniquement, avec le même filtre d'approbation que la liste.
  try {
    const found = (await db
      .select()
      .from(schema.article)
      .where(and(eq(schema.article.slug, slug), eq(schema.article.statut, "approved")))
      .limit(1)) as unknown as ArticleRow[];
    if (found && found.length > 0) {
      return { row: normalizeArticleRow(found[0]), source: "db" };
    }
  } catch {
    /* repli seed */
  }
  return { row: null, source: "seed" };
}

export async function getVeille(): Promise<DataResult<VeilleRow>> {
  try {
    const query = db
      .select()
      .from(schema.veille)
      .where(eq(schema.veille.statut, "approved"))
      .orderBy(desc(schema.veille.date)) as unknown as Promise<VeilleRow[]>;
    const result = await safeQuery(query, seedVeille);
    return {
      ...result,
      rows: result.rows.map((item) => ({ ...item, date: new Date(item.date) })),
    };
  } catch {
    return { rows: seedVeille, source: "seed" };
  }
}



// ───────────────────────── Helpers de présentation ─────────────────────────

export const PILIERS: Record<Pilier, { label: string; couleur: string }> = {
  bitcoin: { label: "Bitcoin", couleur: "#F2BF30" },
  ia: { label: "IA", couleur: "#7C8CF8" },
  open_source: { label: "Logiciel Libre", couleur: "#00AF91" },
  entrepreneuriat: { label: "Entrepreneuriat", couleur: "#FF8A5B" },
};

export function formatDate(d: Date): string {
  return new Date(d).toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export function formatDateCourt(d: Date): string {
  return new Date(d).toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}
