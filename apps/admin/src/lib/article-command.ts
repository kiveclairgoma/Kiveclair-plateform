export type ArticleTelegramMode = "draft" | "published";

export interface ArticleTelegramCommand {
  mode: ArticleTelegramMode;
  subject: string;
  sourceUrl: string;
}

export interface ArticleTelegramParseResult {
  command: ArticleTelegramCommand | null;
  error?: string;
}

const COMMAND_RE = /^\/article(?:@[a-z0-9_]+)?(?:\s+([\s\S]*))?$/i;

/**
 * Format: /article [brouillon|publier] sujet | https://source.example/article
 * La source est obligatoire afin d'éviter une génération éditoriale non vérifiable.
 */
export function parseArticleTelegramCommand(text: string): ArticleTelegramParseResult {
  const match = String(text ?? "").trim().match(COMMAND_RE);
  if (!match) return { command: null };
  const raw = String(match[1] ?? "").trim();
  if (!raw) return { command: null, error: "Format : /article brouillon Sujet | https://source.example" };

  const separator = raw.lastIndexOf("|");
  if (separator < 0) return { command: null, error: "Ajoute la source après | : /article brouillon Sujet | https://source.example" };
  const left = raw.slice(0, separator).trim();
  const sourceUrl = raw.slice(separator + 1).trim();
  if (!/^https:\/\//i.test(sourceUrl)) return { command: null, error: "La source doit être une URL HTTPS." };

  const modeMatch = left.match(/^(publier|publish|brouillon|draft)\s+/i);
  if (modeMatch && /publier|publish/i.test(modeMatch[1])) {
    return { command: null, error: "La publication directe est désactivée. Demande d’abord un brouillon, puis utilise le bouton de validation explicite." };
  }
  const subject = (modeMatch ? left.slice(modeMatch[0].length) : left).trim();
  if (subject.length < 8) return { command: null, error: "Le sujet doit contenir au moins 8 caractères." };
  if (subject.length > 240) return { command: null, error: "Le sujet est trop long (240 caractères maximum)." };

  try {
    const parsed = new URL(sourceUrl);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) throw new Error("invalid");
  } catch {
    return { command: null, error: "La source HTTPS est invalide." };
  }
  return { command: { mode: "draft", subject, sourceUrl } };
}
