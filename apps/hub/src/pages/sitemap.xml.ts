/**
 * /sitemap.xml — hub.kiveclair.com
 *
 * Routes statiques + outils et skills publiés (`statut = approved`).
 */
import type { APIRoute } from "astro";
import { getOutilsApprouves, slugify } from "../lib/outils";
import {
  renderSitemap, sitemapResponse } from "../../../../packages/design-system/src/sitemap";
import type { SitemapEntry } from "../../../../packages/design-system/src/sitemap";

export const prerender = false;

const SITE = "https://hub.kiveclair.com";
const STATIC_ROUTES = ["/", "/soumettre", "/en", "/en/soumettre"];

export const GET: APIRoute = async () => {
  const entries: SitemapEntry[] = STATIC_ROUTES.map((path) => ({
    path,
    changefreq: "weekly",
    priority: path === "/" ? 1.0 : 0.6,
  }));

  try {
    const outils = await getOutilsApprouves();
    for (const o of outils) {
      entries.push({
        path: `/outils/${slugify(o.nom)}`,
        changefreq: "monthly",
        priority: 0.7,
      });
    }
  } catch {
    // Base indisponible : on sert le sitemap statique.
  }

  return sitemapResponse(renderSitemap({ site: SITE, entries }));
};
