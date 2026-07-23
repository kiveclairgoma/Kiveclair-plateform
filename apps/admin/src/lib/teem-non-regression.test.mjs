import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import test from "node:test";

const critical = [
  "apps/admin/src/pages/api/internal/n8n.ts",
  "apps/admin/src/pages/api/internal/n8n/agent-command-result.ts",
  "apps/admin/src/pages/api/internal/n8n/agent-response.ts",
  "apps/admin/src/pages/api/internal/n8n/content-asset.ts",
  "apps/admin/src/pages/api/agents/chat.ts",
  "apps/admin/src/pages/api/agents/command.ts",
  "docs/n8n/postiz-workflow-config.example.json",
];

const teemViews = [
  "apps/admin/src/pages/index.astro",
  "apps/admin/src/pages/login.astro",
  "apps/admin/src/pages/agenda.astro",
  "apps/admin/src/pages/taches.astro",
  "apps/admin/src/pages/boite-a-idees.astro",
  "apps/admin/src/pages/documents.astro",
  "apps/admin/src/pages/equipe.astro",
  "apps/admin/src/pages/finances.astro",
  "apps/admin/src/pages/rapport.astro",
  "apps/admin/src/pages/profil.astro",
];

test("les routes HMAC n8n/Postiz et Agents critiques restent présentes", async () => {
  for (const path of critical) assert.equal((await stat(path)).isFile(), true, path);
});

test("les 10 vues Teem restent présentes dans l’Admin Astro", async () => {
  assert.equal(teemViews.length, 10);
  for (const path of teemViews) assert.equal((await stat(path)).isFile(), true, path);
});

test("le registre du centre contient toujours exactement 12 agents", async () => {
  const source = await readFile("apps/admin/src/lib/agents.ts", "utf8");
  const definitions = source.match(/cronjobId:\s*"[a-f0-9]+"/g) ?? [];
  assert.equal(definitions.length, 12);
});

test("la migration Teem ne recrée ni Supabase Auth ni magic-link", async () => {
  const paths = ["apps/admin/src/pages/api/teem/[operation].ts", "apps/admin/src/pages/api/teem/vault-reveal.ts"];
  for (const path of paths) {
    const source = (await readFile(path, "utf8")).toLowerCase();
    assert.equal(source.includes("supabase"), false, path);
    assert.equal(source.includes("magic-link"), false, path);
  }
});
