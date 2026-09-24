/**
 * sitemap.ts — Génération de `sitemap.xml` pour les espaces Kiveclair.
 *
 * Chaque app expose une route `src/pages/sitemap.xml.ts` qui construit la liste
 * de ses URL (routes statiques + contenu publié en base) puis appelle
 * `renderSitemap()`. Les alternances FR ⇄ EN ne sont émises que si les deux
 * versions existent réellement — jamais d'URL fantôme déclarée à Google.
 *
 * Référence : https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap
 */

export interface SitemapEntry {
  /** Chemin absolu depuis la racine du site, ex. `/piliers/bitcoin`. */
  path: string;
  /** Date de dernière modification (ISO 8601). */
  lastmod?: string;
  changefreq?: "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never";
  priority?: number;
}

/** Échappe les caractères réservés du XML. */
function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** Normalise un chemin : toujours commençant par `/`, sans slash final. */
export function normalizePath(path: string): string {
  const p = path.split("?")[0].split("#")[0];
  const withSlash = p.startsWith("/") ? p : `/${p}`;
  return withSlash.length > 1 ? withSlash.replace(/\/+$/, "") : "/";
}

/** Pendant EN d'un chemin FR, et inversement (convention Kiveclair : EN sous /en). */
export function counterpart(path: string): string {
  const p = normalizePath(path);
  if (p === "/en") return "/";
  if (p.startsWith("/en/")) return p.slice(3);
  return p === "/" ? "/en" : `/en${p}`;
}

/**
 * Sérialise un sitemap.
 *
 * @param site     Racine du site (ex. `https://kiveclair.com`).
 * @param entries  URL à déclarer.
 * @param bilingual Émet les alternances `hreflang` FR/EN + `x-default`
 *                  lorsque les deux versions sont présentes dans `entries`.
 * @param trailingSlash Doit refléter le format d'URL réellement servi.
 *                  Un site statique en `build.format: "directory"` sert
 *                  `/piliers/bitcoin/` ; une app SSR sert `/piliers/bitcoin`.
 *                  Un écart entre le sitemap et la balise `canonical` envoie
 *                  deux signaux contradictoires à Google.
 */
export function renderSitemap(opts: {
  site: string;
  entries: SitemapEntry[];
  bilingual?: boolean;
  trailingSlash?: boolean;
}): string {
  const { site, entries, bilingual = true, trailingSlash = false } = opts;
  const base = site.replace(/\/$/, "");
  const present = new Set(entries.map((e) => normalizePath(e.path)));

  /** Construit l'URL absolue en respectant le format de sortie du site. */
  const urlFor = (path: string): string => {
    const p = normalizePath(path);
    if (p === "/") return `${base}/`;
    return `${base}${p}${trailingSlash ? "/" : ""}`;
  };

  // Déduplication : la première occurrence gagne.
  const seen = new Set<string>();
  const unique = entries.filter((e) => {
    const p = normalizePath(e.path);
    if (seen.has(p)) return false;
    seen.add(p);
    return true;
  });

  const urls = unique.map((entry) => {
    const path = normalizePath(entry.path);
    const lines: string[] = [`    <loc>${esc(urlFor(path))}</loc>`];

    if (bilingual) {
      const other = counterpart(path);
      if (present.has(other)) {
        const frPath = path.startsWith("/en") ? other : path;
        const enPath = path.startsWith("/en") ? path : other;
        lines.push(
          `    <xhtml:link rel="alternate" hreflang="fr" href="${esc(urlFor(frPath))}"/>`,
          `    <xhtml:link rel="alternate" hreflang="en" href="${esc(urlFor(enPath))}"/>`,
          `    <xhtml:link rel="alternate" hreflang="x-default" href="${esc(urlFor(frPath))}"/>`,
        );
      }
    }

    if (entry.lastmod) lines.push(`    <lastmod>${esc(entry.lastmod)}</lastmod>`);
    if (entry.changefreq) lines.push(`    <changefreq>${entry.changefreq}</changefreq>`);
    if (typeof entry.priority === "number") {
      lines.push(`    <priority>${entry.priority.toFixed(1)}</priority>`);
    }

    return `  <url>\n${lines.join("\n")}\n  </url>`;
  });

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"',
    '        xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ...urls,
    "</urlset>",
    "",
  ].join("\n");
}

/** Réponse HTTP standard pour un sitemap. */
export function sitemapResponse(xml: string): Response {
  return new Response(xml, {
    headers: {
      "content-type": "application/xml; charset=utf-8",
      "cache-control": "public, max-age=3600, s-maxage=3600",
    },
  });
}

/**
 * Convertit le résultat d'un `import.meta.glob('/src/pages/**\/*.astro')`
 * en liste de routes, en écartant les routes dynamiques (`[slug]`).
 */
export function routesFromGlob(modules: Record<string, unknown>): string[] {
  return Object.keys(modules)
    .filter((file) => !file.includes("["))
    .map((file) => {
      let route = file.replace(/^.*\/src\/pages\//, "/").replace(/\.astro$/, "");
      route = route.replace(/\/index$/, "");
      return route === "" ? "/" : route;
    })
    .sort();
}
