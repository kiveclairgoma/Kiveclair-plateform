import {
  GhostSourceUnavailableError,
  getGhostArticles,
  getGhostArticleBySlug,
  isGhostEnabled,
} from "./ghost";
import { getPostgresArticleBySlug, getPostgresArticles } from "./data";
import type { ArticleRow, DataResult } from "./data";

export type BlogSource = "postgres" | "ghost";

export class BlogSourceConfigurationError extends Error {
  constructor(code: "BLOG_SOURCE_REQUIRED" | "BLOG_SOURCE_INVALID" | "BLOG_SOURCE_FALLBACK_INVALID") {
    super(code);
    this.name = "BlogSourceConfigurationError";
  }
}

function runtimeEnv(): Record<string, string | undefined> {
  return (globalThis as typeof globalThis & {
    process?: { env?: Record<string, string | undefined> };
  }).process?.env ?? {};
}

export function getBlogSource(): BlogSource {
  const configured = runtimeEnv().BLOG_SOURCE?.trim().toLowerCase();
  if (!configured) throw new BlogSourceConfigurationError("BLOG_SOURCE_REQUIRED");
  if (configured !== "ghost" && configured !== "postgres") {
    throw new BlogSourceConfigurationError("BLOG_SOURCE_INVALID");
  }
  return configured;
}

function getExplicitFallback(): BlogSource | null {
  const configured = runtimeEnv().BLOG_SOURCE_FALLBACK?.trim().toLowerCase();
  if (!configured) return null;
  if (configured !== "postgres") {
    throw new BlogSourceConfigurationError("BLOG_SOURCE_FALLBACK_INVALID");
  }
  return configured;
}

function isGhostUnavailable(error: unknown): error is GhostSourceUnavailableError {
  return error instanceof GhostSourceUnavailableError;
}

export async function getPublicArticles(): Promise<DataResult<ArticleRow>> {
  const source = getBlogSource();
  const fallback = getExplicitFallback();
  if (source === "ghost") {
    try {
      if (!isGhostEnabled()) throw new GhostSourceUnavailableError("GHOST_SOURCE_NOT_CONFIGURED");
      return { rows: await getGhostArticles(), source };
    } catch (error) {
      if (!isGhostUnavailable(error)) throw error;
      if (fallback !== "postgres") throw error;
      return getPostgresArticles();
    }
  }
  return getPostgresArticles();
}

export async function getPublicArticleBySlug(
  slug: string,
): Promise<{ row: ArticleRow | null; source: BlogSource | "seed" }> {
  const source = getBlogSource();
  const fallback = getExplicitFallback();
  if (source === "ghost") {
    try {
      if (!isGhostEnabled()) throw new GhostSourceUnavailableError("GHOST_SOURCE_NOT_CONFIGURED");
      return { row: await getGhostArticleBySlug(slug), source };
    } catch (error) {
      if (!isGhostUnavailable(error)) throw error;
      if (fallback !== "postgres") throw error;
      return getPostgresArticleBySlug(slug);
    }
  }
  return getPostgresArticleBySlug(slug);
}
