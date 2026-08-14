import { requestAiCompletion } from "./ai-provider.ts";
import { createHermesCapabilityRuntime, type CapabilityActor } from "./hermes-capability-runtime.ts";
import { parseArticleTelegramCommand, type ArticleTelegramCommand, type ArticleTelegramParseResult } from "./article-command";
import {
  defaultGhostFeatureImage,
  hasExactSourceLink,
  upsertGhostArticle,
  type GhostAdminArticleResult,
  type GhostAdminArticleInput,
} from "./ghost-admin.ts";

export type { ArticleTelegramCommand, ArticleTelegramParseResult } from "./article-command";
export { parseArticleTelegramCommand } from "./article-command";

function extractJson(text: string): Record<string, unknown> {
  const stripped = String(text ?? "").replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  const start = stripped.indexOf("{");
  const end = stripped.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("ARTICLE_AI_JSON_REQUIRED");
  try {
    const value = JSON.parse(stripped.slice(start, end + 1));
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("invalid");
    return value as Record<string, unknown>;
  } catch {
    throw new Error("ARTICLE_AI_JSON_INVALID");
  }
}

function stringValue(value: unknown, maxLength: number): string {
  return String(value ?? "").trim().slice(0, maxLength);
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? [...new Set(value.map((item) => String(item).trim()).filter(Boolean))].slice(0, 12)
    : [];
}

function slugify(value: string): string {
  const slug = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 250);
  if (slug.length < 3) throw new Error("ARTICLE_AI_SLUG_INVALID");
  return slug;
}

async function readSource(actor: CapabilityActor, sourceUrl: string): Promise<string> {
  const runtime = createHermesCapabilityRuntime({ actor, instruction: `read ${sourceUrl}` });
  const result = await runtime.execute("read", { source: "url", target: sourceUrl, limit: 50_000 }) as { content?: string; text?: string; error?: string };
  if (result.error) throw new Error("ARTICLE_SOURCE_READ_FAILED");
  const content = String(result.content ?? result.text ?? "").trim();
  if (content.length < 80) throw new Error("ARTICLE_SOURCE_EMPTY");
  return content.slice(0, 50_000);
}

function promptForArticle(command: ArticleTelegramCommand, sourceText: string, featureImage: string): string {
  return `Tu es le rédacteur en chef de Kiveclair Media, média francophone basé à Goma (RDC).

Génère un article complet et vérifiable à partir du sujet, de l'URL et du contenu source ci-dessous.
Retourne uniquement un objet JSON valide, sans markdown autour, avec exactement ces champs :
{
  "title": "titre",
  "slug": "slug-kebab-case",
  "excerpt": "chapô court",
  "html": "fragment HTML éditorial",
  "metaTitle": "titre SEO",
  "metaDescription": "description SEO",
  "tags": ["IA"],
  "featureImage": "URL HTTPS fournie",
  "featureImageAlt": "texte alternatif",
  "featureImageCaption": "légende facultative"
}

Règles impératives :
- Français uniquement, ton direct, professionnel, concret, sans emoji ni cliché.
- Ne fabrique aucun chiffre, nom, date ou citation absent de la source. Signale les limites quand nécessaire.
- Le HTML doit être structuré avec <p>, <h2>, <h3>, <ul><li>, <blockquote> et <a> lorsque pertinent.
- Le HTML doit contenir au moins un lien <a href="${command.sourceUrl}"> vers la source primaire exacte.
- N'utilise aucun script, style, iframe, gestionnaire d'événement ou URL javascript/data.
- Le sujet demandé est : ${command.subject}
- L'image de couverture vérifiée à utiliser est exactement : ${featureImage}
- Ne change pas cette URL et n'invente pas d'autre média.

URL source : ${command.sourceUrl}

CONTENU SOURCE :
${sourceText}`;
}

export interface GeneratedGhostArticle {
  article: GhostAdminArticleInput;
  result: GhostAdminArticleResult;
  sourceUrl: string;
  aiProvider: string;
  aiModel: string;
}

/** Génère, valide puis crée/met à jour le post Ghost demandé depuis Telegram. */
export async function generateAndPublishGhostArticle(params: {
  command: ArticleTelegramCommand;
  actor: CapabilityActor;
}): Promise<GeneratedGhostArticle> {
  const sourceText = await readSource(params.actor, params.command.sourceUrl);
  const featureImage = defaultGhostFeatureImage();
  const completion = await requestAiCompletion({
    systemPrompt: "Tu produis un JSON strict pour un CMS. Aucun préambule et aucune clôture markdown.",
    userContent: promptForArticle(params.command, sourceText, featureImage),
    timeoutMs: 45_000,
    maxTokens: 4_000,
  });
  const generated = extractJson(completion.content);
  const title = stringValue(generated.title, 240);
  const html = stringValue(generated.html, 50_000);
  const sourceUrl = params.command.sourceUrl;
  if (!title || !html || !hasExactSourceLink(html, sourceUrl)) throw new Error("ARTICLE_AI_OUTPUT_INVALID");

  const article: GhostAdminArticleInput = {
    title,
    slug: slugify(stringValue(generated.slug, 250) || title),
    html,
    sourceUrl,
    excerpt: stringValue(generated.excerpt, 300),
    featureImage,
    featureImageAlt: stringValue(generated.featureImageAlt, 300) || title,
    metaTitle: stringValue(generated.metaTitle, 300) || title,
    metaDescription: stringValue(generated.metaDescription, 500) || stringValue(generated.excerpt, 300) || title,
    tags: stringArray(generated.tags),
    status: params.command.mode,
  };
  const result = await upsertGhostArticle(article);
  return {
    article,
    result,
    sourceUrl,
    aiProvider: completion.metrics.provider,
    aiModel: completion.metrics.model,
  };
}
