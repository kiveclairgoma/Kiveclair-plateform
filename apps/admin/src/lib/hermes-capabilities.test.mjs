import assert from "node:assert/strict";
import test from "node:test";
import {
  AGENTIC_CAPABILITY_NAMES,
  ArtifactStore,
  normalizeReadRequest,
  normalizePersistRequest,
  normalizeDistributeRequest,
  groundAgenticContent,
  hasExplicitDistributionIntent,
  runAgenticToolLoop,
} from "./hermes-capabilities.ts";

test("Oip expose exactement quatre capacités universelles", () => {
  assert.deepEqual(AGENTIC_CAPABILITY_NAMES, ["read", "create", "persist", "distribute"]);
});

test("la lecture URL refuse localhost, IP privées et protocoles non HTTPS", () => {
  assert.throws(() => normalizeReadRequest({ source: "url", target: "http://example.com" }), /READ_URL_HTTPS_REQUIRED/);
  assert.throws(() => normalizeReadRequest({ source: "url", target: "https://127.0.0.1/admin" }), /READ_URL_PRIVATE_HOST/);
  assert.throws(() => normalizeReadRequest({ source: "url", target: "https://localhost/admin" }), /READ_URL_PRIVATE_HOST/);
  assert.equal(normalizeReadRequest({ source: "url", target: "https://example.com/article" }).target, "https://example.com/article");
});

test("la lecture web accepte une recherche générale sans créer un outil métier", () => {
  assert.deepEqual(normalizeReadRequest({ source: "web", target: "marché IA PME Goma RDC", limit: 8 }), {
    source: "web", target: "marché IA PME Goma RDC", query: "", limit: 8,
  });
});

test("la lecture base autorise la cible finances contrôlée", () => {
  assert.equal(normalizeReadRequest({ source: "database", target: "finances" }).target, "finances");
  assert.equal(normalizeReadRequest({ source: "database", target: "article_drafts" }).target, "article_drafts");
});

test("la lecture code bloque toute sortie du dépôt et les fichiers secrets", () => {
  assert.throws(() => normalizeReadRequest({ source: "code", target: "../../.env" }), /READ_CODE_PATH_FORBIDDEN/);
  assert.throws(() => normalizeReadRequest({ source: "code", target: "apps\/admin\/.env" }), /READ_CODE_SECRET_FORBIDDEN/);
  assert.equal(normalizeReadRequest({ source: "code", target: "apps/admin/src/lib/agents.ts", limit: 40 }).limit, 40);
});

test("la persistance reste une collection allowlistée, jamais du SQL libre", () => {
  assert.equal(normalizePersistRequest({ collection: "task", title: "Préparer le cours IA", content: "Plan détaillé" }).collection, "task");
  assert.throws(() => normalizePersistRequest({ collection: "sql", content: "DROP TABLE membre" }), /PERSIST_COLLECTION_FORBIDDEN/);
});

test("la diffusion exige un canal et un mode explicites", () => {
  assert.deepEqual(normalizeDistributeRequest({ channel: "telegram", mode: "send", content: "Rapport prêt" }), {
    channel: "telegram", mode: "send", content: "Rapport prêt", artifactId: null, targets: [], scheduledAt: null,
  });
  assert.deepEqual(
    normalizeDistributeRequest({ channel: "postiz", mode: "draft", content: "Annonce", targets: ["facebook", "linkedin"] }).targets,
    ["facebook", "linkedin"],
  );
  assert.throws(() => normalizeDistributeRequest({ channel: "email", mode: "send", content: "x" }), /DISTRIBUTE_CHANNEL_FORBIDDEN/);
  assert.throws(() => normalizeDistributeRequest({ channel: "telegram", mode: "publish", content: "x" }), /DISTRIBUTE_MODE_FORBIDDEN/);
  assert.throws(() => normalizeDistributeRequest({ channel: "postiz", mode: "send", content: "x" }), /DISTRIBUTE_MODE_FORBIDDEN/);
  assert.equal(normalizeDistributeRequest({ channel: "postiz", mode: "schedule", content: "x", scheduledAt: "2026-08-01T10:00:00.000Z" }).mode, "schedule");
});

test("un artefact créé pendant un run peut être persisté puis diffusé par identifiant", () => {
  const store = new ArtifactStore();
  const artifact = store.create({ kind: "course", title: "IA pratique à Goma", content: "Module 1", format: "markdown" });
  assert.match(artifact.id, /^artifact-/);
  assert.equal(store.get(artifact.id)?.content, "Module 1");
});

test("la boucle agentique enchaîne plusieurs capacités avant de répondre", async () => {
  const executed = [];
  const completions = [
    { content: "", toolCalls: [{ id: "1", name: "create", arguments: "{\"title\":\"Cours\"}" }], metrics: { latencyMs: 10 } },
    { content: "", toolCalls: [{ id: "2", name: "persist", arguments: "{\"artifactId\":\"artifact-1\"}" }], metrics: { latencyMs: 12 } },
    { content: "Cours créé et sauvegardé.", toolCalls: [], metrics: { latencyMs: 8 } },
  ];
  const result = await runAgenticToolLoop({
    messages: [{ role: "user", content: "Prépare et sauvegarde un cours" }],
    toolNames: AGENTIC_CAPABILITY_NAMES,
    complete: async () => completions.shift(),
    execute: async (name) => { executed.push(name); return { ok: true }; },
  });
  assert.deepEqual(executed, ["create", "persist"]);
  assert.equal(result.content, "Cours créé et sauvegardé.");
  assert.equal(result.rounds, 3);
});

test("la boucle produit une synthèse finale sans outil quand la limite est atteinte", async () => {
  let executions = 0;
  const result = await runAgenticToolLoop({
    messages: [{ role: "user", content: "Mission longue" }],
    toolNames: ["read"],
    maxRounds: 2,
    complete: async (_messages, tools) => tools.length
      ? { content: "", toolCalls: [{ id: `r${executions}`, name: "read", arguments: "{}" }], metrics: {} }
      : { content: "Synthèse bornée", toolCalls: [], metrics: {} },
    execute: async () => { executions += 1; return { ok: true }; },
  });
  assert.equal(executions, 2);
  assert.equal(result.content, "Synthèse bornée");
  assert.equal(result.rounds, 3);
});

test("une réponse LLM ne peut pas promouvoir un brouillon Postiz en publication", () => {
  const content = groundAgenticContent("Le post a été publié.", [{
    tool: "distribute", ok: true, result: { channel: "postiz", status: "needs_approval", published: false, drafts: [{ id: 12 }] },
  }]);
  assert.match(content, /brouillon Postiz #12/i);
  assert.match(content, /approbation/i);
  assert.doesNotMatch(content, /a été publié/);
});

test("une diffusion exige une intention explicite dans l’instruction humaine", () => {
  assert.equal(hasExplicitDistributionIntent("Analyse ce marché et rédige un cours"), false);
  assert.equal(hasExplicitDistributionIntent("Prépare un brouillon Postiz pour Facebook"), true);
  assert.equal(hasExplicitDistributionIntent("Envoie ce rapport sur Telegram"), true);
});
