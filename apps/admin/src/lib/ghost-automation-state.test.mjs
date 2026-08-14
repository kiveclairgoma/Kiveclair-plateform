import assert from "node:assert/strict";
import test from "node:test";
import {
  buildGhostAutomationOutput,
  withTelegramDelivery,
} from "./ghost-automation-state.mjs";

const generated = {
  article: {
    title: "Un article vérifiable",
    slug: "un-article-verifiable",
    html: '<p>Contenu éditorial suffisamment long pour la validation.</p><p><a href="https://example.org/source">Source</a></p>',
    excerpt: "Un chapô.",
    featureImage: "https://media.kiveclair.com/images/generated/hero_media.png",
    tags: ["IA"],
    status: "draft",
  },
  result: {
    id: "ghost-1",
    slug: "un-article-verifiable",
    status: "draft",
    url: "https://media.kiveclair.com/article/un-article-verifiable",
    created: true,
  },
  sourceUrl: "https://example.org/source",
  aiProvider: "test",
  aiModel: "test-model",
};

test("le run Ghost est publiable avant l'envoi du bouton Telegram", () => {
  const persisted = buildGhostAutomationOutput(generated);

  assert.equal(persisted.article.title, generated.article.title);
  assert.deepEqual(persisted.approval, { action: "pending", status: "draft" });
  assert.deepEqual(persisted.telegramDelivery, { delivered: false, pending: true });

  const finalized = withTelegramDelivery(persisted, { ok: true, messageId: 42 });
  assert.deepEqual(finalized.telegramDelivery, { delivered: true, messageId: 42 });
  assert.equal(finalized.article.slug, generated.article.slug);

  assert.deepEqual(
    withTelegramDelivery(persisted, { ok: true, messageId: null }).telegramDelivery,
    { delivered: false },
  );
});
