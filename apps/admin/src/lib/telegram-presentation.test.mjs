import assert from "node:assert/strict";
import test from "node:test";
import { telegramHtmlFromMarkdown } from "./telegram-presentation.mjs";

test("le Markdown du moteur devient du HTML Telegram sûr et borné", () => {
  const rendered = telegramHtmlFromMarkdown("### Budget\n1. **Documents** : <aucun>\n[Source](https://example.com?a=1&b=2)");
  assert.match(rendered, /^<b>Budget<\/b>/);
  assert.match(rendered, /<b>Documents<\/b>/);
  assert.match(rendered, /&lt;aucun&gt;/);
  assert.match(rendered, /<a href="https:\/\/example\.com\?a=1&amp;b=2">Source<\/a>/);
  assert.ok(rendered.length <= 3900);
  assert.doesNotMatch(rendered, /\*\*|###/);
});

test("une réponse trop longue est tronquée avant la limite Telegram", () => {
  const rendered = telegramHtmlFromMarkdown(`**Rapport** ${"x".repeat(6_000)}`);
  assert.ok(rendered.length <= 3900);
  assert.match(rendered, /…$/);
});
