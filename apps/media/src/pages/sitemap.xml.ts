/**
 * /sitemap.xml — media.kiveclair.com
 *
 * Routes statiques + articles publiés.
 * Le contenu éditorial est le principal actif de référencement de cet espace :
 * chaque article est déclaré individuellement, avec sa date de publication
 * (`lastmod`) et ses alternances FR ⇄ EN.
 *
 * Migration : l'ancienne version écrivait le XML à la main, sans `lastmod`
 * ni `hreflang`. Elle est remplacée par le rendu partagé du design system.
 */
import type { APIRoute } from "astro";
import { getPublicArticles } from "../lib/content-source";
import {
  renderSitemap, sitemapResponse } from "../../../../packages/design-system/src/sitemap";
import type { SitemapEntry } from "../../../../packages/design-system/src/sitemap";

export const prerender = false;

const SITE = "https://media.kiveclair.com";

export const GET: APIRoute = async () => {
  const entries: SitemapEntry[] = [
    { path: "/", changefreq: "daily", priority: 1.0 },
    { path: "/veille", changefreq: "daily", priority: 0.8 },
    { path: "/en", changefreq: "daily", priority: 1.0 },
    { path: "/en/veille", changefreq: "daily", priority: 0.8 },
  ];

  try {
    const { rows: articles } = await getPublicArticles();
    for (const a of articles) {
      const lastmod = a.datePub ? new Date(a.datePub).toISOString() : undefined;
      entries.push(
        { path: `/article/${a.slug}`, lastmod, changefreq: "monthly", priority: 0.8 },
        { path: `/en/article/${a.slug}`, lastmod, changefreq: "monthly", priority: 0.7 },
      );
    }
  } catch {
    // Base indisponible : on sert le sitemap statique.
  }

  return sitemapResponse(renderSitemap({ site: SITE, entries }));
};
