import test from "node:test";
import assert from "node:assert/strict";
import { articlePublicationErrors, isArticleCoverImage, hasArticleHttpsLink } from "./article-publication.mjs";

test("une couverture HTTPS et une source Markdown HTTPS rendent l’article publiable", () => {
  assert.equal(isArticleCoverImage("https://media.kiveclair.com/images/articles/couverture.png"), true);
  assert.equal(hasArticleHttpsLink("Voir [la source](https://example.org/source)."), true);
  assert.deepEqual(articlePublicationErrors({ coverImage: "https://media.kiveclair.com/images/articles/couverture.png", contenu: "Voir [la source](https://example.org/source)." }), []);
});

test("un asset Media local sûr est accepté comme couverture", () => {
  assert.equal(isArticleCoverImage("/images/articles/couverture-ia.png"), true);
});

test("la publication refuse couverture dangereuse, couverture absente ou contenu sans lien", () => {
  assert.equal(isArticleCoverImage("javascript:alert(1)"), false);
  assert.equal(isArticleCoverImage("/images/../.env"), false);
  assert.equal(hasArticleHttpsLink("Texte documenté sans URL."), false);
  assert.deepEqual(articlePublicationErrors({ coverImage: "", contenu: "Texte documenté sans URL." }), [
    "IMAGE_COUVERTURE_REQUISE",
    "LIEN_HTTPS_REQUIS",
  ]);
});
