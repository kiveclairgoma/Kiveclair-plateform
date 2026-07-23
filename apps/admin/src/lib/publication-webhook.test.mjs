import test from "node:test";
import assert from "node:assert/strict";
import {
  buildPublicationEvent,
  dispatchPublicationWebhook,
  validPublicationWebhookUrl,
} from "./publication-webhook.ts";
import { verifyN8nSignature } from "./n8n-auth.ts";

const actor = { id: 7, role: "lead" };

test("une approbation sociale planifiée produit le contrat n8n versionné", () => {
  const event = buildPublicationEvent({
    kind: "socialDraft",
    actor,
    occurredAt: new Date("2026-07-21T16:00:00.000Z"),
    scheduledAt: new Date("2026-07-22T09:00:00.000Z"),
    row: {
      id: 42,
      version: 3,
      statut: "approved",
      plateforme: "linkedin",
      texte: "Construire avec l’open source depuis Goma.",
    },
    asset: {
      url: "https://cdn.kiveclair.org/media/open-source.png",
      altText: "Atelier open source Kiveclair",
      type: "image",
    },
  });

  assert.equal(event.eventType, "social.draft.approved.v1");
  assert.equal(event.eventVersion, 1);
  assert.equal(event.idempotencyKey, "socialDraft:42:v3:linkedin");
  assert.equal(event.correlationId, "social-draft-42-v3-linkedin");
  assert.deepEqual(event.actor, { id: 7, role: "lead", scope: "media" });
  assert.deepEqual(event.resource, {
    type: "socialDraft",
    id: 42,
    version: 3,
    status: "approved",
  });
  assert.equal(event.publication.mode, "schedule");
  assert.equal(event.publication.scheduledAt, "2026-07-22T09:00:00.000Z");
  assert.equal(event.publication.platform, "linkedin");
  assert.deepEqual(event.publication.media, [{
    url: "https://cdn.kiveclair.org/media/open-source.png",
    altText: "Atelier open source Kiveclair",
  }]);
  assert.deepEqual(event.publication.settings, { linkedinCarousel: false });
});

test("un brouillon social sans date future reste un draft Postiz", () => {
  const event = buildPublicationEvent({
    kind: "socialDraft",
    actor: { id: 8, role: "admin" },
    occurredAt: new Date("2026-07-21T16:00:00.000Z"),
    scheduledAt: new Date("2026-07-20T09:00:00.000Z"),
    row: {
      id: 43,
      version: null,
      statut: "approved",
      plateforme: "instagram",
      texte: "L’IA utile, expliquée sans jargon.",
    },
    asset: null,
  });

  assert.equal(event.idempotencyKey, "socialDraft:43:v1:instagram");
  assert.equal(event.publication.mode, "draft");
  assert.equal(event.publication.scheduledAt, null);
  assert.deepEqual(event.publication.settings, { instagramPostType: "post" });
  assert.deepEqual(event.publication.media, []);
});

test("une plateforme sociale inconnue est refusée avant création de l’outbox", () => {
  assert.throws(() => buildPublicationEvent({
    kind: "socialDraft",
    actor,
    occurredAt: new Date("2026-07-21T16:00:00.000Z"),
    scheduledAt: null,
    row: {
      id: 44,
      version: 1,
      statut: "approved",
      plateforme: "tiktok",
      texte: "Test",
    },
    asset: null,
  }), /PLATFORM_UNSUPPORTED/);
});

test("une approbation article produit un événement dédié et idempotent", () => {
  const event = buildPublicationEvent({
    kind: "articleDraft",
    actor: { id: 9, role: "hq" },
    occurredAt: new Date("2026-07-21T16:00:00.000Z"),
    scheduledAt: new Date("2026-07-23T08:30:00.000Z"),
    row: {
      id: 12,
      version: 2,
      statut: "approved",
      sourceArticleId: 5,
      langue: "fr",
      titre: "L’open source au service de Goma",
      slug: "open-source-goma",
      contenuMarkdown: "# Construire ensemble",
      metaTitre: "Open source à Goma",
      metaDesc: "Pourquoi les communautés locales construisent avec le libre.",
    },
  });

  assert.equal(event.eventType, "article.draft.approved.v1");
  assert.equal(event.idempotencyKey, "articleDraft:12:v2:fr");
  assert.deepEqual(event.resource, {
    type: "articleDraft",
    id: 12,
    version: 2,
    status: "approved",
  });
  assert.deepEqual(event.article, {
    sourceArticleId: 5,
    language: "fr",
    title: "L’open source au service de Goma",
    slug: "open-source-goma",
    markdown: "# Construire ensemble",
    metaTitle: "Open source à Goma",
    metaDescription: "Pourquoi les communautés locales construisent avec le libre.",
    mode: "schedule",
    scheduledAt: "2026-07-23T08:30:00.000Z",
  });
});

test("les webhooks de production exigent HTTPS", () => {
  assert.equal(validPublicationWebhookUrl("https://n8n.kiveclair.org/webhook/publication"), true);
  assert.equal(validPublicationWebhookUrl("http://n8n.kiveclair.org/webhook/publication"), false);
  assert.equal(validPublicationWebhookUrl("http://localhost:5678/webhook/publication"), true);
  assert.equal(validPublicationWebhookUrl("not-an-url"), false);
});

test("le dispatch envoie le corps exact avec HMAC et clé d’idempotence", async () => {
  const event = buildPublicationEvent({
    kind: "socialDraft",
    actor,
    occurredAt: new Date("2026-07-21T16:00:00.000Z"),
    scheduledAt: null,
    row: {
      id: 45,
      version: 1,
      statut: "approved",
      plateforme: "x",
      texte: "Le libre se construit en communauté.",
    },
    asset: null,
  });
  let captured;
  const result = await dispatchPublicationWebhook({
    event,
    webhookUrl: "https://n8n.kiveclair.org/webhook/publication",
    secret: "secret-test-publication",
    fetchImpl: async (url, init) => {
      captured = { url, init };
      return new Response("accepted", { status: 202 });
    },
  });

  assert.deepEqual(result, { configured: true, accepted: true, statusCode: 202 });
  assert.equal(captured.url, "https://n8n.kiveclair.org/webhook/publication");
  assert.equal(captured.init.method, "POST");
  assert.equal(captured.init.headers["idempotency-key"], event.idempotencyKey);
  const timestamp = captured.init.headers["x-kiveclair-timestamp"];
  const signature = captured.init.headers["x-kiveclair-signature"];
  assert.equal(verifyN8nSignature(captured.init.body, timestamp, signature, "secret-test-publication"), true);
  assert.deepEqual(JSON.parse(captured.init.body), event);
});

test("une configuration absente laisse l’événement en attente sans appel réseau", async () => {
  let called = false;
  const result = await dispatchPublicationWebhook({
    event: { eventType: "article.draft.approved.v1", idempotencyKey: "articleDraft:1:v1:fr" },
    webhookUrl: "",
    secret: "",
    fetchImpl: async () => {
      called = true;
      return new Response(null, { status: 202 });
    },
  });
  assert.equal(called, false);
  assert.deepEqual(result, { configured: false, accepted: false, error: "WEBHOOK_NOT_CONFIGURED" });
});
