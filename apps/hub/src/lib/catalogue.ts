import type { Outil } from "./outils";

export const TYPE_KEYS = ["all", "agent", "outil", "skill"] as const;
export type TypeFilter = (typeof TYPE_KEYS)[number];

export const SOURCE_KEYS = ["all", "hermes", "anthropic", "openai", "vercel", "kiveclair", "community"] as const;
export type SourceFilter = (typeof SOURCE_KEYS)[number];

export const DOMAIN_KEYS = [
  "all",
  "ai-agents",
  "development",
  "devops",
  "creative",
  "research",
  "productivity",
  "mcp",
  "bitcoin",
  "security",
  "education",
  "business",
  "other",
] as const;
export type DomainFilter = (typeof DOMAIN_KEYS)[number];

export interface CatalogueMeta {
  type: Exclude<TypeFilter, "all">;
  source: Exclude<SourceFilter, "all">;
  domains: Exclude<DomainFilter, "all">[];
  searchText: string;
}

/** Normalise les accents pour qu'une recherche « creation » trouve « création ». */
export function normaliseCatalogue(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("fr");
}

export function sourceForOutil(outil: Outil): Exclude<SourceFilter, "all"> {
  const url = (outil.githubUrl ?? "").toLocaleLowerCase("fr");
  if (url.includes("github.com/nousresearch/hermes-agent")) return "hermes";
  if (url.includes("github.com/anthropics/")) return "anthropic";
  if (url.includes("github.com/openai/")) return "openai";
  if (url.includes("github.com/vercel-labs/")) return "vercel";
  if (url.includes("github.com/kiveclair/")) return "kiveclair";
  return "community";
}

const DOMAIN_RULES: Array<{
  key: Exclude<DomainFilter, "all" | "other">;
  pattern: RegExp;
}> = [
  {
    key: "ai-agents",
    pattern: /\b(ai|ia|llm|agent|multi-agent|codex|claude|anthropic|openai|ollama|grok|litellm|modeles?)\b/,
  },
  {
    key: "development",
    pattern: /\b(code|coding|develop|frontend|javascript|typescript|python|rust|golang|java|git|cli|react|web)\b/,
  },
  {
    key: "devops",
    pattern: /\b(docker|devops|infrastructure|compose|deploy|deployment|polling|monitoring|cron|watchers|containers?)\b/,
  },
  {
    key: "creative",
    pattern: /\b(design|ux|illustration|image|video|audio|podcast|diagramme|svg|visualisation|animation|creation|3d|streaming)\b/,
  },
  {
    key: "research",
    pattern: /\b(recherche|search|web|actualite|veille|osint|domain|dns|forensics?|evidence|knowledge|transcription)\b/,
  },
  {
    key: "productivity",
    pattern: /\b(productivite|documents?|docx|pdf|office|notes?|bureautique|fichiers?|calendar|crm|erp|marketing|seo)\b/,
  },
  {
    key: "mcp",
    pattern: /\bmcp\b|\b(api|apis|tools?|integrations?|interop)\b/,
  },
  {
    key: "bitcoin",
    pattern: /\b(bitcoin|lightning|sats?|btcpay|paiement)\b/,
  },
  {
    key: "security",
    pattern: /\b(securite|security|auth|sandbox|forensics?|supply-chain|password|mots-de-passe|2fa|ssl|whois|licence)\b/,
  },
  {
    key: "education",
    pattern: /\b(education|educatif|lms|moodle|academy|cours|formation|pedagog|diagramme)\b/,
  },
  {
    key: "business",
    pattern: /\b(entrepreneuriat|business|e-commerce|commerce|finance|erp|crm|marketing|publication)\b/,
  },
];

export function metadataForOutil(outil: Outil): CatalogueMeta {
  const type: CatalogueMeta["type"] = outil.type === "agent" || outil.type === "skill" ? outil.type : "outil";
  const source = sourceForOutil(outil);
  const sourceSearch = source === "hermes" ? "hermes nous research" : source;
  const rawText = [outil.nom, outil.description ?? "", ...(outil.tags ?? []), outil.langage ?? "", outil.licence ?? ""].join(" ");
  const searchText = normaliseCatalogue(`${rawText} ${sourceSearch}`);
  const domains = DOMAIN_RULES.filter(({ pattern }) => pattern.test(searchText)).map(({ key }) => key);

  return {
    type,
    source,
    domains: domains.length > 0 ? domains : ["other"],
    searchText,
  };
}
