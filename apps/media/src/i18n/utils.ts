// Helpers i18n légers pour l'espace Media Kiveclair — aucune dépendance externe.
// Copie exacte du helper de la vitrine.
import { ui, defaultLang, type Lang } from "./ui";

/**
 * Lit une valeur du dictionnaire par clé (notation pointée).
 * Ex: t("fr", "nav.accueil") -> "Accueil"
 *     t("en", "home")         -> {...objet...}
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
