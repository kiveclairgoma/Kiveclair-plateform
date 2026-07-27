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
  datePub: Date;
  statut: string;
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
const inDays = (n: number) => new Date(Date.now() + n * day);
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
  // DB joignable mais vide -> on préfère le seed pour un site toujours vivant.
  if (!rows || rows.length === 0) {
    return { rows: fallback, source: "seed" };
  }
  return { rows, source: "db" };
}

// ───────────────────────── Seed de secours (réaliste, 4 piliers) ─────────────────────────

function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

const seedArticles: ArticleRow[] = [
  {
    id: 1,
    titre: "Pourquoi posséder ses clés Bitcoin change tout en RDC",
    slug: slugify("Pourquoi posséder ses clés Bitcoin change tout en RDC"),
    contenu:
      "L'inflation ronge l'épargne, les virements internationaux coûtent cher et mettent des jours. Avec un portefeuille auto-déposé, c'est toi qui tiens tes clés — personne d'autre ne peut geler ton argent. On revient sur les bases : clé privée, phrase mnémonique, et pourquoi on ne confie jamais ses sats à un tiers. Le réseau Lightning ajoute la cerise : un paiement à Goma ou à Kinshasa, instantané et pour quelques francs de frais. Cet article est une introduction terrain, sans jargon, pour ceux qui veulent comprendre avant d'agir.",
    categorie: "Bitcoin",
    auteurId: null,
    datePub: agoDays(6),
    statut: "approved",
  },
  {
    id: 2,
    titre: "L'IA qu'on maîtrise : trois outils utiles au quotidien",
    slug: slugify("L'IA qu'on maîtrise : trois outils utiles au quotidien"),
    contenu:
      "L'intelligence artificielle n'est pas qu'une promesse venue d'ailleurs. En RDC, elle sert déjà à traduire des cours en swahili, à rédiger des offres pour des marchés locaux, à classer des récoltes. L'enjeu n'est pas d'être un chercheur, mais de maîtriser des outils : un assistant de rédaction, un transcripteur de réunion, un classifieur d'images. On présente trois usages concrets testés par la communauté Kiveclair, avec leurs limites et leur coût réel. L'objectif : que l'IA soit un levier, pas une dépendance.",
    categorie: "IA",
    auteurId: null,
    datePub: agoDays(13),
    statut: "approved",
  },
];

const seedVeille: VeilleRow[] = [
  {
    id: 1,
    date: agoDays(3),
    source: "Open Hub",
    titre: "Miroir de paquets Debian déployé à Goma",
    resume:
      "Un dépôt local reflète les paquets essentiels pour installer sans connexion stable. Trois villes déjà couvertes, économie de bande passante notable.",
    liens: ["https://hub.kiveclair.com"],
    statut: "approved",
  },
  {
    id: 2,
    date: agoDays(6),
    source: "Bitcoin Club",
    titre: "Paiement Lightning en direct lors d'un meetup à Lubumbashi",
    resume:
      "Micro-paiement quasi gratuit testé en direct. Discussion sur les cas d'usage au Katanga : commerçants, restauration, petits services.",
    liens: ["https://events.kiveclair.com"],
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
