/**
 * Connecteur Ghost Content API pour le pilote headless Kiveclair.
 *
 * Ghost reste une source de prévisualisation tant que BLOG_SOURCE n'est pas
 * explicitement basculé. La route publique Media continue donc de lire
 * PostgreSQL ; la route article accepte un mode ?preview=ghost non indexable.
 *
 * Variables runtime (serveur uniquement) :
 *   GHOST_URL
 *   GHOST_CONTENT_API_KEY
 *   PREVIEW_KEY
 */

import { createHmac, timingSafeEqual } from "node:crypto";
import sanitizeHtmlLib from "sanitize-html";

export interface GhostTag {
  id?: string;
  name?: string;
  slug?: string;
}

export interface GhostAuthor {
  id?: string;
  name?: string;
  slug?: string;
  profile_image?: string | null;
  bio?: string | null;
  website?: string | null;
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
  feature_image_alt?: string | null;
  feature_image_caption?: string | null;
  published_at?: string | null;
  updated_at?: string | null;
  reading_time?: number | null;
  canonical_url?: string | null;
  meta_title?: string | null;
  meta_description?: string | null;
  og_image?: string | null;
  og_title?: string | null;
  og_description?: string | null;
  twitter_image?: string | null;
  twitter_title?: string | null;
  twitter_description?: string | null;
  primary_tag?: GhostTag | null;
  tags?: GhostTag[];
  authors?: GhostAuthor[];
}

export interface GhostArticleSeo {
  metaTitle: string | null;
  metaDescription: string | null;
  canonicalUrl: string | null;
  ogImage: string | null;
  ogTitle: string | null;
  ogDescription: string | null;
  twitterImage: string | null;
  twitterTitle: string | null;
  twitterDescription: string | null;
}

export interface GhostArticle {
  /** ID numérique stable pour rester compatible avec les composants Media. */
  id: number;
  ghostId: string;
  titre: string;
  slug: string;
  /** HTML riche Ghost nettoyé, jamais aplati en texte. */
  contenu: string;
  contenuFormat: "html";
  contenuTexte: string;
  extrait: string | null;
  categorie: string | null;
  tags: string[];
  auteurId: number | null;
  auteurNom?: string;
  auteurSlug?: string;
  auteurUrl?: string;
  datePub: Date;
  dateUpdated?: Date;
  statut: "approved";
  coverImage: string;
  coverImageAlt?: string | null;
  coverImageCaption?: string | null;
  readTime?: string;
  seo: GhostArticleSeo;
  ghost: true;
}

export class GhostSourceUnavailableError extends Error {
  constructor(code: "GHOST_SOURCE_NOT_CONFIGURED" | "GHOST_SOURCE_UNAVAILABLE") {
    super(code);
    this.name = "GhostSourceUnavailableError";
  }
}

const runtimeEnv = (globalThis as typeof globalThis & {
  process?: { env?: Record<string, string | undefined> };
}).process?.env ?? {};
// Ces valeurs doivent rester runtime-only : aucune clé n'est injectée par Astro au build.
const GHOST_URL = runtimeEnv.GHOST_URL?.replace(/\/$/, "");
const GHOST_KEY = runtimeEnv.GHOST_CONTENT_API_KEY;
const PREVIEW_KEY = runtimeEnv.PREVIEW_KEY;
const PUBLIC_MEDIA_URL = "https://media.kiveclair.com";

function base64Url(value: string): string {
  return Buffer.from(value, "utf8").toString("base64url");
}

function base64UrlDecode(value: string): string | null {
  try {
    return Buffer.from(value, "base64url").toString("utf8");
  } catch {
    return null;
  }
}

function previewPayload(candidate: string): { slug: string; exp: number } | null {
  const parts = candidate.split(".");
  if (parts.length !== 2) return null;
  const [payload, signature] = parts;
  if (!payload || !signature || !/^[A-Za-z0-9_-]+$/.test(payload) || !/^[A-Za-z0-9_-]+$/.test(signature)) return null;
  const expected = createHmac("sha256", PREVIEW_KEY as string).update(payload).digest("base64url");
  const expectedBytes = Buffer.from(expected, "utf8");
  const actualBytes = Buffer.from(signature, "utf8");
  if (expectedBytes.length !== actualBytes.length || !timingSafeEqual(expectedBytes, actualBytes)) return null;
  const parsed = base64UrlDecode(payload);
  if (!parsed) return null;
  try {
    const data = JSON.parse(parsed) as { slug?: unknown; exp?: unknown };
    if (typeof data.slug !== "string" || typeof data.exp !== "number" || !Number.isFinite(data.exp)) return null;
    return { slug: data.slug, exp: data.exp };
  } catch {
    return null;
  }
}

/**
 * Valide un jeton signé, limité au slug demandé et à sa durée de vie.
 */
export function isPreviewTokenValid(candidate: string | null | undefined, expectedSlug?: string): boolean {
  if (!PREVIEW_KEY || !candidate) return false;
  const payload = previewPayload(candidate);
  return Boolean(payload && expectedSlug && payload.slug === expectedSlug && payload.exp > Math.floor(Date.now() / 1000));
}

/** Génère un jeton court pour un slug, uniquement dans un outil d'administration. */
export function createPreviewToken(slug: string, ttlSeconds = 900): string | null {
  if (!PREVIEW_KEY || !slug) return null;
  const payload = base64Url(JSON.stringify({ slug, exp: Math.floor(Date.now() / 1000) + ttlSeconds }));
  const signature = createHmac("sha256", PREVIEW_KEY).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

/** Ghost est-il configuré côté serveur ? */
export function isGhostEnabled(): boolean {
  return Boolean(GHOST_URL && GHOST_KEY);
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

/**
 * Nettoyage défensif minimal avant set:html.
 *
 * Les balises éditoriales explicitement autorisées (figure, images, tableaux,
 * listes, citations et titres) sont conservées. Les scripts, handlers DOM,
 * balises de document et URL javascript/data sont retirés ou neutralisés.
 */
const GHOST_ALLOWED_TAGS = [
  "a", "abbr", "b", "blockquote", "br", "caption", "code", "col", "colgroup",
  "dd", "div", "dl", "dt", "em", "figcaption", "figure", "h1", "h2", "h3", "h4",
  "h5", "h6", "hr", "i", "img", "li", "mark", "ol", "p", "pre", "q", "s", "small",
  "span", "strong", "sub", "sup", "table", "tbody", "td", "tfoot", "th", "thead", "time",
  "tr", "u", "ul",
];

const GHOST_SANITIZE_OPTIONS = {
  allowedTags: GHOST_ALLOWED_TAGS,
  allowedAttributes: {
    "*": ["class"],
    a: ["href", "title", "target", "rel"],
    img: ["src", "alt", "title", "width", "height", "loading", "decoding"],
  },
  allowedSchemes: ["https"],
  allowedSchemesByTag: { a: ["https"], img: ["https"] },
  allowProtocolRelative: false,
  disallowedTagsMode: "discard" as const,
};

export function sanitizeGhostHtml(value: string): string {
  return sanitizeHtmlLib(String(value ?? ""), GHOST_SANITIZE_OPTIONS).trim();
}

function textToHtml(value: string): string {
  return String(value ?? "")
    .split(/\n{2,}/)
    .map((paragraph) => `<p>${escapeHtml(paragraph.replace(/\n+/g, " ").trim())}</p>`)
    .filter((paragraph) => paragraph !== "<p></p>")
    .join("\n");
}

function stableId(ghostId: string, slug: string): number {
  let hash = 2166136261;
  for (const char of `${ghostId}:${slug}`) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return 100000 + (hash >>> 0) % 900000;
}

function asDate(value: string | null | undefined): Date | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

function publicCanonical(slug: string): string {
  return `${PUBLIC_MEDIA_URL}/article/${encodeURIComponent(slug)}`;
}

/** Normalise un post Ghost vers le contrat de rendu Media. */
export function normalizeGhostPost(post: GhostPost): GhostArticle {
  if (!post || typeof post !== "object" || !post.id || !post.slug || !post.title) {
    throw new Error("GHOST_POST_INVALID");
  }
  const author = post.authors?.[0];
  const tags = (post.tags ?? []).map((tag) => tag.name?.trim()).filter((name): name is string => Boolean(name));
  const plainText = (post.plaintext ?? "").trim();
  const excerpt = (post.custom_excerpt ?? post.excerpt ?? plainText.slice(0, 180)).trim() || null;
  const metaDescription = (post.meta_description ?? excerpt ?? plainText.slice(0, 160)).trim() || null;
  const metaTitle = (post.meta_title ?? post.title).trim() || post.title;
  const html = post.html?.trim() || textToHtml(plainText || excerpt || post.title);
  const publishedAt = asDate(post.published_at) ?? new Date(0);
  const updatedAt = asDate(post.updated_at);
  const featureImage = post.feature_image?.trim() || "";

  const sanitizeHttpUrl = (value: string | null | undefined): string | null => {
  const candidate = value?.trim();
  if (!candidate) return null;
  try {
    const parsed = new URL(candidate);
    return parsed.protocol === "https:" && !parsed.username && !parsed.password ? parsed.toString() : null;
  } catch {
    return null;
  }
};

const safeImage = sanitizeHttpUrl(post.feature_image);
const safeOgImage = sanitizeHttpUrl(post.og_image);
const safeTwitterImage = sanitizeHttpUrl(post.twitter_image);

  return {
    id: stableId(post.id, post.slug),
    ghostId: post.id,
    titre: post.title,
    slug: post.slug,
    contenu: sanitizeGhostHtml(html),
    contenuFormat: "html",
    contenuTexte: plainText,
    extrait: excerpt,
    categorie: post.primary_tag?.name ?? tags[0] ?? null,
    tags,
    auteurId: null,
    auteurNom: author?.name,
    auteurSlug: author?.slug,
    auteurUrl: sanitizeHttpUrl(author?.website) ?? undefined,
    datePub: publishedAt,
    dateUpdated: updatedAt,
    statut: "approved",
    coverImage: safeImage ?? "",
    coverImageAlt: post.feature_image_alt ?? post.title,
    coverImageCaption: post.feature_image_caption,
    readTime: post.reading_time ? `${post.reading_time} min` : undefined,
    seo: {
      metaTitle,
      metaDescription,
      canonicalUrl: publicCanonical(post.slug),
      ogImage: safeOgImage ?? safeImage,
      ogTitle: post.og_title?.trim() || metaTitle,
      ogDescription: post.og_description?.trim() || metaDescription,
      twitterImage: safeTwitterImage ?? safeOgImage ?? safeImage,
      twitterTitle: post.twitter_title?.trim() || post.og_title?.trim() || metaTitle,
      twitterDescription: post.twitter_description?.trim() || post.og_description?.trim() || metaDescription,
    },
    ghost: true,
  };
}

const POST_FIELDS = [
  "id",
  "title",
  "slug",
  "html",
  "plaintext",
  "excerpt",
  "custom_excerpt",
  "feature_image",
  "feature_image_alt",
  "feature_image_caption",
  "published_at",
  "updated_at",
  "reading_time",
  "canonical_url",
  "meta_title",
  "meta_description",
  "og_image",
  "og_title",
  "og_description",
  "twitter_image",
  "twitter_title",
  "twitter_description",
].join(",");

async function fetchGhost(path: string): Promise<GhostPost[]> {
  if (!isGhostEnabled()) throw new GhostSourceUnavailableError("GHOST_SOURCE_NOT_CONFIGURED");
  const url = new URL(`/ghost/api/content/posts/${path}`, GHOST_URL);
  url.searchParams.set("key", GHOST_KEY as string);
  url.searchParams.set("include", "tags,authors");
  url.searchParams.set("fields", POST_FIELDS);
  url.searchParams.set("filter", "status:published");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(url, { signal: controller.signal, redirect: "manual" });
    if (response.status >= 300 && response.status < 400) {
      throw new GhostSourceUnavailableError("GHOST_REDIRECT_BLOCKED");
    }
    if (response.status === 404 && path.startsWith("slug/")) return [];
    if (!response.ok) throw new GhostSourceUnavailableError("GHOST_SOURCE_UNAVAILABLE");
    const json = (await response.json()) as { posts?: GhostPost[] };
    if (!Array.isArray(json.posts)) throw new GhostSourceUnavailableError("GHOST_SOURCE_UNAVAILABLE");
    return json.posts;
  } catch (error) {
    if (error instanceof GhostSourceUnavailableError) throw error;
    throw new GhostSourceUnavailableError("GHOST_SOURCE_UNAVAILABLE");
  } finally {
    clearTimeout(timer);
  }
}

/** Récupère tous les posts publiés Ghost, sans jamais faire échouer Media. */
export async function getGhostArticles(): Promise<GhostArticle[]> {
  const posts = await fetchGhost("?limit=all");
  return posts
    .map(normalizeGhostPost)
    .sort((a, b) => b.datePub.getTime() - a.datePub.getTime());
}

/** Récupère un post publié Ghost par slug. */
export async function getGhostArticleBySlug(slug: string): Promise<GhostArticle | null> {
  const posts = await fetchGhost(`slug/${encodeURIComponent(slug)}/?limit=1`);
  const post = posts[0];
  return post ? normalizeGhostPost(post) : null;
}
