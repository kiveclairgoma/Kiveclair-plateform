/**
 * /sitemap.xml — community.kiveclair.com
 *
 * Espace entièrement statique : les huit routes publiques FR + EN.
 */
import type { APIRoute } from "astro";
import { renderSitemap, sitemapResponse } from "../../../../packages/design-system/src/sitemap";
import type { SitemapEntry } from "../../../../packages/design-system/src/sitemap";

export const prerender = false;

const SITE = "https://community.kiveclair.com";
const ROUTES = [
  "/",
  "/rejoindre",
  "/task-forces",
  "/devenir-partenaire",
  "/en",
  "/en/rejoindre",
  "/en/task-forces",
  "/en/devenir-partenaire",
];

export const GET: APIRoute = () => {
  const entries: SitemapEntry[] = ROUTES.map((path) => ({
    path,
    changefreq: "monthly",
    priority: path === "/" || path === "/en" ? 1.0 : 0.7,
  }));

  return sitemapResponse(renderSitemap({ site: SITE, entries }));
};
