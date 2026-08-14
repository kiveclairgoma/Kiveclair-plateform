import { createHmac } from "node:crypto";
import sanitizeHtmlLib from "sanitize-html";

/**
 * Client Admin API Ghost utilisé par le flux éditorial Telegram.
 * Les secrets sont lus uniquement dans l'environnement runtime du serveur.
 */

function env(name: string): string {
  const processLike = (globalThis as typeof globalThis & {
    process?: { env?: Record<string, string | undefined> };
  }).process;
  return processLike?.env?.[name] ?? "";
}

const PUBLIC_MEDIA_URL = "https://media.kiveclair.com";
const DEFAULT_FEATURE_IMAGE = `${PUBLIC_MEDIA_URL}/images/generated/hero_media.png`;

export type GhostStatus = "draft" | "published";

export interface GhostAdminArticleInput {
  title: string;
  slug: string;
  html: string;
  sourceUrl: string;
  excerpt?: string | null;
  featureImage?: string | null;
  featureImageAlt?: string | null;
  metaTitle?: string | null;
  metaDescription?: string | null;
  tags?: string[];
  status?: GhostStatus;
  publishedAt?: string | null;
}

export interface GhostAdminArticleResult {
  id: string;
  slug: string;
  status: GhostStatus;
  url: string;
  created: boolean;
}

function base64Url(value: string | Uint8Array): string {
  return Buffer.from(value).toString("base64url");
}

function adminToken(): string {
  const raw = env("GHOST_ADMIN_API_KEY").trim();
  const separator = raw.indexOf(":");
  if (separator <= 0 || separator === raw.length - 1) throw new Error("GHOST_ADMIN_API_KEY_INVALID");
  const id = raw.slice(0, separator);
  const secret = raw.slice(separator + 1);
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: "HS256", typ: "JWT", kid: id }));
  const payload = base64Url(JSON.stringify({ iat: now, exp: now + 300, aud: "/admin/" }));
  const unsigned = `${header}.${payload}`;
  const signature = createHmac("sha256", Buffer.from(secret, "hex")).update(unsigned).digest();
  return `${unsigned}.${base64Url(signature)}`;
}

function ghostUrl(): string {
  const value = env("GHOST_URL").trim().replace(/\/$/, "");
  if (!/^https:\/\//i.test(value)) throw new Error("GHOST_URL_INVALID");
  return value;
}

function safeHttpsUrl(value: string | null | undefined, fallback: string): string {
  const raw = String(value ?? "").trim();
  if (!raw) return fallback;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) throw new Error("invalid");
    return parsed.toString();
  } catch {
    throw new Error("GHOST_FEATURE_IMAGE_INVALID");
  }
}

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

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(x[0-9a-f]+|[0-9]+);?/gi, (_, raw: string) => {
      const codePoint = raw.toLowerCase().startsWith("x")
        ? Number.parseInt(raw.slice(1), 16)
        : Number.parseInt(raw, 10);
      return Number.isFinite(codePoint) ? String.fromCodePoint(codePoint) : _;
    });
}

function canonicalHttpsUrl(value: string): string | null {
  try {
    const parsed = new URL(decodeHtmlEntities(value).trim());
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) return null;
    return parsed.href;
  } catch {
    return null;
  }
}

/** Vérifie une URL source exacte après sanitation, sans accepter un simple préfixe. */
export function hasExactSourceLink(html: string, sourceUrl: string): boolean {
  const expected = canonicalHttpsUrl(sourceUrl);
  if (!expected) return false;
  const sanitized = sanitizeGhostHtml(html);
  const hrefs = sanitized.matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["']/gi);
  for (const match of hrefs) {
    if (canonicalHttpsUrl(match[1]) === expected) return true;
  }
  return false;
}

function assertArticle(input: GhostAdminArticleInput): void {
  if (input.title.trim().length < 3) throw new Error("GHOST_ARTICLE_TITLE_REQUIRED");
  if (!/^[a-z0-9][a-z0-9-]{2,250}$/i.test(input.slug)) throw new Error("GHOST_ARTICLE_SLUG_INVALID");
  const sanitizedHtml = sanitizeGhostHtml(input.html);
  if (sanitizedHtml.length < 80) throw new Error("GHOST_ARTICLE_HTML_REQUIRED");
  if (!input.sourceUrl.trim() || !hasExactSourceLink(sanitizedHtml, input.sourceUrl)) {
    throw new Error("GHOST_ARTICLE_SOURCE_REQUIRED");
  }
}

async function adminRequest<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${ghostUrl()}/ghost/api/admin/${path.replace(/^\//, "")}`, {
    method,
    headers: {
      Authorization: `Ghost ${adminToken()}`,
      "Accept-Version": "v5.0",
      Accept: "application/json",
      ...(body === undefined ? {} : { "Content-Type": "application/json; charset=utf-8" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
    redirect: "manual",
  });
  if (response.status >= 300 && response.status < 400) {
    throw new Error("GHOST_ADMIN_REDIRECT_BLOCKED");
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = Array.isArray(payload?.errors) ? payload.errors[0] : undefined;
    throw new Error(`GHOST_ADMIN_${response.status}:${String(error?.type ?? "REQUEST_FAILED")}`);
  }
  return payload as T;
}

interface GhostPostResponse {
  posts?: Array<{ id: string; slug: string; status?: GhostStatus; updated_at?: string | null }>;
}

export function buildGhostPostPayload(input: GhostAdminArticleInput) {
  const status = input.status ?? "draft";
  const title = input.title.trim();
  const html = sanitizeGhostHtml(input.html);
  const excerpt = String(input.excerpt ?? "").trim().slice(0, 300) || null;
  const metaTitle = String(input.metaTitle ?? title).trim().slice(0, 300) || title;
  const metaDescription = String(input.metaDescription ?? excerpt ?? title).trim().slice(0, 500) || title;
  const featureImage = safeHttpsUrl(input.featureImage, DEFAULT_FEATURE_IMAGE);
  const tags = [...new Set((input.tags ?? []).map((tag) => tag.trim()).filter(Boolean))].slice(0, 12);
  return {
    title,
    slug: input.slug,
    html,
    status,
    ...(status === "published" ? { published_at: input.publishedAt ?? new Date().toISOString() } : {}),
    custom_excerpt: excerpt,
    feature_image: featureImage,
    feature_image_alt: String(input.featureImageAlt ?? title).trim().slice(0, 300),
    canonical_url: `${PUBLIC_MEDIA_URL}/article/${encodeURIComponent(input.slug)}`,
    meta_title: metaTitle,
    meta_description: metaDescription,
    og_image: featureImage,
    og_title: metaTitle,
    og_description: metaDescription,
    twitter_image: featureImage,
    twitter_title: metaTitle,
    twitter_description: metaDescription,
    tags: tags.map((name) => ({ name })),
  };
}

/** Crée ou met à jour un post Ghost de façon idempotente par slug. */
export async function upsertGhostArticle(
  input: GhostAdminArticleInput,
  conflictRetry = 0,
): Promise<GhostAdminArticleResult> {
  assertArticle(input);
  let existingResponse: GhostPostResponse = { posts: [] };
  try {
    existingResponse = await adminRequest<GhostPostResponse>(
      "GET",
      `posts/slug/${encodeURIComponent(input.slug)}/?formats=html`,
    );
  } catch (error) {
    // Ghost répond 404 pour un slug absent : c'est le chemin normal de création.
    if (!(error instanceof Error) || !error.message.startsWith("GHOST_ADMIN_404:")) throw error;
  }
  const existing = existingResponse.posts?.[0];
  const requestedStatus = input.status ?? "draft";

  // Un rejeu de brouillon ne doit jamais rétrograder un post déjà publié.
  if (existing?.id && existing.status === "published" && requestedStatus !== "published") {
    return {
      id: existing.id,
      slug: existing.slug,
      status: "published",
      url: `${PUBLIC_MEDIA_URL}/article/${encodeURIComponent(existing.slug)}`,
      created: false,
    };
  }

  const payload = buildGhostPostPayload(input);

  if (existing?.id) {
    const updatePayload = {
      ...payload,
      ...(existing.updated_at ? { updated_at: existing.updated_at } : {}),
    };
    const updated = await adminRequest<GhostPostResponse>(`PUT`, `posts/${existing.id}/?source=html`, { posts: [updatePayload] });
    const post = updated.posts?.[0];
    if (!post?.id) throw new Error("GHOST_ADMIN_UPDATE_EMPTY");
    if (post.status !== requestedStatus) throw new Error("GHOST_ADMIN_STATUS_UNCONFIRMED");
    return {
      id: post.id,
      slug: post.slug,
      status: post.status,
      url: `${PUBLIC_MEDIA_URL}/article/${encodeURIComponent(post.slug)}`,
      created: false,
    };
  }

  let created: GhostPostResponse;
  try {
    created = await adminRequest<GhostPostResponse>("POST", "posts/?source=html", { posts: [payload] });
  } catch (error) {
    // Deux webhooks concurrents peuvent observer le même 404 avant le POST.
    // Ghost reste l'arbitre : on relit le slug une seule fois pour réconcilier le conflit.
    if (
      conflictRetry >= 1
      || !(error instanceof Error)
      || !/^GHOST_ADMIN_(?:409|422):/.test(error.message)
    ) throw error;
    return upsertGhostArticle(input, conflictRetry + 1);
  }
  const post = created.posts?.[0];
  if (!post?.id) throw new Error("GHOST_ADMIN_CREATE_EMPTY");
  if (post.status !== requestedStatus) throw new Error("GHOST_ADMIN_STATUS_UNCONFIRMED");
  return {
    id: post.id,
    slug: post.slug,
    status: post.status,
    url: `${PUBLIC_MEDIA_URL}/article/${encodeURIComponent(post.slug)}`,
    created: true,
  };
}

/** Publie explicitement un brouillon Ghost existant par son identifiant relu. */
export async function publishGhostArticle(
  input: GhostAdminArticleInput,
  ghostId: string,
): Promise<GhostAdminArticleResult> {
  assertArticle(input);
  const id = String(ghostId ?? "").trim();
  if (!id) throw new Error("GHOST_DRAFT_ID_REQUIRED");
  let existingResponse: GhostPostResponse;
  try {
    existingResponse = await adminRequest<GhostPostResponse>(
      "GET",
      `posts/${encodeURIComponent(id)}/?formats=html`,
    );
  } catch (error) {
    if (!(error instanceof Error) || !error.message.startsWith("GHOST_ADMIN_404:")) throw error;
    throw new Error("GHOST_DRAFT_NOT_FOUND");
  }
  const existing = existingResponse.posts?.[0];
  if (!existing?.id) throw new Error("GHOST_DRAFT_NOT_FOUND");
  if (existing.slug !== input.slug) throw new Error("GHOST_DRAFT_SLUG_MISMATCH");
  if (existing.status === "published") {
    return {
      id: existing.id,
      slug: existing.slug,
      status: "published",
      url: `${PUBLIC_MEDIA_URL}/article/${encodeURIComponent(existing.slug)}`,
      created: false,
    };
  }
  const payload = buildGhostPostPayload({ ...input, status: "published" });
  const updatePayload = {
    ...payload,
    ...(existing.updated_at ? { updated_at: existing.updated_at } : {}),
  };
  const updated = await adminRequest<GhostPostResponse>(
    "PUT",
    `posts/${encodeURIComponent(id)}/?source=html`,
    { posts: [updatePayload] },
  );
  const post = updated.posts?.[0];
  if (!post?.id) throw new Error("GHOST_ADMIN_PUBLISH_EMPTY");
  if (post.status !== "published") throw new Error("GHOST_ADMIN_PUBLISH_UNCONFIRMED");
  return {
    id: post.id,
    slug: post.slug,
    status: "published",
    url: `${PUBLIC_MEDIA_URL}/article/${encodeURIComponent(post.slug)}`,
    created: false,
  };
}

export function defaultGhostFeatureImage(): string {
  return safeHttpsUrl(env("GHOST_DEFAULT_FEATURE_IMAGE"), DEFAULT_FEATURE_IMAGE);
}
