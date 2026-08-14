import assert from "node:assert/strict";
import test from "node:test";
import {
  buildGhostPostPayload,
  upsertGhostArticle,
} from "./ghost-admin.ts";

const article = {
  title: "Une actualité vérifiable",
  slug: "une-actualite-verifiable",
  html: '<p>Un contenu suffisamment long pour le test de publication.</p><p><a href="https://example.org/source">Source primaire</a></p>',
  sourceUrl: "https://example.org/source",
  excerpt: "Un chapô court.",
  featureImage: "https://media.kiveclair.com/images/articles/test.png",
  metaTitle: "Actualité vérifiable | Kiveclair",
  metaDescription: "Une description SEO vérifiable.",
  tags: ["IA", "IA"],
};

test("un article Ghost sans statut explicite reste un brouillon", () => {
  const payload = buildGhostPostPayload(article);

  assert.equal(payload.status, "draft");
  assert.equal("published_at" in payload, false);
  assert.deepEqual(payload.tags, [{ name: "IA" }]);
  assert.equal(payload.meta_title, "Actualité vérifiable | Kiveclair");
  assert.equal(payload.og_image, payload.feature_image);
  assert.equal(payload.canonical_url, "https://media.kiveclair.com/article/une-actualite-verifiable");
});

test("la publication Ghost exige un statut explicite", () => {
  const payload = buildGhostPostPayload({ ...article, status: "published" });

  assert.equal(payload.status, "published");
  assert.equal(typeof payload.published_at, "string");
});

test("la publication relit la version Ghost avant le PUT", async () => {
  const previousUrl = process.env.GHOST_URL;
  const previousKey = process.env.GHOST_ADMIN_API_KEY;
  const previousFetch = globalThis.fetch;
  const requests = [];
  process.env.GHOST_URL = "https://ghost.example";
  process.env.GHOST_ADMIN_API_KEY = `kid:${"a".repeat(64)}`;
  globalThis.fetch = async (url, init) => {
    requests.push({ url: String(url), init });
    if (requests.length === 1) {
      return new Response(JSON.stringify({
        posts: [{ id: "ghost-1", slug: article.slug, status: "draft", updated_at: "revision-1" }],
      }), { status: 200, headers: { "content-type": "application/json" } });
    }
    return new Response(JSON.stringify({
      posts: [{ id: "ghost-1", slug: article.slug, status: "published" }],
    }), { status: 200, headers: { "content-type": "application/json" } });
  };

  try {
    const { publishGhostArticle } = await import("./ghost-admin.ts");
    const result = await publishGhostArticle(article, "ghost-1");
    const payload = JSON.parse(requests[1].init.body).posts[0];
    assert.equal(result.status, "published");
    assert.equal(requests[0].init.method, "GET");
    assert.equal(requests[1].init.method, "PUT");
    assert.equal(payload.updated_at, "revision-1");
    assert.equal(payload.status, "published");
    assert.equal(payload.canonical_url, "https://media.kiveclair.com/article/une-actualite-verifiable");
  } finally {
    globalThis.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.GHOST_URL;
    else process.env.GHOST_URL = previousUrl;
    if (previousKey === undefined) delete process.env.GHOST_ADMIN_API_KEY;
    else process.env.GHOST_ADMIN_API_KEY = previousKey;
  }
});

test("un rejeu brouillon ne rétrograde pas un article Ghost déjà publié", async () => {
  const previousUrl = process.env.GHOST_URL;
  const previousKey = process.env.GHOST_ADMIN_API_KEY;
  const previousFetch = globalThis.fetch;
  const requests = [];
  process.env.GHOST_URL = "https://ghost.example";
  process.env.GHOST_ADMIN_API_KEY = `kid:${"a".repeat(64)}`;
  globalThis.fetch = async (url, init) => {
    requests.push({ url: String(url), init });
    return new Response(JSON.stringify({
      posts: [{ id: "ghost-published", slug: article.slug, status: "published", updated_at: "revision-live" }],
    }), { status: 200, headers: { "content-type": "application/json" } });
  };

  try {
    const result = await upsertGhostArticle({ ...article, status: "draft" });
    assert.equal(result.status, "published");
    assert.equal(result.created, false);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].init.method, "GET");
  } finally {
    globalThis.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.GHOST_URL;
    else process.env.GHOST_URL = previousUrl;
    if (previousKey === undefined) delete process.env.GHOST_ADMIN_API_KEY;
    else process.env.GHOST_ADMIN_API_KEY = previousKey;
  }
});

test("le payload Ghost neutralise aussi les URLs dangereuses non quotées", () => {
  const payload = buildGhostPostPayload({
    ...article,
    html: '<p>Contenu éditorial suffisamment long pour le contrôle de sécurité.</p><p><a href="https://example.org/source">Source</a> <a href=javascript:alert(1)>dangereux</a> <img src=data:image/svg+xml;base64,xxx></p>',
  });

  assert.doesNotMatch(payload.html, /(?:javascript|data|vbscript):/i);
});

test("la source primaire doit rester dans le HTML assaini", async () => {
  const previousUrl = process.env.GHOST_URL;
  const previousKey = process.env.GHOST_ADMIN_API_KEY;
  const previousFetch = globalThis.fetch;
  process.env.GHOST_URL = "https://ghost.example";
  process.env.GHOST_ADMIN_API_KEY = `kid:${"a".repeat(64)}`;
  globalThis.fetch = async () => new Response(JSON.stringify({ posts: [] }), {
    status: 404,
    headers: { "content-type": "application/json" },
  });

  try {
    await assert.rejects(
      () => upsertGhostArticle({
        ...article,
        html: '<script><a href="https://example.org/source">Source cachée</a></script><p>Contenu éditorial suffisamment long pour dépasser le seuil de validation HTML, mais sans lien primaire visible dans le document final.</p>',
      }),
      /GHOST_ARTICLE_SOURCE_REQUIRED/,
    );
  } finally {
    globalThis.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.GHOST_URL;
    else process.env.GHOST_URL = previousUrl;
    if (previousKey === undefined) delete process.env.GHOST_ADMIN_API_KEY;
    else process.env.GHOST_ADMIN_API_KEY = previousKey;
  }
});

test("la source primaire doit exister après sanitation, pas seulement dans le HTML brut", async () => {
  const previousUrl = process.env.GHOST_URL;
  const previousKey = process.env.GHOST_ADMIN_API_KEY;
  const previousFetch = globalThis.fetch;
  process.env.GHOST_URL = "https://ghost.example";
  process.env.GHOST_ADMIN_API_KEY = `kid:${"a".repeat(64)}`;
  globalThis.fetch = async () => new Response(JSON.stringify({ posts: [] }), {
    status: 404,
    headers: { "content-type": "application/json" },
  });

  try {
    await assert.rejects(
      () => upsertGhostArticle({
        ...article,
        sourceUrl: "https://example.org/source",
        html: '<script><a href="https://example.org/source">Source cachée</a></script><p>Contenu éditorial suffisamment long pour dépasser le seuil de validation HTML.</p><p><a href="https://example.org/other">Lien secondaire</a></p>',
      }),
      /GHOST_ARTICLE_SOURCE_REQUIRED/,
    );
  } finally {
    globalThis.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.GHOST_URL;
    else process.env.GHOST_URL = previousUrl;
    if (previousKey === undefined) delete process.env.GHOST_ADMIN_API_KEY;
    else process.env.GHOST_ADMIN_API_KEY = previousKey;
  }
});

test("les redirections HTTP Ghost Admin sont bloquées fail-closed", async () => {
  const previousUrl = process.env.GHOST_URL;
  const previousKey = process.env.GHOST_ADMIN_API_KEY;
  const previousFetch = globalThis.fetch;
  process.env.GHOST_URL = "https://ghost.example";
  process.env.GHOST_ADMIN_API_KEY = `kid:${"a".repeat(64)}`;
  globalThis.fetch = async () => new Response("", {
    status: 302,
    headers: { location: "https://evil.example/redirect" },
  });

  try {
    await assert.rejects(
      () => upsertGhostArticle(article),
      /GHOST_ADMIN_REDIRECT_BLOCKED/,
    );
  } finally {
    globalThis.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.GHOST_URL;
    else process.env.GHOST_URL = previousUrl;
    if (previousKey === undefined) delete process.env.GHOST_ADMIN_API_KEY;
    else process.env.GHOST_ADMIN_API_KEY = previousKey;
  }
});
