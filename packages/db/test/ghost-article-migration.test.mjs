import assert from "node:assert/strict";
import test from "node:test";
import {
  buildGhostPost,
  buildMigrationPlan,
  renderMarkdownToHtml,
  toPublicAssetUrl,
} from "../scripts/ghost-article-migration.mjs";

const validRow = {
  id: 42,
  titre: "Une actualité IA vérifiable",
  slug: "actualite-ia-verifiable",
  contenu: "Un premier paragraphe documenté.\n\n## En bref\n\n- Un point clé\n- [La source primaire](https://example.org/source)",
  categorie: "IA",
  cover_image: "/images/articles/actualite-ia-verifiable.png",
  auteur_id: 7,
  date_pub: "2026-08-12T10:00:00.000Z",
  statut: "approved",
};

test("le mapping Ghost conserve le slug et produit un brouillon SEO complet", () => {
  const post = buildGhostPost(validRow);

  assert.equal(post.slug, "actualite-ia-verifiable");
  assert.equal(post.status, "draft");
  assert.equal(post.feature_image, "https://media.kiveclair.com/images/articles/actualite-ia-verifiable.png");
  assert.equal(post.canonical_url, "https://media.kiveclair.com/article/actualite-ia-verifiable");
  assert.equal(post.meta_title, validRow.titre);
  assert.equal(post.og_image, post.feature_image);
  assert.deepEqual(post.tags, [{ name: "IA" }]);
  assert.match(post.html, /<h2>En bref<\/h2>/);
  assert.match(post.html, /href="https:\/\/example\.org\/source"/);
});

test("les chemins d’image locaux deviennent des URLs Media HTTPS sûres", () => {
  assert.equal(
    toPublicAssetUrl("/images/articles/couverture.png"),
    "https://media.kiveclair.com/images/articles/couverture.png",
  );
  assert.equal(toPublicAssetUrl("https://cdn.example/couverture.png"), "https://cdn.example/couverture.png");
  assert.throws(() => toPublicAssetUrl("javascript:alert(1)"), /MIGRATION_IMAGE_URL_INVALID/);
  assert.throws(() => toPublicAssetUrl("/images/../.env"), /MIGRATION_IMAGE_URL_INVALID/);
});

test("le plan refuse fail-closed les articles sans couverture ou source HTTPS", () => {
  const plan = buildMigrationPlan([
    validRow,
    { ...validRow, id: 43, slug: "sans-source", contenu: "Texte sans lien HTTPS.", cover_image: "/images/articles/sans-source.png" },
    { ...validRow, id: 44, slug: "sans-image", cover_image: "" },
  ]);

  assert.equal(plan.items.length, 1);
  assert.equal(plan.invalid.length, 2);
  assert.deepEqual(plan.invalid.map((item) => item.slug), ["sans-source", "sans-image"]);
  assert.match(plan.invalid[0].errors.join(","), /MIGRATION_SOURCE_REQUIRED/);
  assert.match(plan.invalid[1].errors.join(","), /MIGRATION_IMAGE_REQUIRED/);
});

test("le plan refuse les slugs source dupliqués avant tout apply", () => {
  const plan = buildMigrationPlan([validRow, { ...validRow, id: 43 }]);

  assert.equal(plan.items.length, 1);
  assert.equal(plan.invalid.length, 1);
  assert.equal(plan.invalid[0].sourceId, 43);
  assert.match(plan.invalid[0].errors.join(","), /MIGRATION_SLUG_DUPLICATE/);
});

test("le rendu Markdown échappe le HTML et neutralise les URLs dangereuses", () => {
  const html = renderMarkdownToHtml("<script>alert(1)</script> **important** [piège](javascript:alert(1))");

  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /<strong>important<\/strong>/);
  assert.doesNotMatch(html, /href="javascript:/);
});

test("le rendu Markdown produit des <figure> pour les images autonomes avec alt text", () => {
  const html = renderMarkdownToHtml(
    "![Participants en atelier](https://media.kiveclair.com/images/articles/meetup-0808/02.jpg)\n\nUn paragraphe après l'image.",
  );

  assert.match(html, /<figure><img src="https:\/\/media\.kiveclair\.com\/images\/articles\/meetup-0808\/02\.jpg" alt="Participants en atelier" loading="lazy" \/><figcaption>Participants en atelier<\/figcaption><\/figure>/);
  assert.match(html, /<p>Un paragraphe après l&#039;image\.<\/p>/);
  // Une image avec URL dangereuse est ignorée sans HTML injecté.
  const unsafe = renderMarkdownToHtml("![piège](javascript:alert(1))");
  assert.doesNotMatch(unsafe, /<img/);
});

test("le rendu Markdown conserve les bullets d'un heading « En bref » sans ligne vide", () => {
  const html = renderMarkdownToHtml(
    "### En bref\n- Point clé un\n- Point clé deux\n\n## Section suivante",
  );

  assert.match(html, /<h3>En bref<\/h3>/);
  assert.match(html, /<ul><li>Point clé un<\/li><li>Point clé deux<\/li><\/ul>/);
  assert.match(html, /<h2>Section suivante<\/h2>/);
});
