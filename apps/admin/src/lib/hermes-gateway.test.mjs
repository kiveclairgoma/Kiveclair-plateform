import assert from "node:assert/strict";
import test from "node:test";
import {
  gatewayToolsForAudience,
  routeGatewayIntent,
  sanitizeGatewayToolCalls,
} from "./hermes-gateway-policy.ts";
import { parseAiCompletionPayload } from "./ai-provider.ts";

test("Hermes délègue les demandes aux quatre spécialistes exécutifs", () => {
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
  assert.deepEqual(gatewayToolsForAudience("internal", "lead"), ["analytics_snapshot", "moderation_queue_summary"]);
  assert.deepEqual(gatewayToolsForAudience("telegram", "admin"), ["analytics_snapshot", "moderation_queue_summary", "content_draft_create"]);
});

test("les appels d’outils inconnus ou non autorisés sont rejetés", () => {
  const calls = sanitizeGatewayToolCalls(
    [
      { id: "1", name: "analytics_snapshot", arguments: "{}" },
      { id: "2", name: "shell_exec", arguments: "{\"command\":\"rm -rf /\"}" },
      { id: "3", name: "content_draft_create", arguments: "{}" },
    ],
    ["analytics_snapshot"],
  );
  assert.deepEqual(calls.map((call) => call.name), ["analytics_snapshot"]);
});

test("le provider conserve les function calls et les métriques du modèle", () => {
  const parsed = parseAiCompletionPayload({
    choices: [{ message: {
      content: null,
      tool_calls: [{ id: "call_1", type: "function", function: { name: "analytics_snapshot", arguments: "{}" } }],
    } }],
    usage: { prompt_tokens: 12, completion_tokens: 7, total_tokens: 19 },
  });
  assert.equal(parsed.content, "");
  assert.deepEqual(parsed.toolCalls, [{ id: "call_1", name: "analytics_snapshot", arguments: "{}" }]);
  assert.equal(parsed.usage.totalTokens, 19);
});
