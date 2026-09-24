/**
 * /sitemap.xml — academy.kiveclair.com
 *
 * Routes statiques + parcours publiés (`statut = approved`).
 * Si la base est indisponible, seules les routes statiques sont servies :
 * un sitemap partiel vaut mieux qu'une erreur 500 pour Googlebot.
 */
import type { APIRoute } from "astro";
import { getParcours } from "../lib/catalogue";
import {
  renderSitemap, sitemapResponse } from "../../../../packages/design-system/src/sitemap";
import type { SitemapEntry } from "../../../../packages/design-system/src/sitemap";

export const prerender = false;

const SITE = "https://academy.kiveclair.com";
const STATIC_ROUTES = ["/", "/certifications", "/defi-21-jours", "/en"];

export const GET: APIRoute = async () => {
  const entries: SitemapEntry[] = STATIC_ROUTES.map((path) => ({
    path,
    changefreq: "weekly",
    priority: path === "/" ? 1.0 : 0.7,
  }));

  try {
    const parcours = await getParcours();
    for (const p of parcours) {
      entries.push({
        path: `/parcours/${p.slug}`,
        changefreq: "monthly",
        priority: 0.8,
      });
    }
  } catch {
    // Base indisponible : on sert le sitemap statique.
  }

  return sitemapResponse(renderSitemap({ site: SITE, entries }));
};
