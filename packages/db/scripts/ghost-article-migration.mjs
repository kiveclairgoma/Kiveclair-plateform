import { createHash, createHmac } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import postgres from "postgres";

export const DEFAULT_MEDIA_URL = "https://media.kiveclair.com";
const DEFAULT_OUTPUT_ROOT = path.join("reports", "ghost-migration");
const SAFE_SLUG = /^[a-z0-9][a-z0-9-]{2,250}$/i;
const MARKDOWN_LINK = /\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)/gi;
const ANY_MARKDOWN_LINK = /\[([^\]\n]+)\]\(([^)\s]+)\)/g;
const MARKDOWN_IMAGE = /!\[([^\]\n]*)\]\((https?:\/\/[^)\s]+)\)/g;
const SECRET_PATTERNS = [
  /\bnsec1[0-9a-z]+\b/gi,
  /\b(?:sk|pk|rk)_(?:live|test)_[A-Za-z0-9_-]{12,}\b/g,
  /\b(?:gh[pousr]_\w{12,}|github_pat_[A-Za-z0-9_]{20,})\b/g,
  /\b(?:AKIA|ASIA|AROA)[0-9A-Z]{16}\b/g,
  /\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
  /(?:password|passwd|secret|token|api[_-]?key|private[_-]?key|authorization)\s*[:=]\s*[^\s,;]+/gi,
];

function text(value) {
  return String(value ?? "").trim();
}

function escapeHtml(value) {
  return text(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function safeHttpUrl(value, { allowRelative = false } = {}) {
  const candidate = text(value);
  if (allowRelative && candidate.startsWith("/") && !candidate.startsWith("//") && !candidate.includes("..")) {
    return candidate;
  }
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) throw new Error("invalid");
    return parsed.toString();
  } catch {
    throw new Error("MIGRATION_IMAGE_URL_INVALID");
  }
}

export function toPublicAssetUrl(value, publicMediaUrl = DEFAULT_MEDIA_URL) {
  const candidate = text(value);
  if (!candidate) throw new Error("MIGRATION_IMAGE_REQUIRED");
  if (candidate.startsWith("/")) {
    if (!/^\/images\/[a-z0-9][a-z0-9._/-]*$/i.test(candidate) || candidate.includes("..")) {
      throw new Error("MIGRATION_IMAGE_URL_INVALID");
    }
    return `${publicMediaUrl.replace(/\/$/, "")}${candidate}`;
  }
  return safeHttpUrl(candidate);
}

function linkAttributes(rawUrl) {
  const candidate = text(rawUrl);
  try {
    const parsed = new URL(candidate);
    if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) return null;
    return { href: parsed.toString(), external: true };
  } catch {
    return null;
  }
}

function renderInlineMarkdown(value) {
  const raw = text(value);
  let html = "";
  let cursor = 0;
  for (const match of raw.matchAll(ANY_MARKDOWN_LINK)) {
    const index = match.index ?? 0;
    html += renderInlineText(raw.slice(cursor, index));
    const attributes = linkAttributes(match[2]);
    const label = renderInlineText(match[1]);
    html += attributes ? `<a href="${escapeHtml(attributes.href)}" target="_blank" rel="noopener noreferrer">${label}</a>` : label;
    cursor = index + match[0].length;
  }
  html += renderInlineText(raw.slice(cursor));
  return html;
}

/** Rendu des images markdown `![alt](url)` en <figure> avec alt text. */
function renderInlineImages(value) {
  const raw = text(value);
  let html = "";
  let cursor = 0;
  for (const match of raw.matchAll(MARKDOWN_IMAGE)) {
    const index = match.index ?? 0;
    html += raw.slice(cursor, index);
    const url = match[2];
    const alt = escapeHtml(text(match[1]) || "Illustration Kiveclair");
    const attributes = linkAttributes(url);
    html += attributes
      ? `<figure><img src="${escapeHtml(attributes.href)}" alt="${alt}" loading="lazy" /><figcaption>${alt}</figcaption></figure>`
      : "";
    cursor = index + match[0].length;
  }
  html += raw.slice(cursor);
  return html;
}

function renderInlineText(value) {
  return escapeHtml(value).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
}

export function renderMarkdownToHtml(value) {
  const blocks = text(value).replaceAll("\r\n", "\n").split(/\n{2,}/).map((block) => block.trim()).filter(Boolean);
  return blocks.map((block) => {
    const lines = block.split("\n").map((line) => line.trim()).filter(Boolean);
    const first = lines[0] ?? "";
    // Bloc image autonome : `![alt](url)` sur une ligne.
    if (lines.length === 1 && MARKDOWN_IMAGE.test(first)) {
      MARKDOWN_IMAGE.lastIndex = 0;
      return renderInlineImages(first);
    }
    const heading = first.match(/^(#{2,6})\s+(.+)$/);
    if (heading) {
      const h = `<h${Math.min(heading[1].length, 3)}>${renderInlineMarkdown(heading[2])}</h${Math.min(heading[1].length, 3)}>`;
      const rest = lines.slice(1);
      if (rest.length > 0 && rest.every((line) => /^[-*]\s+/.test(line))) {
        // Heading suivi immédiatement de bullets (ex. « ### En bref ») : rendre les deux.
        return `${h}\n<ul>${rest.map((line) => `<li>${renderInlineMarkdown(line.replace(/^[-*]\s+/, ""))}</li>`).join("")}</ul>`;
      }
      return h;
    }
    if (lines.length > 0 && lines.every((line) => /^[-*]\s+/.test(line))) {
      return `<ul>${lines.map((line) => `<li>${renderInlineMarkdown(line.replace(/^[-*]\s+/, ""))}</li>`).join("")}</ul>`;
    }
    if (lines.every((line) => /^>\s?/.test(line))) {
      return `<blockquote>${renderInlineMarkdown(lines.map((line) => line.replace(/^>\s?/, "")).join(" "))}</blockquote>`;
    }
    return `<p>${renderInlineMarkdown(lines.join(" "))}</p>`;
  }).join("\n");
}

function stripMarkdown(value, maxLength = 300) {
  const plain = text(value)
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^[-*>]\s+/gm, "")
    .replace(/[*_`~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return plain.length <= maxLength ? plain : `${plain.slice(0, maxLength - 1).trimEnd()}…`;
}

function hasHttpsSource(value) {
  MARKDOWN_LINK.lastIndex = 0;
  for (const match of text(value).matchAll(MARKDOWN_LINK)) {
    const attributes = linkAttributes(match[2]);
    if (attributes?.href.startsWith("https://")) return true;
  }
  return false;
}

function articleValue(row, snake, camel) {
  return row?.[snake] ?? row?.[camel];
}

function secretPattern(value) {
  const candidate = JSON.stringify(value);
  return SECRET_PATTERNS.some((pattern) => {
    pattern.lastIndex = 0;
    return pattern.test(candidate);
  });
}

function assertNoSecrets(value, label) {
  if (secretPattern(value)) throw new Error(`MIGRATION_SECRET_PATTERN:${label}`);
}

function normalizeStatus(status) {
  const value = text(status).toLowerCase() || "draft";
  if (value !== "draft" && value !== "published") throw new Error("MIGRATION_STATUS_INVALID");
  return value;
}

export function buildGhostPost(row, options = {}) {
  if (text(articleValue(row, "statut", "status")).toLowerCase() !== "approved") throw new Error("MIGRATION_ARTICLE_NOT_APPROVED");
  const title = text(articleValue(row, "titre", "title"));
  const slug = text(row?.slug);
  const content = text(articleValue(row, "contenu", "content"));
  if (title.length < 3) throw new Error("MIGRATION_TITLE_REQUIRED");
  if (!SAFE_SLUG.test(slug)) throw new Error("MIGRATION_SLUG_INVALID");
  if (!content) throw new Error("MIGRATION_CONTENT_REQUIRED");
  if (!hasHttpsSource(content)) throw new Error("MIGRATION_SOURCE_REQUIRED");

  const featureImage = toPublicAssetUrl(articleValue(row, "cover_image", "coverImage"), options.publicMediaUrl ?? DEFAULT_MEDIA_URL);
  const html = renderMarkdownToHtml(content);
  const excerpt = stripMarkdown(content, 300) || title;
  const category = text(articleValue(row, "categorie", "category"));
  const status = normalizeStatus(options.status);
  const canonical = `${(options.publicMediaUrl ?? DEFAULT_MEDIA_URL).replace(/\/$/, "")}/article/${encodeURIComponent(slug)}`;
  const post = {
    title,
    slug,
    html,
    status,
    custom_excerpt: excerpt,
    feature_image: featureImage,
    feature_image_alt: title,
    canonical_url: canonical,
    meta_title: title,
    meta_description: excerpt.slice(0, 500),
    og_image: featureImage,
    og_title: title,
    og_description: excerpt.slice(0, 500),
    twitter_image: featureImage,
    twitter_title: title,
    twitter_description: excerpt.slice(0, 500),
    tags: category ? [{ name: category }] : [],
    ...(status === "published" ? { published_at: articleValue(row, "date_pub", "datePub") ? new Date(articleValue(row, "date_pub", "datePub")).toISOString() : new Date().toISOString() } : {}),
  };
  assertNoSecrets(post, `article:${slug}`);
  return post;
}

export function buildMigrationPlan(rows, options = {}) {
  const items = [];
  const invalid = [];
  const seenSlugs = new Set();
  for (const row of rows) {
    const slug = text(row?.slug) || `source-${text(articleValue(row, "id", "id"))}`;
    if (seenSlugs.has(slug)) {
      invalid.push({ sourceId: articleValue(row, "id", "id"), slug, errors: ["MIGRATION_SLUG_DUPLICATE"] });
      continue;
    }
    seenSlugs.add(slug);
    try {
      items.push({ sourceId: articleValue(row, "id", "id"), slug, post: buildGhostPost(row, options) });
    } catch (error) {
      invalid.push({ sourceId: articleValue(row, "id", "id"), slug, errors: [error instanceof Error ? error.message : "MIGRATION_ARTICLE_INVALID"] });
    }
  }
  return { items, invalid };
}

function parseArgs(argv) {
  const result = { apply: false, status: "draft", output: "", limit: 0, rollback: "" };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--apply") result.apply = true;
    else if (arg === "--status") result.status = normalizeStatus(argv[++index]);
    else if (arg === "--output") result.output = text(argv[++index]);
    else if (arg === "--limit") {
      const limit = Number(argv[++index]);
      if (!Number.isInteger(limit) || limit <= 0) throw new Error("MIGRATION_LIMIT_INVALID");
      result.limit = limit;
    } else if (arg === "--rollback") result.rollback = text(argv[++index]);
    else if (arg === "--help") result.help = true;
    else throw new Error("MIGRATION_ARGUMENT_INVALID");
  }
  return result;
}

function adminToken(apiKey) {
  const separator = apiKey.indexOf(":");
  if (separator <= 0 || separator === apiKey.length - 1) throw new Error("GHOST_ADMIN_API_KEY_INVALID");
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT", kid: apiKey.slice(0, separator) })).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(JSON.stringify({ iat: now, exp: now + 300, aud: "/admin/" })).toString("base64url");
  const unsigned = `${header}.${payload}`;
  const signature = createHmac("sha256", Buffer.from(apiKey.slice(separator + 1), "hex")).update(unsigned).digest("base64url");
  return `${unsigned}.${signature}`;
}

function createGhostAdminClient({ ghostUrl, apiKey }) {
  const base = text(ghostUrl).replace(/\/$/, "");
  if (!/^https:\/\//i.test(base)) throw new Error("GHOST_URL_INVALID");
  const token = adminToken(text(apiKey));
  async function request(method, endpoint, body) {
    const response = await fetch(`${base}/ghost/api/admin/${endpoint.replace(/^\//, "")}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        "Accept-Version": "v5.0",
        Accept: "application/json",
        ...(body === undefined ? {} : { "Content-Type": "application/json; charset=utf-8" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const type = Array.isArray(payload?.errors) ? payload.errors[0]?.type : undefined;
      throw new Error(`GHOST_ADMIN_${response.status}:${text(type) || "REQUEST_FAILED"}`);
    }
    return payload;
  }
  return {
    async getBySlug(slug) {
      try {
        const payload = await request("GET", `posts/slug/${encodeURIComponent(slug)}/?formats=html`, undefined);
        return payload.posts?.[0] ?? null;
      } catch (error) {
        if (error instanceof Error && error.message.startsWith("GHOST_ADMIN_404:")) return null;
        throw error;
      }
    },
    async upsert(post, existing) {
      if (existing?.id) {
        const payload = { ...post, ...(existing.updated_at ? { updated_at: existing.updated_at } : {}) };
        const response = await request("PUT", `posts/${existing.id}/?source=html`, { posts: [payload] });
        const saved = response.posts?.[0];
        if (!saved?.id) throw new Error("GHOST_ADMIN_UPDATE_EMPTY");
        return { id: saved.id, slug: saved.slug ?? post.slug, created: false, status: post.status };
      }
      const response = await request("POST", "posts/?source=html", { posts: [post] });
      const saved = response.posts?.[0];
      if (!saved?.id) throw new Error("GHOST_ADMIN_CREATE_EMPTY");
      return { id: saved.id, slug: saved.slug ?? post.slug, created: true, status: post.status };
    },
    async remove(id) {
      await request("DELETE", `posts/${encodeURIComponent(id)}/`, undefined);
    },
    async restore(existing) {
      if (!existing?.id) throw new Error("GHOST_ROLLBACK_ID_MISSING");
      const payload = { ...existing };
      delete payload.id;
      delete payload.created_at;
      delete payload.updated_at;
      delete payload.url;
      delete payload.uuid;
      const response = await request("PUT", `posts/${existing.id}/?source=html`, { posts: [{ ...payload, ...(existing.updated_at ? { updated_at: existing.updated_at } : {}) }] });
      if (!response.posts?.[0]?.id) throw new Error("GHOST_ROLLBACK_UPDATE_EMPTY");
    },
  };
}

async function loadSourceRows({ databaseUrl, limit }) {
  if (!text(databaseUrl)) throw new Error("DATABASE_URL_REQUIRED");
  const client = postgres(databaseUrl, { max: 1, connect_timeout: 10, idle_timeout: 5 });
  try {
    const suffix = limit > 0 ? ` LIMIT ${limit}` : "";
    return await client.unsafe(`SELECT id, titre, slug, contenu, categorie, cover_image, auteur_id, date_pub, statut FROM article WHERE statut = 'approved' ORDER BY date_pub DESC NULLS LAST, id ASC${suffix}`);
  } catch {
    throw new Error("MIGRATION_SOURCE_QUERY_FAILED");
  } finally {
    await client.end({ timeout: 5 }).catch(() => undefined);
  }
}

function utcFolder() {
  return new Date().toISOString().replace(/[-:.TZ]/g, "").slice(0, 14);
}

function jsonBytes(value) {
  return JSON.stringify(value, null, 2) + "\n";
}

function digest(value) {
  return createHash("sha256").update(value).digest("hex");
}

async function writeJson(file, value) {
  await mkdir(path.dirname(file), { recursive: true });
  const content = jsonBytes(value);
  assertNoSecrets(content, file);
  await writeFile(file, content, { encoding: "utf8", mode: 0o600 });
  return digest(content);
}

async function writePreflightBundle(outputDir, rows, plan, existing) {
  assertNoSecrets(rows, "source-backup");
  assertNoSecrets(existing, "ghost-before");
  const sourceDigest = await writeJson(path.join(outputDir, "source-approved.json"), rows);
  const existingDigest = await writeJson(path.join(outputDir, "ghost-before.json"), existing);
  const manifest = {
    version: 1,
    generatedAt: new Date().toISOString(),
    source: "postgres.article where statut=approved",
    target: "Ghost Admin API posts by slug",
    status: plan.items[0]?.post?.status ?? "draft",
    sourceCount: rows.length,
    validCount: plan.items.length,
    invalidCount: plan.invalid.length,
    files: {
      "source-approved.json": sourceDigest,
      "ghost-before.json": existingDigest,
    },
  };
  await writeJson(path.join(outputDir, "manifest.json"), manifest);
}

async function applyMigration(outputDir, rows, plan, client) {
  const existing = {};
  for (const item of plan.items) existing[item.slug] = await client.getBySlug(item.slug);
  await writePreflightBundle(outputDir, rows, plan, existing);
  const results = [];
  for (const item of plan.items) {
    try {
      const saved = await client.upsert(item.post, existing[item.slug]);
      results.push({ slug: item.slug, sourceId: item.sourceId, ...saved, url: `${DEFAULT_MEDIA_URL}/article/${encodeURIComponent(item.slug)}` });
    } catch (error) {
      results.push({ slug: item.slug, sourceId: item.sourceId, status: "failed", error: error instanceof Error ? error.message : "GHOST_MIGRATION_FAILED" });
    }
  }
  await writeJson(path.join(outputDir, "migration-report.json"), {
    version: 1,
    generatedAt: new Date().toISOString(),
    status: "applied",
    rollback: "node packages/db/scripts/ghost-article-migration.mjs --rollback <this-file>",
    results,
    invalid: plan.invalid,
    before: existing,
  });
  return { results, existing };
}

async function rollbackMigration(reportPath, client) {
  const report = JSON.parse(await readFile(reportPath, "utf8"));
  if (!Array.isArray(report.results) || !report.before || typeof report.before !== "object") throw new Error("GHOST_ROLLBACK_REPORT_INVALID");
  const results = [];
  for (const result of report.results) {
    if (!result?.id || result.status === "failed") continue;
    try {
      if (result.created) await client.remove(result.id);
      else await client.restore(report.before[result.slug]);
      results.push({ slug: result.slug, status: "rolled_back" });
    } catch (error) {
      results.push({ slug: result.slug, status: "failed", error: error instanceof Error ? error.message : "GHOST_ROLLBACK_FAILED" });
    }
  }
  const rollbackPath = `${reportPath}.rollback.json`;
  await writeJson(rollbackPath, { version: 1, generatedAt: new Date().toISOString(), status: "rolled_back", results });
  return { rollbackPath, results };
}

function usage() {
  return [
    "Ghost migration PostgreSQL → Ghost",
    "",
    "Dry-run par défaut :",
    "  node packages/db/scripts/ghost-article-migration.mjs --output reports/ghost-migration/dry-run",
    "",
    "Apply explicite (brouillon par défaut ; --status published est requis pour le public) :",
    "  node packages/db/scripts/ghost-article-migration.mjs --apply --status published --output <dossier>",
    "",
    "Rollback explicite :",
    "  node packages/db/scripts/ghost-article-migration.mjs --rollback <dossier>/migration-report.json",
  ].join("\n");
}

export async function runCli(argv = process.argv.slice(2), env = process.env) {
  const args = parseArgs(argv);
  if (args.help) return { help: usage() };
  if (args.rollback) {
    if (!text(env.GHOST_URL) || !text(env.GHOST_ADMIN_API_KEY)) throw new Error("GHOST_ADMIN_CREDENTIALS_REQUIRED");
    const client = createGhostAdminClient({ ghostUrl: env.GHOST_URL, apiKey: env.GHOST_ADMIN_API_KEY });
    return rollbackMigration(args.rollback, client);
  }

  const rows = await loadSourceRows({ databaseUrl: env.DATABASE_URL, limit: args.limit });
  const plan = buildMigrationPlan(rows, { status: args.status, publicMediaUrl: env.MEDIA_PUBLIC_URL || DEFAULT_MEDIA_URL });
  const outputDir = args.output || path.join(DEFAULT_OUTPUT_ROOT, utcFolder());
  if (!args.apply) {
    const planDigest = await writeJson(path.join(outputDir, "dry-run.json"), {
      version: 1,
      generatedAt: new Date().toISOString(),
      status: "dry-run",
      sourceCount: rows.length,
      valid: plan.items.map((item) => ({ sourceId: item.sourceId, slug: item.slug, status: item.post.status })),
      invalid: plan.invalid,
      nextStep: "Relire les invalides et exécuter --apply explicitement après sauvegarde et validation publique.",
    });
    return { outputDir, sourceCount: rows.length, validCount: plan.items.length, invalidCount: plan.invalid.length, planDigest };
  }

  if (!text(env.GHOST_URL) || !text(env.GHOST_ADMIN_API_KEY)) throw new Error("GHOST_ADMIN_CREDENTIALS_REQUIRED");
  const client = createGhostAdminClient({ ghostUrl: env.GHOST_URL, apiKey: env.GHOST_ADMIN_API_KEY });
  const applied = await applyMigration(outputDir, rows, plan, client);
  return { outputDir, sourceCount: rows.length, validCount: plan.items.length, invalidCount: plan.invalid.length, applied: applied.results.length };
}

const invokedPath = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : "";
if (import.meta.url === invokedPath) {
  runCli().then((result) => {
    if (result.help) console.log(result.help);
    else console.log(JSON.stringify(result));
  }).catch((error) => {
    console.error(error instanceof Error ? error.message : "MIGRATION_FAILED");
    process.exitCode = 1;
  });
}
