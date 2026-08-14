import type { APIRoute } from "astro";
import { getPublicArticles } from "../lib/content-source";

export const GET: APIRoute = async () => {
  const { rows: articles } = await getPublicArticles();
  const baseUrl = "https://media.kiveclair.com";

  const staticPages = [
    "",
    "/veille",
    "/en",
    "/en/veille"
  ];

  const articlePages = articles.map(
    (a) => `/article/${a.slug}`
  );
  const articlePagesEn = articles.map(
    (a) => `/en/article/${a.slug}`
  );

  const allPages = [...staticPages, ...articlePages, ...articlePagesEn];

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  ${allPages
    .map(
      (path) => `
  <url>
    <loc>${baseUrl}${path}</loc>
    <changefreq>daily</changefreq>
    <priority>${path === "" ? "1.0" : path.startsWith("/article") ? "0.8" : "0.5"}</priority>
  </url>`
    )
    .join("")}
</urlset>`;

  return new Response(xml, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
};
