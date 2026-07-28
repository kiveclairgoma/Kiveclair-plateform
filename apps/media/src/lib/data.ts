/**
 * Couche d'accès aux données Media (Blog, Veille IA, Galerie).
 *
 * Règle d'or : le build STATIQUE ne doit JAMAIS planter si la base est
 * absente ou vide. Toute requête DB passe par `safeQuery()` qui :
 *   1. tente la requête réelle (avec un garde-fou de timeout),
 *   2. en cas d'erreur OU de résultat vide, replonge sur un jeu de seed.
 */
import { db, schema, eq, asc, desc } from "@kiveclair/db";
import { getGhostArticles, getGhostArticleBySlug, type GhostArticle } from "./ghost";

export type Pilier = "bitcoin" | "ia" | "open_source" | "entrepreneuriat";

export interface ArticleRow {
  id: number;
  titre: string;
  slug: string;
  contenu: string;
  categorie: string | null;
  auteurId: number | null;
  auteurNom?: string;
  datePub: Date;
  statut: string;
  coverImage?: string;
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
  source: "db" | "seed";
}

const day = 86_400_000;
const agoDays = (n: number) => new Date(Date.now() - n * day);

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

const seedArticles: ArticleRow[] = [];

const seedVeille: VeilleRow[] = [
  {
    id: 1,
    date: agoDays(1),
    source: "Open Hub Kiveclair",
    titre: "Miroir de paquets Debian & npm déployé à Goma",
    resume:
      "Un dépôt local reflète les paquets essentiels pour installer et builder sans dépendre d'une connexion Internet instable. Trois pôles déjà couverts avec des vitesses de téléchargement multipliées par 10.",
    liens: ["https://hub.kiveclair.com"],
    statut: "approved",
  },
  {
    id: 2,
    date: agoDays(3),
    source: "Bitcoin Club RDC",
    titre: "Paiements Lightning en direct lors du Meetup Bitcoin à Lubumbashi",
    resume:
      "Micro-paiements instantanés et quasi gratuits testés en conditions réelles avec des commerçants partenaires au Katanga.",
    liens: ["https://events.kiveclair.com"],
    statut: "approved",
  },
  {
    id: 3,
    date: agoDays(5),
    source: "Kiveclair AI Lab",
    titre: "Sortie de DeepSeek V3 & Llama 3.3 en version locale optimisée",
    resume:
      "Benchmark des modèles open-weight légers exécutables sur de petits serveurs locaux sans GPU industriel.",
    liens: ["https://kiveclair.com"],
    statut: "approved",
  },
];



// ───────────────────────── API publique (résiliente) ─────────────────────────

export async function getArticles(): Promise<DataResult<ArticleRow>> {
  // 1) Ghost CMS (source principale du blog) — résilient, tableau vide si absent.
  let ghost: GhostArticle[] = [];
  try {
    ghost = await getGhostArticles();
  } catch {
    ghost = [];
  }

  // 2) DB locale + seed de secours (démo) via safeQuery.
  let dbResult: DataResult<ArticleRow>;
  try {
    const query = db
      .select()
      .from(schema.article)
      .where(eq(schema.article.statut, "approved"))
      .orderBy(desc(schema.article.datePub)) as unknown as Promise<ArticleRow[]>;
    dbResult = await safeQuery(query, seedArticles);
  } catch {
    dbResult = { rows: seedArticles, source: "seed" };
  }

  // 3) Fusion Ghost + DB/seed, dédupliquée par slug, triée par date desc.
  const seen = new Set<string>();
  const merged: ArticleRow[] = [];
  for (const a of [...ghost, ...dbResult.rows]) {
    if (seen.has(a.slug)) continue;
    seen.add(a.slug);
    merged.push(a);
  }
  merged.sort((a, b) => new Date(b.datePub).getTime() - new Date(a.datePub).getTime());

  // Source : si Ghost a fourni des articles, on est en "db" (contenu réel).
  const source: "db" | "seed" = ghost.length > 0 ? "db" : dbResult.source;
  return { rows: merged, source };
}

export async function getArticleBySlug(
  slug: string,
): Promise<{ row: ArticleRow | null; source: "db" | "seed" }> {
  // 1) Ghost d'abord.
  try {
    const g = await getGhostArticleBySlug(slug);
    if (g) return { row: g, source: "db" };
  } catch {
    /* repli */
  }
  // 2) DB locale.
  try {
    const found = (await db
      .select()
      .from(schema.article)
      .where(eq(schema.article.slug, slug))
      .limit(1)) as unknown as ArticleRow[];
    if (found && found.length > 0) {
      return { row: found[0], source: "db" };
    }
  } catch {
    /* repli seed */
  }
  // 3) Seed de démonstration.
  const fromSeed = seedArticles.find((a) => a.slug === slug) ?? null;
  return { row: fromSeed, source: "seed" };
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
