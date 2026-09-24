/**
 * /sitemap.xml — events.kiveclair.com
 *
 * Routes statiques + événements publiés + ressources meetup publiées.
 */
import type { APIRoute } from "astro";
import { getEvenements } from "../lib/data";
import { getRessources } from "../lib/ressources";
import {
  renderSitemap, sitemapResponse } from "../../../../packages/design-system/src/sitemap";
import type { SitemapEntry } from "../../../../packages/design-system/src/sitemap";

export const prerender = false;

const SITE = "https://events.kiveclair.com";
const STATIC_ROUTES = [
  "/",
  "/organiser",
  "/projets",
  "/proposer",
  "/ressources",
  "/en",
  "/en/projets",
  "/en/proposer",
  "/en/ressources",
];

export const GET: APIRoute = async () => {
  const entries: SitemapEntry[] = STATIC_ROUTES.map((path) => ({
    path,
    changefreq: "weekly",
    priority: path === "/" || path === "/en" ? 1.0 : 0.6,
  }));

  try {
    const { rows: evenements } = await getEvenements();
    for (const e of evenements) {
      entries.push({
        path: `/evenement/${e.id}`,
        changefreq: "weekly",
        priority: 0.8,
      });
    }
  } catch {
    // Base indisponible : on sert le sitemap statique.
  }

  try {
    const { rows: ressources } = await getRessources();
    for (const r of ressources) {
      entries.push({
        path: `/ressources/${r.slug}`,
        changefreq: "monthly",
        priority: 0.6,
      });
    }
  } catch {
    // Base indisponible : on sert le sitemap statique.
  }

  return sitemapResponse(renderSitemap({ site: SITE, entries }));
};
