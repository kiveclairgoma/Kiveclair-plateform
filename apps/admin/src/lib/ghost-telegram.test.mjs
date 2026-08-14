import assert from "node:assert/strict";
import test from "node:test";
import { hasExactSourceLink } from "./ghost-admin.ts";
import { parseArticleTelegramCommand } from "./article-command.ts";

test("le lien source Ghost doit correspondre exactement à l’URL primaire", () => {
  const source = "https://example.org/source?x=1&y=2";

  assert.equal(
    hasExactSourceLink('<p><a href="https://example.org/source?x=1&amp;y=2">Source</a></p>', source),
    true,
  );
  assert.equal(hasExactSourceLink('<a href="https://example.org/source.evil">Source</a>', source), false);
  assert.equal(hasExactSourceLink('<a href="https://example.org/source/extra">Source</a>', source), false);
  assert.equal(hasExactSourceLink('<script><a href="https://example.org/source?x=1&amp;y=2">caché</a></script>', source), false);
});

test("la publication directe Telegram est refusée au profit d’une approbation explicite", () => {
  const result = parseArticleTelegramCommand("/article publier Un sujet vérifiable | https://example.org/source");
  assert.equal(result.command, null);
  assert.match(result.error ?? "", /publication directe est désactivée/i);
});
