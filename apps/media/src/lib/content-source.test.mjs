import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const mediaData = readFileSync(new URL("./data.ts", import.meta.url), "utf8");
const contentSource = readFileSync(new URL("./content-source.ts", import.meta.url), "utf8");
const homePage = readFileSync(new URL("../pages/index.astro", import.meta.url), "utf8");
const homePageEn = readFileSync(new URL("../pages/en/index.astro", import.meta.url), "utf8");
const articlePage = readFileSync(new URL("../pages/article/[slug].astro", import.meta.url), "utf8");
const articlePageEn = readFileSync(new URL("../pages/en/article/[slug].astro", import.meta.url), "utf8");
const sitemap = readFileSync(new URL("../pages/sitemap.xml.ts", import.meta.url), "utf8");
const academyCatalogue = readFileSync(new URL("../../../academy/src/lib/catalogue.ts", import.meta.url), "utf8");

test("la couche PostgreSQL reste limitée aux lignes approved", () => {
  assert.doesNotMatch(mediaData, /getGhostArticles|getGhostArticleBySlug/);
  assert.match(mediaData, /export async function getPostgresArticles/);
  assert.match(mediaData, /export async function getPostgresArticleBySlug/);
  assert.match(mediaData, /and\(eq\(schema\.article\.slug, slug\), eq\(schema\.article\.statut, "approved"\)\)/);
  assert.match(mediaData, /const seedVeille: VeilleRow\[\] = \[\]/);
  assert.match(mediaData, /coverImage: string/);
});

test("BLOG_SOURCE sélectionne une seule source sans fusion ni import circulaire", () => {
  assert.match(contentSource, /function getBlogSource|export function getBlogSource/);
  assert.match(contentSource, /BLOG_SOURCE_REQUIRED/);
  assert.match(contentSource, /BLOG_SOURCE_INVALID/);
  assert.doesNotMatch(contentSource, /\?\.trim\(\)\.toLowerCase\(\) === "ghost" \? "ghost" : "postgres"/);
  assert.match(contentSource, /getGhostArticles/);
  assert.match(contentSource, /getPostgresArticles/);
  assert.match(contentSource, /getPostgresArticleBySlug/);
  assert.doesNotMatch(contentSource, /getArticles as getPostgresArticles|getArticleBySlug as getPostgresArticleBySlug/);
  assert.doesNotMatch(contentSource, /from ["']\.\/content-source["']/);
  assert.doesNotMatch(mediaData, /from ["']\.\/content-source["']/);
  assert.match(homePage, /from ["']\.\.\/lib\/content-source["']/);
  assert.match(homePageEn, /from ["']\.\.\/\.\.\/lib\/content-source["']/);
  assert.match(articlePage, /from ["']\.\.\/\.\.\/lib\/content-source["']/);
  assert.match(articlePageEn, /from ["']\.\.\/\.\.\/\.\.\/lib\/content-source["']/);
  assert.match(sitemap, /from ["']\.\.\/lib\/content-source["']/);
});

test("Academy masque les parcours non approuvés et n'affiche pas le seed en secours", () => {
  assert.match(academyCatalogue, /where\(eq\(parcours\.statut, "approved"\)\)/);
  assert.match(academyCatalogue, /and\(eq\(parcours\.slug, slug\), eq\(parcours\.statut, "approved"\)\)/);
  const publicFunctions = academyCatalogue.slice(academyCatalogue.indexOf("export async function getParcours"), academyCatalogue.indexOf("/** Labels lisibles"));
  assert.doesNotMatch(publicFunctions, /return SEED_PARCOURS|SEED_PARCOURS\.find/);
});
