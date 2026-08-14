import assert from "node:assert/strict";
import test from "node:test";
import { getGhostArticles, sanitizeGhostHtml } from "./ghost.ts";

test("une source Ghost non configurée échoue au lieu de devenir une liste vide", async () => {
  await assert.rejects(() => getGhostArticles(), /GHOST_SOURCE_NOT_CONFIGURED/);
});

test("le HTML Ghost public neutralise les URLs dangereuses quotées ou non", () => {
  const html = sanitizeGhostHtml(
    '<p>Contenu éditorial vérifiable avec <a href="https://example.org/source">source</a>.</p>' +
    '<a href=javascript:alert(1)>dangereux</a>' +
    '<img src=data:image/svg+xml;base64,xxx>' +
    '<a href="vbscript:msgbox(1)">dangereux</a>',
  );

  assert.doesNotMatch(html, /(?:javascript|data|vbscript):/i);
});
