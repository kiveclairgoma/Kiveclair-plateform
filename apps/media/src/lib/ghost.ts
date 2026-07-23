/**
 * Couche d'accès au blog Ghost CMS (hébergé sur Dokploy).
 *
 * Ghost Content API — lecture publique :
 *   GET {GHOST_URL}/ghost/api/content/posts/?key={GHOST_CONTENT_API_KEY}&limit=all&include=tags,authors
 *
 * Règle d'or (alignée sur data.ts) : JAMAIS de crash si Ghost est absent,
 * non configuré ou vide. Toute fonction replonge sur un tableau VIDE
 * (les seeds/DB de data.ts assurent déjà le fallback de démonstration).
 *
 * Configuration (variables d'environnement, à mettre dans Dokploy / .env) :
 *   GHOST_URL              ex. https://ghost.kiveclair.com
 *   GHOST_CONTENT_API_KEY  clé "Content API" (Admin → Integrations)
 */

export interface GhostTag {
  name?: string;
}
export interface GhostPost {
  id: string;
  title: string;
  slug: string;
  html?: string | null;
  plaintext?: string | null;
  excerpt?: string | null;
  custom_excerpt?: string | null;
  feature_image?: string | null;
  published_at?: string | null;
  primary_tag?: GhostTag | null;
  tags?: GhostTag[];
}

const GHOST_URL = (import.meta.env.GHOST_URL as string | undefined)?.replace(/\/$/, "");
const GHOST_KEY = import.meta.env.GHOST_CONTENT_API_KEY as string | undefined;

/** Ghost est-il configuré ? (sinon on court-circuite tout appel réseau) */
export function isGhostEnabled(): boolean {
  return Boolean(GHOST_URL && GHOST_KEY);
}

/** Convertit le HTML Ghost en texte brut (contenu article). Sûr et sans dépendance. */
function htmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<\/(p|div|h[1-6]|li|blockquote|section|article)>/gi, "\n\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Normalise un post Ghost vers la shape ArticleRow utilisée par les pages Media. */
export interface GhostArticle {
  id: number; // hash stable du slug (les pages attendent un number)
  titre: string;
  slug: string;
  contenu: string;
  categorie: string | null;
  auteurId: number | null;
  datePub: Date;
  statut: string;
  ghost: true; // marqueur de provenance
  featureImage: string | null;
}

let hashCounter = 100000; // ids Ghost au-delà des ids DB/seed pour éviter toute collision
function stableId(slug: string): number {
  let h = 0;
  for (let i = 0; i < slug.length; i++) h = (h * 31 + slug.charCodeAt(i)) >>> 0;
  return hashCounter + (h % 100000);
}

function toArticle(p: GhostPost): GhostArticle {
  const contenu =
    (p.plaintext && p.plaintext.trim()) ||
    (p.html ? htmlToText(p.html) : "") ||
    (p.custom_excerpt ?? p.excerpt ?? "");
  return {
    id: stableId(p.slug),
    titre: p.title,
    slug: p.slug,
    contenu,
    categorie: p.primary_tag?.name ?? p.tags?.[0]?.name ?? null,
    auteurId: null,
    datePub: p.published_at ? new Date(p.published_at) : new Date(),
    statut: "approved",
    ghost: true,
    featureImage: p.feature_image ?? null,
  };
}

/** Récupère tous les posts publiés depuis Ghost. Fallback : tableau vide (jamais de throw). */
export async function getGhostArticles(): Promise<GhostArticle[]> {
  if (!isGhostEnabled()) return [];
  try {
    const url =
      `${GHOST_URL}/ghost/api/content/posts/` +
      `?key=${encodeURIComponent(GHOST_KEY as string)}` +
      `&limit=all&fields=id,title,slug,html,plaintext,excerpt,custom_excerpt,feature_image,published_at` +
      `&include=tags`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return [];
    const json = (await res.json()) as { posts?: GhostPost[] };
    const posts = json.posts ?? [];
    return posts
      .map(toArticle)
      .sort((a, b) => b.datePub.getTime() - a.datePub.getTime());
  } catch {
    return [];
  }
}

/** Récupère un post par slug. Fallback : null. */
export async function getGhostArticleBySlug(slug: string): Promise<GhostArticle | null> {
  if (!isGhostEnabled()) return null;
  try {
    const url =
      `${GHOST_URL}/ghost/api/content/posts/slug/${encodeURIComponent(slug)}/` +
      `?key=${encodeURIComponent(GHOST_KEY as string)}` +
      `&fields=id,title,slug,html,plaintext,excerpt,custom_excerpt,feature_image,published_at` +
      `&include=tags`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const json = (await res.json()) as { posts?: GhostPost[] };
    const post = json.posts?.[0];
    return post ? toArticle(post) : null;
  } catch {
    return null;
  }
}
