/**
 * /sitemap.xml — site principal (kiveclair.com).
 *
 * Routes dérivées du système de fichiers au build : toute nouvelle page
 * `src/pages/**\/*.astro` est déclarée automatiquement, sans maintenance.
 * Les alternances hreflang FR ⇄ EN ne sont émises que si les deux versions
 * existent réellement.
 */
import type { APIRoute } from "astro";
import { renderSitemap, routesFromGlob, sitemapResponse } from "../../../../packages/design-system/src/sitemap";
import type { SitemapEntry } from "../../../../packages/design-system/src/sitemap";

export const prerender = true;

const pages = import.meta.glob("/src/pages/**/*.astro");

export const GET: APIRoute = () => {
  const site = "https://kiveclair.com";
  const entries: SitemapEntry[] = routesFromGlob(pages).map((path) => ({
    path,
    changefreq: path === "/" || path === "/en" ? "weekly" : "monthly",
    priority: path === "/" || path === "/en" ? 1.0 : 0.8,
  }));

  // Le site statique est construit en `build.format: "directory"` :
  // les URL servies portent un slash final, comme la balise canonique.
  return sitemapResponse(renderSitemap({ site, entries, trailingSlash: true }));
};
