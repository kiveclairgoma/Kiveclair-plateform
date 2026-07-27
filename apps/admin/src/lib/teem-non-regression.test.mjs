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

function relativeLuminance(hex) {
  const channels = hex.match(/[a-f\d]{2}/gi).map((value) => Number.parseInt(value, 16) / 255);
  const [red, green, blue] = channels.map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return (0.2126 * red) + (0.7152 * green) + (0.0722 * blue);
}

function contrastRatio(foreground, background = "ffffff") {
  const light = Math.max(relativeLuminance(foreground), relativeLuminance(background));
  const dark = Math.min(relativeLuminance(foreground), relativeLuminance(background));
  return (light + 0.05) / (dark + 0.05);
}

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

test("l’Admin démarre en thème clair avec des couleurs de texte WCAG AAA", async () => {
  const layout = await readFile("apps/admin/src/layouts/Admin.astro", "utf8");
  const login = await readFile("apps/admin/src/pages/login.astro", "utf8");
  const styles = await readFile("packages/design-system/styles/premium.css", "utf8");
  const agents = await readFile("apps/admin/src/pages/agents/index.astro", "utf8");

  assert.doesNotMatch(layout, /<html lang="fr" class="dark">/);
  assert.doesNotMatch(login, /<html lang="fr" class="dark">/);
  assert.match(styles, /:root\s*{[\s\S]*--bg:\s*248 250 252;/);
  assert.match(styles, /--text:\s*17 24 39;/);
  assert.match(agents, /\.action-btn\{[^}]*background:rgb\(var\(--yellow\)\);color:#111827/);
  assert.match(agents, /\.action-btn\.secondary\{[^}]*background:rgb\(var\(--surface\)\);color:rgb\(var\(--text\)\)/);

  for (const color of ["111827", "374151", "654300", "005f50"]) {
    assert.ok(contrastRatio(color) >= 7, `${color} doit atteindre le niveau WCAG AAA sur blanc`);
  }
});

test("le compose production applique les migrations avant de démarrer l’Admin", async () => {
  const compose = await readFile("docker-compose.prod.yml", "utf8");
  const migrationImage = await readFile("packages/db/Dockerfile", "utf8");

  assert.match(compose, /migrate:[\s\S]*dockerfile: packages\/db\/Dockerfile/);
  assert.match(compose, /admin:[\s\S]*VAULT_ENCRYPTION_KEY:[\s\S]*migrate:[\s\S]*condition: service_completed_successfully/);
  assert.match(compose, /vault-key-init:[\s\S]*admin_secrets:\/vault/);
  assert.match(compose, /VAULT_ENCRYPTION_KEY_FILE: \/run\/vault\/vault\.key/);
  assert.match(compose, /admin_secrets:\/run\/vault:ro/);
  assert.match(compose, /vault-key-init:[\s\S]*condition: service_completed_successfully/);
  assert.match(migrationImage, /CMD \["pnpm", "migrate"\]/);
});

test("le layout expose le chat Hermes global via l’API serveur signée", async () => {
  const layout = await readFile("apps/admin/src/layouts/Admin.astro", "utf8");
  assert.match(layout, /id="global-chat-toggle"/);
  assert.match(layout, /id="global-chat-panel"/);
  assert.match(layout, /fetch\("\/api\/agents\/chat"/);
  assert.match(layout, /Hermes/);
});

test("les vues Teem conservent leurs interactions principales", async () => {
  const [tasks, agenda, team, dashboard] = await Promise.all([
    readFile("apps/admin/src/pages/taches.astro", "utf8"),
    readFile("apps/admin/src/pages/agenda.astro", "utf8"),
    readFile("apps/admin/src/pages/equipe.astro", "utf8"),
    readFile("apps/admin/src/pages/gestion.astro", "utf8"),
  ]);
  assert.match(tasks, /data-dropzone/);
  assert.match(tasks, /\/api\/teem\/task\.transition/);
  assert.match(tasks, /id="task-modal"/);
  assert.match(agenda, /id="calendar-grid"/);
  assert.match(agenda, /id="selected-day-events"/);
  assert.match(agenda, /id="event-modal"/);
  assert.match(agenda, /:global\(\.calendar-day\)/);
  assert.match(team, /id="invite-modal"/);
  assert.match(team, /rows: members/);
  assert.match(team, /member\.scopes\?\.length/);
  assert.match(team, /option value="hq"/);
  assert.match(team, /option value="admin"/);
  assert.match(team, /option value="lead"/);
  assert.match(dashboard, /Gouvernance interne/);
  assert.match(dashboard, /Gestion plateforme/);
});
