// Helpers i18n légers pour l'Open Hub Kiveclair — aucune dépendance externe.
// Calqué sur la vitrine (apps/vitrine/src/i18n/utils.ts).
import { ui, defaultLang, type Lang } from "./ui";
export type { Lang } from "./ui";

/**
 * Lit une valeur du dictionnaire par clé (notation pointée).
 * Ex: t("fr", "nav.outils") -> "Outils"
 *     t("en", "hero.title")  -> "Community tools & skills"
 * Retourne `undefined` si la clé n'existe pas.
 */
export function t(lang: Lang, key: string): unknown {
  const dict = (ui[lang] ?? ui[defaultLang]) as Record<string, unknown>;
  return key.split(".").reduce<unknown>((acc, part) => {
    if (acc && typeof acc === "object" && part in (acc as Record<string, unknown>)) {
      return (acc as Record<string, unknown>)[part];
    }
    return undefined;
  }, dict);
}

/**
 * Détermine la langue à partir de la requête (côté serveur / SSR).
 * Toute URL commençant par /en est considérée comme anglaise.
 * Le français reste la langue par défaut (racine).
 */
export function getLang(request?: Request): Lang {
  if (request?.url) {
    try {
      const url = new URL(request.url);
      if (url.pathname.startsWith("/en")) return "en";
    } catch {
      // ignore les URL invalides -> fallback défaut
    }
  }
  return defaultLang;
}
