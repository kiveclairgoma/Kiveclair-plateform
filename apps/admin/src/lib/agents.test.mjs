import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  AGENT_REGISTRY,
  allowedChatScopes,
  canAssignMemberRole,
  canControlAgent,
  rolePresentation,
  visibleAgents,
} from "./agents.ts";

test("le registre durable contient exactement les 12 agents attendus", () => {
  assert.equal(AGENT_REGISTRY.length, 12);
  assert.equal(new Set(AGENT_REGISTRY.map((agent) => agent.slug)).size, 12);
  assert.equal(new Set(AGENT_REGISTRY.map((agent) => agent.cronjobId)).size, 12);
});

test("les 12 agents portent les directives Brand Voice, média et recyclage", () => {
  for (const agent of AGENT_REGISTRY) {
    assert.match(agent.systemInstructions, /BRAND-VOICE\.md/);
    assert.match(agent.systemInstructions, /média/);
    assert.match(agent.systemInstructions, /Recyclage d’Article/);
  }
});

test("HQ et Admin voient et pilotent les 12 agents", () => {
  for (const role of ["hq", "admin"]) {
    assert.equal(visibleAgents(role, []).length, 12);
    assert.equal(canControlAgent(role, [], "hub-analyzer"), true);
  }
});

test("un Lead Media ne voit que les cinq agents explicitement autorisés", () => {
  assert.deepEqual(
    visibleAgents("lead", ["media"]).map((agent) => agent.slug),
    ["veille", "social-producer", "blog", "performance", "correcteur"],
  );
  assert.equal(canControlAgent("lead", ["media"], "events-intelligence"), false);
  assert.equal(canControlAgent("lead", ["media"], "social-producer"), true);
});

test("un Lead Events ne voit que Events, Speakers et Organisateurs", () => {
  assert.deepEqual(
    visibleAgents("lead", ["events"]).map((agent) => agent.slug),
    ["events-intelligence", "speakers", "organisateurs"],
  );
  assert.equal(canControlAgent("lead", ["events"], "veille"), false);
});

test("les scopes déclarés au chat sont calculés côté serveur", () => {
  assert.deepEqual(allowedChatScopes("lead", ["media", "events"]), ["events", "media"]);
  assert.deepEqual(allowedChatScopes("admin", []), ["all"]);
  assert.deepEqual(allowedChatScopes("membre", ["media"]), []);
});

test("la présentation CRM rend les responsabilités explicites", () => {
  assert.equal(rolePresentation("lead", ["media"]).label, "Lead Média");
  assert.equal(rolePresentation("lead", ["events", "hub"]).label, "Lead Events + Hub");
  assert.equal(rolePresentation("admin", []).label, "Administrateur");
  assert.match(rolePresentation("lead", ["events"]).rights.join(" "), /agents Events/);
});

test("la matrice CRM protège le rôle HQ et les changements sur soi-même", () => {
  assert.equal(canAssignMemberRole("admin", 10, 11, "hq"), false);
  assert.equal(canAssignMemberRole("hq", 10, 11, "hq"), true);
  assert.equal(canAssignMemberRole("admin", 10, 10, "lead"), false);
  assert.equal(canAssignMemberRole("admin", 10, 11, "lead"), true);
});

test("le Studio Hermes expose les discussions persistantes et le rendu de code", async () => {
  const source = await readFile(new URL("../pages/agents/index.astro", import.meta.url), "utf8");
  assert.match(source, /\+ Nouvelle discussion/);
  assert.match(source, /Historique des discussions/);
  assert.match(source, /data-conversation-link/);
  assert.match(source, /Copier le code/);
  assert.match(source, /Hermes consulte la base de données/);
});

test("la page Support intègre Chatwoot et le contrôle global Hermes", async () => {
  const source = await readFile(new URL("../pages/support.astro", import.meta.url), "utf8");
  assert.match(source, /Chatwoot Support Dashboard/);
  assert.match(source, /sandbox="allow-scripts allow-same-origin allow-forms"/);
  assert.doesNotMatch(source, /sandbox="[^"]*allow-popups/);
  assert.match(source, /chatwoot-hermes-toggle/);
  assert.match(source, /api\/agents\/chatwoot-state/);
});

test("le widget Chatwoot transmet une identité HMAC et le rôle comme attribut", async () => {
  const source = await readFile(new URL("../../../../packages/design-system/src/components/ChatwootWidget.astro", import.meta.url), "utf8");
  const adminLayout = await readFile(new URL("../layouts/Admin.astro", import.meta.url), "utf8");
  assert.match(source, /createHmac\("sha256"/);
  assert.match(source, /identifier_hash: identifierHash/);
  assert.match(source, /setCustomAttributes/);
  assert.match(source, /role: membre\.role/);
  assert.match(adminLayout, /<ChatwootWidget membre=\{membre/);
});
