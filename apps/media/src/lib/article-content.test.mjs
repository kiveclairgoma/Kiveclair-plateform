import assert from "node:assert/strict";
import test from "node:test";
import { extractArticleLinks, parseArticle, renderInlineMarkdown, stripMarkdown } from "./article-content.mjs";

test("les extraits retirent les marqueurs Markdown sans perdre le texte des liens", () => {
  assert.equal(
    stripMarkdown("## Comprendre\n\nUn **guide** vers [l’Academy](https://academy.kiveclair.com).", 120),
    "Comprendre Un guide vers l’Academy.",
  );
});

test("les extraits Ghost retirent les balises HTML sans perdre le texte éditorial", () => {
  assert.equal(
    stripMarkdown('<p>Un <strong>article</strong> fiable avec <a href="https://example.org">une source</a>.</p>', 120),
    "Un article fiable avec une source.",
  );
});

test("les liens internes restent dans l’onglet et les liens externes sont explicités", () => {
  const html = renderInlineMarkdown("[Academy](https://academy.kiveclair.com) et [Microsoft](https://microsoft.com)");
  assert.match(html, /href="https:\/\/academy\.kiveclair\.com" class="article-link"/);
  assert.doesNotMatch(html, /href="https:\/\/academy\.kiveclair\.com"[^>]*target=/);
  assert.match(html, /href="https:\/\/microsoft\.com" target="_blank" rel="noopener noreferrer"/);
});

test("le Markdown issu de la base est échappé avant rendu HTML", () => {
  const html = renderInlineMarkdown("<script>alert(1)</script> **important** [piège](javascript:alert(1))");
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /<strong>important<\/strong>/);
  assert.doesNotMatch(html, /href="javascript:/);
});

test("le parseur structure un chapô, des sous-titres et un bloc En bref", () => {
  const parsed = parseArticle("Chapô.\n\n### En bref\n- Point un\n- Point deux\n\n## Section\n\nUn paragraphe.");
  assert.equal(parsed.chapo?.type, "p");
  assert.deepEqual(parsed.enBref?.items, ["Point un", "Point deux"]);
  assert.ok(parsed.body.some((block) => block.type === "h2" && block.text === "Section"));
});

test("les sources HTTPS d'un article sont extraites, validées et dédupliquées", () => {
  const links = extractArticleLinks([
    "Voir [Microsoft GraphRAG](https://github.com/microsoft/graphrag).",
    "Puis [la documentation](https://github.com/microsoft/graphrag) et [un piège](javascript:alert(1)).",
    "Enfin [Kiveclair Academy](https://academy.kiveclair.com/).",
  ].join("\n\n"));

  assert.deepEqual(links, [
    { label: "Microsoft GraphRAG", url: "https://github.com/microsoft/graphrag", external: true },
    { label: "Kiveclair Academy", url: "https://academy.kiveclair.com/", external: false },
  ]);
});
