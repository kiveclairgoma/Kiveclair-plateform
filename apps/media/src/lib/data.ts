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

const seedArticles: ArticleRow[] = [
  {
    id: 1,
    titre: "Pourquoi posséder ses clés Bitcoin change tout en RDC",
    slug: slugify("Pourquoi posséder ses clés Bitcoin change tout en RDC"),
    contenu:
      "L'inflation ronge l'épargne, les virements internationaux coûtent cher et mettent des jours. Avec un portefeuille auto-déposé (non-custodial), c'est toi qui tiens tes clés privées — personne d'autre ne peut geler ton argent ni imposer de frais abusifs.\n\nDans cet article, nous revenons sur les fondamentaux indispensables : la différence entre une plateforme d'échange centralisée et un portefeuille personnel, le rôle d'une phrase mnémonique de 12 ou 24 mots, et les règles d'or de la sécurité physique et numérique.\n\nLe réseau Lightning Network apporte la touche finale : des paiements instantanés de Goma à Kinshasa pour une fraction de centime de frais. Une souveraineté monétaire concrète et accessible à chacun.",
    categorie: "Bitcoin",
    auteurId: 1,
    auteurNom: "Rédaction Kiveclair",
    datePub: agoDays(2),
    statut: "approved",
    coverImage: "/images/events/ecole_bitcoin.png",
    readTime: "4 min",
  },
  {
    id: 2,
    titre: "L'IA qu'on maîtrise : trois outils indispensables au quotidien",
    slug: slugify("L'IA qu'on maîtrise : trois outils indispensables au quotidien"),
    contenu:
      "L'intelligence artificielle générative n'est pas qu'une promesse abstraite réservée aux géants de la Silicon Valley. En RDC et en Afrique subsaharienne, elle devient un accélérateur puissant pour l'éducation, le développement de logiciels et l'entrepreneuriat.\n\nNous analysons trois cas d'usage concrets testés par les membres du Hub Kiveclair :\n1. La génération automatique de documentation et d'explications de code.\n2. La transcription et synthèse instantanée de réunions communautaires.\n3. La traduction et l'adaptation locale de contenus éducatifs en Swahili et Lingala.\n\nDécouvrez nos recommandations d'outils open source et d'API accessibles à coût réduit.",
    categorie: "IA",
    auteurId: 2,
    auteurNom: "Cellule IA & Tech",
    datePub: agoDays(4),
    statut: "approved",
    coverImage: "/images/generated/hero.png",
    readTime: "5 min",
  },
  {
    id: 3,
    titre: "Construire un miroir local Open Source à Goma : Le guide terrain",
    slug: slugify("Construire un miroir local Open Source à Goma : Le guide terrain"),
    contenu:
      "La connectivité Internet reste un défi majeur pour les développeurs et étudiants à Goma. Pour pallier cette contrainte, le Pôle Open Hub Kiveclair a mis en place un miroir local de paquets Linux et de dépendances logicielle.\n\nGrâce à cette infrastructure locale, les téléchargements de paquets Ubuntu, Debian et npm s'effectuent à la vitesse du réseau local (LAN), économisant ainsi une bande passante précieuse et accélérant les sessions de formation collective.\n\nRetrouvez le schéma d'architecture et les scripts d'automatisation utilisés pour déployer cette solution dans vos propres espaces communautaires.",
    categorie: "Open Source",
    auteurId: 3,
    auteurNom: "Pôle Open Hub",
    datePub: agoDays(7),
    statut: "approved",
    coverImage: "/images/events/conference_joie_plaza.png",
    readTime: "6 min",
  },
  {
    id: 4,
    titre: "Financer sa startup tech en Afrique grâce au réseau Lightning",
    slug: slugify("Financer sa startup tech en Afrique grâce au réseau Lightning"),
    contenu:
      "Comment lever des fonds micro-grainés auprès d'une communauté mondiale sans intermédiaire bancaire ? Le protocole Lightning Network et les outils de crowdfunding souverain comme Geyser permettent aux entrepreneurs africains d'obtenir du soutien direct.\n\nAnalyse détaillée des modèles de micropaiement, des transactions streaming et des témoignages de créateurs ayant financé leurs projets open source grâce au réseau Bitcoin.",
    categorie: "Entrepreneuriat",
    auteurId: 4,
    auteurNom: "Kiveclair Ventures",
    datePub: agoDays(10),
    statut: "approved",
    coverImage: "/images/events/trezor_academy.png",
    readTime: "5 min",
  },
  {
    id: 5,
    titre: "RAG ou GraphRAG : comment donner plus de contexte à une IA",
    slug: "rag-ou-graphrag-comment-donner-plus-de-contexte-a-une-ia",
    contenu: `Une IA peut répondre avec tes propres documents sans avoir été entraînée dessus. C’est le rôle du RAG : retrouver des informations utiles, puis les donner au modèle au moment de répondre. GraphRAG ajoute une autre brique : il organise aussi les personnes, lieux, organisations, concepts et relations sous forme de graphe.

Le RAG classique part souvent d’une recherche sémantique. Un document est découpé en fragments, chaque fragment reçoit une représentation mathématique, puis le système récupère les passages les plus proches de la question. Cette méthode est simple, rapide et efficace pour une question précise : retrouver une procédure, une définition, une date ou un passage particulier.

Sa limite apparaît quand la réponse exige de relier plusieurs informations éloignées. Imagine un corpus où les réalisations d’une personne sont réparties dans plusieurs rapports. Aucun fragment ne contient à lui seul toute l’histoire. Une recherche « top-k » peut ramener quelques passages pertinents et laisser de côté des liens importants. Le problème n’est pas que le RAG oublie une conversation ; c’est que la recherche par fragments peut manquer une vue d’ensemble du corpus.

GraphRAG, le projet open source publié par Microsoft Research, construit une représentation structurée à partir des textes. Son pipeline découpe d’abord le corpus en unités, puis extrait des entités, leurs relations et des affirmations clés. Il regroupe ensuite le graphe en communautés et produit des résumés hiérarchiques. Au moment de la question, le système peut mobiliser ces structures plutôt que de dépendre uniquement de fragments isolés.

Microsoft documente plusieurs modes de recherche. Global Search s’appuie sur les résumés de communautés pour répondre à des questions générales sur l’ensemble du corpus. Local Search part d’une entité précise et explore ses voisins et les concepts associés. DRIFT Search combine cette exploration locale avec le contexte des communautés. Basic Search reste disponible quand une recherche vectorielle classique est le meilleur choix.

Il ne faut donc pas opposer les deux approches comme si l’une remplaçait toujours l’autre. Pour une base de FAQ ou un petit manuel, un RAG classique bien évalué peut être suffisant et moins coûteux. GraphRAG devient intéressant lorsque les questions demandent de « relier les points », de comparer plusieurs acteurs ou de résumer des thèmes dispersés dans beaucoup de documents.

Cette puissance a un coût. La construction du graphe utilise des modèles pour extraire les entités et les relations, puis générer des résumés. Microsoft avertit que l’indexation peut être coûteuse et recommande de commencer sur un petit corpus. Le projet précise aussi qu’il s’agit d’une démonstration méthodologique, pas d’un service Microsoft officiellement pris en charge. Les prompts doivent être adaptés aux données réelles et les résultats évalués.

Pour Kiveclair, un cas utile serait un assistant pédagogique relié aux parcours de l’Academy, aux fiches du Hub et aux événements. Une recherche classique répondrait bien à « comment installer cet outil ? ». Un graphe aiderait davantage avec « quels parcours, outils et événements peuvent accompagner une personne qui veut lancer un projet IA open source à Goma ? », car la réponse traverse plusieurs types de contenus et de relations.

La bonne démarche tient en quatre étapes : choisir une question réelle, commencer avec un petit ensemble de documents propres, comparer une recherche classique et GraphRAG sur les mêmes questions, puis mesurer la précision, les sources retrouvées, le coût et le temps de réponse. L’architecture la plus impressionnante n’est pas forcément la plus utile ; on garde celle qui répond mieux au besoin avec les ressources disponibles.

Sources : documentation officielle GraphRAG de Microsoft, https://microsoft.github.io/graphrag/ ; dépôt open source, https://github.com/microsoft/graphrag ; fil visuel à l’origine de cette synthèse, https://x.com/nicos_ai/status/2081798557414404173.

L’IA n’est pas de la magie. Comprendre comment elle retrouve et relie l’information permet de construire des outils plus fiables, depuis Goma comme ailleurs.`,
    categorie: "IA",
    auteurId: null,
    auteurNom: "Cellule IA & Tech",
    datePub: agoDays(0),
    statut: "approved",
    coverImage: "/images/generated/hero_media.png",
    readTime: "7 min",
  },
];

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
