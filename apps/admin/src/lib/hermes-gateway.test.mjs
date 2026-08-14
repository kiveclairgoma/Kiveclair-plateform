import assert from "node:assert/strict";
import test from "node:test";
import {
  gatewayToolsForAudience,
  formatTaskSnapshotResponse,
  requiredGatewayReadTarget,
  requiredGatewayTools,
  routeGatewayIntent,
  sanitizeGatewayToolCalls,
  summarizeFinances,
  summarizeTasks,
} from "./hermes-gateway-policy.ts";
import { parseAiCompletionPayload } from "./ai-provider.ts";

test("Oip délègue les demandes aux quatre spécialistes exécutifs", () => {
  assert.equal(routeGatewayIntent("Rédige un article SEO complet avec un visuel").specialist, "content");
  assert.equal(routeGatewayIntent("Inspecte et corrige ce script TypeScript").specialist, "code");
  assert.equal(routeGatewayIntent("Présélectionne les candidatures speakers en attente").specialist, "moderation");
  assert.equal(routeGatewayIntent("Calcule les inscriptions et la fréquentation").specialist, "analytics");
});

test("le ciblage explicite d’un agent enregistré reste prioritaire", () => {
  const route = routeGatewayIntent("Analyse les résultats", "performance");
  assert.equal(route.specialist, "analytics");
  assert.equal(route.agentSlug, "performance");
});

test("la gateway publique ne reçoit aucun outil PostgreSQL interne", () => {
  assert.deepEqual(gatewayToolsForAudience("public", "visitor"), []);
  assert.deepEqual(gatewayToolsForAudience("internal", "member"), []);
  assert.deepEqual(gatewayToolsForAudience("internal", "lead"), ["read", "create", "persist"]);
  assert.deepEqual(gatewayToolsForAudience("chatwoot", "admin"), gatewayToolsForAudience("telegram", "admin"));
  assert.deepEqual(gatewayToolsForAudience("telegram", "admin"), ["read", "create", "persist", "distribute"]);
});

test("les questions sur les tâches imposent une lecture PostgreSQL temps réel", () => {
  const allowed = gatewayToolsForAudience("internal", "admin");
  assert.deepEqual(requiredGatewayTools("On a combien de tâches maintenant ?", allowed), ["read"]);
  assert.deepEqual(requiredGatewayTools("Quelles sont nos priorités cette semaine ?", allowed), ["read"]);
  assert.deepEqual(requiredGatewayTools("Rédige un article SEO", allowed), []);
  assert.deepEqual(requiredGatewayTools("Combien de tâches ?", []), []);
});

test("une question de budget impose la lecture finances et produit un solde déterministe", () => {
  const allowed = gatewayToolsForAudience("telegram", "hq");
  assert.equal(requiredGatewayReadTarget("Je voulais vérifier notre budget", allowed), "finances");
  const result = summarizeFinances([
    { montant: "100", type: "income" },
    { montant: "30", type: "expense" },
  ], [{ btcAmount: "0.01", usdtAmount: "650" }]);
  assert.equal(result.income, 100);
  assert.equal(result.expense, 30);
  assert.equal(result.balance, 70);
  assert.equal(result.swapCount, 1);
  assert.match(result.formatted, /solde.*70/i);
});

test("une question de suivi éditorial impose la lecture des brouillons", () => {
  const allowed = gatewayToolsForAudience("telegram", "admin");
  assert.equal(requiredGatewayReadTarget("On en est où avec le post sur Tether ?", allowed), "article_drafts");
});

test("tasks_snapshot compte les statuts et isole les priorités du membre connecté", () => {
  const result = summarizeTasks([
    { id: "a", titre: "Finaliser rapport", responsable: "Fénelon LAMSASIRI", deadline: "2026-07-29", urgent: true, statut: "progress", createdBy: "legacy-1" },
    { id: "b", titre: "Préparer meetup", responsable: "Mosengo", deadline: "2026-08-03", urgent: false, statut: "todo", createdBy: "legacy-2" },
    { id: "c", titre: "Archive", responsable: "Fénelon", deadline: null, urgent: true, statut: "done", createdBy: "legacy-1" },
  ], { legacyId: "legacy-1", name: "Fénelon LAMSASIRI" });

  assert.deepEqual(result.byStatus, { todo: 1, in_progress: 1, done: 1, other: 0 });
  assert.equal(result.total, 3);
  assert.deepEqual(result.priorities.map((task) => task.id), ["a"]);
  assert.deepEqual(result.assignedToCurrentMember.map((task) => task.id), ["a", "c"]);
  const response = formatTaskSnapshotResponse(result);
  assert.match(response, /3 tâches/);
  assert.match(response, /1 à faire/);
  assert.match(response, /Finaliser rapport/);
  assert.match(response, /Tâches du membre connecté/);
});

test("les appels d’outils inconnus ou non autorisés sont rejetés", () => {
  const calls = sanitizeGatewayToolCalls(
    [
      { id: "1", name: "read", arguments: "{\"source\":\"database\",\"target\":\"analytics\"}" },
      { id: "2", name: "shell_exec", arguments: "{\"command\":\"rm -rf /\"}" },
      { id: "3", name: "distribute", arguments: "{}" },
    ],
    ["read"],
  );
  assert.deepEqual(calls.map((call) => call.name), ["read"]);
});

test("le provider conserve les function calls et les métriques du modèle", () => {
  const parsed = parseAiCompletionPayload({
    choices: [{ message: {
      content: null,
      tool_calls: [{ id: "call_1", type: "function", function: { name: "read", arguments: "{}" } }],
    } }],
    usage: { prompt_tokens: 12, completion_tokens: 7, total_tokens: 19 },
  });
  assert.equal(parsed.content, "");
  assert.deepEqual(parsed.toolCalls, [{ id: "call_1", name: "read", arguments: "{}" }]);
  assert.equal(parsed.usage.totalTokens, 19);
});
