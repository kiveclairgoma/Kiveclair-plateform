import assert from "node:assert/strict";
import test from "node:test";
import { renderAgentMarkdown } from "./agent-markdown.ts";

test("le Markdown Hermes colore le code et fournit un bouton de copie", () => {
  const html = renderAgentMarkdown("## Exemple\n\n```ts\nconst total: number = 3;\n```");
  assert.match(html, /<h2>/);
  assert.match(html, /hljs-keyword/);
  assert.match(html, /Copier le code/);
  assert.match(html, /data-copy-code/);
});

test("le Markdown Hermes neutralise HTML et URLs dangereuses", () => {
  const html = renderAgentMarkdown('<script>alert(1)</script>\n\n[x](javascript:alert(1))');
  assert.doesNotMatch(html, /<script>/);
  assert.doesNotMatch(html, /href="javascript:/);
  assert.match(html, /&lt;script&gt;/);
});
